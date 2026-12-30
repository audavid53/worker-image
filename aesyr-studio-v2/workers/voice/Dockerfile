# Frontyr: Chatterbox voice worker for RunPod Serverless (GPU endpoint, 16 GB tier).
# Speaks lines in a cloned voice. The models are baked in so a cold worker never downloads them.
FROM python:3.11-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg git ca-certificates build-essential libsndfile1 \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt

# Upstream after 0.1.7: loads the V3 model, and drops the per-line attention hooks that 0.1.7 never removed.
ARG CHATTERBOX_COMMIT=cc812d31d4a9b05452a1b906b086f5417a4cbd4a
RUN pip install --no-deps "git+https://github.com/resemble-ai/chatterbox.git@${CHATTERBOX_COMMIT}"
# The Nigerian model was trained and tested with 0.1.7, which watches the speech reach the end of the text and stops
# it there. Without that it talks on for up to 40 s, so 0.1.7's two files are kept beside the current ones for it.
COPY keep_aligned.sh /app/keep_aligned.sh
RUN sh /app/keep_aligned.sh

COPY fetch_models.py /app/fetch_models.py
RUN python /app/fetch_models.py /opt/models

COPY handler.py /app/handler.py
ENV MODELS_DIR=/opt/models HF_HUB_OFFLINE=1
# Speaks a line and clones it on the CPU, so an image that cannot speak is never published.
RUN python /app/handler.py --smoke
CMD ["python", "-u", "/app/handler.py"]
