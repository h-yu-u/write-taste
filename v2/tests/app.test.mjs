import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile,mkdtemp,realpath,rm,symlink,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server/http.mjs';
import { makeSources,clean,parseFile,inspectSources } from '../server/sources.mjs';
import { validateAnalysis,validateAnswer,batchesFor } from '../server/reflection.mjs';
import { mirror,taste,journey,attention } from '../server/views.mjs';
import { seed,claudeUser } from './fixtures.mjs';

test('统计闭环：120 个合成会话；重复归零；追加不增加会话数；撤销只清理来源',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-tests-'))), home=join(base,'home'), dir=join(base,'db');
  await seed(home);
  const svc=createApp({sources:makeSources(home),dir,dist:'dist'}), origin='http://127.0.0.1:40123';
  svc.bind(origin);
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  const req=(path,opts={})=>svc.app.request(origin+path,{...opts,headers:{Host:'127.0.0.1:40123',...opts.headers}});
  assert.equal((await req('/api/v1/now')).status,401);
  assert.equal((await req('/health',{headers:{Host:'outside.test'}})).status,403);
  const voucher=svc.issue();
  const opts={Origin:origin,'X-Writetaste-Client':'1','Content-Type':'application/json'};
  const authed=await req('/api/v1/session',{method:'POST',headers:opts,body:JSON.stringify({ticket:voucher})});
  assert.equal(authed.status,200);
  assert.equal((await req('/api/v1/session',{method:'POST',headers:opts,body:JSON.stringify({ticket:voucher})})).status,401);
  const cookie=authed.headers.get('set-cookie').split(';')[0];
  const get=async path=>{const r=await req('/api/v1/'+path,{headers:{Cookie:cookie}});assert.equal(r.status,200);return r.json();};
  const post=(path,body,headers={})=>req('/api/v1/'+path,{method:'POST',headers:{...opts,Cookie:cookie,...headers},body:JSON.stringify(body)});
  assert.equal((await post('notes',{body:'not saved'},{Origin:'https://outside.test'})).status,403);
  assert.equal((await post('chat',{question:'你好',consent:true})).status,422);
  assert.equal((await post('analysis',{})).status,422);
  assert.deepEqual((await get('capabilities')).sources.map(s=>s.count),[72,48]);
  const imports=async (ids,revision,key,extra={})=>{
    const r=await post('imports',{sourceIds:ids,runnerId:null,revision,key,confirmRemove:true,...extra});
    assert.equal(r.status,202);return (await r.json()).jobId;
  };
  const repeat=async id=>{
    let result;for(let i=0;i<1200;i++){result=await get('jobs/'+id);if(['done','partial','failed','cancelled'].includes(result.status))return result;await new Promise(r=>setTimeout(r,15));}
    throw Error('job timeout');
  };
  const id=await imports(['claude','codex'],0,'test-import-001');
  assert.equal((await repeat(id)).result.added,120);
  assert.equal(await imports(['claude','codex'],0,'test-import-001'),id);
  const stream=await req('/api/v1/jobs/'+id+'/events',{headers:{Cookie:cookie}});
  assert.match(await stream.text(),/"status":"done"/);
  assert.deepEqual((await get('attention?days=30&tz=Asia%2FShanghai')).coverage,[0,120]);
  assert.equal(svc.st.row('SELECT count(*) n FROM events').n,120);
  assert.equal((await repeat(await imports(['claude','codex'],1,'test-import-002'))).result.added,0);
  const file=join(home,'.claude','projects','demo','0.jsonl');
  const extra={...claudeUser('claude-0','新的手记不是新会话。'),uuid:'another-event'};
  const serialized=JSON.stringify(extra);
  await appendFile(file,serialized.slice(0,-2));
  await repeat(await imports(['claude','codex'],2,'test-import-003'));
  assert.equal(svc.st.row('SELECT count(*) n FROM events').n,120);
  await appendFile(file,serialized.slice(-2)+'\n');
  await repeat(await imports(['claude','codex'],3,'test-import-004'));
  assert.equal(svc.st.row('SELECT count(*) n FROM events').n,121);
  assert.equal((await get('attention')).coverage[1],120);
  assert.equal((await post('notes',{body:'这是手写记录。'})).status,201);
  await repeat(await imports(['codex'],4,'test-import-005'));
  assert.equal((await get('attention')).coverage[1],48);
  assert.equal((await get('now')).note.body,'这是手写记录。');
  assert.match(await req('/api/v1/sessions').then(r=>r.text()),/locked/);
  assert.match(svc.st.row("SELECT COUNT(*) AS n FROM events WHERE body LIKE '%助手%' OR body LIKE '%测试注入%'").n.toString(),/^0$/);
});

test('来源扫描不跟随符号链接，不纳入助手与工具回执',async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'wt-sources-')));t.after(()=>rm(root,{recursive:true,force:true}));
  await seed(root,1,1);
  const sources=makeSources(root);
  const symlinked=join(sources[0].root,'some-project');await symlink(sources[1].root,symlinked);
  assert.deepEqual((await inspectSources(sources)).map(x=>x.count),[1,1]);
  const file=join(sources[0].root,'demo','0.jsonl');
  await appendFile(file,JSON.stringify({...claudeUser('claude-0','假的用户'),uuid:'tool',
    message:{role:'user',content:[{type:'tool_result',content:'工具'},{type:'text',text:'工具包装'}]}})+'\n');
  assert.equal((await parseFile(file,'claude')).events.length,1);
  assert.equal(clean('访问 https://example.com/a?token=x，用 sk-abcdefghijklm123'),'访问 [链接]，用 [凭证]');
});

test('分析只接受同批逐字证据，事件要求实际发生与日期',()=>{
  const events=[{id:'E1',at:Date.parse('2026-12-25'),body:'今天已经发布了这个版本，我更喜欢让用户自己选择。'}];
  const base={kind:'preference',label:'自主选择',scope:'产品设计',text:'你把选择留给用户。',stance:'for',refs:[{id:'E1',quote:'我更喜欢让用户自己选择'}]};
  assert.equal(validateAnalysis({items:[base]},events).length,1);
  assert.deepEqual(validateAnalysis({items:[{...base,refs:[{id:'E2',quote:base.refs[0].quote}]}]},events),[]);
  assert.equal(validateAnalysis({items:[{...base,kind:'event',at:'2026-12-25',refs:[{id:'E1',quote:'今天已经发布了这个版本'}]}]},events).length,1);
  assert.equal(validateAnalysis({items:[{...base,kind:'event',at:'2026-02-30'}]},events).length,0);
  assert.equal(validateAnswer({answer:'你就是这种人',items:[]},events),'已有记录不足，无法判断。');
  assert.ok(batchesFor(Array.from({length:20},(_,i)=>({event:String(i),at:0,body:'文'.repeat(3800)}))).every(b=>JSON.stringify(b).length<=8000));
});

test('注意力合计包含未分类；偏好阈值与镜子窗口不臆造',()=>{
  const now=Date.parse('2026-12-27T12:00:00Z'), makesession=i=>({source:'claude',session:String(i),at:now-(i<5?16:1)*86400000});
  const make=(i,topic)=>({...makesession(i),payload:JSON.stringify([{kind:'topic',label:topic},...(i===0||i===1?[{kind:'preference',label:'自主',scope:'设计',text:'让用户决定',stance:'for'}]:[])])});
  const q=text=>text.includes('analyses')?Array.from({length:8},(_,i)=>make(i,i<5?'生活':'研发')):Array.from({length:10},(_,i)=>makesession(i));
  const fake={q}, att=attention(fake,30,'UTC',[],now);
  assert.deepEqual(att.coverage,[8,10]);
  assert.equal(att.series.reduce((n,d)=>n+Object.values(d.counts).reduce((a,b)=>a+b,0),0),10);
  assert.deepEqual(taste(fake),[{label:'自主',scope:'设计',text:'让用户决定',weight:2}]);
  assert.deepEqual(mirror(fake,'UTC',now),[]);
  assert.deepEqual(journey(fake),[]);
});

test('显式授权后，分析任务经执行器合同落库；授权撤回清理答案及派生结果',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-runner-'))), home=join(base,'home');
  await seed(home,2,0);
  let calls=0;
  const runner={id:'claude',label:'测试执行器',version:'fixture-1',async run(input){
    calls++;
    const refs=[{id:input.events[0].id,quote:'让用户自己选择推理工具'}];
    return {items:[{kind:'preference',label:'自主选择',scope:'产品设计',text:'你把推理工具的选择留给用户。',stance:'for',refs},
       {kind:'topic',label:'产品设计',scope:'产品设计',text:'关于产品的决定',stance:'neutral',refs}],
    answer:'这些记录里，你希望让用户自行选择推理工具。'};
  }};
  const svc=createApp({sources:makeSources(home),dir:join(base,'db'),dist:'dist',runners:[runner]}),origin='http://127.0.0.1:48993';
  svc.bind(origin);
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  let cookie='';
  async function request(path,body){
    const headers={Host:'127.0.0.1:48993',Cookie:cookie,Origin:origin,'X-Writetaste-Client':'1','Content-Type':'application/json'};
    const r=await svc.app.request(origin+'/api/v1/'+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
    const session=r.headers.get('set-cookie');if(session)cookie=session.split(';')[0];
    return {status:r.status,body:await r.json()};
  }
  async function done(result){
    assert.equal(result.status,202);
    const id=result.body.jobId;
    for(let i=0;i<300;i++){const state=await request('jobs/'+id);if(state.body.status==='done')return state.body;await new Promise(r=>setTimeout(r,10));}
    throw Error('fixture was not completed');
  }
  await request('session',{ticket:svc.issue()});
  const config={sourceIds:['claude'],runnerId:'claude',revision:0,key:'runner-import-001'};
  assert.equal((await request('imports',config)).status,422);
  await done(await request('imports',{...config,consent:true}));
  assert.equal((await request('analysis',{})).status,422);
  assert.equal(calls,0);
  await done(await request('analysis',{consent:true}));assert.equal(calls,2);
  assert.equal((await request('taste')).body[0].weight,2);
  await done(await request('analysis',{consent:true}));assert.equal(calls,2);
  assert.equal((await request('chat',{question:'推理工具'})).status,422);
  const chat=await done(await request('chat',{question:'推理工具',consent:true}));
  assert.match(chat.result.answer,/自行选择/);
  await done(await request('imports',{sourceIds:[],runnerId:null,revision:1,key:'runner-import-002',allowEmpty:true,confirmRemove:true}));
  assert.equal((await request('jobs/'+chat.id)).body.result,null);
  assert.deepEqual((await request('taste')).body,[]);
});
