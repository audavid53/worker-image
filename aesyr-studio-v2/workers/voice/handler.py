"""RunPod Serverless handler: speak lines in a character's voice with Chatterbox (GPU).

Job input:
    {
      "text": "We leave at dawn.",       # up to 1,000 characters
      "language": "en",                  # a Chatterbox language, or ha / yo / ig / en-ng (Nigerian model)
      "ref_url": "https://...",          # the voice to copy, 5 s or more; or "ref_b64". Omit for the built-in voice
      "emotion": 0.5,                    # 0.25-1.5: how strongly the line is acted
      "pace": 1.0,                       # 0.7-1.4: slower or faster, without changing the pitch
      "variation": 0.8,                  # 0.3-1.2: how much each take differs
      "steadiness": 0.5,                 # 0-1, optional: how tightly it follows the voice's own rhythm
      "takes": 1,                        # 1-3
      "seed": 7                          # optional, for a repeatable result
    }
Output:
    {"takes": [{"mp3_b64", "seconds", "seed"}]}   or   {"error": "..."}

Clips are used for the job and deleted with its folder. Nothing is kept between jobs except the
prepared form of the last few voices, in memory, for as long as the worker lives.
"""

import base64
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.request
from collections import OrderedDict

import numpy as np
import soundfile
import torch

MODELS = os.environ.get("MODELS_DIR", "/opt/models")
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
NAIJA = {"ha": "Hausa", "yo": "Yoruba", "ig": "Igbo", "en-ng": "Nigerian English"}
MAX_TEXT = 1000
MAX_REF_BYTES = 25 * 1024 * 1024
MIN_REF, MAX_REF = 5.0, 20.0
# One pass makes at most 40 s of speech and gets less reliable as it grows, so long lines are spoken in parts.
PART = 240

_engines = {}
_voices = OrderedDict()


class BadInput(ValueError):
    """A problem the person can fix. Its message is shown to them."""


def engine(name):
    if name in _engines:
        return _engines[name]
    from chatterbox import mtl_tts
    from chatterbox.models.t3.modules.t3_config import T3Config
    from safetensors.torch import load_file

    if name == "base":
        tts = mtl_tts.ChatterboxMultilingualTTS.from_local(os.path.join(MODELS, "base"), DEVICE, t3_model="v3")
        if tts.watermarker is None:
            raise RuntimeError("The watermarker is missing.")
    else:
        from chatterbox.models.t3.t3_aligned import T3  # see keep_aligned.sh

        base = engine("base")
        mtl_tts.SUPPORTED_LANGUAGES.update(NAIJA)
        t3 = T3(T3Config.multilingual())
        t3.load_state_dict(load_file(os.path.join(MODELS, "naija", "t3_mtl23ls_v2.safetensors")))
        tts = mtl_tts.ChatterboxMultilingualTTS(t3.to(DEVICE).eval(), base.s3gen, base.ve, base.tokenizer, DEVICE, conds=base.conds)
    _engines[name] = tts
    return tts


def number(job, key, default, low, high):
    value = job.get(key)
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        raise BadInput(f"{key} must be between {low} and {high}.")
    return float(value)


def split_text(text):
    """Sentences packed into parts of up to PART characters; a longer sentence breaks at a comma or a space."""
    parts = []
    for sentence in re.findall(r"[^.!?…。！？]+[.!?…。！？]*[\"'”’)]*\s*|[.!?…。！？]+\s*", text):
        sentence = sentence.strip()
        while len(sentence) > PART:
            cut = max(sentence.rfind(c, 0, PART) for c in ",;:")
            if cut < PART // 3:
                cut = sentence.rfind(" ", 0, PART)
            if cut <= 0:
                cut = PART - 1
            parts.append(sentence[: cut + 1].strip())
            sentence = sentence[cut + 1 :].strip()
        if sentence and parts and len(parts[-1]) + len(sentence) < PART:
            parts[-1] += " " + sentence
        elif sentence:
            parts.append(sentence)
    parts = [p for p in parts if any(c.isalnum() for c in p)]
    if not parts:
        raise BadInput("There are no words to speak.")
    return parts


def ffmpeg(*args):
    done = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True, timeout=120)
    if done.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {done.stderr[-300:]}")


def fetch_ref(job, folder):
    """The voice clip as clean mono speech, trimmed to the length the model listens to. Returns (path, digest)."""
    raw = os.path.join(folder, "ref.bin")
    if job.get("ref_b64"):
        data = base64.b64decode(job["ref_b64"], validate=True)
    else:
        url = str(job["ref_url"])
        if not url.startswith("https://"):
            raise BadInput("The voice clip must be an HTTPS link.")
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(MAX_REF_BYTES + 1)
    if len(data) > MAX_REF_BYTES:
        raise BadInput("The voice clip is larger than 25 MB.")
    with open(raw, "wb") as out:
        out.write(data)
    wav = os.path.join(folder, "ref.wav")
    try:
        # -protocol_whitelist file: an uploaded playlist cannot make ffmpeg open other addresses.
        ffmpeg("-protocol_whitelist", "file", "-i", raw, "-vn", "-ac", "1", "-ar", "24000", "-t", "60",
               "-af", "highpass=f=60,silenceremove=start_periods=1:start_threshold=-45dB,loudnorm=I=-20:TP=-2,aresample=24000", "-c:a", "pcm_s16le", wav)
    except RuntimeError:
        raise BadInput("The voice clip could not be read. Use an MP3, WAV, M4A or WebM recording.") from None
    audio, rate = soundfile.read(wav, dtype="float32")
    if len(audio) / rate < MIN_REF:
        raise BadInput("The voice clip needs at least 5 seconds of speech.")
    soundfile.write(wav, audio[: int(MAX_REF * rate)], rate)
    return wav, hashlib.sha256(data).hexdigest()


def use_voice(tts, name, job, folder):
    if not (job.get("ref_url") or job.get("ref_b64")):
        tts.conds = _voices.setdefault((name, ""), tts.conds)
        return
    wav, digest = fetch_ref(job, folder)
    key = (name, digest)
    if key not in _voices:
        tts.prepare_conditionals(wav)
        _voices[key] = tts.conds
        clones = [k for k in _voices if k[1]]
        if len(clones) > 8:
            del _voices[clones[0]]
    _voices.move_to_end(key)
    tts.conds = _voices[key]


def longest(text):
    """More seconds than anybody needs for these words. Beyond it, the model has started talking on its own."""
    return 3.0 + 0.17 * len(text)


def speak_part(tts, part, language, **settings):
    best = None
    for _ in range(3):
        wav = tts.generate(part, language_id=language, repetition_penalty=2.0 if language in NAIJA else 1.2, **settings)
        for layer in tts.t3.tfmr.layers:  # t3_aligned listens to the attention of each line and never stops
            hooks = layer.self_attn._forward_hooks
            for key in [k for k, hook in hooks.items() if getattr(hook, "__name__", "") == "attention_forward_hook"]:
                del hooks[key]
        audio = wav.squeeze(0).cpu().numpy().astype(np.float32)
        if best is None or len(audio) < len(best):
            best = audio
        if len(best) / tts.sr <= longest(part):
            break
    return best


def speak(tts, parts, language, emotion, steadiness, variation):
    gap = np.zeros(int(0.18 * tts.sr), dtype=np.float32)
    out = []
    for part in parts:
        out += [speak_part(tts, part, language, exaggeration=emotion, cfg_weight=steadiness, temperature=variation), gap]
    return np.concatenate(out[:-1])


def encode(audio, rate, pace, folder):
    wav, mp3 = os.path.join(folder, "take.wav"), os.path.join(folder, "take.mp3")
    soundfile.write(wav, audio, rate)
    filters = ([f"atempo={pace:.3f}"] if abs(pace - 1) > 0.01 else []) + ["loudnorm=I=-18:TP=-1.5", "aresample=44100"]
    ffmpeg("-i", wav, "-af", ",".join(filters), "-c:a", "libmp3lame", "-b:a", "128k", mp3)
    with open(mp3, "rb") as handle:
        return base64.b64encode(handle.read()).decode()


def run_job(job, folder):
    text = " ".join(unicodedata.normalize("NFC", str(job.get("text") or "")).split())
    if not text:
        raise BadInput("There are no words to speak.")
    if len(text) > MAX_TEXT:
        raise BadInput(f"A line can have up to {MAX_TEXT} characters.")
    parts = split_text(text)
    language = str(job.get("language") or "en").lower()
    emotion = number(job, "emotion", 0.5, 0.25, 1.5)
    pace = number(job, "pace", 1.0, 0.7, 1.4)
    variation = number(job, "variation", 0.8, 0.3, 1.2)
    # Strong emotion speeds the speech up; Resemble's advice is to loosen the guidance to keep the pacing.
    steadiness = number(job, "steadiness", 0.5 if emotion <= 0.6 else 0.3, 0.0, 1.0)
    takes = int(number(job, "takes", 1, 1, 3))
    seed = int(number(job, "seed", random.randrange(2**31 - 8), 0, 2**31 - 4))

    name = "naija" if language in NAIJA else "base"
    tts = engine(name)
    if language not in NAIJA and language not in tts.get_supported_languages():
        raise BadInput("That language is not supported.")
    use_voice(tts, name, job, folder)
    result = []
    for take in range(takes):
        torch.manual_seed(seed + take)
        audio = speak(tts, parts, language, emotion, steadiness, variation)
        result.append({"mp3_b64": encode(audio, tts.sr, pace, folder), "seconds": round(len(audio) / tts.sr / pace, 2), "seed": seed + take})
    return {"takes": result}


def handler(event):
    with tempfile.TemporaryDirectory() as folder:
        try:
            return run_job(event.get("input") or {}, folder)
        except BadInput as problem:
            return {"error": f"input: {problem}"}
        except Exception as problem:  # noqa: BLE001  the app shows a plain message; the log keeps the cause
            print(f"job failed: {type(problem).__name__}: {str(problem)[:500]}", flush=True)
            if "out of memory" in str(problem).lower():
                torch.cuda.empty_cache()
            return {"error": type(problem).__name__}


def smoke():
    """Speak a line in the built-in voice, clone that recording, and speak with the Nigerian model."""
    first = handler({"input": {"text": "This is a short test of the voice worker, and it needs to go on for a little more than five seconds, so that the recording can be copied afterwards.", "seed": 1}})
    print(json.dumps({k: v if k == "error" else [{**t, "mp3_b64": len(t["mp3_b64"])} for t in v] for k, v in first.items()}))
    clip = first["takes"][0]
    assert clip["seconds"] > 3
    ref = clip["mp3_b64"]
    for language, text in (("en", "And now in a copied voice."), ("en-ng", "Good morning, how far?")):
        job = {"text": text, "language": language, "seed": 1, "pace": 1.1}
        if clip["seconds"] >= MIN_REF + 0.3:
            job["ref_b64"] = ref
        second = handler({"input": job})
        assert second.get("takes") and 0.5 < second["takes"][0]["seconds"] <= longest(text), second
        print(language, second["takes"][0]["seconds"], "cloned" if "ref_b64" in job else "built-in voice")
    assert "error" in handler({"input": {"text": "..."}})
    print("smoke ok")


if __name__ == "__main__":
    if "--smoke" in sys.argv:
        smoke()
    else:
        import runpod

        engine("base")
        runpod.serverless.start({"handler": handler})
