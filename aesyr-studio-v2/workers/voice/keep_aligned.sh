#!/bin/sh
# Copies chatterbox-tts 0.1.7's text-to-speech-token model (MIT, Resemble AI) next to the installed one as t3_aligned.
set -e
PYTHON="${PYTHON:-python}"
TMP="$(mktemp -d)"
"$PYTHON" - "$TMP" <<'PY'
import hashlib, json, pathlib, sys, sysconfig, urllib.request, zipfile
info = json.load(urllib.request.urlopen("https://pypi.org/pypi/chatterbox-tts/0.1.7/json"))
wheel = next(u for u in info["urls"] if u["filename"].endswith(".whl"))
data = urllib.request.urlopen(wheel["url"]).read()
assert hashlib.sha256(data).hexdigest() == wheel["digests"]["sha256"]
path = pathlib.Path(sys.argv[1], "w.whl")
path.write_bytes(data)
into = pathlib.Path(sysconfig.get_paths()["purelib"], "chatterbox/models/t3")
with zipfile.ZipFile(path) as z:
    for name, target in (("t3.py", "t3_aligned.py"), ("inference/alignment_stream_analyzer.py", "inference/alignment_stream_analyzer.py"), ("inference/t3_hf_backend.py", "inference/t3_hf_backend_aligned.py")):
        text = z.read(f"chatterbox/models/t3/{name}").decode()
        (into / target).write_text(text.replace("inference.t3_hf_backend import", "inference.t3_hf_backend_aligned import"))
PY
rm -rf "$TMP"
