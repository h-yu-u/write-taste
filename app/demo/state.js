// 替换 web/state.js 里读写本机服务的部分，其余沿用应用本身的代码。
import data from 'virtual:demo-data';
import { monitor as follow, useRoom as useAppRoom } from '../web/state.js';
import { around, recall } from '../server/recall.mjs';
import { urgent } from '../server/ask.mjs';
import { OPEN } from '../server/open.mjs';
export { pages, tz } from '../web/state.js';
// 「聊一聊」和应用用同一份代码，在浏览器里从虚构的记录找原话；日期按北京时间。
const rows=data.rows.map(([key,at,source,body,talk])=>({key,at,source,body,talk})), now=Date.parse('2026-12-27T20:00:00+08:00');
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
let count=0, asked='';
function look(question,extra){
  asked=question.replace(/\s+/g,' ').trim().slice(0,300);
  const found=recall(asked,rows,{format:at=>day.format(at),now,extra});
  return {id:String(++count),question:asked,urgent:urgent(asked),...found,chars:found.chars+[...asked].length,quotes:found.quotes.map((q,i)=>({...q,ref:i+1}))};
}
const plain=s=>s.replace(/[\s，。？！,.?!]/g,''), ready=()=>data.answers[Object.keys(data.answers).find(q=>plain(q)===plain(asked))];
export async function api(path,body){
  const [page,query='']=path.split('?'), params=new URLSearchParams(query);
  if(page==='now')return {past:data.now[(Number(params.get('skip'))||0)%data.now.length],linked:OPEN.includes('claude')?{id:'claude',label:'Claude Code'}:null,offered:OPEN.includes('claude')};
  if(page==='recall')return look(body.question,body.words);
  if(page==='around')return around(params.get('key'),rows,{format:at=>day.format(at)});
  if(page==='ask'&&ready())return {jobId:'ask'};
  const kept=query.split('&').filter(part=>part&&!part.startsWith('tz=')).join('&'), found=data[page+(kept&&'?'+kept)];
  if(!found)throw Error('demo');
  return structuredClone(found);
}
export async function monitor(id,...rest){
  if(id!=='ask')return follow(id,...rest);
  const {care,sentences}=ready();await new Promise(ok=>setTimeout(ok,900));
  return {status:'done',result:{care,sentences}};
}
export function useRoom(){
  const room=useAppRoom();
  room.boot=async()=>{room.settings={ready:true,revision:0,sourceIds:[],runner:null};room.ready=true;};
  return room;
}
