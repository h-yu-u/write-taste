import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile,mkdtemp,realpath,rm,symlink,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server/http.mjs';
import { makeSources,clean,parseFile,inspectSources } from '../server/sources.mjs';
import { validateAnalysis,batchesFor } from '../server/reflection.mjs';
import { smooth,layout } from '../web/river.js';
import { mirror,observations,taste,journey,attention } from '../server/views.mjs';
import { nearest,periodKey } from '../server/periods.mjs';
import { openStore } from '../server/store.mjs';
import { OPEN } from '../server/open.mjs';
import { topicOf,topicNames } from '../server/topics.mjs';
import { wishesIn } from '../server/wishes.mjs';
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
  assert.equal((await post('ask',{id:'没有这一次',consent:true})).status,409);
  assert.equal((await post('analysis',{})).status,422);
  assert.deepEqual((await get('capabilities')).sources.map(s=>s.count),[72,48]);
  const imports=async (ids,revision,key,extra={})=>{
    const r=await post('imports',{sourceIds:ids,revision,key,confirmRemove:true,...extra});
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
  // 72 段提到产品设计，能归类；另外 48 段看不出主题，不硬猜。
  const view=await get('attention?days=30&tz=Asia%2FShanghai');
  assert.deepEqual([view.mode,view.local,view.coverage,view.legend.map(i=>i.label)],['topic',true,[72,120],['设计','未分类']]);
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
  const rest=await get('attention');assert.deepEqual([rest.mode,rest.coverage],['source',[0,48]]);
  assert.equal(svc.st.row('SELECT body FROM notes').body,'这是手写记录。');assert.equal((await get('now')).past,null);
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
  const said=(body,at='2026-12-25')=>validateAnalysis({items:[{...base,kind:'event',at,refs:[{id:'E1',quote:body}]}]},[{id:'E1',at:Date.parse('2026-12-25'),body}]).length;
  assert.deepEqual([said('报告终于写完了'),said('报告终于写完了','2026-12-24'),said('打算明天把报告写完'),said('报告怎么写')],[1,0,0,0]);
  assert.ok(batchesFor(Array.from({length:20},(_,i)=>({event:String(i),at:0,body:'文'.repeat(3800)}))).every(b=>JSON.stringify(b).length<=8000));
});

test('注意力合计包含未分类',()=>{
  const now=Date.parse('2026-12-27T12:00:00Z'), makesession=i=>({source:'claude',session:String(i),at:now-(i<5?16:1)*86400000});
  const make=(i,topic)=>({...makesession(i),payload:JSON.stringify([{kind:'topic',label:topic},...(i===0||i===1?[{kind:'preference',label:'自主',scope:'设计',text:'让用户决定',stance:'for'}]:[])])});
  const q=text=>text.includes('analyses')?Array.from({length:8},(_,i)=>make(i,i<5?'生活':'研发')):Array.from({length:10},(_,i)=>makesession(i));
  const fake={q}, att=attention(fake,30,'UTC',[],now);
  assert.deepEqual(att.coverage,[8,10]);
  assert.equal(att.series.reduce((n,d)=>n+Object.values(d.counts).reduce((a,b)=>a+b,0),0),10);
});

test('没有分析时，足迹用会话和随手记按周、月、年合成；空的日子不补点',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-journey-'))),svc=createApp({sources:[],dir:join(base,'db'),dist:'dist'}),st=svc.st;
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  const now=Date.parse('2026-12-27T12:00:00Z'),view=(unit,key)=>journey(st,{unit,key,tz:'Asia/Shanghai',now});
  assert.deepEqual([view('month').label,view('month').items,view('month').prev],['最近一个月',[],null]);
  const session=(id,at,...bodies)=>{
    st.run('INSERT INTO files VALUES(?,?,?,?)',id,'claude','x',id);
    bodies.forEach((body,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+i,null,Date.parse(at)+i*1000,body,id+i));
  };
  session('a','2026-12-21T02:00:00Z','/clear','帮我想想周末去哪里走走');
  session('b','2026-12-21T03:00:00Z','继续');
  session('e','2026-12-21T04:00:00Z','给阳台的花写一张浇水表');
  // 上海时间已经是 12 月 1 日。
  session('c','2026-11-30T17:00:00Z','整理一下读书笔记的结构');
  session('d','2025-06-01T03:00:00Z','去年的一个问题怎么解决');
  for(const [id,at,body] of [['n1','2026-12-23T03:00:00Z','今天很自在。'],['n2','2026-12-23T04:00:00Z','风很大。']])st.run('INSERT INTO notes VALUES(?,?,?)',id,Date.parse(at),body);
  const week=view('week');
  assert.deepEqual([week.label,week.recent,week.prev,week.next],['最近一周',true,'2026-11-30',null]);
  assert.deepEqual(week.items.map(i=>[i.label,i.sessions,i.notes,i.opening,i.others]),[
    ['12 月 21 日 · 周一',3,[],'帮我想想周末去哪里走走',['给阳台的花写一张浇水表']],['12 月 23 日 · 周三',0,['风很大。','今天很自在。'],null,[]]]);
  const month=view('month');
  assert.deepEqual(month.items.map(i=>i.id),['2026-12-01','2026-12-21','2026-12-23']);
  assert.deepEqual([month.total,month.prev,month.before,month.after],[{active:3,sessions:4,notes:2},'2025-06','2025-06-01',null]);
  const year=view('year');
  assert.deepEqual(year.items.map(i=>[i.label,i.sessions,i.noteCount,i.busiest]),[['2026 年 12 月',4,2,{day:'12 月 21 日',sessions:3}]]);
  const last=view('year','2025');
  assert.deepEqual([last.label,last.recent,last.items.map(i=>i.label),last.next,last.after],['2025 年',false,['6 月'],'2026','2026-12']);
  assert.equal(view('year','bad').key,'2026');
  // 石头的位置：月视图一行一周、一列是同一个星期几；年视图一行四个月。
  assert.deepEqual([month.grid,month.items.map(i=>i.spot)],[[7,5],[[1,1],[0,4],[2,4]]]);
  assert.deepEqual([year.grid,year.items[0].spot,last.items[0].spot,view('week').items.map(i=>i.spot)],[[4,3],[3,2],[1,1],[[0,0],[2,0]]]);
  // 一月初打开，看到的是最近一个月，不是刚开始的一月；往前翻仍是完整的十二月。
  const january=key=>journey(st,{unit:'month',key,tz:'Asia/Shanghai',now:Date.parse('2027-01-02T12:00:00Z')});
  assert.deepEqual([january().label,january().items.map(i=>i.id),january().prev,january().before],['最近一个月',['2026-12-21','2026-12-23'],'2026-12','2026-12-01']);
  assert.deepEqual([january('2026-12').label,january('2026-12').items.length,january('2026-12').next],['2026 年 12 月',3,'2027-01']);
  // 31 日那天，1 日还在最近一个月里。
  assert.equal(journey(st,{unit:'month',tz:'Asia/Shanghai',now:Date.parse('2026-12-31T12:00:00Z')}).items[0].id,'2026-12-01');
  st.run('INSERT INTO analyses VALUES(?,?,?,?)','a','r','claude',JSON.stringify([{kind:'event',at:'2026-12-22',label:'去了西湖',text:'你说那天去了西湖。'}]));
  assert.deepEqual(view('week').items.map(i=>[i.id,i.events.length]),[['2026-12-21',0],['2026-12-22',1],['2026-12-23',0]]);
  // 换范围以后停在原来那天或之前最近的一天。
  assert.deepEqual([periodKey('month','2026-01'),periodKey('year','2026-01-31'),periodKey('week','2027-01-02')],['2026-01','2026','2026-12-28']);
  assert.deepEqual(['2026-12','2026-12-22','2026-12-01','2026-11-20'].map(id=>nearest(month.items,id)),[2,1,0,0]);
});

test('品味只收明确提过的要求；反面说法和贴进来的材料不算',()=>{
  const labels=text=>wishesIn(text).map(x=>x.label);
  for(const [text,label] of [['写得简单一点','简单'],['别太啰嗦','简单'],['太粗糙了','好看'],['足迹不要卡那么严格','灵活'],['说人话','自然'],['不够清楚','清楚'],['不确定的地方不要瞎编','真实']])assert.deepEqual(labels(text),[label],text);
  for(const text of ['不用太详细','我不喜欢简单的回答','不要简单地复制','帮我实现一个简单的登录页','主要功能是安全扫描','更新安全补丁','- 要求简洁','更简单。'.repeat(120)])assert.deepEqual(labels(text),[],text);
});

test('没有分析时，品味用原话说明依据；分析得到的偏好排在前面',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-taste-'))),svc=createApp({sources:[],dir:join(base,'db'),dist:'dist'}),st=svc.st;
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  const session=(id,at,...bodies)=>{
    st.run('INSERT INTO files VALUES(?,?,?,?)',id,'claude','x',id);
    bodies.forEach((body,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+i,null,Date.parse(at)+i*1000,body,id+i));
  };
  assert.deepEqual(taste(st),[]);
  session('a','2026-12-20T03:00:00Z','写得简单一点','再简单一点');
  session('b','2026-12-21T03:00:00Z','别太啰嗦。颜色有点粗糙');
  st.run('INSERT INTO notes VALUES(?,?,?)','n1',Date.parse('2026-12-22T03:00:00Z'),'「你想要什么更简单？」\n想把日子过得更简单');
  assert.deepEqual(taste(st),[
    {label:'简单',text:'',weight:3,quotes:[{text:'想把日子过得更简单',from:'随手记',day:'12 月 22 日'},{text:'别太啰嗦',from:'Claude Code',day:'12 月 21 日'},{text:'再简单一点',from:'Claude Code',day:'12 月 20 日'}]},
    {label:'好看',text:'',weight:1,quotes:[{text:'颜色有点粗糙',from:'Claude Code',day:'12 月 21 日'}]}]);
  const prefer=(id,stance)=>st.run('INSERT OR REPLACE INTO analyses VALUES(?,?,?,?)',id,'r','claude',JSON.stringify([{kind:'preference',label:'自主',scope:'设计',text:'让用户决定',stance}]));
  prefer('a','for');assert.deepEqual(taste(st).map(x=>[x.label,x.weight]),[['自主',1],['简单',3],['好看',1]]);
  prefer('b','against');assert.deepEqual(taste(st).map(x=>x.label),['简单','好看'],'支持和反对一样多时不显示');
});

test('没有分析时，镜子只说数得出来的事，并写明依据',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-mirror-'))),svc=createApp({sources:[],dir:join(base,'db'),dist:'dist'}),st=svc.st;
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  const now=Date.parse('2026-12-27T12:00:00Z'),see=()=>observations(st,'Asia/Shanghai',now);
  assert.deepEqual(see(),[]);
  const session=(id,at,...bodies)=>{
    st.run('INSERT INTO files VALUES(?,?,?,?)',id,'claude','x',id);
    bodies.forEach((body,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+i,null,Date.parse(at)+i*1000,body,id+i));
  };
  session('old','2026-10-01T03:00:00Z','怎样更快写完');
  assert.deepEqual(see(),[]);
  session('a','2026-12-22T03:00:00Z','帮我看看这段话');
  assert.deepEqual(see().map(x=>x.observation),['你和 AI 聊了 1 段']);
  // 上海时间 12 月 24 日凌晨 1 点和 12 月 25 日晚上 11 点半。
  session('b','2026-12-23T17:00:00Z','能不能更快一点','尽快给我结果','继续','继续','继续');
  session('c','2026-12-25T15:30:00Z','整理一下读书笔记');
  for(const day of [2,3,4,5,6,7,8])session('p'+day,'2026-12-0'+day+'T03:00:00Z','前一个两周的问题');
  st.run('INSERT INTO notes VALUES(?,?,?)','n1',Date.parse('2026-12-10T03:00:00Z'),'「今天，哪一刻让你觉得自在？」\n走路回家的时候。');
  const seen=see();
  assert.deepEqual(seen.map(x=>x.observation),[
    '你有 2 晚聊到了深夜','你 2 次提到「快一点」','12 月 10 日，你写下这句话','你有 20 天没和 AI 聊天','周末，你也聊了 2 段',
    '你和 AI 聊得比之前少了','最长的一段，你说了 5 次话','你和 AI 聊了 10 段']);
  assert.equal(seen[0].basis,'最近 30 天，晚上 11 点后还在聊。最晚一次是 12 月 24 日凌晨 1:00。');
  assert.equal(seen[2].basis,'随手记：「走路回家的时候。」');
  assert.equal(seen[5].basis,'最近 15 天 3 段会话，前 15 天 7 段。');
  assert(seen.every(x=>x.question&&/最近 (30|15) 天|随手记/.test(x.basis)),'标题不写时间范围，依据里要写');
  const topic=(id,label)=>st.run('INSERT INTO analyses VALUES(?,?,?,?)',id,'r','claude',JSON.stringify([{kind:'topic',label}]));
  for(const day of [4,5])topic('p'+day,'研发');
  for(const id of ['a','b','c'])topic(id,'生活');
  assert(!see().some(x=>x.key==='topic'),'每边不到 3 段时不说主题变化');
  topic('p6','研发');
  const [moved]=see().filter(x=>x.key==='topic');
  assert.match(moved.observation,/更常聊到「生活」/);assert.equal(moved.basis,'已归类的会话里，前 15 天 0 / 3 段，最近 15 天 3 / 3 段。');
});

test('镜子认得出从晚上十点聊到凌晨两点的日子，每天只给一条，一周内不重复',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-night-'))),svc=createApp({sources:[],dir:join(base,'db'),dist:'dist'}),st=svc.st;
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  const tz='Asia/Shanghai',now=Date.parse('2026-12-27T20:00:00+08:00'),open=(after=0)=>mirror(st,tz,now+after*86400000).observation;
  assert.deepEqual(mirror(st,tz,now),{});
  const session=(id,...times)=>{
    st.run('INSERT INTO files VALUES(?,?,?,?)',id,'claude','x',id);
    times.forEach((at,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+i,null,Date.parse(at+':00+08:00'),'继续',id+i));
  };
  session('a','2026-12-20T22:00','2026-12-20T23:30','2026-12-21T02:05');
  session('b','2026-12-22T22:59','2026-12-23T05:00');
  assert(!observations(st,tz,now).some(x=>x.key==='night'),'同一晚只算一次，22:59 和 5:00 不算深夜');
  session('c','2026-12-24T21:00','2026-12-25T00:10');
  // 一个月以前的深夜不算，窗口第一天凌晨的话属于前一晚。
  session('old','2026-11-20T23:30');session('edge','2026-11-28T01:00');
  const [night]=observations(st,tz,now);
  assert.equal(night.observation,'你有 2 晚聊到了深夜');assert.match(night.basis,/最晚一次是 12 月 21 日凌晨 2:05。/);
  assert.equal(open(),night.observation);assert.equal(open(),night.observation,'同一天再打开还是这条');
  // 第二、三天各换一条，都说完了再轮到最久没见的。
  const next=[open(1),open(2)];assert.equal(new Set([night.observation,...next]).size,3);
  assert.equal(open(7),night.observation,'一周后可以再出现');
  st.run('DELETE FROM files WHERE key<>?','c');st.run('DELETE FROM seen');
  assert.equal(open(),open(1),'只有一条可说时，仍然给这一条');
});

test('记录不满一个月时，不把更早的日子算成没聊天',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-off-'))),svc=createApp({sources:[],dir:join(base,'db'),dist:'dist'}),st=svc.st;
  t.after(async()=>{await svc.close();await rm(base,{recursive:true,force:true});});
  st.run('INSERT INTO files VALUES(?,?,?,?)','a','claude','x','a');
  for(const day of [18,20,22])st.run('INSERT INTO events VALUES(?,?,?,?,?,?)','a','e'+day,null,Date.parse('2026-12-'+day+'T04:00:00Z'),'继续','e'+day);
  const off=observations(st,'UTC',Date.parse('2026-12-27T12:00:00Z')).find(x=>x.key==='off');
  assert.deepEqual([off.observation,off.basis],['你有 7 天没和 AI 聊天','从 12 月 18 日有记录算起，只看已导入的来源。']);
});

test('注意力说出主题变化并标到真实日期；颜色不随范围和排名改变；样本不足不下结论',()=>{
  const now=Date.parse('2026-12-27T12:00:00Z'), day=86400000;
  const store=list=>({q:text=>text.includes('analyses')?list.map(([,topic],i)=>({source:'claude',session:String(i),payload:JSON.stringify([{kind:'topic',label:topic}])})):
    list.map(([ago],i)=>({source:'claude',session:String(i),at:now-ago*day}))});
  const moved=[...Array.from({length:12},(_,i)=>[28-i,'研发']),...Array.from({length:12},(_,i)=>[12-i,i<2?'研发':'生活']),[3,'阅读']];
  const month=attention(store(moved),30,'UTC',[],now), week=attention(store(moved),7,'UTC',[],now);
  assert.equal(month.observation,'近 30 天，你从「研发」慢慢聊到了「生活」。');
  assert.deepEqual(month.marker,{day:'2026-12-17',topic:'生活',label:'生活话题上升'});
  assert.ok(month.series.find(d=>d.day===month.marker.day).counts['生活']);
  const colour=(view,label)=>view.legend.find(i=>i.label===label)?.color;
  assert.ok(colour(month,'生活'));assert.equal(colour(month,'生活'),colour(week,'生活'));assert.equal(colour(month,'阅读'),colour(week,'阅读'));
  assert.equal(new Set(month.legend.map(i=>i.color)).size,month.legend.length);
  const few=attention(store([[20,'研发'],[2,'生活']]),30,'UTC',[],now);
  assert.equal(few.marker,null);assert.equal(few.observation,'近 30 天，记录了 2 段会话。');
});

test('连接之后才发：只发写明的几句，回答不落库，断开就清掉',async t=>{
  const base=await realpath(await mkdtemp(join(tmpdir(),'wt-runner-'))), home=join(base,'home');
  await seed(home,2,0);
  const sent=[];let reply, present=true;
  const tool=(id,label)=>({id,label,find:async path=>present&&(!path||path==='/opt/'+id)?{path:'/opt/'+id,version:'9.9.9',ready:true}:null,
    runner:found=>({id,label,version:found.version,async run(request){sent.push(request.input);return {output:reply(request)};}})});
  const assistants=[tool('claude','Claude Code'),tool('codex','测试')];
  const svc=createApp({sources:makeSources(home),dir:join(base,'db'),dist:'dist',assistants}),origin='http://127.0.0.1:48993';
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
    for(let i=0;i<300;i++){const state=await request('jobs/'+result.body.jobId);if(['done','failed'].includes(state.body.status))return state.body;await new Promise(r=>setTimeout(r,10));}
    throw Error('fixture was not completed');
  }
  await request('session',{ticket:svc.issue()});
  await done(await request('imports',{sourceIds:['claude'],revision:0,key:'runner-import-001'}));
  // 手记在本机保留原文，列出来和发出去的都去掉了密码、邮箱和号码。
  const secret='推理工具的密码是 hunter2abc，联系 me@example.com 或 13800138000，password：qwerty99';
  const note=(await request('notes',{body:secret})).body.id;
  const found=(await request('recall',{question:'推理工具'})).body;
  assert.deepEqual(found.quotes.map(q=>[q.ref,q.source]),[[1,'note'],[2,'claude']]);
  assert.match(found.quotes[0].text,/密码是 \[凭证\]，联系 \[邮箱\] 或 \[号码\]/);
  assert.equal(found.chars,[...'推理工具'+found.quotes.map(q=>q.text).join('')].length);
  // 点开手记，看到的也是脱敏后的全文。
  const unfolded=(await request('around?key='+encodeURIComponent(found.quotes[0].key))).body;
  assert.match(unfolded.text,/\[凭证\]/);assert.doesNotMatch(JSON.stringify(unfolded),/hunter2abc|me@example/);assert.equal(unfolded.others.length,1);
  // 还没对所有人开放时，只有加过 --with-ai 的电脑看得到。
  if(!OPEN.length){
    assert.equal((await request('assistant')).body.offered,false);assert.equal((await request('now')).body.offered,false);
    assert.equal((await request('assistant/connect',{id:'codex',path:'/opt/codex',consent:true})).status,422);
    await writeFile(join(base,'db','claude-trial'),'');
  }
  const choice=(await request('assistant')).body;assert.equal(choice.offered,true);assert.equal(choice.linked,null);assert.deepEqual(choice.tools.map(t=>[t.id,t.found.path]),[['claude','/opt/claude'],['codex','/opt/codex']]);
  // 没连接、没同意、没找过，都发不出去。
  assert.equal((await request('now')).body.linked,null);
  assert.equal((await request('ask',{id:found.id,consent:true})).status,422);
  assert.equal((await request('assistant/connect',{id:'codex',path:'/opt/codex'})).status,422);
  for(const wrong of [{id:'codex',path:'/opt/claude'},{id:'other',path:'/opt/codex'},{path:'/opt/codex'}])assert.equal((await request('assistant/connect',{...wrong,consent:true})).status,422);
  assert.equal((await request('assistant/connect',{id:'codex',path:'/opt/codex',consent:true})).status,200);
  assert.deepEqual((await request('now')).body.linked,{id:'codex',label:'测试'});
  assert.deepEqual((await request('assistant')).body.tools.map(t=>t.id),['codex'],'连上以后只说连着的那个');
  assert.equal((await request('ask',{id:found.id})).status,422);
  assert.equal(sent.length,0);
  reply=()=>({care:false,sentences:[{text:'你希望让用户自己选推理工具。',refs:[2]},{text:'没有依据的一句。',refs:[9]}]});
  const answer=await done(await request('ask',{id:found.id,consent:true}));
  assert.deepEqual(answer.result,{care:false,sentences:[{text:'你希望让用户自己选推理工具。',refs:[2]}]});
  assert.doesNotMatch(sent[0],/hunter2abc|me@example|13800138000|qwerty99/);
  assert.deepEqual(JSON.parse(sent[0].split('\n').slice(1).join('\n')).原话.map(q=>q.内容),found.quotes.map(q=>q.text));
  assert.equal(svc.st.row('SELECT result FROM jobs WHERE id=?',answer.id).result,null);
  // 找近义词只发问题。
  reply=()=>({words:['自由','选择']});
  const none=(await request('recall',{question:'薛定谔'})).body;assert.equal(none.quotes.length,0);
  assert.equal((await request('ask',{id:none.id,consent:true})).status,409);
  assert.deepEqual((await done(await request('words',{id:none.id,consent:true}))).result,{words:['自由','选择']});
  assert.deepEqual(JSON.parse(sent[1].split('\n').slice(1).join('\n')),{问题:'薛定谔'});
  assert.equal((await request('recall',{question:'薛定谔',words:['选择']})).body.quotes[0].source,'claude');
  // 说到伤害自己，不发。
  const care=(await request('recall',{question:'推理工具，我不想活了'})).body;
  assert.equal(care.urgent,true);assert.equal((await request('ask',{id:care.id,consent:true})).status,409);assert.equal(sent.length,2);
  // 发送记录对得上原话；手记删了就只剩数量。
  let log=(await request('assistant')).body.sends;
  assert.deepEqual(log.map(s=>[s.kind,s.count,s.status,s.tool]),[['words',0,'done','测试 9.9.9'],['ask',2,'done','测试 9.9.9']]);
  assert.equal(log[1].lines.length,2);assert.doesNotMatch(log[1].lines.join(),/hunter2abc/);
  await request('notes/'+note+'/delete',{});assert.equal((await request('assistant')).body.sends[1].lines.length,1);
  // 连着的那份不见了，不改用别的。
  assert.equal((await request('ask',{id:found.id,consent:true})).status,409,'删了手记，之前找到的就作废');
  const again=(await request('recall',{question:'推理工具'})).body;assert.equal(again.quotes.length,1);
  present=false;const gone=await done(await request('ask',{id:again.id,consent:true}));
  assert.deepEqual([gone.status,gone.error],['failed','runner-unavailable']);assert.equal(sent.length,2);present=true;
  await request('assistant/disconnect',{});
  assert.equal((await request('jobs/'+answer.id)).body.result,null);
  assert.equal((await request('ask',{id:again.id,consent:true})).status,422);
  await request('sends/clear',{});assert.deepEqual((await request('assistant')).body.sends,[]);
});

test('河流厚度按平滑后的会话数成比例；缺失的日子断开，不当成零',()=>{
  const rows=Array.from({length:30},(_,i)=>({day:'d'+i,counts:{甲:4,乙:2},gap:i>=10&&i<14}));
  assert.equal(smooth(rows,['甲','乙'],12,1.5),null);
  const near=smooth(rows,['甲','乙'],9,1.5);
  assert.ok(Math.abs(near['甲']-4)<1e-9&&Math.abs(near['乙']-2)<1e-9);
  const {bands}=layout({series:rows,legend:[{label:'甲',color:'#25482e'},{label:'乙',color:'#dca650'}]},1200,400,20);
  const [a,b]=bands.map(band=>band.edge[20]);
  assert.ok(Math.abs((a.bottom-a.top)/(b.bottom-b.top)-2)<1e-6);
  assert.ok(bands[0].edge.some(e=>e.gap));
  assert.ok(bands.every(band=>band.edge.every(e=>e.top>=19.9&&e.bottom<=400.1)));
});

test('本机按常见词归类：认得出六类，看不出时留空，贴进来的长材料不左右结果',()=>{
  const cases={
    开发:['登录接口偶尔超时，帮我查一下','run the tests and fix what fails','why is the build failing on CI?','把这个仓库的依赖升级一下','C语言怎么读文件'],
    设计:['首页的按钮太大了，留白多一点','logo也换最新的吧','make the header look nicer'],
    写作:['帮我把这封邮件改得客气一点','翻译成英文','给公众号写个标题'],
    生活:['最近总是睡不好怎么办','周末带孩子去哪玩','给妈妈挑个生日礼物','我有点累，不想上班'],
    学习:['解释一下量子纠缠','帮我复习明天的考试'],
    工作:['整理一下今天的会议纪要','写周报','帮我准备下周的面试']
  };
  for(const [label,list] of Object.entries(cases))for(const body of list)assert.equal(topicOf([body]),label,body);
  for(const body of ['继续','好的','你好','再来一次'])assert.equal(topicOf([body]),null,body);
  assert.deepEqual(Object.keys(cases),topicNames);
  assert.equal(topicOf(['登录接口超时，帮我查一下','还是不行','继续']),'开发');
  assert.equal(topicOf(['帮我润色这段话：'+'今天天气很好。'.repeat(60)+'接口 数据库 服务器 代码']),'写作');
});

test('注意力在本机按主题分色，每类颜色固定；只用会话开始那天计数',async()=>{
  const now=Date.parse('2026-12-27T12:00:00Z'), day=86400000, dir=await mkdtemp(join(tmpdir(),'wt-topic-')), st=openStore(dir);
  const put=(id,ago,...bodies)=>{st.run('INSERT INTO files VALUES(?,?,?,?)',id,'claude','x',id);
    bodies.forEach((body,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+i,null,now-ago*day+i*60_000,body,id+i));};
  for(let i=0;i<10;i++)put('a'+i,28-i,'这个接口报错了，帮我看看','继续');
  for(let i=0;i<10;i++)put('b'+i,10-i,'周末带孩子去哪玩');
  put('c',3,'继续');put('old',40,'写周报');
  const month=attention(st,30,'UTC',[],now), week=attention(st,7,'UTC',[],now);
  assert.deepEqual([month.mode,month.local,month.coverage],['topic',true,[20,21]]);
  assert.deepEqual(month.legend.map(i=>i.label),['开发','生活','未分类']);
  assert.equal(month.observation,'近 30 天，你从「开发」慢慢聊到了「生活」。已归类 20 / 21 段。');
  assert.equal(month.marker.topic,'生活');
  const colour=(view,label)=>view.legend.find(i=>i.label===label)?.color;
  assert.ok(colour(week,'生活'));assert.equal(colour(week,'生活'),colour(month,'生活'));
  // 有 AI 分析结果时以它为准。
  st.run('INSERT INTO analyses VALUES(?,?,?,?)','a0','r','claude',JSON.stringify([{kind:'topic',label:'支付系统'}]));
  const analysed=attention(st,30,'UTC',[],now);assert.deepEqual([analysed.local,analysed.coverage],[false,[1,21]]);
  st.db.close();await rm(dir,{recursive:true,force:true});
});
