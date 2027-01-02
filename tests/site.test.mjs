import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const read = path => readFileSync(file(path), 'utf8');
const site = 'https://writetaste.com';
const pages = readdirSync(file('public')).filter(name => name.endsWith('.html') && !name.startsWith('google'));
const indexed = pages.filter(name => name !== '404.html');
const address = name => site + '/' + (name === 'index.html' ? '' : name.replace('.html', ''));
const published = path => path === '/' || existsSync(file('public' + path)) || existsSync(file('public' + path + '.html'));

test('links and assets on every page exist', () => {
  for (const page of pages) for (const [, path] of read('public/' + page).matchAll(/(?:href|src|srcset)="(\/[^"]*)"/g)) {
    assert(published(path.split('#')[0]), page + ': ' + path);
  }
  for (const [, path] of read('public/site.css').matchAll(/url\(([^)]+)\)/g)) assert(published(path), path);
  for (const [, path] of read('public/llms.txt').matchAll(/\]\(https:\/\/writetaste\.com([^)]*)\)/g)) assert(published(path), path);
});
test('each indexed page has its own address, title and description, and the sitemap lists exactly those pages', () => {
  const titles = new Set(), descriptions = new Set();
  for (const page of indexed) {
    const html = read('public/' + page);
    assert.equal(html.match(/rel="canonical" href="([^"]+)"/)[1], address(page));
    assert.equal(html.match(/property="og:url" content="([^"]+)"/)[1], address(page));
    assert(!html.includes('noindex'), page);
    titles.add(html.match(/<title>(.+)<\/title>/)[1]);
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
  }
  assert.deepEqual([titles.size, descriptions.size], [indexed.length, indexed.length]);
  assert.deepEqual([...read('public/sitemap.xml').matchAll(/<loc>(.+)<\/loc>/g)].map(x => x[1]).sort(), indexed.map(address).sort());
  assert(read('public/robots.txt').includes(`Sitemap: ${site}/sitemap.xml`));
  assert(read('public/404.html').includes('content="noindex"'));
});
test('the share image has the declared size and structured data parses', () => {
  const html = read('public/index.html');
  const png = readFileSync(file('public/' + html.match(/property="og:image" content="https:\/\/writetaste\.com\/([^"]+)"/)[1]));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.deepEqual(data['@graph'].map(x => x['@type']), ['WebSite', 'SoftwareApplication']);
});
test('every place that names a version points to the current release', () => {
  const { version } = JSON.parse(read('app/package.json'));
  assert(existsSync(file(`public/releases/writetaste-${version}.tgz`)));
  for (const path of ['README.md', 'skills/writetaste-start/SKILL.md', 'public/start.html', 'public/llms.txt', 'public/index.html']) {
    const found = [...read(path).matchAll(/(?:writetaste-|"softwareVersion":"|版本：)(\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?)/g)].map(x => x[1]);
    assert(found.length > 0 && found.every(x => x === version), path);
    assert.doesNotMatch(read(path), /预览版/, path);
  }
});
test('the site font contains every character used on the pages', () => {
  const have = new Set(read('public/fonts/chars.txt'));
  const text = pages.map(name => read('public/' + name).replace(/<script type="application\/ld\+json">.*?<\/script>/g, '')).join('') + read('public/site.js') + read('public/see.js');
  const missing = new Set([...text].filter(c => c > '\x7f' && !have.has(c)));
  assert.equal([...missing].join(''), '', '运行 python3 scripts/build-fonts.py');
});
test('each showcase page opens its own view, marks itself in the menu and says the data is fictional', () => {
  for (const id of ['now', 'attention', 'taste', 'mirror', 'journey']) {
    const html = read(`public/${id}.html`);
    assert(html.includes(`src="/demo/#${id}"`), id);
    assert.deepEqual([...html.matchAll(/href="\/(\w+)" aria-current="page"/g)].map(x => x[1]), [id]);
    assert(html.includes('示例数据，人物和内容都是虚构的'), id);
    // 示例窗口不进搜索结果，这一页能被搜到的字全在下面的说明里。
    const intro = html.match(/<div class="intro">([\s\S]*?)<\/main>/)[1];
    assert.match(intro, /<h1>.+<\/h1>/, id);
    assert(intro.replace(/<[^>]+>|\s/g, '').length > 100, id);
    assert(intro.includes('href="/start"'), id);
  }
});
test('the demo window stays out of search results and its font covers what it shows', () => {
  assert(read('public/demo/index.html').includes('content="noindex"'));
  const have = new Set(read('public/fonts/chars-demo.txt'));
  const text = ['index.html', ...readdirSync(file('public/demo/assets')).filter(x => x.endsWith('.js')).map(x => 'assets/' + x)].map(x => read('public/demo/' + x)).join('');
  assert.equal([...new Set(text)].filter(c => /[\u4e00-\u9fff]/.test(c) && !have.has(c)).join(''), '', '运行 python3 scripts/build-fonts.py');
});
test('Google verification stays reachable', () => {
  assert(read('public/_redirects').includes('/googlef90681070b0dcecd.html /googlef90681070b0dcecd.html.txt 200'));
  assert(existsSync(file('public/googlef90681070b0dcecd.html.txt')));
});
test('the deploy config publishes only public/, serves real 404s and keeps branch previews enabled', () => {
  const config = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.name, 'write-taste');
  assert.deepEqual(config.assets, { directory: './public/', not_found_handling: '404-page' });
  assert.deepEqual(config.previews, {});
});
test('the shared footer keeps copyright and leaves runtime requirements to the install guide', () => {
  for (const page of pages) {
    const footer = read('public/' + page).match(/<footer class="foot">([\s\S]*?)<\/footer>/)?.[1];
    assert(footer, page);
    assert.match(footer, /© 2026 WriteTaste 写作品味/);
    assert.doesNotMatch(footer, /Node\.js 24|macOS 预览版/);
  }
  assert.match(read('public/start.html'), /Node\.js 24/);
});
test('each showcase has one optional link to a related view, not a numbered next step', () => {
  const routes = { now: 'journey', journey: 'attention', attention: 'taste', taste: 'mirror', mirror: 'now' };
  for (const [page, target] of Object.entries(routes)) {
    const html = read(`public/${page}.html`);
    const links = [...html.matchAll(/<a class="continue-link" href="([^"]+)">([^<]+)<span aria-hidden="true">→<\/span><\/a>/g)];
    assert.deepEqual(links.map(link => link[1]), ['/' + target], page);
    assert.doesNotMatch(links[0][2], /下一个|下一页/, page);
    assert.doesNotMatch(html, /class="next"/, page);
  }
});
test('the site shares the leaf brand and home-screen icon across pages', () => {
  const apple = readFileSync(file('public/apple-touch-icon.png'));
  assert.deepEqual([apple.readUInt32BE(16), apple.readUInt32BE(20)], [180, 180]);
  for (const name of pages) {
    const html = read('public/' + name);
    assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png"/);
    assert.match(html, /writetaste-logo-night\.svg" media="\(prefers-color-scheme: dark\)"/);
    if (indexed.includes(name)) assert.match(html, /og:image:alt" content="[^"]*秋叶[^"]*"/);
  }
});
test('the README shows every screenshot in light and dark, and the unversioned data directory', () => {
  const readme=read('README.md');
  const shown=[...readme.matchAll(/docs\/images\/([\w-]+\.webp)/g)].map(x=>x[1]);
  assert.deepEqual([...shown].sort(),readdirSync(file('docs/images')).sort());
  for(const name of shown){
    assert.equal(readFileSync(file('docs/images/'+name)).subarray(8,12).toString(),'WEBP');
    if(!name.includes('-night'))assert(shown.includes(name.replace('.webp','-night.webp')),name);
  }
  for(const [,path] of readme.matchAll(/(?:\]\(|src="|srcset=")(?!https?:)([^)"#]+)/g))assert(existsSync(file(path)),path);
  assert.doesNotMatch(readme,/仅在 macOS|只在 macOS/);
  for(const path of ['README.md','app/README.md','public/start.html','public/privacy.html','skills/writetaste-start/SKILL.md']){
    assert(read(path).includes('.writetaste'),path);
    assert.doesNotMatch(read(path),/\.writetaste-v\d+/,path);
  }
});
test('every page links to the story behind the product, which marks itself and ends on its own closing line', () => {
  for (const page of pages) assert.equal(read('public/' + page).match(/href="\/why"/g)?.length, page === 'index.html' ? 3 : 2, page);
  const html = read('public/why.html');
  assert(html.includes('<a class="origin" href="/why" aria-current="page">'));
  assert.equal(html.match(/<body>([\s\S]*)<\/body>/)[1].split('把注意力，还给自己。').length, 2);
});

test('see.js only takes over links to pages that have the demo window', () => {
  assert.match(read('public/see.js'), /querySelectorAll\('\.tabs a:not\(\.origin\)'\)/);
  for (const name of ['now', 'attention', 'taste', 'mirror', 'journey']) {
    const tabs = [...read(`public/${name}.html`).match(/<div class="tabs">(.+?)<\/div>/)[1].matchAll(/<a ([^>]+)>/g)].map(x => x[1]);
    assert.equal(tabs.length, 6);
    for (const tab of tabs) {
      const page = read(`public${tab.match(/href="([^"]+)"/)[1]}.html`);
      assert.equal(page.includes('id="demo"'), !tab.includes('class="origin"'), tab);
    }
  }
});

test('hovered links are prepared in advance, and motion can be turned off', () => {
  const demos = ['/now', '/attention', '/taste', '/mirror', '/journey'];
  for (const name of ['index', 'why', 'start', 'privacy', ...demos.map(x => x.slice(1))]) {
    const html = read(`public/${name}.html`);
    const urls = JSON.parse(html.match(/<script type="speculationrules">(.+?)<\/script>/)[1]).prerender[0].where.href_matches;
    for (const url of urls) assert(existsSync(new URL(`../public/${url === '/' ? 'index' : url.slice(1)}.html`, import.meta.url)), url);
    // 五个产品页之间不重新打开页面，不用提前准备。
    assert.equal(urls.some(url => demos.includes(url)), !html.includes('id="demo"'), name);
  }
  // 开关要在样式文件之前读到，写进 site.css 时线上大多数换页都没有过渡。
  const pages = readdirSync(new URL('../public/', import.meta.url)).filter(name => name.endsWith('.html') && read(`public/${name}`).includes('href="/site.css"'));
  assert(pages.length >= 10);
  for (const name of pages) assert.match(read(`public/${name}`), /<style>@media\(prefers-reduced-motion:no-preference\)\{@view-transition\{navigation:auto\}\}<\/style>\s*<link rel="stylesheet" href="\/site\.css">/, name);
  assert.doesNotMatch(read('public/site.css'), /@view-transition\s*\{/);
  for (const path of ['public/site.css', 'app/web/style.css']) assert.match(read(path), /@media\(prefers-reduced-motion:reduce\)\{[^@]*\*,\*::before,\*::after\{animation:none!important;transition:none!important\}/, path);
});
