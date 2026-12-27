// 替换 web/state.js 里读写本机服务的部分，其余沿用应用本身的代码。
import data from 'virtual:demo-data';
import { useRoom as useAppRoom } from '../web/state.js';
export { pages, tz, monitor } from '../web/state.js';
export async function api(path){
  const [page,query='']=path.split('?'), kept=query.split('&').filter(part=>part&&!part.startsWith('tz=')).join('&');
  const found=data[page+(kept&&'?'+kept)];
  if(!found)throw Error('demo');
  return structuredClone(found);
}
export function useRoom(){
  const room=useAppRoom();
  room.boot=async()=>{room.settings={ready:true,revision:0,sourceIds:[],runner:null};room.ready=true;};
  return room;
}
