import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, stat, realpath } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { openStore } from './store.mjs';
import { inspectSources, clean } from './sources.mjs';
import { jobs } from './jobs.mjs';
import { LIMITS, urgent } from './ask.mjs';
import { OPEN } from './open.mjs';
import { around, ownWords, recall } from './recall.mjs';
import { attention, taste, mirror, journey, past, sends } from './views.mjs';

const token=()=>randomBytes(32).toString('hex');
const eq=(a,b)=>typeof a==='string'&&a.length===b.length&&Buffer.byteLength(a)===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const routes=new Set(['/','/settings','/now','/attention','/taste','/mirror','/journey']);
const mime={js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webp:'image/webp',html:'text/html; charset=utf-8',woff2:'font/woff2'};
const terminal=new Set(['done','partial','failed','cancelled']);
const headers={
  'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
};
export function createApp({dir,dist,sources,assistants=[],instance=token(),demo=false}){
  const st=openStore(dir), js=jobs(st,sources,assistants), app=new Hono();
  // 已经连上的一直能用，也一直能断开。
  const offered=()=>{const all=existsSync(join(dir,'claude-trial')), now=js.linked()?.id;return assistants.filter(a=>all||OPEN.includes(a.id)||a.id===now);};
  const brief=one=>one&&{id:one.id,label:one.label};
  const tickets=new Map(), sessions=new Map();let origin, onStop=()=>{}, last=Date.now();
  const issue=()=>{const t=token();const now=Date.now(); for(const [key,expires] of tickets)if(expires<now)tickets.delete(key);if(tickets.size>=64)tickets.delete(tickets.keys().next().value);tickets.set(t,now+60_000);return t;};
  app.use('*',async(c,next)=>{
    for(const [k,v] of Object.entries(headers))c.header(k,v);
    if(!origin||c.req.header('host')!==new URL(origin).host)return c.json({error:'bad-host'},403);
    const incoming=c.req.header('origin'),site=c.req.header('sec-fetch-site');
    if((incoming&&incoming!==origin)||site==='cross-site')return c.json({error:'bad-origin'},403);
    await next();
  });
  app.onError((_,c)=>c.json({error:'local-error'},500));
  app.get('/health',c=>eq(c.req.header('x-writetaste-instance'),instance)?c.json({ok:true}):c.notFound());
  app.post('/stop',c=>{if(!eq(c.req.header('x-writetaste-instance'),instance))return c.notFound();setTimeout(onStop,35);return c.json({ok:true});});
  app.post('/launch',c=>eq(c.req.header('x-writetaste-instance'),instance)?c.json({ticket:issue()}):c.notFound());
  app.use('/api/*',bodyLimit({maxSize:16_384,onError:c=>c.json({error:'too-large'},413)}));
  app.use('/api/*',async(c,next)=>{
    if(c.req.method!=='GET'&&(c.req.header('origin')!==origin||c.req.header('x-writetaste-client')!=='1'||!/^application\/json(?:;|$)/i.test(c.req.header('content-type')??'')))return c.json({error:'csrf'},403);
    if(c.req.path!=='/api/v1/session'){
      const key=getCookie(c,'wt_session');
      const until=sessions.get(key);
      if(!until||until<Date.now()){sessions.delete(key);return c.json({error:'locked'},401);}
      sessions.set(key,Date.now()+30*60_000);
    }
    last=Date.now();
    await next();
  });
  app.post('/api/v1/session',async c=>{
    const {ticket}=await c.req.json().catch(()=>({}))??{};
    if(typeof ticket!=='string'||(tickets.get(ticket)??0)<Date.now())return c.json({error:'invalid-ticket'},401);
    tickets.delete(ticket);
    const key=token(), now=Date.now();for(const [id,until] of sessions)if(until<now)sessions.delete(id);
    if(sessions.size>=32)sessions.delete(sessions.keys().next().value);
    sessions.set(key,now+30*60_000);
    setCookie(c,'wt_session',key,{httpOnly:true,sameSite:'Strict',path:'/api/v1'});
    return c.json({ok:true});
  });
  // 聊一聊找到的几句记在内存里，之后只按编号发，保证发出去的就是页面上显示的。删了手记或来源就作废。
  const shown=new Map();
  let lastProbe=[];
  app.get('/api/v1/capabilities',async c=>{
    lastProbe=await inspectSources(sources);
    return c.json({sources:lastProbe,settings:st.settings(),job:js.current(),demo});
  });
  app.post('/api/v1/imports',async c=>{
    const b=await c.req.json().catch(()=>null);
    if(!b||!Array.isArray(b.sourceIds)||b.sourceIds.length>sources.length||b.sourceIds.some(x=>typeof x!=='string')||!Number.isSafeInteger(b.revision)||!(/^[\w-]{12,100}$/.test(b.key??'')))return c.json({error:'invalid-input'},422);
    const current=st.settings(), removed=current.sourceIds.some(id=>!b.sourceIds.includes(id));
    if(removed&&b.confirmRemove!==true)return c.json({error:'confirm-removal'},422);
    if(removed)shown.clear();
    const out=js.configure({sourceIds:[...new Set(b.sourceIds)],revision:b.revision,key:b.key,allowEmpty:b.allowEmpty===true});
    return out.id?c.json({jobId:out.id},202):c.json({error:out.error},out.status);
  });
  app.get('/api/v1/jobs/:id',c=>{const result=js.find(c.req.param('id'));return result?c.json(result):c.notFound();});
  app.get('/api/v1/jobs/:id/events',c=>{
    const id=c.req.param('id');
    if(!js.find(id))return c.notFound();
    let timer, stopped=false, lastFrame;
    const stream=new ReadableStream({
      start(controller){
        const tick=()=>{
          if(stopped)return;
          const job=js.find(id);
          // Content-bearing answers are read separately over the authenticated job endpoint.
          const {result,...safe}=job??{};const frame=JSON.stringify(safe);
          if(frame!==lastFrame)controller.enqueue(new TextEncoder().encode('data: '+frame+'\n\n'));
          lastFrame=frame;
          if(!job||terminal.has(job.status)){controller.close();clearInterval(timer);stopped=true;}
        };
        timer=setInterval(tick,350);tick();
      },cancel(){stopped=true;clearInterval(timer);}
    });
    return new Response(stream,{headers:{...headers,'Content-Type':'text/event-stream','X-Accel-Buffering':'no'}});
  });
  app.post('/api/v1/jobs/:id/cancel',c=>c.json({ok:js.cancel(c.req.param('id'))}));
  app.get('/api/v1/now',c=>c.json({past:past(st,tz(c),Math.max(0,Number(c.req.query('skip'))||0)),linked:brief(js.linked()),offered:offered().length>0}));
  app.post('/api/v1/notes',async c=>{
    const b=await c.req.json().catch(()=>null), body=typeof b?.body==='string'?b.body.trim():'';
    if(!body||body.length>6000)return c.json({error:'invalid-note'},422);
    const id=randomUUID();st.run('INSERT INTO notes VALUES(?,?,?)',id,Date.now(),body);
    return c.json({ok:true,id},201);
  });
  app.post('/api/v1/notes/:id/delete',c=>{
    const gone=st.run('DELETE FROM notes WHERE id=?',c.req.param('id'));shown.clear();return gone.changes?c.json({ok:true}):c.notFound();
  });
  app.post('/api/v1/analysis',async c=>{
    const b=await c.req.json().catch(()=>null);if(b?.consent!==true)return c.json({error:'consent-required'},422);
    const id=js.analyze();return id?c.json({jobId:id},202):c.json({error:'analysis-unavailable'},422);
  });
  // 在本机找原话。
  const fmt=new Map();
  const format=zone=>{if(!fmt.has(zone))fmt.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));return at=>fmt.get(zone).format(at);};
  // 手记在本机保存原文；列出来和交给 AI 的都是脱敏后的内容。
  const said=()=>st.q("SELECT 'e:'||file||':'||event AS key,at,source,body,source||':'||session AS talk FROM events JOIN files ON file=key")
    .concat(st.q("SELECT 'n:'||id AS key,at,'note' AS source,body FROM notes").map(n=>({...n,body:clean(ownWords(n.body))})).filter(n=>n.body));
  app.get('/api/v1/around',c=>{const found=around(c.req.query('key'),said(),{format:format(tz(c))});return found?c.json(found):c.notFound();});
  app.post('/api/v1/recall',async c=>{
    const b=await c.req.json().catch(()=>null), question=clean(b?.question).replace(/\s+/g,' ').slice(0,LIMITS.question);
    if(!question)return c.json({error:'invalid-question'},422);
    const extra=Array.isArray(b.words)?b.words.filter(w=>typeof w==='string').map(w=>w.slice(0,12)).slice(0,8):[];
    const day=format(tz(c)), found=recall(question,said(),{format:day,extra,limit:LIMITS.quotes,budget:LIMITS.chars}), id=randomUUID();
    shown.set(id,{question,quotes:found.quotes,when:{today:day(Date.now()),from:found.from,to:found.to}});for(const old of [...shown.keys()].slice(0,-20))shown.delete(old);
    return c.json({id,question,urgent:urgent(question),...found,chars:found.chars+[...question].length,quotes:found.quotes.map((q,i)=>({...q,ref:i+1}))});
  });
  // 两件事会发给 AI：根据这几句回答，或者只发问题、想几个近义词。
  for(const kind of ['ask','words'])app.post('/api/v1/'+kind,async c=>{
    const b=await c.req.json().catch(()=>null), item=shown.get(b?.id);
    if(b?.consent!==true)return c.json({error:'consent-required'},422);
    if(!item||kind==='ask'&&!item.quotes.length)return c.json({error:'expired'},409);
    if(urgent(item.question))return c.json({error:'urgent'},409);
    const id=kind==='ask'?js.ask(item.question,item.quotes,item.when):js.moreWords(item.question);
    return id?c.json({jobId:id},202):c.json({error:'runner-unavailable'},422);
  });
  app.get('/api/v1/assistant',async c=>{
    const now=js.linked(), list=offered().filter(a=>!now||a.id===now.id);
    const tools=await Promise.all(list.map(async a=>({id:a.id,label:a.label,found:await a.find(now?.path)??null})));
    return c.json({offered:tools.length>0,linked:brief(now),tools,sends:sends(st)});
  });
  app.post('/api/v1/assistant/connect',async c=>{
    const b=await c.req.json().catch(()=>null);if(b?.consent!==true)return c.json({error:'consent-required'},422);
    const one=offered().find(a=>a.id===b.id), found=await one?.find();
    if(!found?.ready||found.path!==b.path)return c.json({error:'runner-unavailable'},422);
    js.connect(one.id,found.path);return c.json({ok:true});
  });
  app.post('/api/v1/assistant/disconnect',c=>{js.disconnect();return c.json({ok:true});});
  app.post('/api/v1/sends/clear',c=>{st.run('DELETE FROM sends');return c.json({ok:true});});
  const tz=c=>{const value=c.req.query('tz')||'UTC';try{new Intl.DateTimeFormat('en',{timeZone:value});return value;}catch{return 'UTC';}};
  app.get('/api/v1/attention',c=>c.json(attention(st,[7,30,90].find(n=>n===Number(c.req.query('days')))||30,tz(c),
    lastProbe.filter(s=>st.settings().sourceIds.includes(s.id)&&s.status!=='ready').map(s=>s.id))));
  app.get('/api/v1/taste',c=>c.json(taste(st,tz(c))));
  app.get('/api/v1/mirror',c=>c.json(mirror(st,tz(c))));
  app.get('/api/v1/journey',c=>c.json(journey(st,{unit:['week','month','year'].find(u=>u===c.req.query('unit')),key:c.req.query('key'),tz:tz(c)})));
  app.get('*',async c=>{
    const path=c.req.path, root=resolve(dist);
    const relative=routes.has(path)?'index.html':['/lake.webp','/lake-night.webp','/hills.webp','/hills-night.webp','/logo.svg','/logo-night.svg','/favicon.svg'].includes(path)?path.slice(1):/^\/assets\/[\w.-]+\.(?:js|css|svg|woff2)$/.test(path)?path.slice(1):null;
    if(!relative)return c.notFound();
    try {
      const file=await realpath(resolve(root,relative));
      if(!file.startsWith(root+sep)||!(await stat(file)).isFile())return c.notFound();
      return new Response(await readFile(file),{headers:{...headers,'Content-Type':mime[file.split('.').at(-1)]}});
    }catch{return c.notFound();}
  });
  return {app,st,js,issue,bind:(value,stop)=>{origin=value;onStop=stop??onStop;},idle:()=>Date.now()-last>15*60_000&&!js.active(),
    async close(){js.close();while(js.active())await new Promise(r=>setTimeout(r,20));st.db.close();}};
}
