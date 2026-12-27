<script setup>
import { computed,ref } from 'vue';
import { area, curveMonotoneX, stack, stackOffsetSilhouette } from 'd3-shape';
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
const river=computed(()=>{
  const data=props.data;if(!data?.series?.length)return null;
  const names=data.legend.map(i=>i.label), rows=data.series;
  const vectors=stack().keys(names).value((d,k)=>d.counts[k]||0).offset(stackOffsetSilhouette)(rows);
  const max=Math.max(1,...rows.map(d=>Object.values(d.counts).reduce((x,y)=>x+y,0)));
  const X=i=>30+i*900/Math.max(1,rows.length-1);
  const draw=area().defined(d=>!d.data.gap).x((_,i)=>X(i)).y0(d=>133-d[0]*220/max).y1(d=>133-d[1]*220/max).curve(curveMonotoneX);
  return {rows,X,paths:vectors.map((v,i)=>({path:draw(v),...data.legend[i]})),labels:[0,.25,.5,.75,1].map(n=>Math.round(n*(rows.length-1)))};
});
function showDay(index){day.value=index;}
</script>

<template>
  <div v-if="kind==='river'&&river" class="river-chart" @pointerleave="day=null">
    <svg viewBox="0 0 960 282" role="img" aria-label="按日期展示会话数量">
      <defs><filter id="rivergrain"><feTurbulence baseFrequency=".27" numOctaves="3" result="t"/><feColorMatrix in="t" type="saturate" values="0"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="soft-light"/></filter></defs>
      <path d="M30 255H930" stroke="#d8dbc9"/>
      <path v-for="p in river.paths" :key="p.label" :d="p.path" :fill="p.color" stroke="#f7f1e5" stroke-width=".7" filter="url(#rivergrain)"/>
      <g v-for="i in river.labels" :key="i"><text :x="river.X(i)" y="274" text-anchor="middle">{{river.rows[i].day.slice(5).replace('-','.')}}</text></g>
      <path v-if="day!==null" :d="'M'+river.X(day)+' 12V255'" stroke="#183c2c" stroke-dasharray="3 4"/>
      <rect v-for="(d,i) in river.rows" :key="d.day" :x="river.X(i)-450/Math.max(1,river.rows.length-1)" y="0" :width="900/Math.max(1,river.rows.length-1)" height="254" fill="transparent" @pointerenter="showDay(i)" @click="showDay(i)"/>
    </svg>
    <div class="chart-tools"><input type="range" min="0" :max="river.rows.length-1" :value="day??river.rows.length-1" aria-label="查看日期的会话数" @input="showDay(Number($event.target.value))" @keydown.esc="day=null">
    <div class="legend" aria-label="主题图例"><span v-for="i in data.legend" :key="i.label"><i :style="{background:i.color}"/>{{i.label}}</span></div></div>
    <output v-if="day!==null" class="chart-tip" aria-live="polite"><b>{{river.rows[day].day}}</b> <span v-if="river.rows[day].gap">来源当前不可用，记录可能不完整</span><span v-else-if="!Object.keys(river.rows[day].counts).length">0 段会话</span><span v-for="(v,k) in river.rows[day].counts" :key="k">{{k}} {{v}} 段</span><button aria-label="收起日期详情" @click="day=null">×</button></output>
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
