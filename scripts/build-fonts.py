"""把官网用到的字从思源宋体里取出来，生成 public/fonts/。改了官网文字后重新运行。

需要先在 app/ 里执行 npm ci，并安装 fonttools 和 brotli：pip install fonttools brotli
"""
from html import unescape
from pathlib import Path
from tempfile import TemporaryDirectory
import re

from fontTools import subset
from fontTools.merge import Merger

root = Path(__file__).resolve().parent.parent
source = root / 'app/node_modules/@fontsource/noto-serif-sc/files'
target = root / 'public/fonts'
pages = [p.read_text('utf8') for p in sorted((root / 'public').glob('*.html'))] + [(root / 'public/site.js').read_text('utf8')]
text = unescape(re.sub(r'<script type="application/ld\+json">.*?</script>', '', ''.join(pages)))
latin = {c for c in map(chr, range(0x20, 0x7f))} | set('“”‘’…·—')
chars = {c for c in text if c.isprintable()} | latin

for weight in (500, 700):
    with TemporaryDirectory() as folder:
        parts = []
        for name, wanted in (('latin', latin), ('chinese-simplified', chars - latin)):
            part = str(Path(folder) / f'{name}.ttf')
            options = ['--unicodes=' + ','.join(f'{ord(c):x}' for c in sorted(wanted)), '--output-file=' + part, '--layout-features=kern,liga,palt']
            subset.main([str(source / f'noto-serif-sc-{name}-{weight}-normal.woff2'), *options])
            parts.append(part)
        font = Merger().merge(parts)
        font.flavor = 'woff2'
        font.save(target / f'serif-{weight}.woff2')
(target / 'chars.txt').write_text(''.join(sorted(c for c in chars if c > '\x7f')) + '\n', 'utf8')
print(f'{len(chars)} 个字')
