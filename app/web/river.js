// 河流的几何与笔触。数据只决定每条色带的厚度；起伏的中线与线条是装饰，不携带数据。
import { stack, stackOffsetWiggle, stackOrderReverse } from 'd3-shape';

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
// 固定种子的平滑噪声，约在 -1 到 1 之间；同一份数据每次画出来都一样。
const lattice=(i,j)=>{let h=Math.imul(i,374761393)^Math.imul(j,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/2147483648-1;};
export function noise(x,y=0){
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
  return (lattice(i,j)*(1-a)+lattice(i+1,j)*a)*(1-b)+(lattice(i,j+1)*(1-a)+lattice(i+1,j+1)*a)*b;
}
// 相邻几天加权平均。只在窗口内、非缺失的日期之间进行，不把缺失当成零。
export function smooth(rows,names,at,sigma){
  let weight=0;const sum=Object.fromEntries(names.map(n=>[n,0]));
  const near=clamp(Math.round(at),0,rows.length-1);
  if(rows[near].gap)return null;
  let from=near,to=near;
  while(from>0&&!rows[from-1].gap)from--;
  while(to<rows.length-1&&!rows[to+1].gap)to++;
  for(let i=from;i<=to;i++){
    const w=Math.exp(-((i-at)**2)/(2*sigma*sigma));weight+=w;
    for(const n of names)sum[n]+=w*(rows[i].counts[n]||0);
  }
  for(const n of names)sum[n]/=weight;
  return sum;
}
export function layout(data,w,h,top){
  const rows=data.series,last=Math.max(1,rows.length-1),names=data.legend.map(i=>i.label);
  const sigma=clamp(rows.length*.05,.6,4),n=Math.max(60,Math.ceil(w/5));
  const samples=Array.from({length:n+1},(_,k)=>{const s=smooth(rows,names,k/n*last,sigma);return {x:k/n*w,gap:!s,...Object.fromEntries(names.map((name,i)=>['b'+i,s?.[name]??0]))};});
  const layers=stack().keys(names.map((_,i)=>'b'+i)).order(stackOrderReverse).offset(stackOffsetWiggle)(samples);
  const peak=Math.max(.001,...samples.map(s=>names.reduce((a,_,i)=>a+s['b'+i],0)));
  // 中线：保留河流算法的走向，去掉整体斜率，再加一点缓慢起伏。
  const mid=samples.map((_,k)=>(Math.min(...layers.map(l=>l[k][0]))+Math.max(...layers.map(l=>l[k][1])))/2);
  const bed=samples.map((s,k)=>{const t=k/n,line=mid[0]+(mid[n]-mid[0])*t;
    return mid[k]-clamp((mid[k]-line)*.7,-peak*.16,peak*.16)-peak*(.03*Math.sin(s.x/w*Math.PI*4.4+.9)+.02*Math.sin(s.x/w*Math.PI*9.6)+.1*(.5-t));});
  const low=Math.min(...layers.flatMap(l=>l.map((d,k)=>d[0]-bed[k]))),high=Math.max(...layers.flatMap(l=>l.map((d,k)=>d[1]-bed[k])));
  const unit=(h-top)/(high-low),Y=(v,k)=>top+(high-(v-bed[k]))*unit;
  const bands=layers.map((l,i)=>({...data.legend[i],edge:l.map((d,k)=>({x:samples[k].x,top:Y(d[1],k),bottom:Y(d[0],k),gap:samples[k].gap}))}));
  const X=i=>i/last*w,at=x=>clamp(Math.round(x/w*n),0,n);
  let mark=null;const index=data.marker?rows.findIndex(d=>d.day===data.marker.day):-1,home=bands.find(b=>b.label===data.marker?.topic);
  if(index>=0&&home){const x=X(index),k=at(x),all=bands.map(b=>b.edge[k]);
    mark={x,y:(home.edge[k].top+home.edge[k].bottom)/2,top:Math.min(...all.map(e=>e.top)),bottom:Math.max(...all.map(e=>e.bottom)),label:data.marker.label};}
  for(const b of bands)b.tag=place(b,w,mark?.x??null);
  return {w,h,X,bands,mark};
}
// 在色带里找放得下名字的宽处；放不下的留给图例。
function place(band,w,avoid){
  const units=[...band.label].reduce((n,c)=>n+(c.charCodeAt(0)>255?1.06:.6),0),pad=w<680?14:w*.05,step=band.edge[1].x-band.edge[0].x;
  let best=null;
  for(const size of w<680?[24,20,17,14]:[36,32,27,22,18,15]){
    const half=units*size/2,reach=Math.ceil(half/step);
    for(let k=reach;k<band.edge.length-reach;k++){
      const {x}=band.edge[k];
      if(x-half<pad||x+half>w-pad||(avoid!==null&&Math.abs(x-avoid)<half+14))continue;
      let top=-1e9,bottom=1e9,gap=false;
      for(let j=k-reach;j<=k+reach;j++){const e=band.edge[j];top=Math.max(top,e.top);bottom=Math.min(bottom,e.bottom);gap||=e.gap;}
      const room=bottom-top;
      // 稍微偏向中间，不贴着边。
      const score=room-Math.abs(x/w-.5)*size*.9;
      if(!gap&&room>=size*1.45&&(!best||score>best.score))best={x,y:(top+bottom)/2,size,score};
    }
    if(best)return best;
  }
  return null;
}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const mix=(hex,to,t)=>rgb(hex).map((c,i)=>Math.round(c+(to[i]-c)*t)).join(',');
// 暗色页面上，太深的色带会陷进背景里，提亮一些；颜色和标签的对应不变。
export const lift=hex=>'#'+mix(hex,[150,205,165],Math.max(0,.34-Math.max(...rgb(hex))/255*.36)).split(',').map(n=>Number(n).toString(16).padStart(2,'0')).join('');
const runs=edge=>{const out=[];let run=[];for(const e of edge){if(e.gap){if(run.length>1)out.push(run);run=[];}else run.push(e);}if(run.length>1)out.push(run);return out;};
const curve=(ctx,points)=>{points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));};

export function paint(ctx,river){
  river.bands.forEach((band,index)=>{for(const run of runs(band.edge))paintBand(ctx,band,run,index*37+5,index===0);});
}
function paintBand(ctx,band,edge,seed,first){
  const outline=()=>{ctx.beginPath();curve(ctx,edge.map(e=>[e.x,e.top]));for(let i=edge.length-1;i>=0;i--)ctx.lineTo(edge[i].x,edge[i].bottom);ctx.closePath();};
  const light=mix(band.color,[255,240,205],.62),dark=rgb(band.color).map(c=>Math.round(c*.5)).join(',');
  const glow=rgb(band.color).map(c=>Math.min(255,Math.round(c*1.45+10))).join(',');
  const topmost=Math.min(...edge.map(e=>e.top)),lowest=Math.max(...edge.map(e=>e.bottom));
  ctx.save();outline();ctx.fillStyle=band.color;ctx.fill();ctx.clip();
  // 明暗：缓慢变化的大块阴影与亮部。
  for(let x=edge[0].x-60;x<edge.at(-1).x+60;x+=46)for(let y=topmost-40;y<lowest+40;y+=34){
    const n=noise(x/210+seed,y/85+seed),r=95,g=ctx.createRadialGradient(x,y,0,x,y,r),tone=n>0?glow:dark,a=Math.abs(n)*(n>0?.13:.13);
    g.addColorStop(0,`rgba(${tone},${a})`);g.addColorStop(1,`rgba(${tone},0)`);ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  // 线条：靠上沿顺着上沿走，靠下沿顺着下沿走，中间汇合、散开，也会没入边界。
  const gap=4.8,start=edge[0].x;
  const height=Math.max(...edge.map(e=>e.bottom-e.top)),half=Math.ceil(height/gap/2)+14;
  ctx.lineCap='butt';
  for(let k=-half;k<=half;k++)for(const kind of [0,1]){
    const v=(k+kind*.5)*gap;
    const path=edge.map(e=>{
      const thick=e.bottom-e.top,middle=(e.top+e.bottom)/2;
      const drift=46*noise(e.x/230+seed,v/120+seed)+13*noise(e.x/90+seed*2,v/52);
      return {x:e.x,y:middle+v+drift*Math.min(1,thick/70),in:thick>0};
    });
    for(let i=0;i<path.length-1;i+=3){
      const p=path.slice(i,i+4),{x,y}=p[0],e=edge[i];
      if(y<e.top-12||y>e.bottom+12)continue;
      const strength=.5+.5*noise((x-start)/70+k*3.1,k*1.7+seed),fine=.5+.5*noise(x/16,k*5.3+seed);
      ctx.beginPath();curve(ctx,p.map(q=>[q.x,q.y]));
      ctx.strokeStyle=kind?`rgba(${dark},${.09+.21*strength})`:`rgba(${light},${.14+.62*strength*(.5+.5*fine)})`;
      ctx.lineWidth=kind?1.6:.5+.6*strength;ctx.stroke();
    }
  }
  // 纸面颗粒：短促的小笔触。
  const area=(edge.at(-1).x-start)*(lowest-topmost),flecks=Math.min(5000,area/70);
  for(let i=0;i<flecks;i++){
    const x=start+(lattice(i,seed)+1)/2*(edge.at(-1).x-start),y=topmost+(lattice(i,seed+1)+1)/2*(lowest-topmost),l=1+2.5*(lattice(i,seed+2)+1)/2;
    ctx.strokeStyle=lattice(i,seed+3)>0?`rgba(${light},.22)`:`rgba(${dark},.2)`;ctx.lineWidth=.8;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+l,y-l*.35);ctx.stroke();
  }
  ctx.restore();
  // 上沿一道浅色勾边，把相邻色带分开；最上面一条贴着纸面，用同色系的淡边。没有会话的日子不画线。
  ctx.strokeStyle=first?`rgba(${glow},.8)`:`rgba(${mix(band.color,[255,240,205],.78)},.9)`;ctx.lineWidth=first?1:1.5;
  for(const part of runs(edge.map(e=>({...e,gap:e.bottom-e.top<1.2})))){ctx.beginPath();curve(ctx,part.map(e=>[e.x,e.top+.6]));ctx.stroke();}
}
