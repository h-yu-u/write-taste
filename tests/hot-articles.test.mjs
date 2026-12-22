import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildHotArticles } from '../scripts/build-hot-articles.mjs';
import { chanceOfRise } from '../scripts/hot-articles/trends.mjs';

const fixture = JSON.parse(readFileSync(new URL('../docs/examples/hot-articles-input.json', import.meta.url)));
const fresh = () => structuredClone(fixture);
const week = x => buildHotArticles(x).byPlatform.juejin.week;

test('stable platform-period map, deduplicated hot IDs, and article lookup', () => {
  const out = buildHotArticles(fresh());
  assert.equal(out.dataKind, 'synthetic');
  assert.deepEqual(Object.keys(out.byPlatform), ['zhihu','wechat-official','xiaohongshu','juejin','x']);
  assert.deepEqual(Object.keys(out.byPlatform.x), ['day','week','month','year']);
  assert.deepEqual(out.byPlatform.juejin.week.hotArticleIds, ['j1']);
  assert.equal(out.articles.j1.title, fixture.articles[0].title);
  assert.equal(out.byPlatform.juejin.week.metricCohorts[0].hot[0].delta, 48);
  assert.equal(out.byPlatform.juejin.week.metricCohorts[0].hot[0].rank, 2);
});

test('zero growth, small samples and cross-source data cannot manufacture a winner', () => {
  const a = fresh();
  a.sources.push({platform:'juejin', id:'other', metric:'likes'});
  for (const p of a.snapshots) if (p.articleId === 'j20') p.sourceId = 'other', delete p.rank;
  const result = week(a);
  assert.deepEqual(result.hotArticleIds, []);
  assert.ok(result.watch.some(x => x.reason === 'insufficient_cohort'));
  assert.equal(result.metricCohorts.length, 2);
});

test('a tie crossing top cutoff excludes the entire tie and a one-day burst remains watch-only', () => {
  const a = fresh();
  assert.equal(week(a).watch.find(x => x.articleId === 'j2').reason, 'single_burst_or_sparse');
  a.snapshots.filter(x => x.articleId === 'j3').at(-1).value = 53;
  const result = week(a);
  assert.deepEqual(result.hotArticleIds, []);
  assert.equal(result.watch.find(x => x.articleId === 'j1').rank, 3);
  assert.equal(result.watch.find(x => x.articleId === 'j1').reason, 'outside_top_band');
});

test('duplicated samples do not increase counts; conflicting snapshots are rejected', () => {
  const a = fresh();
  a.snapshots.push({...a.snapshots[0]});
  assert.deepEqual(week(a), week(fresh()));
  a.snapshots.push({...a.snapshots[0], value: 99});
  assert.throws(() => week(a), /Conflicting snapshots/);
});

test('counter resets and missing observations stay watch-only; board signals stay separate', () => {
  const a = fresh();
  a.snapshots.filter(x => x.articleId === 'j1')[1].value = 1;
  let result = week(a);
  assert.equal(result.watch.find(x => x.articleId === 'j1').reason, 'counter_decreased');
  assert.equal(result.boardSignals[0].bestRank, 2);
  a.snapshots = a.snapshots.filter(x => x.articleId !== 'j1' || x.rank != null);
  result = week(a);
  assert.equal(result.watch.find(x => x.articleId === 'j1').reason, 'insufficient_snapshots');
  assert.ok(!result.hotArticleIds.includes('j1'));
});

test('sparse rules refuse interpolated growth and late first snapshots', () => {
  const a = fresh();
  a.asOf = '2026-12-27T12:00:00+08:00';
  a.snapshots.push({articleId:'j1',sourceId:'demo',observedAt:a.asOf,value:80});
  a.snapshots = a.snapshots.filter(x => x.articleId !== 'j1' || !x.observedAt.includes('03:00') && !x.observedAt.includes('23:00'));
  assert.equal(week(a).watch.find(x => x.articleId === 'j1').reason, 'insufficient_coverage');
});

test('Beijing time determines calendar boundaries; rolling day spans 24 hours', () => {
  const a = fresh();
  a.asOf = '2027-01-01T00:01:00+08:00';
  const v = buildHotArticles(a).byPlatform.x;
  assert.equal(v.month.window.startAt, '2026-12-31T16:00:00.000Z');
  assert.equal(v.year.window.endAt, '2027-12-31T16:00:00.000Z');
  assert.equal(v.week.window.startAt, '2026-12-27T16:00:00.000Z');
  assert.equal(Date.parse(v.day.window.endAt) - Date.parse(v.day.window.startAt), 86_400_000);
});

test('historical replay does not look past the selected window; excludes future observations', () => {
  const a = fresh();
  a.asOf = '2026-12-29T10:00:00+08:00';
  a.anchors = { week:'2026-12-22T19:00:00+08:00' };
  a.snapshots.push({articleId:'j1',sourceId:'demo',observedAt:'2026-12-28T01:00:00+08:00',value:1000,rank:1});
  a.snapshots.push({articleId:'j1',sourceId:'demo',observedAt:'2026-12-27T20:00:00+08:00',value:54});
  const r = week(a);
  assert.equal(r.window.state, 'closed');
  assert.equal(r.boardSignals[0].bestRank, 2);
  assert.equal(r.watch.find(x => x.articleId === 'j1').delta, 49);
  const b = fresh();
  b.snapshots.push({articleId:'j1',sourceId:'demo',observedAt:'2027-01-01T01:00:00+08:00',value:999});
  assert.deepEqual(week(b), week(fresh()));
});

test('old resurfacing posts and new posts are separate cohorts', () => {
  const a = fresh();
  a.articles[0].publishedAt = '2026-12-01T01:00:00+08:00';
  const result = week(a);
  assert.deepEqual(result.metricCohorts.map(c => c.edition).sort(), ['new','resurfaced']);
  assert.deepEqual(result.hotArticleIds, []);
});

test('monthly and annual hot entries use their own window, not weekly ranks', () => {
  const a = fresh();
  a.asOf = '2026-12-31T12:00:00+08:00';
  a.snapshots = [];
  for (const [i, article] of a.articles.entries()) {
    article.publishedAt = '2026-11-30T02:00:00+08:00';
    const points = [
      ['2026-12-01T05:00:00+08:00',0], ['2026-12-07T05:00:00+08:00',i === 0 ? 10 : 0],
      ['2026-12-14T05:00:00+08:00',i === 0 ? 20 : 0], [a.asOf, i === 0 ? 50 : 1]
    ];
    a.snapshots.push(...points.map(([observedAt,value])=>({articleId:article.id,sourceId:'demo',observedAt,value})));
  }
  const r = buildHotArticles(a).byPlatform.juejin;
  assert.deepEqual(r.month.hotArticleIds, ['j1']);
  assert.deepEqual(r.week.hotArticleIds, []);
  assert.deepEqual(r.year.hotArticleIds, ['j1']);
  assert.equal(r.year.metricCohorts[0].hot[0].delta, 50);
  assert.deepEqual(buildHotArticles(fresh()).byPlatform.juejin.year.hotArticleIds, []);
});

test('topic trend requires five comparable weeks and more than one author', () => {
  const out = fresh();
  const starts = ['2026-11-16','2026-11-23','2026-11-30','2026-12-07','2026-12-14'];
  out.discoveryWeeks = starts.map((d, w) => {
    const items = Array.from({length:20}, (_,i) => ({
      ...out.articles[0], id:'tr-'+w+'-'+i, publishedAt:d+'T10:00:00+08:00',
      topic:i < (w < 4 ? 2 : 10) ? 'AI' : '其他', authorId:'author-'+i
    }));
    out.articles.push(...items);
    return {scopeId:'tech',platform:'juejin',weekStart:d+'T00:00:00+08:00',complete:true,articleIds:items.map(a=>a.id)};
  });
  assert.equal(week(out).trends[0].topics.find(t => t.topic === 'AI').rising, true);
  out.discoveryWeeks[0].scopeId = 'changed-sources';
  assert.ok(week(out).trends.every(t => t.status === 'insufficient_comparable_weeks'));
});

const TREND_WEEKS = ['2026-11-16','2026-11-23','2026-11-30','2026-12-07','2026-12-14'];
const trendOf = (size, topicFor, authorFor = i => 'author-'+i) => {
  const input = {asOf:'2026-12-22T19:00:00+08:00',articles:[],sources:[],snapshots:[]};
  input.discoveryWeeks = TREND_WEEKS.map((d, w) => {
    const items = Array.from({length:size}, (_, i) => ({id:`t${w}-${i}`,platform:'juejin',title:'t',url:'https://example.invalid/'+w+'/'+i,
      topic:topicFor(w, i),format:'复盘',authorId:authorFor(i),publishedAt:d+'T10:00:00+08:00'}));
    input.articles.push(...items);
    return {scopeId:'s',platform:'juejin',weekStart:d+'T00:00:00+08:00',complete:true,articleIds:items.map(a => a.id)};
  });
  return week(input).trends[0].topics;
};

test('chance of a rise matches hand-computed exact probabilities', () => {
  assert.equal(chanceOfRise(2,20,0,80), Number((190/4950).toPrecision(3)));
  assert.equal(chanceOfRise(1,20,0,80), 0.2);
  assert.equal(chanceOfRise(0,20,8,80), 1);
  assert.equal(chanceOfRise(20,20,80,80), 1);
});

test('a small sample wobble is reported but not called rising; the same shift in a larger sample is', () => {
  const share = (before, after, size) => trendOf(size, (w, i) => i < (w < 4 ? before : after) * size ? 'AI' : '其他').find(t => t.topic === 'AI');
  const small = share(0.1, 0.25, 20), large = share(0.1, 0.25, 100);
  assert.ok(small.share > small.baselineShare && small.pValue > 0.02);
  assert.equal(small.rising, false);
  assert.equal(large.rising, true);
});

test('one prolific author cannot make a topic rise', () => {
  const ai = trendOf(100, (w, i) => i < (w < 4 ? 10 : 40) ? 'AI' : '其他', i => i < 40 ? 'same' : 'author-'+i).find(t => t.topic === 'AI');
  assert.ok(ai.pValue <= 0.02);
  assert.equal(ai.rising, false);
});

test('unchanged topics are rarely called rising, including many rare ones', () => {
  let seed = 7;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (const weights of [[25,20,18,12,10,6,5,4], [30,20,15,...Array(35).fill(1)]]) {
    let rising = 0, seen = 0;
    for (let run = 0; run < 120; run++) {
      const topics = trendOf(50, () => { let x = random()*100; return 'T'+weights.findIndex(w => (x -= w) < 0); });
      seen += topics.length;
      rising += topics.filter(t => t.rising).length;
    }
    assert.ok(rising / seen <= 0.02, `${rising}/${seen}`);
  }
});

test('public CLI accepts stdin and rejects invalid data', () => {
  const cli = fileURLToPath(new URL('../scripts/build-hot-articles.mjs', import.meta.url));
  const run = input => spawnSync(process.execPath, [cli, '-'], {input:JSON.stringify(input),encoding:'utf8'});
  const ok = run(fresh());
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), buildHotArticles(fresh()));
  const bad = run({});
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /asOf/);
});

test('absolute floor keeps a relative leader with trivial growth off the daily board', () => {
  const a = fresh();
  for (const p of a.snapshots) p.value = p.articleId === 'j1' && p.observedAt === a.asOf ? 6 : 5;
  const r = buildHotArticles(a).byPlatform.juejin.day;
  assert.deepEqual(r.hotArticleIds, []);
  const result = r.watch.find(x => x.articleId === 'j1');
  assert.equal(result.rank, 1);
  assert.equal(result.delta, 1);
  assert.equal(result.minimumDelta, 3);
  assert.equal(result.checks.relativeRank, 'pass');
  assert.equal(result.checks.minimumDelta, 'fail');
  assert.equal(result.reason, 'below_minimum_delta');
});

const HOUR = 3_600_000, NOW = Date.parse('2026-12-22T19:00:00+08:00');
const sampled = (offsets, { publishedAt = '2026-12-01T09:00:00+08:00', count = 60, jitter = () => 0 } = {}) => {
  const articles = Array.from({length:count}, (_, i) => ({id:'d'+String(i).padStart(2,'0'),platform:'juejin',title:'t'+i,
    url:'https://example.invalid/'+i,topic:'AI',format:'复盘',publishedAt}));
  const snapshots = articles.flatMap((a, i) => offsets.map((hours, run) => {
    const at = NOW - hours*HOUR - jitter(i, run);
    return {articleId:a.id,sourceId:'s',observedAt:new Date(at).toISOString(),value:Math.round(10_000 + (i+1)*20*(at-NOW+72*HOUR)/HOUR)};
  }));
  return {asOf:new Date(NOW).toISOString(),articles,snapshots,sources:[{platform:'juejin',id:'s',metric:'views',minDelta:{day:1}}]};
};
const daily = input => buildHotArticles(input).byPlatform.juejin.day;

test('a daily board works at the cadence of the collection run, despite crawl time and jitter', () => {
  const jitter = (i, run) => ((i*7 + run*13) % 20) * 60_000;
  for (const every of [24,12,6,4]) {
    const offsets = Array.from({length:Math.floor(48/every)+1}, (_, i) => i*every).reverse();
    const view = daily(sampled(offsets, {jitter}));
    assert.deepEqual(view.metricCohorts.map(c => c.sampleSize), [60], every+'h');
    assert.deepEqual(view.hotArticleIds, ['d54','d55','d56','d57','d58','d59'], every+'h');
  }
});

test('the daily baseline is the nearest real snapshot, at most six hours outside the window', () => {
  const coverage = offsets => daily(sampled(offsets)).metricCohorts[0]?.hot[0].coverage;
  assert.equal(coverage([26,0]).hours, 26);
  assert.equal(coverage([30,0]).hours, 30);
  assert.equal(coverage([26,23,0]).hours, 23);
  assert.equal(coverage([25,20,0]).hours, 25);
  assert.equal(coverage([40,25,0]).snapshots, 2);
  assert.equal(daily(sampled([30.1,0])).watch[0].reason, 'insufficient_snapshots');
  assert.equal(daily(sampled([24.5,7])).watch[0].reason, 'insufficient_coverage');
});

test('looking back applies to the daily board only', () => {
  const a = sampled([24*2+2, 24, 0]);
  a.asOf = '2026-12-22T19:00:00+08:00';
  a.sources[0].minDelta.week = 1;
  const monday = Date.parse('2026-12-21T00:00:00+08:00');
  const w = week(a);
  for (const item of [...w.watch, ...w.metricCohorts.flatMap(c => c.hot)])
    if (item.coverage) assert.ok(Date.parse(item.coverage.from) >= monday);
});

test('unconfigured floor does not promote; equal to the configured floor passes', () => {
  const a = fresh();
  delete a.sources[0].minDelta.week;
  let r = week(a);
  assert.equal(r.watch.find(x => x.articleId === 'j1').reason, 'minimum_delta_unconfigured');
  assert.deepEqual(r.hotArticleIds, []);
  a.sources[0].minDelta.week = 48;
  r = week(a);
  assert.deepEqual(r.hotArticleIds, ['j1']);
  assert.equal(r.metricCohorts[0].hot[0].reason, 'qualified');
  assert.match(r.metricCohorts[0].hot[0].reasonText, /本周入榜.*净增 48.*门槛 48/);
  assert.equal(r.watch.find(x => x.articleId === 'j2').checks.persistence, 'fail');
});

test('daily evidence may pass without weekly persistence; ordinal explanations do not mix feeds', () => {
  const out = buildHotArticles(fresh());
  const v = out.byPlatform.juejin;
  assert.equal(out.schemaVersion, '1.3.0');
  assert.equal(out.sources.juejin.demo.minDelta.day, 3);
  assert.ok(v.day.hotArticleIds.includes('j2'));
  assert.ok(!v.week.hotArticleIds.includes('j2'));
  assert.equal(v.week.watch.find(x => x.articleId === 'j2').reason, 'single_burst_or_sparse');
  assert.equal(v.week.boardSignals[0].reason, 'platform_board_signal');
});

test('minimums are positive whole counts keyed by supported period, only for count sources', () => {
  for (const invalid of [null, [], { day:0 }, { day:1.2 }, { day:'1' }, { monthly:1 }]) {
    const a = fresh();
    a.sources[0].minDelta = invalid;
    assert.throws(() => week(a), /minDelta/);
  }
  const a = fresh();
  a.sources.push({platform:'juejin',id:'rank-only',board:'board',minDelta:{week:9}});
  assert.throws(() => week(a), /minDelta/);
});

test('strict timestamps reject impossible dates and offsets without shifting Beijing periods',()=>{
  for (const asOf of ['2026-02-30T10:00:00+08:00','2100-02-29T10:00:00+08:00',
    '2026-12-31T24:00:00+08:00','2026-12-31T16:00:00+24:00','2026-12-31T16:00:00']) {
    assert.throws(()=>buildHotArticles({...fresh(),asOf}), /ISO date-time/);
  }
  assert.doesNotThrow(()=>buildHotArticles({...fresh(),asOf:'2028-02-29T10:00:00+08:00'}));
  const before=buildHotArticles({...fresh(),asOf:'2026-12-31T15:59:59.999Z'}).byPlatform.juejin.year;
  const after=buildHotArticles({...fresh(),asOf:'2026-12-31T16:00:00.000Z'}).byPlatform.juejin.year;
  assert.equal(before.window.startAt,'2025-12-31T16:00:00.000Z');
  assert.equal(after.window.startAt,'2026-12-31T16:00:00.000Z');
});
