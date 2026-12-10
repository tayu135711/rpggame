#!/usr/bin/env python3
"""motion-evidence のフレームからコンタクトシートとGIFを作る。
使い方: python3 scripts/motion-contact-sheets.py [evidence-dir]
出力: <evidence-dir>/sheets/<scenario>.png と <scenario>.gif
"""
import glob
import json
import os
import sys

from PIL import Image

base = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "e2e-report", "motion-evidence")
base = os.path.abspath(base)
out = os.path.join(base, "sheets")
os.makedirs(out, exist_ok=True)

manifest_path = os.path.join(base, "manifest.json")
scenarios = []
if os.path.exists(manifest_path):
    scenarios = json.load(open(manifest_path, encoding="utf-8")).get("scenarios", [])
else:
    for d in sorted(glob.glob(os.path.join(base, "*"))):
        if os.path.isdir(d) and os.path.basename(d) != "sheets":
            scenarios.append({"id": os.path.basename(d), "what": os.path.basename(d)})

for sc in scenarios:
    sid = sc["id"]
    files = sorted(glob.glob(os.path.join(base, sid, "f*.jpg")))
    if not files:
        print(sid, "no frames")
        continue
    # コンタクトシート: 動きのある区間を中心に最大48枚
    sel = files if len(files) <= 48 else files[:: max(1, len(files) // 48)][:48]
    cols = 6
    w, h = 420, 236
    rows = (len(sel) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w, rows * h), (18, 18, 18))
    for i, f in enumerate(sel):
        sheet.paste(Image.open(f).resize((w, h)), ((i % cols) * w, (i // cols) * h))
    sheet_path = os.path.join(out, f"{sid}.png")
    sheet.save(sheet_path)
    # GIF: 全フレームを 12fps 相当で
    frames = [Image.open(f).convert("RGB").resize((640, 360)) for f in files]
    gif_path = os.path.join(out, f"{sid}.gif")
    frames[0].save(gif_path, save_all=True, append_images=frames[1:], duration=80, loop=0)
    print(sid, len(files), "frames ->", sheet_path, gif_path)
print("done")
