"""RunPod Serverless handler: sound effects from a description with Stable Audio 3 small (ordinary CPU, no GPU).

Job input:
    {
      "text": "a heavy wooden door creaks open",   # 2-400 characters, English
      "seconds": 2.5,        # 0.5-30
      "loop": false,         # optional: a background whose end runs into its start
      "seed": 7              # optional
    }
Output:
    {"mp3_b64", "seconds", "seed"}   or   {"error": "..."}
"""

import base64
import math
import os
import random
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "sa3"), os.path.join(HERE, "sa3", "scripts")]
from models.defs import tflite_pipeline as pipeline  # noqa: E402

MODELS = os.environ.get("MODELS_DIR", "/opt/models")
THREADS = int(os.environ.get("THREADS", "4"))
RATE, LATENT, STEPS = 44100, 4096, 8
# The model was trained on longer clips. Asked for one second it often returns noise, so a short effect is made
# longer and its best part is kept. Checked with CLAP on eight effects: a match rose from 0.27 to 0.70.
AT_LEAST = 4.0
CROSSFADE = 1.0
_tokenizer = _text = _dit = _decoder = None


class BadInput(ValueError):
    """A problem the person can fix. Its message is shown to them."""


def cache(name):
    # Weights packed for this machine's processor. Never shipped in the image, which another processor may run.
    return os.path.join(tempfile.gettempdir(), name + ".xnnwc")


def make(text, seconds, seed):
    """Stereo samples (2, n) of this many seconds."""
    global _tokenizer, _text, _dit, _decoder
    from rung_decoder import RungDecoder
    from rung_dit import RungDiT

    if _text is None:
        _tokenizer = pipeline.Tokenizer(os.path.join(MODELS, "tokenizer.model"))
        _text = pipeline.T5GemmaTFLite(os.path.join(MODELS, "tflite/t5gemma/encoder_fp16.tflite"), THREADS)
    ids, mask = _tokenizer(text)
    hidden, mask = _text(ids, mask), mask.astype(np.float32)
    length = max(1, math.ceil(seconds * RATE / LATENT))
    if _dit is None:
        _dit = RungDiT(os.path.join(MODELS, "tflite/sa3-sm-sfx/dit_w8a8.tflite"), length, hidden, mask, seconds, threads=THREADS, weight_cache_path=cache("dit"))
    else:
        _dit.set_conditioning(length, hidden, mask, seconds)
    start, noise = pipeline.make_noise(length, STEPS, seed)
    latents = pipeline.sample(_dit, start, noise, pipeline.build_pingpong_schedule(STEPS), None, None)
    if length % 2:  # this decoder takes pairs
        latents = np.concatenate([latents, latents[:, :, -1:]], axis=2)
    if _decoder is None:
        _decoder = RungDecoder(os.path.join(MODELS, "tflite/same-s/dec_fp32.tflite"), threads=THREADS, trim=16, weight_cache_path=cache("dec"))
    return np.array(_decoder.decode(latents)[0][:, : int(seconds * RATE)], np.float32)


def best_part(audio, seconds):
    """The first stretch that holds nearly as much sound as the loudest one, so an effect starts when it is heard."""
    size, step = int(seconds * RATE), RATE // 100
    if audio.shape[1] <= size:
        return audio
    energy = (audio**2).mean(axis=0)
    energy = energy[: len(energy) // step * step].reshape(-1, step).mean(axis=1)
    total = np.concatenate([[0.0], np.cumsum(energy)])
    window = max(1, size // step)
    held = total[window:] - total[:-window]
    first = max(0, int(np.argmax(held >= 0.85 * held.max())) - 2)
    return audio[:, first * step : first * step + size]


def seamless(audio, seconds):
    """The extra second at the end is faded under the start, so the last sample leads into the first."""
    size = int(seconds * RATE)
    extra = audio.shape[1] - size
    if extra <= 0:
        return audio
    turn = np.linspace(0, np.pi / 2, extra, dtype=np.float32)
    out = audio[:, :size].copy()
    out[:, :extra] = out[:, :extra] * np.sin(turn) + audio[:, size:] * np.cos(turn)
    return out


def level(audio, loop):
    """Backgrounds sit at an even loudness, effects at an even peak. Near silence is not blown up."""
    peak = float(np.abs(audio).max())
    if peak < 1e-4:
        raise RuntimeError("silent")
    gain = 0.7 / peak
    if loop:
        gain = min(gain, 0.06 / max(float(np.sqrt((audio**2).mean())), 1e-5))
    return audio * min(gain, 16.0)


def encode(audio, folder):
    wav, mp3 = os.path.join(folder, "fx.wav"), os.path.join(folder, "fx.mp3")
    pipeline.save_wav(wav, audio)
    subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-b:a", "160k", mp3],
        check=True, capture_output=True, timeout=60,
    )
    with open(mp3, "rb") as handle:
        return base64.b64encode(handle.read()).decode()


def run_job(job, folder):
    text = " ".join(str(job.get("text") or "").split())
    if not 2 <= len(text) <= 400:
        raise BadInput("Describe the sound in 2 to 400 characters.")
    seconds = job.get("seconds", 3)
    if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or not 0.5 <= seconds <= 30:
        raise BadInput("A sound can be 0.5 to 30 seconds long.")
    seed = job.get("seed")
    if seed is None:
        seed = random.randrange(2**31)
    if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed < 2**31:
        raise BadInput("The seed must be a whole number.")
    loop = job.get("loop") is True

    if loop:
        audio = seamless(make(text, max(seconds, 2.0) + CROSSFADE, seed), max(seconds, 2.0))
    else:
        audio = best_part(make(text, max(seconds, AT_LEAST), seed), seconds)
        fade_in, fade_out = min(220, audio.shape[1] // 4), min(RATE // 25, audio.shape[1] // 4)
        audio[:, :fade_in] *= np.linspace(0, 1, fade_in, dtype=np.float32)
        audio[:, -fade_out:] *= np.linspace(1, 0, fade_out, dtype=np.float32)
    return {"mp3_b64": encode(level(audio, loop), folder), "seconds": round(audio.shape[1] / RATE, 2), "seed": seed}


def handler(event):
    with tempfile.TemporaryDirectory() as folder:
        try:
            return run_job(event.get("input") or {}, folder)
        except BadInput as problem:
            return {"error": f"input: {problem}"}
        except Exception as problem:  # noqa: BLE001  the app shows a plain message; the log keeps the cause
            print(f"job failed: {type(problem).__name__}: {str(problem)[:500]}", flush=True)
            return {"error": type(problem).__name__}


if __name__ == "__main__":
    if "--smoke" in sys.argv:
        for job in ({"text": "a door slams shut", "seconds": 1, "seed": 1}, {"text": "rain on a roof", "seconds": 5, "loop": True, "seed": 1}):
            out = handler({"input": job})
            assert abs(out.get("seconds", 0) - job["seconds"]) < 0.1 and len(out["mp3_b64"]) > 5000, out
        assert handler({"input": {"text": ""}})["error"].startswith("input:")
        assert handler({"input": {"text": "rain", "seconds": 90}})["error"].startswith("input:")
        print("smoke ok")
    else:
        import runpod

        runpod.serverless.start({"handler": handler})
