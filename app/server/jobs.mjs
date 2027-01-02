import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { filesFor, hash, createParser } from './sources.mjs';
import { batchesFor, extractInput, validateAnalysis } from './reflection.mjs';
import { askInput, checkAnswer, checkWords, wordsInput } from './ask.mjs';

const activeStates=['queued','running'], failures=new Set(['runner-timeout','runner-failed','runner-invalid-response','runner-unavailable','runner-signed-out','runner-limit','runner-unsafe']);
// assistants：[{id, label, find(path?) 找到的命令行, runner(found) 怎么调用它}]。没有就只在本机找原话。
export function jobs(st,sources,assistants=[]){
  const queue=[], controllers=new Map(), answers=new Map();
  let busy=false;
  // After a crash imports resume via startup sync. External calls are never replayed.
  st.run("UPDATE jobs SET status='failed',error='interrupted' WHERE status IN ('queued','running')");
  // 回答不写进数据库，只在内存里留最近几个，关掉服务就没了。
  const find=id=>{const job=st.safeJob(st.row('SELECT * FROM jobs WHERE id=?',id));return job&&answers.has(id)?{...job,result:answers.get(id)}:job;};
  const enqueue=(kind,action,id= randomUUID(), requestKey=null, revision=st.settings().revision)=>{
    st.run("INSERT INTO jobs(id,kind,status,started,requestKey,revision) VALUES(?,?,'queued',?,?,?)",id,kind,Date.now(),requestKey,revision);
    queue.push({id,action,revision});void drain();return id;
  };
  async function drain(){
    if(busy)return;
    busy=true;
    while(queue.length){
      const {id,action,revision}=queue.shift();
      if(find(id).status!=='queued')continue;
      const ctl=new AbortController();controllers.set(id,ctl);
      try {
        st.run("UPDATE jobs SET status='running' WHERE id=?",id);
        const result=await action(id,ctl.signal,revision);
        if(ctl.signal.aborted||revision!==st.settings().revision){st.run("UPDATE jobs SET status='cancelled' WHERE id=?",id);continue;}
        st.run('UPDATE jobs SET status=?,result=? WHERE id=?',result?.partial?'partial':'done',result?JSON.stringify(result):null,id);
      }catch(e){
        const code=failures.has(e.message)?e.message:'task-failed';
        st.run('UPDATE jobs SET status=?,error=? WHERE id=?',ctl.signal.aborted?'cancelled':'failed',ctl.signal.aborted?null:code,id);
      }finally{controllers.delete(id);}
    }
    busy=false;
  }
  async function importSources(id,signal,revision) {
    const selected=sources.filter(s=>st.settings().sourceIds.includes(s.id));
    const input=[],warnings=[];
    for(const source of selected){
      try {const paths=await filesFor(source); if(!paths.length)warnings.push(source.id); for(const path of paths)input.push({path,source:source.id});}
      catch {warnings.push(source.id);}
    }
    st.run('UPDATE jobs SET total=? WHERE id=?',input.length,id);
    let changed=0,bad=0,progress=0,partial=warnings.length>0;
    const parser=createParser();
    try { for(const {path,source} of input){
      if(signal.aborted||st.settings().revision!==revision)return null;
      try {
        const key=hash(source+'\0'+path), info=await stat(path,{bigint:true});
        const fingerprint='v1:'+info.dev+':'+info.ino+':'+info.size+':'+info.mtimeNs+':'+info.ctimeNs;
        const old=st.row('SELECT * FROM files WHERE key=?',key);
        if(old?.fingerprint!==fingerprint){
          const parsed=await parser.read(path,source,signal);
          bad+=parsed.bad;
          if(signal.aborted||st.settings().revision!==revision)return null;
          const session=parsed.native?hash(parsed.native):key;
          const before=st.row('SELECT 1 FROM files JOIN events ON file=key WHERE source=? AND session=? LIMIT 1',source,session);
          st.tx(()=>{
            st.run('DELETE FROM files WHERE key=?',key);
            st.run('INSERT INTO files VALUES(?,?,?,?)',key,source,fingerprint,session);
            for(const e of parsed.events)st.run('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?)',key,e.key,e.parent,e.time,e.body,e.digest);
            st.run('DELETE FROM analyses WHERE source=? AND session IN (?,?)',source,session,old?.session??session);
          });
          if(!before&&parsed.events.length)changed++;
        }
      }catch{if(signal.aborted)return null;partial=true;bad++;}
      st.run('UPDATE jobs SET progress=?,bad=? WHERE id=?',++progress,bad,id);
    }
    } finally { await parser.close(); }
    return {added:changed,partial:partial||bad>0,unavailable:warnings};
  }
  const current=()=>st.safeJob(st.row("SELECT * FROM jobs WHERE kind='import' AND status IN ('queued','running') ORDER BY started DESC LIMIT 1"));
  function configure({sourceIds, revision, key, allowEmpty}){
    const prior=st.row('SELECT * FROM jobs WHERE requestKey=?',key);
    const before=st.settings();
    if(prior) return prior.revision===before.revision ? {id:prior.id} : {error:'version-conflict',status:409};
    if(before.revision!==revision)return {error:'version-conflict',status:409};
    if((!sourceIds.length&&!allowEmpty)||sourceIds.some(id=>!sources.some(r=>r.id===id)))return {error:'invalid-sources',status:422};
    for(const j of st.q("SELECT id FROM jobs WHERE status IN ('queued','running')"))cancel(j.id);
    st.tx(()=>{
      const removed=before.sourceIds.filter(s=>!sourceIds.includes(s));
      for(const id of removed){st.run('DELETE FROM files WHERE source=?',id);st.run('DELETE FROM analyses WHERE source=?',id);}
      if(removed.length)answers.clear();
      st.run('UPDATE settings SET ready=1,revision=revision+1,sourceIds=?',JSON.stringify(sourceIds));
    });
    return {id:enqueue('import',importSources,undefined,key)};
  }
  const sync=()=>st.settings().sourceIds.length&&!current()?enqueue('import',importSources):null;
  function cancel(id){
    const state=find(id)?.status;
    if(!activeStates.includes(state))return false;
    controllers.get(id)?.abort();
    if(state==='queued')st.run("UPDATE jobs SET status='cancelled' WHERE id=?",id);
    return true;
  }
  // 连着的是哪一个：{id,label,path}。
  function linked(){
    const one=assistants.find(a=>a.id===st.settings().runner), path=one&&st.row('SELECT path FROM links WHERE id=?',one.id)?.path;
    return path?{id:one.id,label:one.label,path}:null;
  }
  function connect(id,path){
    st.tx(()=>{st.run('DELETE FROM links');st.run('INSERT INTO links VALUES(?,?)',id,path);st.run('UPDATE settings SET runner=?',id);});
  }
  // 断开时，正在问的停下，AI 得出的结果都删掉；发送记录留给用户自己清。
  function disconnect(){
    for(const j of st.q("SELECT id FROM jobs WHERE kind IN ('ask','words','analysis') AND status IN ('queued','running')"))cancel(j.id);
    answers.clear();
    st.tx(()=>{st.run('DELETE FROM links');st.run('DELETE FROM analyses');st.run('UPDATE settings SET runner=NULL');});
  }
  // 每次用之前都重新看一眼那个路径：还在不在、是不是够新。
  async function ready(){
    const now=linked(), one=assistants.find(a=>a.id===now?.id), found=await one?.find(now.path);
    if(!found?.ready)throw Error('runner-unavailable');
    return one.runner(found);
  }
  async function send(kind,question,quotes,request,signal){
    const runner=await ready(), id=randomUUID(), chars=[question,...quotes.map(q=>q.text)].reduce((n,s)=>n+[...s].length,0);
    st.run('INSERT INTO sends VALUES(?,?,?,?,?,?,?,?)',id,Date.now(),kind,runner.label+' '+runner.version,question,JSON.stringify(quotes.map(q=>q.key)),chars,'sent');
    const mark=status=>st.run('UPDATE sends SET status=? WHERE id=?',status,id);
    try{const {output}=await runner.run(request,signal);mark('done');return output;}
    catch(e){mark(signal.aborted?'cancelled':'failed');throw e;}
  }
  const answering=(kind,action)=>linked()?enqueue(kind,async(id,signal)=>{
    const result=await action(signal);if(signal.aborted)return;
    answers.set(id,result);for(const old of [...answers.keys()].slice(0,-5))answers.delete(old);
  }):null;
  const ask=(question,quotes,when)=>answering('ask',async signal=>checkAnswer(await send('ask',question,quotes,askInput(question,quotes,when),signal),quotes));
  const moreWords=question=>answering('words',async signal=>({words:checkWords(await send('words',question,[],wordsInput(question),signal))}));
  const selectSession=(source,session)=>st.q('SELECT event,MIN(at) AS at,body FROM events JOIN files ON file=key WHERE source=? AND session=? GROUP BY event,body ORDER BY at',source,session);
  function analyze(){
    if(!linked())return null;
    if(st.row("SELECT id FROM jobs WHERE kind='analysis' AND status IN ('queued','running')"))return null;
    return enqueue('analysis',async(id,signal,revision)=>{
      const runner=await ready();
      const sessions=st.q('SELECT source,session,MIN(at) AS first FROM files JOIN events ON file=key GROUP BY source,session ORDER BY first DESC');
      st.run('UPDATE jobs SET total=? WHERE id=?',sessions.length,id);
      let progress=0,bad=0;
      for(const {source,session} of sessions){
        if(signal.aborted)return;
        const records=selectSession(source,session);
        const version=hash(JSON.stringify([runner.id,runner.version,'v1',records]));
        if(st.row('SELECT revision FROM analyses WHERE source=? AND session=?',source,session)?.revision!==version){
          const items=[];
          for(const batch of batchesFor(records)){
            try{
              const {output:payload}=await runner.run(extractInput(batch),signal);
              const validated=validateAnalysis(payload,batch);
              if(!Array.isArray(payload?.items)||(payload.items.length&&!validated.length)){bad++;continue;}
              items.push(...validated);
            }catch{if(signal.aborted)return;bad++;break;}
          }
          if(signal.aborted||revision!==st.settings().revision)return;
          // Cache even partial attempts; replaying an unknown external charge needs fresh authorization.
          st.run('INSERT OR REPLACE INTO analyses VALUES(?,?,?,?)',session,version,source,JSON.stringify(items));
        }
        st.run('UPDATE jobs SET progress=?,bad=? WHERE id=?',++progress,bad,id);
      }
      return {partial:bad>0};
    });
  }
  return {find,configure,sync,cancel,analyze,current,active:()=>busy||queue.length>0,
    linked,connect,disconnect,ask,moreWords,close:()=>{for(const j of queue)cancel(j.id);for(const [id] of controllers)cancel(id);}};
}
