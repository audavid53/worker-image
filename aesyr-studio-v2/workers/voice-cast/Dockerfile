# Frontyr: casts a character's voice from a description with Qwen3-TTS VoiceDesign (GPU endpoint, 16 GB tier).
# A separate image from workers/voice because the two packages pin different versions of transformers.
FROM python:3.11-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg sox ca-certificates libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt && pip install --no-deps qwen-tts==0.1.1

# Apache-2.0. Baked in so a cold worker never downloads it.
RUN hf download Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign --revision 5ecdb67327fd37bb2e042aab12ff7391903235d3 --local-dir /opt/models/design \
 && rm -rf /opt/models/design/.cache

COPY handler.py /app/handler.py
ENV MODEL_DIR=/opt/models/design HF_HUB_OFFLINE=1
# Speaks a word on the CPU, so an image that cannot speak is never published.
RUN python /app/handler.py --smoke
CMD ["python", "-u", "/app/handler.py"]
