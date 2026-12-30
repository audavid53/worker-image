# Frontyr: sound effects from a description with Stable Audio 3 small, on an ordinary processor (no GPU).
FROM python:3.12-slim-bookworm

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt

# Stability's own processor version of the model, which it publishes openly. Baked in so a cold worker never downloads it.
RUN hf download stabilityai/stable-audio-3-optimized --revision 30cb2644da54bfa63275d1bc7f1fa67fc718680f --local-dir /opt/models \
      tflite/sa3-sm-sfx/dit_w8a8.tflite tflite/same-s/dec_fp32.tflite tflite/t5gemma/encoder_fp16.tflite tokenizer.model \
 && rm -rf /opt/models/.cache && ls -R /opt/models

# Only the inference helpers, at a fixed commit (MIT).
RUN set -e; base=https://raw.githubusercontent.com/Stability-AI/stable-audio-3/4007b6f2987bcb760626c2b4ae3e3541753984e9; \
    mkdir -p /app/sa3; curl -fsSL "$base/LICENSE" -o /app/sa3/LICENSE; \
    for f in models/__init__.py models/defs/__init__.py models/defs/tflite_pipeline.py scripts/rung_dit.py scripts/rung_decoder.py; do \
      curl -fsSL --create-dirs "$base/optimized/tflite/$f" -o "/app/sa3/$f"; \
    done

COPY handler.py NOTICE STABILITY_LICENSE.md GEMMA_TERMS.md /app/
# Makes two sounds, so an image that cannot is never published. The packed weights fit only this builder's processor.
RUN python /app/handler.py --smoke && rm -f /tmp/*.xnnwc
CMD ["python", "-u", "/app/handler.py"]
