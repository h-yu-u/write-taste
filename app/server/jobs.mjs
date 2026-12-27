import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { filesFor, hash, clean, createParser } from './sources.mjs';
import { batchesFor, retrieve, validateAnalysis, validateAnswer } from './reflection.mjs';

const activeStates=['queued','running'];
export function jobs(st,sources,runners){
  const queue=[], controllers=new Map();
  let busy=false;
  // After a crash imports resume via startup sync. External calls are never replayed.
  st.run("UPDATE jobs SET status='failed',error='interrupted' WHERE status IN ('queued','running')");
  const find=id=>st.safeJob(st.row('SELECT * FROM jobs WHERE id=?',id));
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
        const code=['runner-timeout','runner-failed','runner-invalid-response','runner-unavailable'].includes(e.message)?e.message:'task-failed';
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
  function configure({sourceIds, runner, revision, key, allowEmpty}){
    const prior=st.row('SELECT * FROM jobs WHERE requestKey=?',key);
    const before=st.settings();
    if(prior) return prior.revision===before.revision ? {id:prior.id} : {error:'version-conflict',status:409};
    if(before.revision!==revision)return {error:'version-conflict',status:409};
    if((!sourceIds.length&&!allowEmpty)||sourceIds.some(id=>!sources.some(r=>r.id===id)))return {error:'invalid-sources',status:422};
    if(runner!==null&&!runners.some(r=>r.id===runner))return {error:'runner-unavailable',status:422};
    for(const j of st.q("SELECT id FROM jobs WHERE status IN ('queued','running')"))cancel(j.id);
    st.tx(()=>{
      const removed=before.sourceIds.filter(s=>!sourceIds.includes(s));
      for(const id of removed){st.run('DELETE FROM files WHERE source=?',id);st.run('DELETE FROM analyses WHERE source=?',id);}
      if(removed.length)st.run("UPDATE jobs SET result=NULL WHERE kind IN ('chat','analysis')");
      if(before.runner!==runner){st.run('DELETE FROM analyses');st.run("UPDATE jobs SET result=NULL WHERE kind IN ('chat','analysis')");}
      st.run('UPDATE settings SET ready=1,revision=revision+1,sourceIds=?,runner=?',JSON.stringify(sourceIds),runner);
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
  const authorizedRunner=()=>runners.find(r=>r.id===st.settings().runner);
  const selectSession=(source,session)=>st.q('SELECT event,MIN(at) AS at,body FROM events JOIN files ON file=key WHERE source=? AND session=? GROUP BY event,body ORDER BY at',source,session);
  function analyze(){
    const runner=authorizedRunner();
    if(!runner)return null;
    if(st.row("SELECT id FROM jobs WHERE kind='analysis' AND status IN ('queued','running')"))return null;
    return enqueue('analysis',async(id,signal,revision)=>{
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
              const payload=await runner.run({type:'extract',events:batch},signal);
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
  function chat(question,context){
    const runner=authorizedRunner();if(!runner)return null;
    return enqueue('chat',async(_,signal)=>{
      const rows=st.q('SELECT at,body FROM events ORDER BY at DESC LIMIT 5000').concat(st.q('SELECT at,body FROM notes ORDER BY at DESC LIMIT 500'));
      // 手记在本机保存原文；交给推理工具之前与导入内容一样先脱敏。
      const evidence=retrieve(question,rows.map(row=>({...row,body:clean(row.body)})).filter(row=>row.body));
      if(!evidence.length)return {answer:'已有记录不足，无法判断。'};
      return {answer:validateAnswer(await runner.run({type:'question',question,context,events:evidence},signal),evidence)};
    });
  }
  return {find,configure,sync,cancel,analyze,chat,current,active:()=>busy||queue.length>0,
    close:()=>{for(const j of queue)cancel(j.id);for(const [id] of controllers)cancel(id);}};
}
