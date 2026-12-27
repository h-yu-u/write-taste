"""把官网和示例窗口用到的字从思源宋体里取出来，生成 public/fonts/。

改了官网文字或重新生成 public/demo/ 后运行。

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
pages = [p.read_text('utf8') for p in sorted((root / 'public').glob('*.html'))] + [(root / 'public' / name).read_text('utf8') for name in ('site.js', 'see.js')]
text = unescape(re.sub(r'<script type="application/ld\+json">.*?</script>', '', ''.join(pages)))
latin = {c for c in map(chr, range(0x20, 0x7f))} | set('“”‘’…·—')
demo = ''.join(p.read_text('utf8') for p in [root / 'public/demo/index.html', *sorted((root / 'public/demo/assets').glob('*.js'))])


def used(text):
    return {c for c in text if c.isprintable()} | latin


for weight, chars in ((500, used(text)), (700, used(text)), (600, used(demo))):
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
for name, chars in (('chars.txt', used(text)), ('chars-demo.txt', used(demo))):
    (target / name).write_text(''.join(sorted(c for c in chars if c > '\x7f')) + '\n', 'utf8')
    print(f'{name}：{len(chars)} 个字')
