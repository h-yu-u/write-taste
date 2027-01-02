// Codex：用用户自己的登录，不读也不存登录信息。
// 它没有「一个工具都不带」的开关，所以把会动手的逐个关掉，只读沙箱兜底；真用了任何工具，马上停下。
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apart, converse, environment as clean, jsonIn, newer, output, places, reason, search, supported } from './cli.mjs';

// 从这一版起，它每用一个工具都会说出来，才能及时停下。
export const MINIMUM='0.179.0';
const own=/^(?:CODEX_HOME|CODEX_API_KEY|CODEX_CA_CERTIFICATE)$/;
export const environment=(binary,from)=>clean(binary,own,from);
// 每个版本的功能名字不一样，写了不认识的会报错，所以先问它有哪些。
const tools=['shell_tool','unified_exec','apps','plugins','hooks','view_image','goals','sleep_tool','tool_suggest','image_generation','browser_use','computer_use','multi_agent','memories','model_catalog_lookup'];
export async function features(path){
  const list=new Set((await output(path,['features','list'],environment(path)))?.split('\n').map(l=>l.trim().split(/\s+/)[0]));
  return list.has('shell_tool')?tools.filter(t=>list.has(t)):null;
}
export async function findCodex({override=process.env.WRITETASTE_CODEX_BIN,...where}={}){
  if(!supported())return null;
  return search(await places('codex',['.local/bin/codex'],{...where,override}),environment,async(path,version)=>newer(version,MINIMUM)&&Boolean(await features(path)));
}
export const flags=(off,cwd)=>['exec','--json','--ephemeral','--ignore-user-config','--ignore-rules','--skip-git-repo-check','--sandbox','read-only','-C',cwd,'--no-subagents',
  ...off.flatMap(f=>['--disable',f]),
  ...['web_search="disabled"','model_reasoning_effort="low"','project_doc_max_bytes=0','include_permissions_instructions=false','include_environment_context=false','include_apps_instructions=false',
    'include_collaboration_mode_instructions=false','skills.include_instructions=false','model_instructions_file='+JSON.stringify(join(cwd,'rules.md'))].flatMap(c=>['-c',c]),
  '--output-schema',join(cwd,'schema.json'),'-'];

export const codexRunner=({path,version})=>({
  id:'codex',label:'Codex',version,path,
  run:({system,input,schema},signal)=>apart(async cwd=>{
    const off=await features(path);
    if(!off)throw Error('runner-unavailable');
    await writeFile(join(cwd,'rules.md'),system);await writeFile(join(cwd,'schema.json'),JSON.stringify(schema));
    return call(path,flags(off,cwd),{cwd,input,signal});
  })
});
const quiet=new Set(['agent_message','reasoning','todo_list','error']);
export function call(binary,args,options){
  const start=Date.now();let said='', problem='';
  return converse(binary,args,{env:environment(binary),...options},(event,end)=>{
    if(event?.type==='item.started'||event?.type==='item.updated'||event?.type==='item.completed'){
      if(!quiet.has(event.item?.type))return end('runner-unsafe');
      if(event.type==='item.completed'&&event.item.type==='agent_message')said=event.item.text??'';
    }
    // error 也可能只是断线重连，最后成没成看 turn.failed 或有没有答完。
    if(event?.type==='error')problem=String(event.message??'');
    if(event?.type==='turn.failed')return end(reason(String(event.error?.message??problem)));
    if(event?.type==='turn.completed'){
      const value=jsonIn(said);
      if(!value)return end('runner-invalid-response');
      end(null,{output:value,model:null,ms:Date.now()-start,tokens:[event.usage?.input_tokens??0,event.usage?.output_tokens??0],usd:null});
    }
    if(event===null&&problem)end(reason(problem));
  });
}
