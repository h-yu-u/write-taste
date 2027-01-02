// Claude Code：用用户自己的登录，不读也不存登录信息。
// 只让它看一段文字、按格式回几句话；个人指令、钩子、插件、MCP 和所有会动手的工具都不带。
import { readFile, realpath, stat } from 'node:fs/promises';
import { apart, converse, environment as clean, newer, places, reason, search, supported } from './cli.mjs';

export const MINIMUM='2.1.248', MODEL='sonnet';
// 回答里会多出这些内部工具，只用来按格式返回，不能读写文件、执行命令或上网。
const harmless=new Set(['StructuredOutput','DeferredToolPlaceholder']);
const own=/^(?:ANTHROPIC_\w+|AWS_\w+|GOOGLE_\w+|CLOUD_ML_REGION|CLAUDE_CONFIG_DIR|CLAUDE_CODE_USE_\w+|CLAUDE_CODE_OAUTH_TOKEN)$/i;
export const environment=(binary,from)=>({...clean(binary,own,from),CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'});
// npm 12 起默认不跑安装脚本，装完只剩一个占位文件。认出来，好告诉用户怎么补装。
const broken=async path=>{try{const info=await stat(await realpath(path));return info.isFile()&&info.size<4096&&/native binary not installed/.test(await readFile(path,'utf8'));}catch{return false;}};
export async function findClaude({override=process.env.WRITETASTE_CLAUDE_BIN,...where}={}){
  if(!supported())return null;
  const list=[];let hollow=null;
  for(const path of await places('claude',['.local/bin/claude','.claude/local/claude'],{...where,override}))
    if(!hollow&&await broken(path))hollow={path,version:null,ready:false,broken:true};else list.push(path);
  return await search(list,environment,(_,version)=>newer(version,MINIMUM))??hollow;
}
export const flags=(system,schema)=>['-p','--output-format','stream-json','--verbose','--no-session-persistence','--restricted','--setting-sources','','--strict-mcp-config',
  '--mcp-config','{"mcpServers":{}}','--tools','','--disallowedTools','mcp__*','--disable-slash-commands','--settings','{"disableAllHooks":true,"enabledPlugins":{}}',
  '--model',MODEL,'--effort','low','--system-prompt',system,'--json-schema',JSON.stringify(schema)];

export const claudeRunner=({path,version})=>({
  id:'claude',label:'Claude Code',version,path,
  run:({system,input,schema},signal)=>apart(cwd=>call(path,flags(system,schema),{cwd,input,signal}))
});
export function call(binary,args,options){
  let checked=false;
  return converse(binary,args,{env:environment(binary),...options},(event,end)=>{
    if(event?.type==='system'&&event.subtype==='init'){
      // 隔离参数哪天失效了，这里先停下，不等它动手。
      if(!Array.isArray(event.tools)||event.tools.some(t=>!harmless.has(t))||event.mcp_servers?.length)return end('runner-unsafe');
      checked=true;return;
    }
    if(event?.type!=='result')return;
    if(event.is_error)return end(reason(String(event.result??event.errors?.join(' ')??''),event.api_error_status));
    if(!checked)return end('runner-unsafe');
    if(!event.structured_output||typeof event.structured_output!=='object')return end('runner-invalid-response');
    end(null,{output:event.structured_output,model:Object.keys(event.modelUsage??{})[0]??null,ms:event.duration_ms??null,
      tokens:[(event.usage?.input_tokens??0)+(event.usage?.cache_creation_input_tokens??0)+(event.usage?.cache_read_input_tokens??0),event.usage?.output_tokens??0],usd:event.total_cost_usd??null});
  });
}
