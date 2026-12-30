#!/usr/bin/env python3
"""Creates or updates Frontyr's voice and sound effect endpoints on RunPod (REST v2). Other endpoints are never touched.

    RUNPOD_API_KEY=... python3 scripts/deploy-voice.py ghcr.io/<owner>/frontyr-voice-worker:<commit>
    RUNPOD_API_KEY=... python3 scripts/deploy-voice.py ghcr.io/<owner>/frontyr-voice-cast-worker:<commit>
    RUNPOD_API_KEY=... python3 scripts/deploy-voice.py ghcr.io/<owner>/frontyr-sfx-worker:<commit>

The image decides which endpoint it is. Prints the id to set in Frontyr.
"""

import json
import os
import sys
import urllib.error
import urllib.request

API = "https://api.runpod.io/v2"


def call(method, path, body=None):
    request = urllib.request.Request(
        API + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"authorization": f"Bearer {os.environ['RUNPOD_API_KEY']}", "content-type": "application/json", "user-agent": "frontyr-deploy"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as problem:
        raise SystemExit(f"{method} {path}: HTTP {problem.code} {problem.read().decode()[:600]}") from None


POOLS = ["AMPERE_16", "AMPERE_24"]
image = sys.argv[1]
KIND = "SFX" if "sfx" in image else "VOICE_CAST" if "voice-cast" in image else "VOICE"
NAME = "frontyr-" + KIND.lower().replace("_", "-")
settings = {
    "image": image,
    "disk": 30,
    "workers": {"min": 0, "max": 2, "idleTimeout": 5},
    "scaling": {"type": "QUEUE_DELAY", "queueDelay": 4},
    "flashboot": "FLASHBOOT",
    "timeout": 5 * 60 * 1000,
}
if KIND == "SFX":
    # An ordinary processor: 4 cores and 8 GB, about a third of the price of the smallest graphics card.
    settings["cpu"] = [{"id": "cpu5c", "vcpuCount": 4}, {"id": "cpu3c", "vcpuCount": 4}]
else:
    # torch 2.6 (CUDA 12.4) has no kernels for Blackwell cards, so they are left out of the pools.
    gpus = call("GET", "/catalog/gpus")
    blackwell = [g["id"] for g in gpus.get("gpus", []) if g.get("pool") in POOLS and any(w in g["id"] for w in ("Blackwell", "RTX 50", "B200", "B300"))]
    settings["gpu"] = {"pools": POOLS, "count": 1, "minCudaVersion": "12.4", **({"excludedTypes": blackwell} if blackwell else {})}
existing = next((e for e in call("GET", "/serverless")["endpoints"] if e["name"] == NAME), None)
if existing:
    endpoint = call("PATCH", f"/serverless/{existing['id']}", settings)
else:
    endpoint = call("POST", "/serverless", {"name": NAME, "type": "QUEUE", **settings})
print(("updated" if existing else "created"), json.dumps({k: endpoint.get(k) for k in ("id", "image", "workers", "gpu", "cpu")}))
print(f"RUNPOD_{KIND}_ENDPOINT_ID={endpoint['id']}")
