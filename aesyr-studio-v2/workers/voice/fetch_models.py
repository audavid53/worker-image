"""Downloads the voice models into /opt/models at image build time, so a cold worker never downloads.

  base/   Chatterbox Multilingual V3 (MIT): 23 languages, voice cloning
  naija/  PlotweaverAI/naija-tts (MIT): Chatterbox fine-tuned for Hausa, Yoruba, Igbo and Nigerian English.
          Only its text-to-speech-token model differs; the rest is shared with base.
"""

import os
import shutil
import sys

from huggingface_hub import hf_hub_download

ROOT = sys.argv[1] if len(sys.argv) > 1 else "/opt/models"
FILES = {
    "base": (
        "ResembleAI/chatterbox",
        "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18",
        ["ve.pt", "t3_mtl23ls_v3.safetensors", "s3gen.pt", "grapheme_mtl_merged_expanded_v1.json", "conds.pt", "Cangjie5_TC.json"],
    ),
    "naija": ("PlotweaverAI/naija-tts", "6d3576c7f68143e10337ff6aab64e4b48f6c025f", ["t3_mtl23ls_v2.safetensors"]),
}

for folder, (repo, revision, names) in FILES.items():
    target = os.path.join(ROOT, folder)
    os.makedirs(target, exist_ok=True)
    for name in names:
        hf_hub_download(repo, name, revision=revision, local_dir=target)
        print(folder, name, os.path.getsize(os.path.join(target, name)))
    shutil.rmtree(os.path.join(target, ".cache"), ignore_errors=True)
