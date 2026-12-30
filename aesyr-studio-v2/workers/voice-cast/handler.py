"""RunPod Serverless handler: make up voices from a description with Qwen3-TTS VoiceDesign (GPU).

Job input:
    {
      "description": "a tired old fisherman, low and gravelly",   # 3-500 characters
      "text": "...",            # optional: what the samples say. Long enough to copy the voice from (8 s or more)
      "language": "English",    # one of the model's ten languages
      "takes": 3,               # 1-3 different voices for the same description
      "seed": 7                 # optional
    }
Output:
    {"takes": [{"mp3_b64", "seconds", "seed"}]}   or   {"error": "..."}

A chosen take is then spoken from by the Chatterbox worker (workers/voice), as its reference clip.
"""

import base64
import os
import random
import subprocess
import sys
import tempfile

import soundfile
import torch

MODEL_DIR = os.environ.get("MODEL_DIR", "/opt/models/design")
LANGUAGES = {"Chinese", "English", "Japanese", "Korean", "German", "French", "Russian", "Portuguese", "Spanish", "Italian"}
SAMPLE = (
    "Well, there you are. I was starting to wonder if you would ever come back! "
    "Sit down, catch your breath, and tell me everything that happened, from the very beginning."
)
_model = None


class BadInput(ValueError):
    """A problem the person can fix. Its message is shown to them."""


def model():
    global _model
    if _model is None:
        from qwen_tts import Qwen3TTSModel

        cuda = torch.cuda.is_available()
        _model = Qwen3TTSModel.from_pretrained(MODEL_DIR, device_map="cuda:0" if cuda else "cpu", dtype=torch.bfloat16, attn_implementation="sdpa")
    return _model


def whole(job, key, default, low, high):
    value = job.get(key)
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise BadInput(f"{key} must be between {low} and {high}.")
    return value


def encode(audio, rate, folder):
    wav, mp3 = os.path.join(folder, "take.wav"), os.path.join(folder, "take.mp3")
    soundfile.write(wav, audio, rate)
    subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", wav, "-af", "loudnorm=I=-18:TP=-1.5,aresample=44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "128k", mp3],
        check=True, capture_output=True, timeout=60,
    )
    with open(mp3, "rb") as handle:
        return base64.b64encode(handle.read()).decode()


def run_job(job, folder):
    description = " ".join(str(job.get("description") or "").split())
    if not 3 <= len(description) <= 500:
        raise BadInput("Describe the voice in 3 to 500 characters.")
    text = " ".join(str(job.get("text") or SAMPLE).split())
    if len(text) > 400:
        raise BadInput("The sample can have up to 400 characters.")
    language = job.get("language") or "English"
    if language not in LANGUAGES:
        raise BadInput("That language is not supported for new voices.")
    takes = whole(job, "takes", 3, 1, 3)
    seed = whole(job, "seed", random.randrange(2**31 - 8), 0, 2**31 - 4)
    limit = min(int(job.get("_max_tokens") or 480), 480)  # 12 tokens a second, so 40 s at most

    result = []
    for take in range(takes):
        torch.manual_seed(seed + take)
        with torch.inference_mode():
            wavs, rate = model().generate_voice_design(text=text, instruct=description, language=language, max_new_tokens=limit)
        result.append({"mp3_b64": encode(wavs[0], rate, folder), "seconds": round(len(wavs[0]) / rate, 2), "seed": seed + take})
    return {"takes": result}


def handler(event):
    with tempfile.TemporaryDirectory() as folder:
        try:
            return run_job(event.get("input") or {}, folder)
        except BadInput as problem:
            return {"error": f"input: {problem}"}
        except Exception as problem:  # noqa: BLE001  the app shows a plain message; the log keeps the cause
            print(f"job failed: {type(problem).__name__}: {str(problem)[:500]}", flush=True)
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            return {"error": type(problem).__name__}


if __name__ == "__main__":
    if "--smoke" in sys.argv:
        out = handler({"input": {"description": "a calm old man", "text": "Hello there.", "takes": 1, "seed": 1, "_max_tokens": 30}})
        assert out.get("takes") and out["takes"][0]["seconds"] > 0.3, out
        assert "error" in handler({"input": {"description": ""}})
        print("smoke ok", out["takes"][0]["seconds"])
    else:
        import runpod

        model()
        runpod.serverless.start({"handler": handler})
