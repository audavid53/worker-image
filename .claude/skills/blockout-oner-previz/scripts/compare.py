"""Reference frame beside the Frontyr frame at the same times, one row per time.

    python3 compare.py <reference.mp4> <framesDir> <out.jpg> <t1,t2,...> [crop]

crop is an ffmpeg crop for the reference (default the top half, "iw:ih/2:0:0", for a split-screen
block-out-over-render video; pass "iw:ih:0:0" for a plain video). Needs ffmpeg and Pillow.
"""
import os, subprocess, sys, tempfile
from PIL import Image, ImageDraw

ref, ours, out, times = sys.argv[1], sys.argv[2], sys.argv[3], [float(x) for x in sys.argv[4].split(",")]
crop = sys.argv[5] if len(sys.argv) > 5 else "iw:ih/2:0:0"
rows, H = [], 260
with tempfile.TemporaryDirectory() as tmp:
    for t in times:
        f = os.path.join(tmp, f"{t}.png")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", ref, "-frames:v", "1", "-vf", f"crop={crop}", f], check=True)
        a = Image.open(f).convert("RGB")
        b = Image.open(os.path.join(ours, f"t{t:05.1f}.png")).convert("RGB")
        a = a.resize((int(a.width * H / a.height), H))
        b = b.resize((int(b.width * H / b.height), H))
        row = Image.new("RGB", (a.width + b.width + 10, H + 4), "white")
        row.paste(a, (0, 0))
        row.paste(b, (a.width + 10, 0))
        ImageDraw.Draw(row).text((6, 6), f"{t:.1f}s", fill="yellow")
        rows.append(row)
sheet = Image.new("RGB", (max(r.width for r in rows), sum(r.height for r in rows)), "white")
y = 0
for r in rows:
    sheet.paste(r, (0, y))
    y += r.height
sheet.save(out, quality=85)
print(out)
