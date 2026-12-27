import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skillPackages } from '../scripts/skill-packages/index.mjs';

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
test('the packages served from the domain match the skills folder', () => {
  const run = spawnSync(process.execPath, [join(root, 'scripts/build-skill-packages.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const index = JSON.parse(readFileSync(join(root, 'public/.well-known/agent-skills/index.json'), 'utf8'));
  assert.deepEqual(index.skills.map(x => x.name).sort(), skills.map(x => basename(x)).sort());
  for (const skill of index.skills) {
    const zip = readFileSync(join(root, 'public', skill.url));
    assert.equal(skill.digest, 'sha256:' + createHash('sha256').update(zip).digest('hex'));
    assert(skill.description.length > 0 && skill.description.length <= 1024 && !skill.description.startsWith('"'), skill.name);
  }
});
test('packaging rejects a skill whose name or description is missing or wrong', () => {
  const skill = text => [{ folder: 'demo', files: [['SKILL.md', text]] }];
  assert.throws(() => skillPackages(skill('---\nname: other\ndescription: x\n---\n')), /name/);
  assert.throws(() => skillPackages(skill('---\nname: demo\n---\ndescription: x\n')), /description/);
  assert.deepEqual([...skillPackages(skill('---\nname: demo\ndescription: x\n---\n')).keys()], ['demo.zip', 'index.json']);
});
