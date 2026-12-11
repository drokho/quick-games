"""Export a cut-out character rig: scaled part PNGs + pivots JSON, plus an echo (ghost) variant.

usage: python3 tools/export_rig.py <name> <parts_dir> <spec.json>
spec: {"E":0.45,"parts":{"head":{"scale":[sx,sy],"piv":{"neck":[x,y]}},...},"style":{...}}
Pivots are in source-pixel coordinates of parts_dir/p_<part>.png.
"""
import json, os, sys
from PIL import Image, ImageFilter
import numpy as np

name, src, spec_path = sys.argv[1:4]
spec = json.load(open(spec_path))
E = spec['E']
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'chars', name)
os.makedirs(out, exist_ok=True)
rig = {'parts': {}, 'style': spec['style'], 'E': E}

def ghost(im):
    a = np.array(im).astype(np.float32) / 255
    lum = (a[..., 0] * .3 + a[..., 1] * .59 + a[..., 2] * .11)
    lum = (lum - lum[a[..., 3] > .5].min()) / max(1e-3, np.ptp(lum[a[..., 3] > .5])) if (a[..., 3] > .5).any() else lum
    # edge glow: alpha boundary
    al = Image.fromarray((a[..., 3] * 255).astype(np.uint8))
    er = np.array(al.filter(ImageFilter.MinFilter(5))).astype(np.float32) / 255
    edge = np.clip(a[..., 3] - er, 0, 1)
    k = np.clip(.35 + .75 * lum + .9 * edge, 0, 1.3)
    col = np.array([.40, .85, .91])
    rgb = np.clip(col[None, None, :] * k[..., None] + .25 * edge[..., None], 0, 1)
    alpha = a[..., 3] * np.clip(.5 + .3 * lum + .4 * edge, 0, 1)
    o = np.dstack([rgb, alpha])
    return Image.fromarray((o * 255).astype(np.uint8))

for pn, pd in spec['parts'].items():
    im = Image.open(os.path.join(src, f'p_{pn}.png')).convert('RGBA')
    sx, sy = pd.get('scale', [1, 1])
    kx, ky = E * sx, E * sy
    im = im.resize((max(1, round(im.size[0] * kx)), max(1, round(im.size[1] * ky))), Image.LANCZOS)
    im.save(os.path.join(out, f'{pn}.png'), optimize=True)
    if not spec.get('noGhost'):
        ghost(im).save(os.path.join(out, f'{pn}-echo.png'), optimize=True)
    rig['parts'][pn] = {'w': im.size[0], 'h': im.size[1], 'piv': {k: [v[0] * kx, v[1] * ky] for k, v in pd['piv'].items()}}
for k in ('headOffset',):
    if k in spec:
        rig[k] = [v * E for v in spec[k]]
json.dump(rig, open(os.path.join(out, 'rig.json'), 'w'), indent=1)
print('exported', name, {k: (v['w'], v['h']) for k, v in rig['parts'].items()})
