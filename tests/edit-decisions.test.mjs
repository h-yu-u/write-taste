import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDecision, recentDecisions } from '../studio/decisions.mjs';
import { collectDecisions, createDecision, normalizeDecision, selectDecisions } from '../studio/lib/decisions.mjs';

const now = Date.parse('2026-12-22T12:00:00Z');
const row = (x = {}) => ({ decided_at: '2026-12-22T10:00:00Z', before: '原句', suggested: '改法', final: '改法', reason: null, ...x });
const folder = async t => {
  const path = await mkdtemp(join(tmpdir(), 'writetaste-decisions-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
};

test('the outcome is derived from the three texts', () => {
  const outcome = x => normalizeDecision(row(x)).outcome;
  assert.equal(outcome(), 'accepted');
  assert.equal(outcome({ final: '原句' }), 'kept');
  assert.equal(outcome({ final: '' }), 'deleted');
  assert.equal(outcome({ suggested: '', final: '' }), 'deleted');
  assert.equal(outcome({ final: '自己写的' }), 'rewritten');
  assert.equal(outcome({ suggested: null, final: '自己写的' }), 'rewritten');
});
test('records without a real choice or with malformed fields are rejected', () => {
  assert.throws(() => normalizeDecision(row({ suggested: null, final: '原句' })), /suggested/);
  assert.throws(() => normalizeDecision(row({ suggested: '原句' })), /没有可记录的取舍/);
  assert.throws(() => normalizeDecision(row({ before: ' ' })), /before/);
  assert.throws(() => normalizeDecision(row({ final: undefined })), /final/);
  assert.throws(() => normalizeDecision(row({ decided_at: '2026-12-22 10:00' })), /decided_at/);
  assert.throws(() => normalizeDecision(row({ platform: 'weibo' })), /platform/);
  assert.throws(() => normalizeDecision(null), /对象/);
});
test('new records get a timestamp, keep a missing reason empty and reject typos', () => {
  const { decided_at, ...input } = row({ reason: '  ' });
  const record = createDecision(input, now);
  assert.equal(record.decided_at, '2026-12-22T12:00:00.000Z');
  assert.equal(record.reason, null);
  assert(!Object.hasOwn(record, 'outcome'));
  assert.throws(() => createDecision({ ...input, reasons: '拼错了' }, now), /reasons/);
  assert.throws(() => createDecision(row({ decided_at: '2026-12-23T00:00:00Z' }), now), /不能晚于现在/);
});
test('repeated choices keep the latest, future records wait and bad rows are reported', () => {
  const { decisions, warnings } = collectDecisions([row({ reason: '旧理由' }),
    row({ decided_at: '2026-12-22T11:00:00Z', reason: '新理由' }), row({ before: '未来', decided_at: '2026-12-23T00:00:00Z' }), {}], now);
  assert.deepEqual(decisions.map(x => x.reason), ['新理由']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /第 4 条/);
});
test('selection prefers the platform, then explained choices, then recency', () => {
  const make = (before, x) => normalizeDecision(row({ before, ...x }));
  const all = [make('最新', { decided_at: '2026-12-22T11:00:00Z' }), make('有理由', { reason: '理由' }),
    make('同平台', { platform: 'x' }), make('同平台有理由', { platform: 'x', reason: '理由' })];
  const names = options => selectDecisions(all, options).map(x => x.before);
  assert.deepEqual(names({ platform: 'x' }), ['同平台有理由', '同平台', '有理由', '最新']);
  assert.deepEqual(names({ limit: 2 }), ['有理由', '同平台有理由']);
  assert.equal(all[0].before, '最新');
});
test('add only appends, survives a missing final newline and can be read back', async t => {
  const path = await folder(t), file = join(path, 'decisions.jsonl');
  assert.deepEqual(await recentDecisions(path, { now }), { decisions: [], total: 0, warnings: [] });
  const first = JSON.stringify(row({ before: '手写' }));
  await writeFile(file, first);
  await addDecision(path, row({ before: '第二条', reason: '有用' }), now);
  assert((await readFile(file, 'utf8')).startsWith(first + '\n'));
  assert.deepEqual((await recentDecisions(path, { now })).decisions.map(x => x.before), ['第二条', '手写']);
  await assert.rejects(addDecision(path, { before: '坏记录' }, now));
  assert.equal((await readFile(file, 'utf8')).trim().split('\n').length, 2);
  await appendFile(file, '{坏');
  await assert.rejects(recentDecisions(path, { now }), /第 3 行 JSON 格式错误/);
});
test('CLI records from stdin, reads back and reports bad usage without a stack trace', async t => {
  const path = await folder(t), cli = fileURLToPath(new URL('../studio/decisions.mjs', import.meta.url));
  const run = (args, input = '') => spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' });
  const { decided_at, ...input } = row({ platform: 'x' });
  assert.equal(run(['add', path, '-'], JSON.stringify(input)).status, 0);
  assert.equal(JSON.parse(run(['recent', path, '--platform', 'x', '--limit', '1']).stdout).decisions[0].outcome, 'accepted');
  for (const args of [['recent', path, '--limit', '0'], ['recent', path, '--platform', 'weibo'], ['add', path], ['recent', join(path, 'none')]]) {
    const bad = run(args);
    assert.equal(bad.status, 1);
    assert.doesNotMatch(bad.stderr, /\n\s+at /);
  }
});
