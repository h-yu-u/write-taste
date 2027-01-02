// 调用用户自己电脑上的命令行 AI 时共用的部分：找可执行文件、只带必要的环境变量、一行一行读它的输出。
import { spawn, execFile } from 'node:child_process';
import { access, constants, mkdtemp, readdir, realpath, rm, stat } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { homedir, tmpdir, userInfo } from 'node:os';

export const newer=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return true;};
const common=/^(?:HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TMPDIR|TZ|(?:HTTPS?|ALL|NO)_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(?:FILE|DIR))$/i;
// 服务常由 AI 里的 Skill 启动，会话自己的变量不能带进去；只留系统、代理和这个工具登录需要的。
export function environment(binary,own,from=process.env){
  // 在 Claude 的会话里启动时，ANTHROPIC_ 开头的变量属于那个会话，不借用；只用这台电脑上保存的登录。
  const inside=Boolean(from.CLAUDECODE||from.CLAUDE_CODE_ENTRYPOINT), lent=/^(?:ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$)/i;
  const env=Object.fromEntries(Object.entries(from).filter(([k])=>(common.test(k)||own.test(k))&&!(inside&&lent.test(k))));
  return {...env,PATH:[dirname(binary),dirname(process.execPath),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(delimiter)};
}
// 只认当前用户或系统装的、别人改不了的可执行文件。
export async function trusted(path){
  try{
    const info=await stat(await realpath(path)), uid=userInfo().uid;
    await access(path,constants.X_OK);
    return info.isFile()&&(info.uid===uid||info.uid===0)&&!(info.mode&0o002);
  }catch{return false;}
}
export const output=(path,args,env,timeout=8000)=>new Promise(ok=>execFile(path,args,{timeout,env,cwd:tmpdir(),maxBuffer:4_000_000},(e,out)=>ok(e?null:out)));
export const supported=()=>['darwin','linux'].includes(process.platform);
// 常见的安装位置。找到的路径和版本会在设置里给用户看，点了「连接」才会用。
export async function places(name,first,{home=homedir(),path=process.env.PATH??'',override}={}){
  if(override!==undefined)return isAbsolute(override)?[override]:[];
  const nvm=join(home,'.nvm/versions/node'), nodes=(await readdir(nvm).catch(()=>[])).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
  return [...new Set([...first.map(p=>join(home,p)),join('/opt/homebrew/bin',name),join('/usr/local/bin',name),...path.split(delimiter).filter(isAbsolute).map(p=>join(p,name)),
    ...nodes.map(v=>join(nvm,v,'bin',name)),join(home,'.volta/bin',name),join(home,'.bun/bin',name)])];
}
// 挨个看：第一个够用的就用它，都不够用时说出最先找到的那个。check 返回够不够用。
export async function search(list,env,check){
  let old=null;
  for(const path of list){
    if(!await trusted(path))continue;
    const version=(await output(path,['--version'],env(path)))?.match(/\d+\.\d+\.\d+/)?.[0];
    if(!version)continue;
    if(await check(path,version))return {path,version,ready:true};
    old??={path,version,ready:false};
  }
  return old;
}
export function reason(text,code){
  if(code===429||/(?:usage|rate|hit your|reached|quota).{0,24}limit|limit.{0,24}(?:reached|resets|exceeded)|insufficient.{0,12}(?:quota|balance|credit)|too many requests/i.test(text))return 'runner-limit';
  if(code===401||code===403||/not logged in|log ?in|sign(?:ed)? in|authenticat|unauthorized|(?:invalid|incorrect|missing).{0,12}api key|oauth/i.test(text))return 'runner-signed-out';
  return 'runner-failed';
}
// 每次都在一个空的临时文件夹里运行，用完就删。
export async function apart(work){
  const cwd=await mkdtemp(join(tmpdir(),'writetaste-run-'));
  try{return await work(cwd);}finally{await rm(cwd,{recursive:true,force:true,maxRetries:3});}
}
// 每收到一行 JSON 就交给 read(event,end)；end(错误码) 或 end(null,结果) 之后立刻停掉整组进程。
export function converse(binary,args,{cwd,env,input,signal,timeout=120_000},read){
  return new Promise((ok,fail)=>{
    if(signal?.aborted)return fail(Error('cancelled'));
    const child=spawn(binary,args,{cwd,env,detached:true,stdio:['pipe','pipe','pipe']});
    let rest='', size=0, said='', settled=false;
    const kill=()=>{try{process.kill(-child.pid,'SIGKILL');}catch{}};
    const end=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);kill();error?fail(Error(error)):ok(value);};
    const abort=()=>end('cancelled'), timer=setTimeout(()=>end('runner-timeout'),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    const line=text=>{
      if(settled||!text.trim())return;
      let event;try{event=JSON.parse(text);}catch{return end('runner-invalid-response');}
      read(event,end);
    };
    child.stdin.on('error',()=>{});child.stdin.end(input);
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      size+=chunk.length;if(size>2_000_000)return end('runner-invalid-response');
      const lines=(rest+chunk).split('\n');rest=lines.pop();lines.forEach(line);
    });
    // 只用来判断是没登录还是额度用完，不保存也不显示。
    child.stderr.setEncoding('utf8').on('data',chunk=>{said=(said+chunk).slice(-4000);});
    child.on('error',()=>end('runner-unavailable'));
    child.on('close',()=>{line(rest);read(null,end);end(reason(said));});
  });
}
// 有的工具不能规定返回格式，只能从文字里取出那段 JSON。
export function jsonIn(text){
  const from=text.indexOf('{'), to=text.lastIndexOf('}');
  if(from<0||to<from)return null;
  try{const value=JSON.parse(text.slice(from,to+1));return value&&typeof value==='object'?value:null;}catch{return null;}
}
