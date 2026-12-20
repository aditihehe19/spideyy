# Draws the extension icons (a black spider on a warm circle). Run: npm run icons
from PIL import Image, ImageDraw
import math, os
os.makedirs('public/icons', exist_ok=True)
for size in (16, 48, 128):
    S = size * 8
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.ellipse((S*0.02, S*0.02, S*0.98, S*0.98), fill=(235, 227, 211, 255))
    c = S / 2; w = max(int(S*0.035), 3)
    for side in (-1, 1):
        for k, (fx, fy) in enumerate([(0.30, -0.36), (0.38, -0.12), (0.38, 0.14), (0.30, 0.38)]):
            hx, hy = c + side*S*0.05, c + (k-1.5)*S*0.06
            kx, ky = c + side*S*(0.2 + 0.05*(k % 2)), c + fy*S*0.55 - S*0.12
            ex, ey = c + side*fx*S*1.2, c + fy*S*1.05
            d.line([(hx, hy), (kx, ky), (ex, ey)], fill=(70, 70, 70, 255), width=w, joint='curve')
    d.ellipse((c-S*0.12, c-S*0.04, c+S*0.12, c+S*0.30), fill=(15, 15, 16, 255))
    d.ellipse((c-S*0.075, c-S*0.15, c+S*0.075, c-S*0.01), fill=(25, 25, 26, 255))
    d.ellipse((c-S*0.07, c+S*0.02, c-S*0.01, c+S*0.09), fill=(255, 255, 255, 90))
    im.resize((size, size), Image.LANCZOS).save(f'public/icons/icon{size}.png')
print('icons written')
