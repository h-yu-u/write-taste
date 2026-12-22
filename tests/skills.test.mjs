import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFERENCE_POINTS, RUBRIC } from '../scripts/scoring/policy.mjs';
import { normalizeDecision } from '../studio/lib/decisions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const skills = readdirSync(join(root, 'skills'), { withFileTypes: true }).filter(x => x.isDirectory()).map(x => join(root, 'skills', x.name));
const markdown = folder => readdirSync(folder, { recursive: true }).filter(x => x.endsWith('.md')).map(x => join(folder, x));
const links = text => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(x => x[1]);

test('a separately installed skill never links outside its own folder', () => {
  for (const skill of skills) for (const file of markdown(skill)) for (const link of links(readFileSync(file, 'utf8'))) {
    if (/^(?:https:|#)/.test(link)) continue;
    const target = join(dirname(file), link.split('#')[0]);
    assert(!relative(skill, target).startsWith('..'), relative(root, file) + ' links outside: ' + link);
    assert(existsSync(target), relative(root, file) + ' has a broken link: ' + link);
  }
});
test('repository links written as GitHub URLs still point to existing files', () => {
  const base = 'https://github.com/h-yu-u/write-taste/blob/main/';
  const found = skills.flatMap(markdown).flatMap(file => links(readFileSync(file, 'utf8'))).filter(x => x.startsWith(base));
  assert(found.length > 0);
  for (const link of found) assert(existsSync(join(root, link.slice(base.length))), 'Missing file: ' + link);
});
test('the bundled rubric matches the scoring policy', () => {
  const text = readFileSync(join(root, 'skills/writetaste-review/references/rubric.md'), 'utf8');
  const rows = [...text.matchAll(/^\| `((?:base|fit)\.[a-z]+)` \| (\d+) \| (.+) \|$/gm)].map(x => [x[1], Number(x[2]), x[3]]);
  assert.deepEqual(rows, RUBRIC.map(([id, , max, title]) => [id, max, title]));
  assert(text.includes('另加 ' + REFERENCE_POINTS + ' 分'));
});
test('the documented decision example is a valid record', () => {
  const text = readFileSync(join(root, 'skills/writetaste-edit/references/decisions.md'), 'utf8');
  assert.equal(normalizeDecision(JSON.parse(text.match(/```json\n(.+)\n```/)[1])).outcome, 'kept');
});
