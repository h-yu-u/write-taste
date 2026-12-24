import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { paragraphs, prepare, score, aggregate } from '../scripts/score-article.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/examples/article-score.json', import.meta.url)));
const fresh = () => structuredClone(fixture);
const cli = fileURLToPath(new URL('../scripts/score-article.mjs', import.meta.url));
const run = (mode, data) => spawnSync(process.execPath, [cli, mode, '-'], { input: JSON.stringify(data), encoding: 'utf8' });

test('stable paragraph IDs for LF and CRLF', () => {
  assert.deepEqual(paragraphs('甲\r\n\r\n乙'), [{ id: 'p1', text: '甲' }, { id: 'p2', text: '乙' }]);
});
test('prepared job uses one reference and exposes candidates without awarding points', () => {
  const job = prepare(fresh());
  assert.equal(job.reference.id, 'demo-reference-01');
  assert.deepEqual(job.criteria.find(x => x.id === 'base.evidence').hints, ['p2']);
  assert.equal(job.criteria.find(x => x.id === 'ref.problem-then-evidence').max, 15);
  assert(!Object.hasOwn(job, 'quality'));
});
test('multiple references and invented source quotes are rejected', () => {
  const a = fresh();
  a.reference = [a.reference, a.reference];
  assert.throws(() => prepare(a), /one object/);
  const b = fresh();
  b.referenceFeatures[0].sourceEvidence.quote = '杜撰的引用';
  assert.throws(() => prepare(b), /quote not found/);
});
test('scores and reference coverage split as intended', () => {
  const r = score(fresh());
  assert.equal(r.quality.earned, 75);
  assert.equal(r.quality.max, 100);
  assert.equal(r.quality.groups.base.earned, 50);
  assert.equal(r.quality.groups.fit.earned, 17.5);
  assert.equal(r.quality.groups.reference.earned, 7.5);
  assert.equal(r.publication, 'needs_review');
});
test('reports state that verdicts come from the caller', () => {
  const r = score(fresh());
  assert.equal(r.assessment.judgedBy, 'caller');
  assert.match(r.assessment.note, /does not verify that a verdict is correct/);
});
test('omitting reference removes only the reference denominator', () => {
  const a = fresh();
  delete a.reference;
  delete a.referenceFeatures;
  delete a.judgments['ref.problem-then-evidence'];
  const r = score(a);
  assert.equal(r.quality.max, 85);
  assert.equal(r.quality.groups.reference.status, 'not_applicable');
});
test('unreviewed evidence remains provisional without inflating denominator', () => {
  const a = fresh();
  delete a.judgments['base.evidence'];
  const r = score(a);
  assert.equal(r.quality.status, 'provisional');
  assert.equal(r.quality.unresolvedMax, 20);
  assert.equal(r.quality.max, 100);
  assert.equal(r.items.find(x => x.id === 'base.evidence').points, null);
});
test('keyword stuffing and negation do not create a score without review', () => {
  const a = fresh();
  a.article.text = '没有复现。证据 证据 证据。';
  a.judgments = {};
  a.gateFindings = {};
  a.platformFindings = {};
  const job = prepare(a);
  assert(job.criteria.find(x => x.id === 'base.evidence').hints.includes('p1'));
  assert.equal(score(a).quality.earned, 0);
  assert.equal(score(a).quality.unresolvedMax, 100);
});
test('fabricated evidence, no evidence and invented IDs fail', () => {
  const a = fresh();
  a.judgments['base.intent'].evidence[0].quote = '原文中没有';
  assert.throws(() => score(a), /quote not found/);
  a.judgments['base.intent'].evidence = [];
  assert.throws(() => score(a), /evidence is required/);
  const b = fresh();
  b.judgments.fake = {};
  assert.throws(() => score(b), /Unexpected criterion/);
});
test('thin or overused quotes are flagged without changing the score', () => {
  assert.deepEqual(score(fresh()).evidenceWarnings, []);
  const a = fresh();
  for (const id of Object.keys(a.judgments)) a.judgments[id] = { verdict: 'met', reason: '测试', evidence: [{ paragraphId: 'p1', quote: '一个' }] };
  const r = score(a);
  assert.equal(r.quality.earned, 100);
  assert.deepEqual(r.evidenceWarnings.map(x => [x.type, x.quote, x.criteria.length]), [['short_quote', '一个', 7], ['reused_quote', '一个', 7]]);
});
test('a rule cannot claim to have been checked in the future', () => {
  const a = fresh();
  a.platformRules[0].checkedAt = '2999-01-01';
  assert.throws(() => score(a), /in the future/);
});
test('platform gate is independent of quality and never uses an unverified rule to pass', () => {
  const a = fresh();
  a.gateFindings.fact_integrity = { state: 'pass', reason: '人工核对完成。' };
  assert.equal(score(a).publication, 'passes_checked_rules');
  a.platformFindings['juejin-rights'].state = 'fail';
  assert.equal(score(a).publication, 'blocked');
  assert.equal(score(a).quality.earned, 75);
  a.platformRules[0].sourceStatus = 'unverified';
  assert.equal(score(a).publication, 'needs_review');
});
test('a configured mechanical rule counts only the explicitly requested code points', () => {
  const a = fresh();
  a.platformRules.push({ ...a.platformRules[0], id: 'synthetic-limit', description: 'Test input only', measurement: 'unicode_code_points', limit: 1 });
  const r = score(a);
  assert.equal(r.platformRules[1].measured, [...a.article.text].length);
  assert.equal(r.publication, 'blocked');
});
test('validated Soul advice cannot change score or the platform outcome', () => {
  const a = fresh();
  a.soul = '避免空泛结论。';
  a.styleReview = { state: 'fail', reason: '需要一句可复核的判断。' };
  const r = score(a);
  assert.equal(r.styleReview.state, 'fail');
  assert.equal(r.quality.earned, 75);
  assert.equal(r.publication, 'needs_review');
});
test('batch statistics keep the 85 and 100 denominators apart and exclude provisional scores from means', () => {
  const a = fresh();
  delete a.judgments['base.evidence'];
  const b = fresh();
  b.reference = null;
  b.referenceFeatures = [];
  delete b.judgments['ref.problem-then-evidence'];
  const lines = aggregate([score(fresh()), score(a), score(b)]);
  assert.deepEqual(lines.map(x => [x.max, x.count, x.provisional, x.meanScored]), [[100, 2, 1, 75], [85, 1, 0, 67.5]]);
});
test('CLI supports prepare, score and batch through stdin and rejects invalid input', () => {
  assert.equal(JSON.parse(run('prepare', fresh()).stdout).criteria.length, 7);
  assert.equal(JSON.parse(run('score', fresh()).stdout).quality.earned, 75);
  assert.equal(JSON.parse(run('batch', [fresh()]).stdout).summary[0].count, 1);
  const bad = run('score', {});
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /article is required/);
});
