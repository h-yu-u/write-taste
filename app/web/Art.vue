<script setup>
import { computed } from 'vue';
const props=defineProps({kind:String, items:Array, selected:{type:Number,default:0}});
const emit=defineEmits(['select']);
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
  <svg v-if="kind==='taste'" class="wash-chart" viewBox="0 0 725 370" role="group" aria-label="品味水彩调色盘">
    <defs><filter id="washgrain" width="130%" height="130%" x="-15%" y="-15%"><feTurbulence baseFrequency=".075" numOctaves="4" seed="5" result="f"/><feDisplacementMap in="SourceGraphic" in2="f" scale="20"/><feTurbulence baseFrequency=".25" numOctaves="3" seed="9"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="soft-light"/></filter></defs>
    <path v-for="(i,index) in wash" :key="i.label+i.scope" :d="i.path" :fill="i.c" :opacity="selected===index?.83:.52" filter="url(#washgrain)"/>
    <g v-for="(i,index) in wash" :key="i.label+i.scope" role="button" tabindex="0" :aria-pressed="selected===index" :aria-label="i.label" @click="emit('select',index)" @pointerenter="emit('select',index)" @keydown.enter="emit('select',index)" @keydown.space.prevent="emit('select',index)">
      <circle :cx="i.x" :cy="i.y" r="28" fill="transparent" :stroke="selected===index?'#375441':'transparent'" stroke-width="1" stroke-dasharray="2 5"/>
      <text :x="i.x" :y="i.y+6" text-anchor="middle">{{i.label}}</text>
    </g>
  </svg>
  <svg v-else-if="kind==='rings'" class="rings-chart" viewBox="0 0 420 370" role="group" aria-label="按时间从内到外排列的足迹">
    <defs><filter id="ringgrain" width="115%" height="115%" x="-7%" y="-7%"><feTurbulence baseFrequency=".085" numOctaves="3" seed="22" result="p"/><feDisplacementMap in="SourceGraphic" in2="p" scale="14"/></filter></defs>
    <path v-for="(c,i) in tints" :key="c" :d="shape(210,185,182-i*26,i)" :fill="c" filter="url(#ringgrain)" :opacity=".62+i*.05"/>
    <g v-for="(n,i) in nodes" :key="i" tabindex="0" role="button" :aria-pressed="i===selected" :aria-label="n.label" @click="emit('select',i)" @keydown.enter="emit('select',i)" @keydown.space.prevent="emit('select',i)">
      <circle :cx="n.x" :cy="n.y" r="13" fill="transparent"/>
      <circle :cx="n.x" :cy="n.y" :r="i===selected?n.r+2:n.r" stroke="#fff" stroke-width="1.7" :fill="i===selected?'#bc673e':'#426c56'"/>
    </g>
  </svg>
</template>
