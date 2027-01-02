// 调用用户自己电脑上的 Claude Code：用用户自己的登录，不读也不存登录信息。
// 只让它看一段文字、按格式回几句话；个人指令、钩子、插件、MCP 和所有会动手的工具都不带。
import { spawn, execFile } from 'node:child_process';
import { access, constants, mkdtemp, readFile, readdir, realpath, rm, stat } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { homedir, tmpdir, userInfo } from 'node:os';

export const MINIMUM='2.1.248', MODEL='sonnet';
// 回答里会多出这些内部工具，只用来按格式返回，不能读写文件、执行命令或上网。
const harmless=new Set(['StructuredOutput','DeferredToolPlaceholder']);
const newer=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return true;};

// 服务常由 Claude Code 里的 Skill 启动，会话自己的变量不能带进去；只留登录、代理和系统需要的。
const keep=/^(?:HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TMPDIR|TZ|(?:HTTPS?|ALL|NO)_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(?:FILE|DIR)|ANTHROPIC_\w+|AWS_\w+|GOOGLE_\w+|CLOUD_ML_REGION|CLAUDE_CONFIG_DIR|CLAUDE_CODE_USE_\w+|CLAUDE_CODE_OAUTH_TOKEN)$/i;
export function environment(binary,from=process.env){
  // 在 Claude 的会话里启动时，ANTHROPIC_ 开头的变量属于那个会话，不借用；只用这台电脑上保存的登录。
  const inside=Boolean(from.CLAUDECODE||from.CLAUDE_CODE_ENTRYPOINT), lent=/^(?:ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$)/i;
  const env=Object.fromEntries(Object.entries(from).filter(([k])=>keep.test(k)&&!(inside&&lent.test(k))));
  return {...env,PATH:[dirname(binary),dirname(process.execPath),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(delimiter),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'};
}
// 只认当前用户或系统装的、别人改不了的可执行文件。
async function trusted(path){
  try{
    const info=await stat(await realpath(path)), uid=userInfo().uid;
    await access(path,constants.X_OK);
    return info.isFile()&&(info.uid===uid||info.uid===0)&&!(info.mode&0o002);
  }catch{return false;}
}
const versionOf=path=>new Promise(ok=>execFile(path,['--version'],{timeout:8000,env:environment(path),cwd:tmpdir()},(e,out)=>ok(e?null:out.match(/\d+\.\d+\.\d+/)?.[0]??null)));
// npm 12 起默认不跑安装脚本，装完只剩一个占位文件。认出来，好告诉用户怎么补装。
const broken=async path=>{try{const info=await stat(await realpath(path));return info.isFile()&&info.size<4096&&/native binary not installed/.test(await readFile(path,'utf8'));}catch{return false;}};
// 找到的路径和版本会在设置里给用户看，点了「连接」才会用。
export async function findClaude({home=homedir(),path=process.env.PATH??'',override=process.env.WRITETASTE_CLAUDE_BIN}={}){
  if(!['darwin','linux'].includes(process.platform))return null;
  const nvm=join(home,'.nvm/versions/node'), nodes=(await readdir(nvm).catch(()=>[])).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
  const places=override!==undefined?[override]:[join(home,'.local/bin/claude'),join(home,'.claude/local/claude'),'/opt/homebrew/bin/claude','/usr/local/bin/claude',
    ...path.split(delimiter).filter(isAbsolute).map(p=>join(p,'claude')),...nodes.map(v=>join(nvm,v,'bin/claude')),join(home,'.volta/bin/claude'),join(home,'.bun/bin/claude')];
  let old=null, hollow=null;
  for(const place of new Set(places)){
    if(!isAbsolute(place))continue;
    if(!hollow&&await broken(place)){hollow={path:place,version:null,ready:false,broken:true};continue;}
    if(!await trusted(place))continue;
    const version=await versionOf(place);
    if(!version)continue;
    if(newer(version,MINIMUM))return {path:place,version,ready:true};
    old??={path:place,version,ready:false};
  }
  return old??hollow;
}
export const flags=(system,schema)=>['-p','--output-format','stream-json','--verbose','--no-session-persistence','--restricted','--setting-sources','','--strict-mcp-config',
  '--mcp-config','{"mcpServers":{}}','--tools','','--disallowedTools','mcp__*','--disable-slash-commands','--settings','{"disableAllHooks":true,"enabledPlugins":{}}',
  '--model',MODEL,'--effort','low','--system-prompt',system,'--json-schema',JSON.stringify(schema)];

export const claudeRunner=({path,version})=>({
  id:'claude',label:'Claude Code',version,path,
  async run({system,input,schema},signal){
    const cwd=await mkdtemp(join(tmpdir(),'writetaste-run-'));
    try{return await call(path,flags(system,schema),{cwd,input,signal});}
    finally{await rm(cwd,{recursive:true,force:true});}
  }
});
function reason(event){
  const text=String(event.result??event.errors?.join(' ')??''), code=event.api_error_status;
  if(code===429||/(?:usage|rate|hit your|reached).{0,24}limit|limit.{0,24}(?:reached|resets)/i.test(text))return 'runner-limit';
  if(code===401||code===403||/not logged in|log ?in|sign(?:ed)? in|authenticat|invalid api key|oauth/i.test(text))return 'runner-signed-out';
  return 'runner-failed';
}
export function call(binary,args,{cwd,input,signal,timeout=120_000}){
  return new Promise((ok,fail)=>{
    if(signal?.aborted)return fail(Error('cancelled'));
    const child=spawn(binary,args,{cwd,env:environment(binary),detached:true,stdio:['pipe','pipe','ignore']});
    let rest='', size=0, checked=false, settled=false;
    const kill=()=>{try{process.kill(-child.pid,'SIGKILL');}catch{}};
    const end=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);kill();error?fail(Error(error)):ok(value);};
    const abort=()=>end('cancelled'), timer=setTimeout(()=>end('runner-timeout'),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    const read=line=>{
      if(!line.trim())return;
      let event;try{event=JSON.parse(line);}catch{return end('runner-invalid-response');}
      if(event.type==='system'&&event.subtype==='init'){
        // 隔离参数哪天失效了，这里先停下，不等它动手。
        if(!Array.isArray(event.tools)||event.tools.some(t=>!harmless.has(t))||event.mcp_servers?.length)return end('runner-unsafe');
        checked=true;return;
      }
      if(event.type!=='result')return;
      if(event.is_error)return end(reason(event));
      if(!checked)return end('runner-unsafe');
      if(!event.structured_output||typeof event.structured_output!=='object')return end('runner-invalid-response');
      end(null,{output:event.structured_output,model:Object.keys(event.modelUsage??{})[0]??null,ms:event.duration_ms??null,
        tokens:[(event.usage?.input_tokens??0)+(event.usage?.cache_creation_input_tokens??0)+(event.usage?.cache_read_input_tokens??0),event.usage?.output_tokens??0],usd:event.total_cost_usd??null});
    };
    child.stdin.on('error',()=>{});child.stdin.end(input);
    child.stdout.setEncoding('utf8').on('data',chunk=>{
      size+=chunk.length;if(size>2_000_000)return end('runner-invalid-response');
      const lines=(rest+chunk).split('\n');rest=lines.pop();lines.forEach(read);
    });
    child.on('error',()=>end('runner-unavailable'));
    child.on('close',()=>{read(rest);end('runner-failed');});
  });
}
