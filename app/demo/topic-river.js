// 仅官网示例使用设计稿曲线；本机应用的河流算法不变。
import { layout as base } from '../web/river.js';
import { contours, edgeAt } from './topic-data.mjs';
export { lift, paint } from '../web/river.js';
export function layout(data,w,h,top){
  if(!data.showcase)return base(data,w,h,top);
  const n=Math.max(96,Math.ceil(w/5)),s=(h-32)/(855-300),Y=y=>27+(y-300)*s;
  const X=i=>i/Math.max(1,data.series.length-1)*w;
  const labelX=[.145,.56,.415,.88];
  const bands=data.legend.map((topic,index)=>{
    const topAt=t=>Y(edgeAt(contours[index],t)),bottomAt=t=>Y(edgeAt(contours[index+1],t));
    const t=labelX[index];
    return {...topic,edge:Array.from({length:n+1},(_,k)=>({x:k/n*w,top:topAt(k/n),bottom:bottomAt(k/n),gap:false})),
      tag:{x:t*w,y:(topAt(t)+bottomAt(t))/2,size:w<500?Math.max(15,Math.min(20,w*.05)):Math.min(42,w*.027)}};
  });
  const i=data.series.findIndex(row=>row.day===data.marker?.day),t=i/Math.max(1,data.series.length-1);
  const mark=i<0?null:{x:X(i),y:Y(edgeAt(contours[3],t)+24),top:Y(edgeAt(contours[0],t)),bottom:Y(edgeAt(contours[4],t)),label:data.marker.label};
  return {w,h,X,bands,mark};
}
