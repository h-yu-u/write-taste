import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initProfile } from './init-profile.mjs';
import { createStudio } from './server.mjs';
import { loadStudio, makeStudio } from './profile.mjs';

const now=Date.parse('2026-12-22T19:40:00+08:00');
const demo=()=>loadStudio(new URL('./demo/',import.meta.url).pathname,now);
const post=(id='p',x={})=>({publication_id:id,work_id:'w',title:'样例',status:'published',platform:'juejin',
  url:'https://example.invalid/article?id='+id,...x});
const when='2026-12-22T18:00:00+08:00';
const evidence=(id='p',x={})=>({publication_id:id,source_url:post(id).url,captured_at:when,text:'先打开日志，看到两次响应。没有验证线上环境。',...x});
const metric=(x={})=>({publication_id:'p',checked_at:when,access:'public',source:'one',metrics:{likes:0},...x});

test('demo produces independent works, article states and evidence-backed comparisons',async()=>{
  const r=await demo();
  assert.equal(r.evidenceWorks,2);
  assert.equal(r.evidenceArticles,4);
  assert.equal(r.counts.published,5);
  assert.equal(r.counts.deleted,1);
  assert.equal(r.traits.find(t=>t.id==='scene').status,'aligned');
  assert.equal(r.traits.find(t=>t.id==='evidence').status,'mixed');
  assert.equal(r.publications.find(p=>p.publication_id==='demo-wp03').current,false);
  assert.equal(r.publications.find(p=>p.publication_id==='demo-wp03').lastValid.metrics.views,210);
  assert.equal(r.publications.find(p=>p.publication_id==='demo-wp05').review.status,'provisional');
  assert.deepEqual(r.warnings,[]);
  assert.deepEqual(r.decisions.map(d=>d.outcome),['rewritten','deleted','kept']);
  assert.equal(r.decisions[2].title,r.publications.find(p=>p.publication_id==='demo-wp01').title);
});

test('bad or orphaned editing choices warn without breaking the profile',()=>{
  const choice=(x={})=>({decided_at:when,before:'原句',suggested:null,final:'定稿',reason:null,...x});
  const r=makeStudio({input:{publications:[post()]},now,decisions:[choice({publication_id:'p'}),
    choice({before:'另一句',publication_id:'missing'}),choice({before:'未来',decided_at:'2026-12-23T00:00:00+08:00'}),{before:'缺字段'}]});
  assert.deepEqual(r.decisions.map(d=>[d.title,d.platform]),[['样例','juejin'],[null,null]]);
  assert.equal(r.decisionCount,2);
  assert.equal(r.warnings.length,2);
});

test('a link, title and likes alone do not establish a writing style',()=>{
  const r=makeStudio({input:{publications:[post()]},metrics:[metric({metrics:{likes:10000}})],now});
  assert.equal(r.evidenceWorks,0);
  assert(r.traits.every(x=>x.status==='unknown'));
});

test('verified article URL preserves query identity and identical syndicated work counts once',()=>{
  const input={publications:[post(),post('q',{platform:'x'}),post('r',{work_id:'other'})]};
  const r=makeStudio({input,evidence:[evidence(),evidence('q'),evidence('r',{source_url:post('p').url})],now});
  assert.equal(r.evidenceWorks,1);
  assert.equal(r.evidenceArticles,2);
  assert.equal(r.traits.find(t=>t.id==='evidence').works,1);
  assert(r.warnings.some(x=>x.includes('未匹配')));
});

test('a fabricated or outdated quote is never treated as a verified comparison',()=>{
  const input={publications:[post()]};
  const review={publication_id:'p',dimension:'evidence',result:'supports',checked_at:when,quote:'编出来的引文。',
    soul_quote:'把证据放在结论旁边。',note:'示例。'};
  const r=makeStudio({soul:'把证据放在结论旁边。',input,evidence:[evidence()],style:[review],now});
  assert.equal(r.traits.find(t=>t.id==='evidence').confirmedWorks,0);
  assert(r.warnings.some(x=>x.includes('不再匹配当前原文')));
});

test('zero count is real, failed checks show older value, and unlike sources do not create deltas',()=>{
  let result=makeStudio({input:{publications:[post()]},now,metrics:[
    metric({checked_at:'2026-12-22T17:00:00+08:00',metrics:{likes:5}}),metric({source:'other'}),
    metric({checked_at:'2026-12-22T19:00:00+08:00',access:'check_failed',metrics:null})
  ]}).publications[0];
  assert.equal(result.lastValid.metrics.likes,0);
  assert.equal(result.current,false);
  assert.equal(result.observation.access,'check_failed');
  assert.deepEqual(result.deltas,{});
  result=makeStudio({input:{publications:[post()]},now,metrics:[metric(),metric({metrics:{likes:99}})]}).publications[0];
  assert.equal(result.lastValid,null);
});

test('server exposes a read-only loopback API without serving private files',async()=>{
  const app=createStudio();
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const url='http://127.0.0.1:'+app.address().port;
  try{
    const response=await fetch(url+'/api/profile');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal((await response.json()).demo,true);
    assert.equal((await fetch(url+'/soul.md')).status,404);
    assert.equal((await fetch(url+'/api/profile',{method:'POST'})).status,405);
    assert.equal((await fetch(url+'/api/profile',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
    const home=await fetch(url+'/');
    assert.match(await home.text(),/作者工作台/);
    assert.match(home.headers.get('content-security-policy'),/connect-src 'self'/);
  }finally{app.closeAllConnections();await new Promise(ok=>app.close(ok));}
});

test('confirmed deletion is not inferred from an inaccessible check and retains history only',()=>{
  const data={publications:[post('p',{status:'deleted',deleted_at:'2026-12-22T18:10:00+08:00'}),post('q')]};
  const r=makeStudio({input:data,metrics:[metric(),metric({publication_id:'q',access:'not_found',metrics:null})],now});
  const removed=r.publications.find(x=>x.publication_id==='p'), inaccessible=r.publications.find(x=>x.publication_id==='q');
  assert.equal(removed.status,'deleted');
  assert.equal(removed.current,false);
  assert.equal(removed.lastValid.metrics.likes,0);
  assert.equal(inaccessible.status,'published');
  assert.equal(inaccessible.observation.access,'not_found');
});

test('initializer creates a clean profile and never overwrites existing data', async (t)=>{
  const scratch=await mkdtemp(join(tmpdir(),'writetaste-studio-'));
  t.after(()=>rm(scratch,{recursive:true,force:true}));
  const path=join(scratch,'author profile');
  assert.deepEqual(await initProfile(path),{created:['soul.md','publications.json'],preserved:[]});
  const clean=await loadStudio(path,now);
  assert.equal(clean.demo,false);
  assert.equal(clean.evidenceWorks,0);
  assert.deepEqual(clean.publications,[]);
  const soul='我的风格';
  await writeFile(join(path,'soul.md'),soul);
  assert.deepEqual(await initProfile(path),{created:[],preserved:['soul.md','publications.json']});
  assert.equal(await readFile(join(path,'soul.md'),'utf8'),soul);
});

test('a passing score must belong to the registered article, platform and exact text', async()=>{
  const {prepare,score}=await import('../scripts/score-article.mjs');
  const draft=post('p',{status:'draft',url:null,score_article_id:'external-id'});
  const text=evidence().text;
  const judge=(id,platform,articleText)=>{
    const job={article:{id,platform,text:articleText,format:'复盘',audience:'开发者'},
      platformRules:[{id:'demo-limit',description:'测试用硬上限',sourceStatus:'official',
        sourceUrl:'https://example.com/rules',checkedAt:'2026-12-22',measurement:'unicode_code_points',limit:1000}],
      gateFindings:{fact_integrity:{state:'pass',reason:'fixture'},rights:{state:'pass',reason:'fixture'}}};
    job.judgments=Object.fromEntries(prepare(job).criteria.map(x=>[x.id,{verdict:'missing',reason:'fixture'}]));
    return score(job);
  };
  const result=(report,e=[evidence()],publication=draft)=>makeStudio({input:{publications:[publication]},now,
    evidence:e,reviews:[{publication_id:'p',checked_at:when,report}]}).publications[0].review;
  const matching=judge('external-id','juejin',text);
  assert.equal(matching.publication,'passes_checked_rules');
  assert.equal(result(matching).versionState,'current');
  assert.equal(result(matching).stale,false);
  assert.equal(result(judge('another','juejin',text)),null);
  assert.equal(result(judge('external-id','x',text)),null);
  const {articleTextSha256,...legacy}=matching;
  assert.equal(result(legacy).versionState,'unverified');
  assert.equal(result(matching,[]).stale,true);
  assert.equal(result(matching,[evidence('p',{text:text+' '})]).versionState,'outdated');
  assert.equal(result(matching,[evidence(),evidence('p',{text:'第二份原文'})]).versionState,'unverified');
  assert.equal(result(judge('p','juejin',text),[evidence()],post('p',{status:'draft',url:null})).stale,false);
});

test('a metric conflict stays unknown despite extra duplicates; a newer valid point recovers',()=>{
  const read=metrics=>makeStudio({input:{publications:[post()]},now,metrics}).publications[0];
  const previous=metric({checked_at:'2026-12-22T17:00:00+08:00',metrics:{likes:10}});
  const first=metric({metrics:{likes:20}}), conflicting=metric({checked_at:'2026-12-22T10:00:00Z',metrics:{likes:30}});
  for (const batch of [[first,conflicting,first],[conflicting,first,conflicting]]) {
    const p=read([previous,...batch]);
    assert.equal(p.observation.access,'conflict');
    assert.equal(p.lastValid.metrics.likes,10);
    assert.equal(p.current,false);
    assert.deepEqual(p.deltas,{});
  }
  const next=metric({checked_at:'2026-12-22T19:00:00+08:00',metrics:{likes:37}});
  const p=read([next,first,conflicting,previous]);
  assert.equal(p.current,true);
  assert.deepEqual(p.deltas,{likes:27});
});

test('invalid calendar days are neither publication dates nor observations',()=>{
  const invalid='2026-02-30T10:00:00+08:00';
  const r=makeStudio({input:{publications:[post('p',{published_at:invalid})]},now,
    metrics:[metric({checked_at:invalid})],evidence:[evidence('p',{captured_at:invalid})]});
  const p=r.publications[0];
  assert.equal(p.published_at,null);
  assert.equal(p.observation,null);
  assert.equal(p.hasEvidence,false);
});
