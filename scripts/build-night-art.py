"""由浅色水彩插画生成暗色模式用的夜景版。换了插画后重新运行：python3 scripts/build-night-art.py

需要 pillow 和 numpy。不是反色：纸面压成页面的深底色，水汽和树提成月光下的青绿，太阳、落叶和人保留暖色。
"""
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent
paper = np.array([0x14, 0x1c, 0x17], 'f4') / 255  # 和 site.css、app/web/style.css 里的 --paper 暗色一致
targets = [root / 'public/assets/art' / f'{name}.webp' for name in ('lake-wide', 'lake-tall', 'leaf-wide', 'leaf-tall')]
targets += [root / 'app/web/public' / f'{name}.webp' for name in ('lake', 'hills')]


def ramp(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def night(image):
    x = np.asarray(image.convert('RGB')).astype('f4') / 255
    x = np.clip(x / np.percentile(x.reshape(-1, 3), 97, axis=0).astype('f4'), 0, 1)
    ink = (1 - x @ np.array([.3, .59, .11], 'f4'))[..., None]
    warm = np.clip((x[..., :1] - x[..., 1:2]) * 7 - .3, 0, 1)
    hue = x / np.maximum(x.max(-1, keepdims=True), 1e-3)
    moon = np.array([.19, .25, .225], 'f4') * (.35 + .65 * hue ** 1.5)
    out = (paper + ramp(0, .26, ink) ** .85 * moon * (1 - .6 * warm)) * (1 - .8 * ramp(.26, .84, ink))
    glow = x ** 1.25 * np.array([.94, .78, .64], 'f4')
    lit = np.clip(warm * 1.5, 0, 1)
    return Image.fromarray((np.clip(out * (1 - lit) + glow * lit, 0, 1) * 255 + .5).astype('uint8'))


for path in targets:
    target = path.with_name(path.stem + '-night.webp')
    night(Image.open(path)).save(target, quality=82, method=6)
    print(target.relative_to(root), target.stat().st_size // 1024, 'KB')
