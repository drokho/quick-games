"""Cut labelled components out of a background-removed parts sheet.
usage: cut_parts.py sheet.png outdir name=comp[:split_lo-split_hi:top|bot][:fill] ...
"""
import sys, os
from PIL import Image, ImageDraw
import numpy as np
from scipy import ndimage
sheet, outdir = sys.argv[1:3]
os.makedirs(outdir, exist_ok=True)
im = Image.open(sheet).convert('RGBA'); arr = np.array(im)
lab, n = ndimage.label(arr[..., 3] > 60)
objs = ndimage.find_objects(lab)
for spec in sys.argv[3:]:
    name, rest = spec.split('=')
    bits = rest.split(':'); k = int(bits[0])
    m = lab == k
    sl = objs[k - 1]
    if len(bits) > 1 and '-' in bits[1]:
        lo, hi = map(int, bits[1].split('-'))
        rows = m.sum(1); cut = min(range(lo, hi), key=lambda r: rows[r])
        if bits[2] == 'top': m[cut:] = False
        else: m[:cut + 3] = False
    if 'fill' in bits:
        filled = ndimage.binary_fill_holes(m)
        holes = filled & ~m
        if holes.any():
            # paint holes with the median colour of the piece
            med = np.median(arr[m][:, :3], axis=0)
            arr[holes, :3] = med * 0.8; arr[holes, 3] = 255
        m = filled
    mask = ndimage.binary_dilation(m, iterations=2)
    piece = arr.copy(); piece[..., 3] = np.where(mask, arr[..., 3], 0)
    p = Image.fromarray(piece); bb = p.getbbox(); p = p.crop(bb)
    p.save(os.path.join(outdir, f'p_{name}.png'))
    print(name, p.size)
# grid sheet
names = [s.split('=')[0] for s in sys.argv[3:]]
ims = []
for nm in names:
    p = Image.open(os.path.join(outdir, f'p_{nm}.png')); c = Image.new('RGBA', p.size, (200, 200, 200, 255)); c.alpha_composite(p); d = ImageDraw.Draw(c)
    for x in range(0, p.size[0], 20): d.line([(x, 0), (x, p.size[1])], fill=(255, 0, 0, 255) if x % 100 == 0 else (255, 170, 170, 255))
    for y in range(0, p.size[1], 20): d.line([(0, y), (p.size[0], y)], fill=(255, 0, 0, 255) if y % 100 == 0 else (255, 170, 170, 255))
    ims.append(c)
W = sum(i.size[0] for i in ims) + 10 * len(ims); H = max(i.size[1] for i in ims)
g = Image.new('RGB', (W, H), 'white'); x = 0
for i in ims: g.paste(i, (x, 0)); x += i.size[0] + 10
g.save(os.path.join(outdir, 'grid.png'))
