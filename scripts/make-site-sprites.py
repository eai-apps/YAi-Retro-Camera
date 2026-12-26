#!/usr/bin/env python3
"""Sheets of pictures for the website: a sample and a body of every camera, ten in a row, in the order of the catalogue.
Run it after every change of the cameras: python3 scripts/make-site-sprites.py (needs node and Pillow)."""
import json, subprocess
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
ids = json.loads(subprocess.check_output(['node', '-e', '''const fs=require('fs'),ts=require(process.argv[1]+'/node_modules/typescript');const m={};new Function('exports','require',ts.transpile(fs.readFileSync(process.argv[1]+'/src/cameras/catalog.ts','utf8'),{module:1,target:7}))(m,()=>({}));console.log(JSON.stringify(m.cameras.map(c=>c.id)))''', str(ROOT)], text=True))
rows = -(-len(ids) // 10)
def sheet(folder, w, h, name, mode, quality):
    made, found = Image.new(mode, (w * 10, h * rows)), []
    for i, n in enumerate(ids):
        file = ROOT / f'assets/{folder}/{n}.webp'
        if not file.exists(): continue
        found.append(n)
        p = Image.open(file).convert(mode)
        if mode == 'RGB': p = p.resize((w, h), Image.LANCZOS) if abs(p.width / p.height - w / h) < .02 else p.crop((0, (p.height - round(p.width * h / w)) // 2, p.width, (p.height + round(p.width * h / w)) // 2)) if p.width / p.height < w / h else p.crop(((p.width - round(p.height * w / h)) // 2, 0, (p.width + round(p.height * w / h)) // 2, p.height)); p = p.resize((w, h), Image.LANCZOS)
        else: p.thumbnail((w - 8, h - 6), Image.LANCZOS)
        made.paste(p, (i % 10 * w + (w - p.width) // 2, i // 10 * h + h - p.height - (0 if mode == 'RGB' else 3)))
    made.save(ROOT / f'site/assets/{name}', quality=quality, method=6)
    return found
sheet('looks', 180, 240, 'looks.webp', 'RGB', 80)
bodies = sheet('cameras', 220, 190, 'bodies.webp', 'RGBA', 80)
print(len(ids), 'samples,', len(bodies), 'bodies')
