// 看画面用的演示：虚构会话加脚本模拟的主题。不读取本机会话，不调用任何 AI；退出时删除临时数据。
import { serve } from '@hono/node-server';
import { spawn } from 'node:child_process';
import { mkdir,mkdtemp,realpath,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/http.mjs';
import { makeSources } from '../server/sources.mjs';

const DAY=86400000,DAYS=30,base=await realpath(await mkdtemp(join(tmpdir(),'wt-demo-'))),home=join(base,'home'),folder=join(home,'.claude/projects/demo');
const jitter=(day,k)=>{const v=Math.sin(day*12.9898+k*78.233)*43758.5453;return (v-Math.floor(v))*2-1;};
const topics={
  研发效率:(t,d)=>9*(1-t)**1.7+2.2*jitter(d,1), 产品探索:(t,d)=>.8+4.6*Math.sin(Math.PI*t)**1.4+1.6*jitter(d,2),
  阅读:(t,d)=>2.4+1.6*jitter(d,3), 生活:(t,d)=>.8+7*t**2+1.9*jitter(d,4)
};
await mkdir(folder,{recursive:true});
let id=0;
for(let ago=DAYS-1;ago>=0;ago--)for(const [k,[topic,amount]] of Object.entries(topics).entries()){
  const count=Math.round(Math.max(.5,amount((DAYS-1-ago)/(DAYS-1),ago)));
  for(let i=0;i<count;i++,id++){
    const row={type:'user',sessionId:'demo-'+id,uuid:'demo-'+id,timestamp:new Date(Date.now()-ago*DAY-(4-k)*600_000-i*20_000).toISOString(),message:{role:'user',content:[{type:'text',text:'演示：'+topic}]}};
    await writeFile(join(folder,id+'.jsonl'),JSON.stringify(row)+'\n');
  }
}
const runner={id:'demo',label:'模拟主题',version:'demo',async run({input}){
  return {output:{items:JSON.parse(input).sources.map(e=>({kind:'topic',label:e.body.slice(3),scope:'',text:'模拟主题',at:'',stance:'neutral',refs:[{id:e.id,quote:e.body}]}))}};
}};
const app=createApp({dir:join(base,'db'),dist:join(dirname(dirname(fileURLToPath(import.meta.url))),'dist'),sources:makeSources(home).slice(0,1),assistant:{id:'demo',find:async()=>({path:'demo',version:'demo',ready:true}),runner:()=>runner},demo:true});
const settled=async job=>{while(['queued','running'].includes(app.js.find(job).status))await new Promise(ok=>setTimeout(ok,50));};
await settled(app.js.configure({sourceIds:['claude'],revision:0,key:'demo-import-0001'}).id);
app.js.connect('demo','demo');await settled(app.js.analyze());
const server=await new Promise(ok=>{const s=serve({fetch:app.app.fetch,hostname:'127.0.0.1',port:0},()=>ok(s));});
const origin='http://127.0.0.1:'+server.address().port;app.bind(origin);
const url=origin+'/attention#ticket='+app.issue();
if(process.argv.includes('--open')&&process.platform==='darwin'){spawn('open',[url],{stdio:'ignore'});console.log('演示已在浏览器打开。按 Ctrl+C 停止。');}
else console.log('在本机浏览器打开（链接 60 秒内有效）：\n'+url);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{server.closeAllConnections?.();server.close();await app.close();await rm(base,{recursive:true,force:true});process.exit();});
