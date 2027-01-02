import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { open, readdir, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export const hash = value => createHash('sha256').update(value).digest('hex');
export const makeSources = home => [
  { id:'claude', label:'Claude Code', root:resolve(home,'.claude/projects') },
  { id:'codex', label:'Codex', root:resolve(home,'.codex/sessions'), archives:resolve(home,'.codex/archived_sessions') }
];

async function safeDirectory(dir) {
  const parent = resolve(dir,'..');
  if (parent !== dir && !(await safeDirectory(parent))) return false;
  try { return (await lstat(dir)).isDirectory(); }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}
async function walk(dir, id, depth=0) {
  if (depth > 7 || !(await safeDirectory(dir))) return [];
  const output = [];
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir,entry.name);
    // Claude's nested subagent transcripts are generated work, not independent user sessions.
    if (entry.isDirectory() && (id==='codex' || depth===0)) output.push(...await walk(path,id,depth+1));
    else if (entry.isFile() && entry.name.endsWith('.jsonl') && (id==='claude' || entry.name.startsWith('rollout-'))) output.push(path);
  }
  return output.sort();
}
export const filesFor = async src => [...new Set([...(await walk(src.root,src.id)),...(src.archives ? await walk(src.archives,src.id) : [])])];
export async function inspectSources(sources) {
  return Promise.all(sources.map(async src => {
    try { const count=(await filesFor(src)).length; return { id:src.id, label:src.label, count, status:count?'ready':'empty' }; }
    catch { return {id:src.id,label:src.label,count:null,status:'unavailable'}; }
  }));
}

// Keep natural language and discard rather than guess at injected or pasted blocks.
export function clean(input) {
  if (typeof input!=='string' || input.length>12000) return '';
  if (/<(?:environment_context|system-reminder|user_instructions|permissions|delivery_context)\b/i.test(input)
      || /^\s*(?:# AGENTS\.md|<[^>]+>|[>{]\s|diff --git|<\?xml)/.test(input)) return '';
  return input.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|~{3}[\s\S]*?(?:~{3}|$)/g,' ')
    .split(/\r?\n/).filter(line=>!(/^\s*(?:>|[-+]{3} |curl\s|export\s|at\s+[\w.]+\s*\()/.test(line))).join('\n')
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g,'[已移除]')
    .replace(/https?:\/\/[^\s)\]>"'，。；！？、]+/gi,'[链接]')
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w]{12,}|AKIA[A-Z0-9]{16}|Bearer\s+[\w.+/-]{8,})/gi,'[凭证]')
    .replace(/((?:token|secret|password|api[_-]?key|authorization|cookie)\s*[:：=]\s*)["']?[^\s,;，；。]+/gi,'$1[凭证]')
    .replace(/((?:密码|口令|密钥|令牌)\s*(?:是|为|[:：=])\s*)["'“]?[\x21-\x7e]{4,}/g,'$1[凭证]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱]')
    .replace(/(?<!\d)(?:\d{17}[\dXx]|1[3-9]\d{9})(?!\d)/g,'[号码]')
    .trim().slice(0,4000);
}
function userEvent(row, id) {
  if (id==='claude' && row.type==='user' && row.message?.role==='user' && !row.isSidechain && !row.isMeta && !row.isCompactSummary && !row.toolUseResult) {
    const content=row.message.content;
    if (Array.isArray(content) && content.some(x=>x.type==='tool_result')) return null;
    return [row.uuid,row.parentUuid,row.sessionId,typeof content==='string'?content:content?.filter?.(x=>x.type==='text').map(x=>x.text).join('\n')];
  }
  if (id==='codex' && row.type==='response_item' && row.payload?.type==='message' && row.payload.role==='user' && Array.isArray(row.payload.content))
    return [row.payload.id,null,null,row.payload.content.filter(x=>x.type==='input_text').map(x=>x.text).join('\n')];
  return null;
}

async function parse(path, source) {
  if (!(await safeDirectory(resolve(path,'..')))) throw Error('source-unavailable');
  const fd=await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat=await fd.stat();
    if (!stat.isFile()) throw Error('source-not-file');
    if (!stat.size) return {events:[], native:null, bad:0};
    // Do not consume a JSONL fragment if the producer crashed mid-write.
    const tail=Buffer.alloc(1); await fd.read(tail,0,1,stat.size-1);
    let native=null, launchedByApp=false, bad=0, index=0, pending;
    const events=[];
    const rows=createInterface({input:createReadStream(path,{fd:fd.fd,autoClose:false,end:stat.size-1}),crlfDelay:Infinity});
    const add = line => {
      index++;
      if (!line.trim()) return;
      if (line.length>2_000_000) {bad++;return;}
      let row;
      try { row=JSON.parse(line); } catch { bad++; return; }
      if (source==='codex' && row.type==='session_meta') native=row.payload?.id??null;
      const entry=userEvent(row,source);
      if (!entry) return;
      const [key,parent,session,input]=entry;
      if (typeof input==='string' && /(?:^|\n)\[WRITETASTE_INTERNAL_V2\]/.test(input)) launchedByApp=true;
      if (typeof session==='string') native??=session;
      const body=clean(input), time=Date.parse(row.timestamp);
      if (!body || !Number.isFinite(time)) return;
      const digest=hash(body);
      events.push({key:typeof key==='string'&&key ? key : hash(index+':'+digest), parent:typeof parent==='string'?parent:null, time, body, digest});
    };
    for await (const row of rows) { if(pending!==undefined)add(pending); pending=row; }
    if (pending!==undefined && tail[0]===10) add(pending);
    return launchedByApp ? {events:[], native:null, bad} : {events,native,bad};
  } finally { await fd.close(); }
}
if (!isMainThread && workerData?.kind==='parse') {
  parentPort.on('message', ({path,source})=>{
    parse(path,source).then(value=>parentPort.postMessage({value}),()=>parentPort.postMessage({error:true}));
  });
}
export function createParser(){
  let worker;
  return {
    close(){const old=worker;worker=null;return old?.terminate();},
    async read(path,source,signal){
      if(signal?.aborted)throw Error('cancelled');
      const current=worker??=new Worker(new URL(import.meta.url),{workerData:{kind:'parse'}});
      return new Promise((ok,fail)=>{
        const cleanup=()=>{signal?.removeEventListener('abort',abort);current.off('error',onError);current.off('exit',onError);current.off('message',onMessage);};
        const onError=()=>{cleanup();if(worker===current)worker=null;fail(Error('source-worker-error'));};
        const onMessage=result=>{cleanup();result.error?fail(Error('source-read-error')):ok(result.value);};
        const abort=()=>{cleanup();if(worker===current)worker=null;void current.terminate();fail(Error('cancelled'));};
        current.once('error',onError);current.once('exit',onError);current.once('message',onMessage);
        signal?.addEventListener('abort',abort,{once:true});
        current.postMessage({path,source});
      });
    }
  };
}
export async function parseFile(path,source,signal){
  const parser=createParser();
  try{return await parser.read(path,source,signal);}
  finally{await parser.close();}
}
