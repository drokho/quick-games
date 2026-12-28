"""The game card, the title screen's picture and the icons, all from one painting (art/card-arch-art.png).
Run from under-the-snow/: python3 art/card.py   (needs Pillow and the Inter Display font)"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random

FONT = '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf'
art = Image.open('art/card-arch-art.png').convert('RGB')
W, H = art.size


def with_sky(up):
    """The same picture with `up` more pixels of night sky on top, so the fins are not cut and a tall screen is filled."""
    im = Image.new('RGB', (W, H + up))
    row = art.crop((0, 0, W, 3)).resize((W, 1), 3).resize((16, 1), 3).resize((W, 1), 3)
    r = random.Random(7)
    mean = row.resize((1, 1), 3).getpixel((0, 0))
    top = row.resize((W, up))
    px = top.load()
    for y in range(up):
        k = 0.72 + 0.28 * (y / up)
        t = (y / up) ** 3   # the moon's halo fades out upwards instead of running up the sky as a stripe
        for x in range(W):
            n = r.uniform(-1.3, 1.3)
            px[x, y] = tuple(max(0, min(255, round((m + (c - m) * t) * k + n))) for c, m in zip(px[x, y], mean))
    im.paste(top, (0, 0))
    m = Image.new('L', (1, H), 255)
    for y in range(8):
        m.putpixel((0, y), int(255 * y / 8))
    im.paste(row.resize((W, 8)), (0, up))
    im.paste(art, (0, up), m.resize((W, H)))
    return im


def fit(text, width):
    s = 10
    while ImageFont.truetype(FONT, s + 1).getlength(text) <= width:
        s += 1
    return ImageFont.truetype(FONT, s)


# the title screen: 300 more pixels of sky, no lettering (menu.css places it)
with_sky(300).save('src/meta/menu-art.jpg', quality=84, optimize=True)

# the card: 512 x 512, the title on a dark band
S = 2
big = with_sky(20).crop((0, 0, W, W))
band = Image.new('L', (1, W), 0)
for y in range(W):
    band.putpixel((0, y), int(243 * max(0, min(1, (y / S - 396) / 36))))
big.paste((14, 22, 36), (0, 0), band.resize(big.size))
d = ImageDraw.Draw(big)
d.text((256 * S, 440 * S), 'SOMETHING', font=fit('SOMETHING', 171 * S), fill='white', anchor='mm')
d.text((256 * S, 481 * S), 'UNDER THE SNOW', font=fit('UNDER THE SNOW', 430 * S), fill='white', anchor='mm')
big.resize((512, 512), 3).save('public/thumbnail.jpg', quality=88, optimize=True)

# the icons: only the head and the snowmobile, so they still read at 48 pixels
icon = art.crop((400, 260, 960, 820))
for n in (512, 192):
    icon.resize((n, n), 3).save(f'f12/icon-{n}.png', optimize=True)
