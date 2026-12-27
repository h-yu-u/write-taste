<script setup>
import { computed,onMounted,onUnmounted,ref } from 'vue';
import { area, curveMonotoneX, line, stack, stackOffsetSilhouette } from 'd3-shape';
const props=defineProps({kind:String, data:Object, items:Array, selected:{type:Number,default:0}});
const emit=defineEmits(['select']); const day=ref(null);
const colors=['#9aa87d','#e9b580','#9eb5b9','#edcd80','#d0a19b'];
const tints=['#bfc7a7','#d5d8b2','#e0d4a6','#ead2a0','#eec488','#e9ad6d'];
function shape(x,y,r,seed=0){
  const p=Array.from({length:36},(_,i)=>{const a=i*Math.PI/18,d=r*(1+.06*Math.sin(i*.89+seed)+.022*Math.cos(i*1.71));return [x+Math.cos(a)*d,y+Math.sin(a)*d*.88];});
  const mids=p.map((a,i)=>a.map((x,k)=>(x+p[(i+1)%p.length][k])/2));
  return 'M'+mids.at(-1).join(',')+p.map((a,i)=>' Q'+a.join(',')+' '+mids[i].join(',')).join('')+'Z';
}
const wash=computed(()=>{
  const spots=[[133,168],[298,110],[346,244],[504,153],[618,201]];
  const list=props.items||[], high=Math.max(1,...list.map(i=>i.weight));
  return list.map((item,i)=>{const [x,y]=spots[i];return {...item,x,y,c:colors[i],path:shape(x,y,71+58*Math.sqrt(item.weight/high),i)};});
});
const nodes=computed(()=>{
  const occupied=[];
  return (props.items||[]).map((e,i)=>{
    const r=15+e.month*12;let a=(i*2.39996323)+(e.month*.42), x,y;
    for(let attempt=0;attempt<16;attempt++){
      x=210+Math.cos(a)*r;y=185+Math.sin(a)*r*.88;
      if(occupied.every(p=>Math.hypot(p.x-x,p.y-y)>22))break;
      a+=.53;
    }
    occupied.push({x,y});return {x,y,label:e.title};
  });
});
// 河流按实际像素宽度绘制，文字不随图形拉伸；厚度始终等于当天的会话数。
const frame=ref(null), width=ref(960);
let watcher=null;
const outside=event=>{if(!frame.value?.contains(event.target))day.value=null;};
onMounted(()=>{
  if(props.kind!=='river')return;
  watcher=new ResizeObserver(([entry])=>{if(entry.contentRect.width)width.value=Math.round(entry.contentRect.width);});
  watcher.observe(frame.value);document.addEventListener('pointerdown',outside);
});
onUnmounted(()=>{watcher?.disconnect();document.removeEventListener('pointerdown',outside);});
const river=computed(()=>{
  const data=props.data;if(!data?.series?.length)return null;
  const w=width.value, h=w<680?250:380, middle=h/2+14, names=data.legend.map(i=>i.label), rows=data.series, last=rows.length-1;
  const vectors=stack().keys(names).value((d,k)=>d.counts[k]||0).offset(stackOffsetSilhouette)(rows);
  const max=Math.max(1,...rows.map(d=>Object.values(d.counts).reduce((x,y)=>x+y,0)));
  const X=i=>i*w/Math.max(1,last), Y=n=>middle-n*(h-60)/max;
  const defined=d=>!d.data.gap;
  const at=data.marker?rows.findIndex(d=>d.day===data.marker.day):-1, band=at<0?null:vectors[names.indexOf(data.marker.topic)]?.[at];
  const bands=vectors.map((v,i)=>{
    const thick=Math.max(...v.map(d=>Y(d[0])-Y(d[1]))), count=Math.min(24,Math.floor(thick/7));
    const contour=t=>line().defined(defined).x((_,k)=>X(k)).y(d=>Y(d[0]+(d[1]-d[0])*t)).curve(curveMonotoneX)(v);
    return {...data.legend[i],path:area().defined(defined).x((_,k)=>X(k)).y0(d=>Y(d[0])).y1(d=>Y(d[1])).curve(curveMonotoneX)(v),
      lines:Array.from({length:count},(_,k)=>contour((k+1)/(count+1))),tag:place(v,data.legend[i].label,X,Y,w,band?X(at):null)};
  });
  const steps=w<480?[0,.5,1]:[0,.25,.5,.75,1];
  return {w,h,rows,X,bands,labels:[...new Set(steps.map(n=>Math.round(n*last)))],
    mark:band?{x:X(at),y:(Y(band[0])+Y(band[1]))/2,label:data.marker.label,flip:X(at)>w*.7}:null};
});
// 在色带上找放得下名字的最宽处；放不下的名字留在下方图例。
function place(v,label,X,Y,w,avoid){
  let best=null;
  const units=[...label].reduce((n,c)=>n+(c.charCodeAt(0)>255?1:.6),0);
  for(const size of [28,22,17,14]){
    const half=units*size/2+8;
    v.forEach((_,i)=>{
      const x=X(i);if(x-half<8||x+half>w-8||(avoid!==null&&Math.abs(x-avoid)<half+4))return;
      const near=v.filter((_,k)=>Math.abs(X(k)-x)<=half+w/Math.max(1,v.length-1)/2);
      if(near.some(d=>d.data.gap))return;
      const top=Math.max(...near.map(d=>Y(d[1]))),bottom=Math.min(...near.map(d=>Y(d[0]))),room=bottom-top;
      if(room>=size*1.25&&(!best||room>best.room))best={x,y:(top+bottom)/2,size,room};
    });
    if(best)return best;
  }
  return null;
}
const unnamed=computed(()=>river.value?.bands.filter(b=>!b.tag)??[]);
const detail=computed(()=>{
  const row=river.value?.rows[day.value];if(!row)return '';
  const counts=Object.entries(row.counts).map(([k,v])=>k+' '+v+' 段');
  return row.gap?'来源当前不可用，记录可能不完整':counts.join('，')||'0 段会话';
});
function step(delta){const last=river.value.rows.length-1;day.value=Math.min(last,Math.max(0,day.value===null?last:day.value+delta));}
</script>

<template>
  <div v-if="kind==='river'&&river" ref="frame" class="river-chart" @pointerleave="$event.pointerType==='mouse'&&(day=null)">
    <svg :viewBox="`0 0 ${river.w} ${river.h+44}`" :height="river.h+44" tabindex="0" role="slider" aria-label="按日期展示会话数量" aria-orientation="horizontal"
      aria-valuemin="0" :aria-valuemax="river.rows.length-1" :aria-valuenow="day??river.rows.length-1" :aria-valuetext="day===null?data.observation:river.rows[day].day+'，'+detail"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="day=0" @keydown.end.prevent="day=river.rows.length-1" @keydown.esc="day=null" @blur="day=null">
      <g v-for="b in river.bands" :key="b.label"><path :d="b.path" :fill="b.color" stroke="#f3e6c8" stroke-width=".8"/>
        <path v-for="(l,i) in b.lines" :key="i" :d="l" fill="none" stroke="#fff3d6" stroke-width=".6" opacity=".28"/></g>
      <text v-for="b in river.bands.filter(b=>b.tag)" :key="b.label" class="band-name" :x="b.tag.x" :y="b.tag.y+b.tag.size*.35" :font-size="b.tag.size" text-anchor="middle">{{b.label}}</text>
      <g v-if="river.mark" class="river-mark"><path :d="`M${river.mark.x} 26V${river.h+14}`"/><circle :cx="river.mark.x" :cy="river.mark.y" r="5"/>
        <text :x="river.mark.x+(river.mark.flip?-8:8)" y="18" :text-anchor="river.mark.flip?'end':'start'">{{river.mark.label}}</text></g>
      <path :d="`M0 ${river.h+14}H${river.w}`" stroke="#d8dbc9"/>
      <text v-for="(i,k) in river.labels" :key="i" class="tick" :x="k===0?16:k===river.labels.length-1?river.w-16:river.X(i)" :y="river.h+36" :text-anchor="k===0?'start':k===river.labels.length-1?'end':'middle'">{{river.rows[i].day.slice(5).replace('-','.')}}</text>
      <path v-if="day!==null" :d="`M${river.X(day)} 12V${river.h+14}`" stroke="#183c2c"/>
      <rect v-for="(d,i) in river.rows" :key="d.day" :x="river.X(i)-river.w/Math.max(1,river.rows.length-1)/2" y="0" :width="river.w/Math.max(1,river.rows.length-1)" :height="river.h+14" fill="transparent" @pointerenter="day=i" @click="day=i"/>
    </svg>
    <output v-if="day!==null" class="chart-tip" :class="{left:river.X(day)>river.w/2}" aria-live="off"><b>{{river.rows[day].day}}</b> <span>{{detail}}</span></output>
    <div v-if="unnamed.length" class="legend" aria-label="图例"><span v-for="i in unnamed" :key="i.label"><i :style="{background:i.color}"/>{{i.label}}</span></div>
  </div>
  <svg v-else-if="kind==='taste'" class="wash-chart" viewBox="0 0 725 370" role="group" aria-label="品味水彩调色盘">
    <defs><filter id="washgrain" width="130%" height="130%" x="-15%" y="-15%"><feTurbulence baseFrequency=".075" numOctaves="4" seed="5" result="f"/><feDisplacementMap in="SourceGraphic" in2="f" scale="20"/><feTurbulence baseFrequency=".25" numOctaves="3" seed="9"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="soft-light"/></filter></defs>
    <path v-for="(i,index) in wash" :key="i.label+i.scope" :d="i.path" :fill="i.c" :opacity="selected===index?.83:.52" filter="url(#washgrain)"/>
    <g v-for="(i,index) in wash" :key="i.label+i.scope" role="button" tabindex="0" :aria-pressed="selected===index" :aria-label="i.label" @click="emit('select',index)" @pointerenter="emit('select',index)" @keydown.enter="emit('select',index)" @keydown.space.prevent="emit('select',index)">
      <circle :cx="i.x" :cy="i.y" r="28" fill="transparent" :stroke="selected===index?'#375441':'transparent'" stroke-width="1" stroke-dasharray="2 5"/>
      <text :x="i.x" :y="i.y+6" text-anchor="middle">{{i.label}}</text>
    </g>
  </svg>
  <svg v-else-if="kind==='rings'" class="rings-chart" viewBox="0 0 420 370" role="group" aria-label="按月份排列的足迹">
    <defs><filter id="ringgrain" width="115%" height="115%" x="-7%" y="-7%"><feTurbulence baseFrequency=".085" numOctaves="3" seed="22" result="p"/><feDisplacementMap in="SourceGraphic" in2="p" scale="14"/></filter></defs>
    <path v-for="(c,i) in tints" :key="c" :d="shape(210,185,182-i*26,i)" :fill="c" filter="url(#ringgrain)" :opacity=".62+i*.05"/>
    <g v-for="(n,i) in nodes" :key="i" tabindex="0" role="button" :aria-pressed="i===selected" :aria-label="n.label" @click="emit('select',i)" @keydown.enter="emit('select',i)" @keydown.space.prevent="emit('select',i)">
      <circle :cx="n.x" :cy="n.y" r="13" fill="transparent"/>
      <circle :cx="n.x" :cy="n.y" :r="i===selected?6:3" stroke="#fff" stroke-width="1.7" :fill="i===selected?'#bc673e':'#426c56'"/>
    </g>
  </svg>
</template>
