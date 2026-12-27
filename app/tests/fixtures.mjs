import { mkdir,writeFile } from 'node:fs/promises';
import { join,dirname } from 'node:path';
const timestamp=(day=0)=>new Date(Date.now()-day*86400000).toISOString();
const line=body=>JSON.stringify(body)+'\n';
export const claudeUser=(id,text,day=0)=>({type:'user',sessionId:id,uuid:id+'-ev',timestamp:timestamp(day),message:{role:'user',content:[{type:'text',text}]}});
export async function seed(home,countClaude=72,countCodex=48){
  for(let i=0;i<countClaude;i++){
    const base=join(home,'.claude','projects','demo',i+'.jsonl');await mkdir(dirname(base),{recursive:true});
    await writeFile(base,line(claudeUser('claude-'+i,'关于产品设计，我希望让用户自己选择推理工具。',i%18))+
      line({type:'assistant',timestamp:timestamp(),message:{role:'assistant',content:[{type:'text',text:'助手的建议不得计入'}]}}));
  }
  for(let i=0;i<countCodex;i++){
    const base=join(home,'.codex','sessions','2026','12','27','rollout-'+i+'.jsonl');await mkdir(dirname(base),{recursive:true});
    await writeFile(base,line({type:'session_meta',payload:{id:'codex-'+i}})+line({type:'response_item',timestamp:timestamp(i%18),
      payload:{type:'message',role:'user',content:[{type:'input_text',text:'我希望用户自行选择导入范围。'}]}})+
      line({type:'response_item',timestamp:timestamp(),payload:{type:'message',role:'user',content:[{type:'input_text',text:'<environment_context>测试注入</environment_context>'}]}}));
  }
  // An unverified Harness with 16 files must never be probed or imported.
  for(let i=0;i<16;i++){const base=join(home,'.gemini','sessions',i+'.jsonl');await mkdir(dirname(base),{recursive:true});await writeFile(base,line(claudeUser('other-'+i,'不应导入')));}
}
