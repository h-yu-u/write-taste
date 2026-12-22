import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const html = readFileSync(file('public/index.html'), 'utf8');

test('homepage assets and in-page links resolve', () => {
  for (const [, path] of html.matchAll(/(?:href|src)="\.\/([^"]+)"/g)) assert(existsSync(file('public/' + path)), path);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert(html.includes(`id="${id}"`), id);
});
test('the share image exists at the declared size and structured data parses', () => {
  const image = html.match(/property="og:image" content="https:\/\/writetaste\.com\/([^"]+)"/)[1];
  const png = readFileSync(file('public/' + image));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]).url, 'https://writetaste.com/');
});
test('homepage and README show the same install command', () => {
  const command = html.match(/<code id="install-command">([^<]+)<\/code>/)[1];
  assert(readFileSync(file('README.md'), 'utf8').includes('\n' + command + '\n'));
});
test('the deploy config publishes only the public folder and keeps branch previews enabled', () => {
  const config = JSON.parse(readFileSync(file('wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(config.name, 'write-taste');
  assert.equal(config.assets.directory, './public/');
  assert.deepEqual(config.previews, {});
});
