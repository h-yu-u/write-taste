import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { nativeIdFromUrl, normalizePublicUrl } from '../scripts/hot-articles/identity.mjs';
import { normalizeObservationBatch, planArticleFetches } from '../scripts/prepare-hot-observations.mjs';
import { buildHotArticles } from '../scripts/build-hot-articles.mjs';

const candidate = (extra = {}) => ({platform:'juejin', url:'https://example.invalid/post/42', sourceId:'search', ...extra});
const article = (id, extra = {}) => ({ id, platform:'juejin', url:'https://example.invalid/post/42',
  topic:'tools', format:'tutorial', title:'A tutorial', publishedAt:'2026-12-21T09:00:00+08:00', ...extra });
const asOf = '2026-12-22T19:00:00+08:00';
const snapshot = (articleId, extra = {}) => ({articleId, sourceId:'search', observedAt:asOf, value:3, ...extra});
const data = (articles, snapshots = []) => ({asOf, dataKind:'synthetic',
  sources:[{id:'search',platform:'juejin',metric:'favorites',board:'demo'},{id:'search',platform:'x',metric:'likes',board:'demo'}],
  articles, snapshots });

test('safe URL normalization preserves meaningful query, escaping and SPA fragment', () => {
  assert.equal(normalizePublicUrl('https://Example.invalid/a?utm_source=x&code=a%20b&code=c&UTM_medium=y#p'),
    'https://example.invalid/a?code=a%20b&code=c#p');
  assert.throws(() => normalizePublicUrl('https://person:pass@example.invalid/a'), /without credentials/);
  assert.throws(() => normalizePublicUrl('file:///a'), /HTTP/);
});

test('one detail fetch per publication preserves both discovery and observation sources', () => {
  const a = candidate({nativeId:'42'}), b = candidate({url:a.url+'?utm_source=feed',sourceId:'board'});
  const [job] = planArticleFetches({candidates:[a,b]});
  assert.deepEqual(planArticleFetches({candidates:[b,a]}), [job]);
  assert.equal(job.id, 'juejin:native:42');
  assert.equal(job.fetchDetails, true);
  assert.deepEqual(job.discoverySourceIds, ['board','search']);
  assert.deepEqual(job.observeSourceIds, ['board','search']);
});

const NOTE = '65f0c1a2000000001203abcd', LONG = 'https://mp.weixin.qq.com/s?__biz=MzA==&mid=7&idx=1&sn=ab';
test('real share links of one publication merge without a supplied native ID', () => {
  const same = [
    ['juejin','https://juejin.cn/post/42','https://juejin.cn/post/42/','https://juejin.cn/post/42?searchId=9','https://juejin.cn/post/42#heading-3'],
    ['zhihu','https://zhuanlan.zhihu.com/p/42','http://zhuanlan.zhihu.com/p/42?share_code=9'],
    ['zhihu','https://www.zhihu.com/question/9/answer/42','https://www.zhihu.com/answer/42','https://www.zhihu.com/question/9/answer/42?utm_psn=1&share_code=9'],
    ['x','https://x.com/someone/status/42','https://twitter.com/someone/status/42','https://x.com/someone/status/42?s=20&t=9',
      'https://x.com/i/web/status/42','https://x.com/someone/status/42/photo/1'],
    ['wechat-official',LONG,LONG+'&chksm=c&scene=21#wechat_redirect','https://mp.weixin.qq.com/s?idx=1&mid=7&sn=ab&__biz=MzA%3D%3D'],
    ['xiaohongshu',`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=1`,`https://www.xiaohongshu.com/explore/${NOTE}?xsec_token=2`,
      `https://www.xiaohongshu.com/discovery/item/${NOTE}`]
  ];
  for (const [platform, ...urls] of same) {
    const jobs = planArticleFetches({candidates:urls.map(url => ({platform,url,sourceId:'search'}))});
    assert.equal(jobs.length, 1, platform + ': ' + jobs.map(j => j.id).join(' | '));
    assert.equal(jobs[0].id, platform + ':native:' + encodeURIComponent(jobs[0].nativeId));
  }
});

test('a WeChat short link merges once the article page supplies its long link', () => {
  const short = {platform:'wechat-official',url:'https://mp.weixin.qq.com/s/AbC_1',sourceId:'share'};
  const long = {...short,url:LONG};
  assert.equal(planArticleFetches({candidates:[short,long]}).length, 2);
  assert.equal(planArticleFetches({candidates:[{...short,urlAliases:[LONG]},long]}).length, 1);
  assert.equal(planArticleFetches({candidates:[{...short,nativeId:'MzA==:7:1'},long]}).length, 1);
});

test('Zhihu IDs keep their type; an untyped declared ID adopts the type in its link', () => {
  const zhihu = (path, nativeId) => ({platform:'zhihu',url:'https://www.zhihu.com'+path,sourceId:'search',...(nativeId && {nativeId})});
  const jobs = planArticleFetches({candidates:[zhihu('/question/42','42'),zhihu('/question/9/answer/42','42')]});
  assert.deepEqual(jobs.map(j => j.nativeId), ['answer:42','question:42']);
});

test('links that contradict the declared ID or an alias fail closed', () => {
  const post = candidate({url:'https://juejin.cn/post/42'});
  assert.throws(() => planArticleFetches({candidates:[{...post,nativeId:'43'}]}), /Conflicting native IDs.*42, 43/);
  assert.throws(() => planArticleFetches({candidates:[{...post,urlAliases:['https://juejin.cn/post/43']}]}), /Conflicting native IDs/);
});

test('unknown hosts, other platforms and non-article pages never yield an ID', () => {
  for (const [platform, url] of [['juejin','https://juejin.cn.example.invalid/post/42'],['juejin','https://juejin.cn/user/42/posts'],
    ['x','https://juejin.cn/post/42'],['x','https://x.com/search?q=42'],['zhihu','https://www.zhihu.com/'],
    ['zhihu','https://www.zhihu.com/question/42/log'],['wechat-official','https://mp.weixin.qq.com/s?__biz=MzA==&mid=7'],
    ['xiaohongshu','https://www.xiaohongshu.com/user/profile/'+NOTE]]) assert.equal(nativeIdFromUrl(platform, url), null, url);
});

test('observations saved under a link variant move to the shared publication', () => {
  const n = normalizeObservationBatch(data([article('a',{url:'https://juejin.cn/post/42?searchId=1'}),article('b',{url:'https://juejin.cn/post/42/'})],
    [snapshot('a',{observedAt:'2026-12-22T07:00:00+08:00'}),snapshot('b',{value:8})]));
  assert.deepEqual(n.articles.map(a => a.id), ['juejin:native:42']);
  assert.deepEqual(n.snapshots.map(p => p.articleId), ['juejin:native:42','juejin:native:42']);
  assert.deepEqual(normalizeObservationBatch(n), n);
});

test('existing articles can skip detail refetch without skipping metric refresh', () => {
  const prior = [article('old',{nativeId:'42'})];
  const [job] = planArticleFetches({knownPublications:prior,candidates:[candidate(),candidate({sourceId:'board',observe:false})]});
  assert.equal(job.cached,true);
  assert.equal(job.fetchDetails,false);
  assert.deepEqual(job.observeSourceIds,['search']);
  assert.equal(planArticleFetches({knownPublications:prior,candidates:[candidate({refreshDetails:true})]})[0].fetchDetails,true);
});

test('distinct native IDs on a claimed URL fail closed; titles or other platforms do not imply identity', () => {
  assert.throws(() => planArticleFetches({candidates:[candidate({nativeId:'1'}),candidate({nativeId:'2'})]}), /Conflicting native IDs/);
  const jobs = planArticleFetches({candidates:[candidate({nativeId:'42'}),candidate({platform:'x',nativeId:'42'}),
    candidate({url:'https://example.invalid/post/43',title:'A tutorial'})]});
  assert.equal(jobs.length,3);
});

test('native ID promotion remaps old snapshots and discovery week members', () => {
  const old = article('old',{url:'https://example.invalid/share'});
  const resolved = article('new',{nativeId:'42',canonicalUrl:'https://example.invalid/post/42',
    urlAliases:['https://example.invalid/share'],discoveredVia:['search','board']});
  const a = {...data([old,resolved],[snapshot('old',{observedAt:'2026-12-22T07:00:00+08:00'}),snapshot('new',{value:8})]),
    discoveryWeeks:[{articleIds:['old','new']}]};
  const n = normalizeObservationBatch(a);
  assert.equal(n.articles.length,1);
  assert.deepEqual(n.articles[0].discoveredVia,['board','search']);
  assert.deepEqual(n.snapshots.map(p=>p.articleId),['juejin:native:42','juejin:native:42']);
  assert.deepEqual(n.discoveryWeeks[0].articleIds,['juejin:native:42']);
  assert.deepEqual(normalizeObservationBatch(n),n);
});

test('same platform reshares with distinct IDs and URLs stay separate', () => {
  const a = normalizeObservationBatch(data([article('original',{nativeId:'42'}),article('copy',{
    nativeId:'43',url:'https://example.invalid/post/43'})]));
  assert.equal(a.articles.length,2);
});

test('same time instant canonicalizes duplicates; distinct metrics sources never collapse', () => {
  const a = [article('a'),article('b')];
  const r = normalizeObservationBatch(data(a, [snapshot('a'),snapshot('b',{observedAt:'2026-12-22T11:00:00Z'}),
    snapshot('b',{sourceId:'board',value:null,rank:3}),snapshot('b',{value:null,rank:7})]));
  assert.equal(r.snapshots.length,2);
  assert.deepEqual(r.snapshots.find(p=>p.sourceId==='search'),{articleId:r.articles[0].id,
    sourceId:'search',observedAt:'2026-12-22T11:00:00.000Z',value:3,rank:7});
  assert.throws(() => normalizeObservationBatch(data(a,[snapshot('a'),snapshot('b',{value:4})])),/Conflicting snapshots/);
});

test('cross-platform work links are visible but never merge IDs, rank or cohorts', () => {
  const original = article('a',{nativeId:'42',work:{id:'work-1',relation:'original',evidenceUrl:'https://example.invalid/post/42'}});
  const reprint = article('b',{platform:'x',nativeId:'42',work:{id:'work-1',relation:'reprint',evidenceUrl:'https://example.invalid/post/42'}});
  const r = buildHotArticles(normalizeObservationBatch(data([original,reprint],[snapshot('a',{rank:7}),snapshot('b',{rank:1,value:55})])));
  assert.equal(r.works['work-1'].length,2);
  assert.equal(r.byPlatform.juejin.day.boardSignals[0].bestRank,7);
  assert.equal(r.byPlatform.x.day.boardSignals[0].bestRank,1);
  assert.equal(Object.keys(r.articles).length,2);
  assert.throws(() => normalizeObservationBatch(data([original,{...original,id:'b',work:{...original.work,id:'work-2'}}])),
    /Conflicting work links/);
  assert.equal(Object.keys(buildHotArticles(data([article('x')])).works).length,0);
});

test('legacy fixture works through normalize CLI piped into ranking CLI', () => {
  const call = (script, args, input) => spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/'+script,import.meta.url)),...args],
    { input, encoding:'utf8' });
  const fixture = readFileSync(new URL('../docs/examples/hot-articles-input.json',import.meta.url),'utf8');
  const normal = call('prepare-hot-observations.mjs',['normalize','-'],fixture);
  assert.equal(normal.status,0,normal.stderr);
  const ranked = call('build-hot-articles.mjs',['-'],normal.stdout);
  assert.equal(ranked.status,0,ranked.stderr);
  const result = JSON.parse(ranked.stdout);
  assert.equal(result.byPlatform.juejin.week.hotArticleIds.length,1);
  assert.equal(result.articles[result.byPlatform.juejin.week.hotArticleIds[0]].title,'虚构技术复盘 1');
  const plan = call('prepare-hot-observations.mjs',['plan','-'],JSON.stringify({ candidates:[candidate(),candidate()] }));
  assert.equal(plan.status,0,plan.stderr);
  assert.equal(JSON.parse(plan.stdout).length,1);
});
