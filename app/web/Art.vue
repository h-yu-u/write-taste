<script setup>
import { computed } from 'vue';
const props=defineProps({kind:String, items:Array, selected:{type:Number,default:0}});
const emit=defineEmits(['select']);
const colors=['#8fa873','#e8ac70','#8fb0b8','#e6c266','#cf938a','#b3a6c4','#7fa890','#8ea2c6','#a9bcc9','#c9b36e'];
// 颜色跟着标签走，换了排名也不变色。
const named=['简单','清楚','自然','真实','好看','周全','稳妥','灵活','自在','新意'];
const places=[[],[[362,185]],[[250,180],[486,196]],[[200,196],[392,126],[540,232]],[[176,186],[352,112],[404,270],[572,176]],[[150,180],[312,104],[340,268],[496,142],[610,244]]];
const tints=Array.from({length:6},(_,i)=>`var(--ring${i})`);
function shape(x,y,r,seed=0){
  const p=Array.from({length:36},(_,i)=>{const a=i*Math.PI/18,d=r*(1+.06*Math.sin(i*.89+seed)+.022*Math.cos(i*1.71));return [x+Math.cos(a)*d,y+Math.sin(a)*d*.88];});
  const mids=p.map((a,i)=>a.map((x,k)=>(x+p[(i+1)%p.length][k])/2));
  return 'M'+mids.at(-1).join(',')+p.map((a,i)=>' Q'+a.join(',')+' '+mids[i].join(',')).join('')+'Z';
}
const wash=computed(()=>{
  const list=(props.items||[]).slice(0,5), high=Math.max(1,...list.map(i=>i.weight)), used=new Set();
  const seed=label=>[...label].reduce((n,c)=>n+c.codePointAt(0),0);
  return list.map((item,i)=>{
    let slot=named.includes(item.label)?named.indexOf(item.label):seed(item.label)%colors.length;
    while(used.has(slot))slot=(slot+1)%colors.length;
    used.add(slot);
    const [x,y]=places[list.length][i], r=(list.length<3?96:70)+52*Math.sqrt(item.weight/high), s=seed(item.label)%7;
    return {...item,x,y,c:colors[slot],layers:[shape(x,y,r,s),shape(x+r*.07,y-r*.05,r*.9,s+2),shape(x-r*.08,y+r*.07,r*.7,s+4)]};
  });
});
const nodes=computed(()=>{
  const occupied=[], most=Math.max(1,...(props.items||[]).map(e=>e.sessions));
  return (props.items||[]).map((e,i)=>{
    const far=16+e.place*138;let a=i*2.39996323, x,y;
    for(let attempt=0;attempt<16;attempt++){
      x=210+Math.cos(a)*far;y=185+Math.sin(a)*far*.88;
      if(occupied.every(p=>Math.hypot(p.x-x,p.y-y)>22))break;
      a+=.53;
    }
    occupied.push({x,y});return {x,y,r:2.8+3.6*Math.sqrt(e.sessions/most),label:e.label};
  });
});
</script>

<template>
  <svg v-if="kind==='taste'" class="wash-chart" viewBox="0 -20 750 410" role="group" aria-label="品味水彩调色盘">
    <defs><filter id="washgrain" width="130%" height="130%" x="-15%" y="-15%"><feTurbulence baseFrequency=".04" numOctaves="5" seed="5" result="f"/><feDisplacementMap in="SourceGraphic" in2="f" scale="26"/><feTurbulence baseFrequency=".25" numOctaves="3" seed="9"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="soft-light"/></filter></defs>
    <g v-for="(i,index) in wash" :key="i.label+'wash'" class="wash" :opacity="selected===index?1:.68"><path v-for="(d,n) in i.layers" :key="n" :d="d" :fill="i.c" :opacity="[.42,.3,.26][n]" filter="url(#washgrain)"/></g>
    <g v-for="(i,index) in wash" :key="i.label" role="button" tabindex="0" :aria-pressed="selected===index" :aria-label="i.label" @click="emit('select',index)" @pointerenter="emit('select',index)" @keydown.enter="emit('select',index)" @keydown.space.prevent="emit('select',index)">
      <circle :cx="i.x" :cy="i.y" r="40" fill="transparent" :style="{stroke:selected===index?'var(--ink)':'transparent'}" stroke-width="1" stroke-dasharray="2 5"/>
      <text :x="i.x" :y="i.y+8" text-anchor="middle">{{i.label}}</text>
    </g>
  </svg>
  <svg v-else-if="kind==='rings'" class="rings-chart" viewBox="0 0 420 370" role="group" aria-label="按时间从内到外排列的足迹">
    <defs><filter id="ringgrain" width="115%" height="115%" x="-7%" y="-7%"><feTurbulence baseFrequency=".085" numOctaves="3" seed="22" result="p"/><feDisplacementMap in="SourceGraphic" in2="p" scale="14"/></filter></defs>
    <path v-for="(c,i) in tints" :key="c" :d="shape(210,185,182-i*26,i)" :style="{fill:c}" filter="url(#ringgrain)" :opacity=".62+i*.05"/>
    <g v-for="(n,i) in nodes" :key="i" tabindex="0" role="button" :aria-pressed="i===selected" :aria-label="n.label" @click="emit('select',i)" @keydown.enter="emit('select',i)" @keydown.space.prevent="emit('select',i)">
      <circle :cx="n.x" :cy="n.y" r="13" fill="transparent"/>
      <circle :cx="n.x" :cy="n.y" :r="i===selected?n.r+2:n.r" stroke-width="1.7" :style="{stroke:'var(--dot-edge)',fill:i===selected?'var(--dot-on)':'var(--dot)'}"/>
    </g>
  </svg>
</template>
