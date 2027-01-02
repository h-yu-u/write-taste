// OpenCode：用用户自己在里面登录和选好的模型，不读也不存登录信息。
// 单独给它一个什么都不准用的角色；插件不启用，MCP 不启动，用完不留会话。1.x 和 2.x 的做法不一样。
import { randomBytes } from 'node:crypto';
import { lstat, mkdir } from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { apart, converse, environment as clean, jsonIn, newer, output, places, reason, search, supported } from './cli.mjs';

export const MINIMUM='1.14.22';
const second=version=>newer(version,'2.0.0');
// 2.x 里只在 2.5.1 以后试过。
const enough=version=>newer(version,second(version)?'2.5.1':MINIMUM);
const own=/^(?:XDG_(?:CONFIG|DATA|STATE|CACHE)_HOME|OPENCODE_CONFIG|OPENCODE_CONFIG_DIR|\w+_API_KEY|ANTHROPIC_\w+|AWS_\w+|GOOGLE_\w+|AZURE_\w+)$/;
export const environment=(binary,from)=>({...clean(binary,own,from),OPENCODE_PURE:'1',OPENCODE_DISABLE_PROJECT_CONFIG:'1',OPENCODE_DISABLE_CLAUDE_CODE:'1',OPENCODE_DISABLE_EXTERNAL_SKILLS:'1',
  OPENCODE_DISABLE_AUTOUPDATE:'1',OPENCODE_DISABLE_MODELS_FETCH:'1',OPENCODE_DISABLE_LSP_DOWNLOAD:'1'});
export async function findOpenCode({override=process.env.WRITETASTE_OPENCODE_BIN,...where}={}){
  if(!supported())return null;
  return search(await places('opencode',['.opencode/bin/opencode','.local/bin/opencode'],{...where,override}),environment,(_,version)=>enough(version));
}
// 它不能规定返回格式，只好写在说明里，拿回来再核对。
const words=(system,schema)=>system+'\n\n只返回一个 JSON 对象，前后不写别的字，也不用代码块。格式：'+JSON.stringify(schema);
const still={share:'disabled',autoupdate:false};

// 1.x：MCP 只能按名字逐个关；会话写进临时数据库，随临时文件夹一起删。
export const settings=(system,schema,servers=[])=>({...still,snapshot:false,mcp:Object.fromEntries(servers.map(name=>[name,{enabled:false}])),
  agent:{writetaste:{mode:'primary',permission:{'*':'deny'},prompt:words(system,schema)}}});
async function servers(path,env){
  // 只取名字，别的设置不看也不留。
  try{return Object.keys(JSON.parse(await output(path,['debug','config'],env)).mcp??{});}catch{return [];}
}
async function first(path,cwd,{system,schema}){
  const env={...environment(path),OPENCODE_DB:join(cwd,'session.db')};
  return {args:['run','--pure','--format','json','--agent','writetaste','--title','WriteTaste','--dir',cwd],env:{...env,OPENCODE_CONFIG_CONTENT:JSON.stringify(settings(system,schema,await servers(path,env)))}};
}
// 2.x：读 MCP、技能、AGENTS.md 和提供工具的部分都是内置插件，可以整类关掉。登录存在它自己的数据库里，不能换库，所以会话用完再删。
// 一定要 --standalone：平时常驻的那个服务收不到这些设置。
export const settings2=(system,schema)=>({...still,snapshots:false,plugins:['-*','opencode.*',...['config.mcp','config.instruction','config.skill','tool.*','tools.*'].map(name=>'-opencode.'+name)],
  agents:{writetaste:{mode:'primary',permissions:[{action:'*',resource:'*',effect:'deny'}],system:words(system,schema)}}});
function later(path,{system,schema}){
  const id='ses_'+randomBytes(13).toString('hex'), env={...environment(path),OPENCODE_CONFIG_CONTENT:JSON.stringify(settings2(system,schema))};
  return {args:['run','--standalone','--format','json','--agent','writetaste','--title','WriteTaste','--archived','--session',id],env,after:()=>output(path,['session','delete',id,'--standalone'],env)};
}
// 它会给每个用过的文件夹记一个项目，所以 2.x 固定用同一个空文件夹，不让它的项目列表越来越长。
async function same(other){
  const {uid}=userInfo(), dir=join(tmpdir(),'writetaste-opencode-'+uid);
  try{await mkdir(dir,{recursive:true,mode:0o700});const info=await lstat(dir);return info.isDirectory()&&info.uid===uid?dir:other;}catch{return other;}
}
export const openCodeRunner=({path,version})=>({
  id:'opencode',label:'OpenCode',version,path,
  run:({input,...request},signal)=>apart(async cwd=>{
    if(!second(version)){const {args,env}=await first(path,cwd,request);return call(path,args,{cwd,input,signal,env});}
    const {args,env,after}=later(path,request);
    try{return await call(path,args,{cwd:await same(cwd),input,signal,env});}finally{await after();}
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
