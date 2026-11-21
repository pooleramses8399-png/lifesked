"""Generate PWA icons (run: python3 make_icons.py)."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw
def icon(size, maskable=False):
    S = size * 4
    im = Image.new('RGBA', (S, S), (11, 21, 48, 255))
    d = ImageDraw.Draw(im)
    pad = int(S * (0.22 if maskable else 0.14))
    # three status bars: green, yellow, red (SKED-style)
    colors = [(34, 197, 94), (234, 179, 8), (239, 68, 68)]
    w = S - 2 * pad
    bh = int(w * 0.2); gap = int(w * 0.12)
    top = (S - (3 * bh + 2 * gap)) // 2
    widths = [1.0, 0.72, 0.46]
    for i, (c, f) in enumerate(zip(colors, widths)):
        y = top + i * (bh + gap)
        d.rounded_rectangle([pad, y, pad + int(w * f), y + bh], radius=bh // 2, fill=c + (255,))
    # check mark circle on first bar's end
    return im.resize((size, size), Image.LANCZOS)
icon(180).convert('RGB').save(os.path.join(ROOT, 'icons', 'apple-touch-icon.png'))
icon(192).save(os.path.join(ROOT, 'icons', 'icon-192.png'))
icon(512).save(os.path.join(ROOT, 'icons', 'icon-512.png'))
icon(512, True).save(os.path.join(ROOT, 'icons', 'icon-maskable-512.png'))
print('icons written')
