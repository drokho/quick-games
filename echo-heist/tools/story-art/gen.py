"""Generates every missing story page illustration listed in prompts.json (resumable).
Usage: python3 tools/story-art/gen.py [id ...]   (ids force-regenerate those entries)"""
import json, os, random, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public/assets/art/story')
STYLE = (' Painterly digital illustration in exactly the style of the reference images: muted, moody palette, '
         'realistic proportions, cinematic lighting, soft visible brush texture, grounded and understated like a '
         'graphic-novel cover painting. Vertical composition with the main subject in the vertical middle of the '
         'frame; keep the bottom quarter quiet and simple. Absolutely no text, letters, words, numbers, signage or logos.')
NEG = ('text, letters, words, writing, typography, caption, watermark, logo, signature, cartoon, anime, chibi, glossy, '
       'plastic, oversaturated, neon, cyberpunk, steampunk, gears, extra fingers, extra limbs, deformed hands')

def gen(e, force=False):
    jpg = os.path.join(OUT, e['id'] + '.jpg')
    if os.path.exists(jpg) and not force:
        return
    png = os.path.join(OUT, e['id'] + '.png')
    cmd = ['rundot', 'generate', 'image', '--aspect-ratio', '9:16', '--out', png, '--json', '--prompt', e['prompt'] + STYLE,
           '--negative-prompt', NEG]
    for r in e['refs']:
        cmd += ['--reference-image', os.path.join(ROOT, r)]
    for attempt in range(40):
        res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        if res.returncode == 0 and os.path.exists(png):
            im = Image.open(png).convert('RGB')
            im = im.resize((760, round(im.height * 760 / im.width)), Image.LANCZOS)
            im.save(jpg, quality=80, optimize=True)
            os.remove(png)
            if os.path.exists(png + '.json'):
                os.remove(png + '.json')
            print('ok', e['id'], flush=True)
            return
        err = (res.stderr or res.stdout)[-300:].replace('\n', ' ')
        m = re.search(r'retry in (\d+) seconds', err)
        print('retry', e['id'], attempt, 'rate-limited' if m else err, flush=True)
        time.sleep((int(m.group(1)) if m else 15) + random.uniform(1, 8))
    print('FAILED', e['id'], flush=True)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    os.environ['PATH'] = os.path.expanduser('~/.local/bin') + ':' + os.environ['PATH']
    items = json.load(open(os.path.join(os.path.dirname(__file__), 'prompts.json')))
    only = set(sys.argv[1:])
    if only:
        items = [e for e in items if e['id'] in only]
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(lambda e: gen(e, bool(only)), items))
