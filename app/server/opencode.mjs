// OpenCode：用用户自己在里面登录和选好的模型，不读也不存登录信息。
// 单独给它一个什么都不准用的角色；插件不加载，MCP 不启动，会话写进临时文件，用完就删。
import { join } from 'node:path';
import { apart, converse, environment as clean, jsonIn, newer, output, places, reason, search, supported } from './cli.mjs';

export const MINIMUM='1.14.22';
const own=/^(?:XDG_(?:CONFIG|DATA|STATE|CACHE)_HOME|OPENCODE_CONFIG|OPENCODE_CONFIG_DIR|\w+_API_KEY|ANTHROPIC_\w+|AWS_\w+|GOOGLE_\w+|AZURE_\w+)$/;
export const environment=(binary,from)=>({...clean(binary,own,from),OPENCODE_PURE:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',OPENCODE_DISABLE_EXTERNAL_SKILLS:'1',
  OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_LSP_DOWNLOAD:'1'});
export async function findOpenCode({override=process.env.WRITETASTE_OPENCODE_BIN,...where}={}){
  if(!supported())return null;
  return search(await places('opencode',['.opencode/bin/opencode','.local/bin/opencode'],{...where,override}),environment,(_,version)=>newer(version,MINIMUM));
}
// 它不能规定返回格式，只好写在说明里，拿回来再核对。
export const settings=(system,schema,servers=[])=>({share:'disabled',autoupdate:false,snapshot:false,mcp:Object.fromEntries(servers.map(name=>[name,{enabled:false}])),
  agent:{writetaste:{mode:'primary',permission:{'*':'deny'},prompt:system+'\n\n只返回一个 JSON 对象，前后不写别的字，也不用代码块。格式：'+JSON.stringify(schema)}}});
export const flags=cwd=>['run','--pure','--format','json','--agent','writetaste','--title','WriteTaste','--dir',cwd];
// 只取 MCP 的名字，好逐个关掉；别的设置不看也不留。
async function servers(path,env){
  try{return Object.keys(JSON.parse(await output(path,['debug','config'],env)).mcp??{});}catch{return [];}
}
export const openCodeRunner=({path,version})=>({
  id:'opencode',label:'OpenCode',version,path,
  run:({system,input,schema},signal)=>apart(async cwd=>{
    const env={...environment(path),OPENCODE_DB:join(cwd,'session.db')};
    return call(path,flags(cwd),{cwd,input,signal,env:{...env,OPENCODE_CONFIG_CONTENT:JSON.stringify(settings(system,schema,await servers(path,env)))}});
  })
});
export function call(binary,args,options){
  const start=Date.now(), tokens=[0,0];let said='';
  return converse(binary,args,{env:environment(binary),...options},(event,end)=>{
    const part=event?.part;
    if(event?.type==='tool_use')return end('runner-unsafe');
    if(event?.type==='error')return end(reason(JSON.stringify(event.error??''),event.error?.data?.statusCode));
    if(event?.type==='text')said+=part?.text??'';
    if(event?.type==='step_finish'){tokens[0]+=part?.tokens?.input??0;tokens[1]+=part?.tokens?.output??0;}
    // 没有单独的「答完了」，等它自己退出。
    if(event===null&&said){const value=jsonIn(said);end(value?null:'runner-invalid-response',value&&{output:value,model:null,ms:Date.now()-start,tokens,usd:null});}
  });
}
