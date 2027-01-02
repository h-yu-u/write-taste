<script setup>
// 足迹的年轮图。方向和圈数由本机服务算好，见 server/views.mjs 的 journey。
import { computed, nextTick, ref, watch } from 'vue';
import { box, contour, edge, grain, ink, point } from './rings.js';
const props=defineProps({items:{type:Array,required:true},selected:{type:Number,default:0},unit:String,weeks:{type:Number,default:0}});
const emit=defineEmits(['select','step']);
const svg=ref(null), pointed=ref(-1);
const radius=ring=>props.unit==='month'?42+ring*98:56+ring*86;
// 月视图把每一周那一圈描深一点，其他视图每隔几圈深一圈。
const rounds=computed(()=>(props.weeks?Array.from({length:props.weeks},(_,i)=>radius(i/(props.weeks-1))):[8,32,56,79,103,127,151,174]).map(r=>contour(r)));
const names=computed(()=>(props.unit==='year'?Array.from({length:12},(_,i)=>[i+1+'月',(i+1)%12/12]):[...'一二三四五六日'].map((name,i)=>[name,i/7]))
  .map(([name,turn])=>{const [x,y]=point(168,turn);return {name,x,y};}));
const nodes=computed(()=>{
  const most=Math.max(1,...props.items.map(i=>i.sessions));
  return props.items.map(i=>{
    const [x,y]=point(radius(i.ring),i.turn), r=3+3.9*Math.sqrt(i.sessions/most);
    const amount=[i.sessions&&i.sessions+' 段会话',i.noteCount&&i.noteCount+' 条手记'].filter(Boolean).join('，');
    return {x,y,r:i.noteCount?Math.max(r,4.6):r,note:i.noteCount>0,label:i.label,amount};
  });
});
const tip=computed(()=>nodes.value[pointed.value]);
function nearest(event,reach){
  const b=svg.value.getBoundingClientRect(), k=box[0]/b.width, x=(event.clientX-b.left)*k, y=(event.clientY-b.top)*k;
  let found=-1;
  nodes.value.forEach((n,i)=>{const far=Math.hypot(n.x-x,n.y-y);if(far<reach){reach=far;found=i;}});
  return found;
}
function hover(event){if(event.pointerType==='mouse')pointed.value=nearest(event,16);}
function leave(event){if(event.pointerType==='mouse')pointed.value=-1;}
// 手指点不准小圆点，点在附近就算选中最近的一个。读屏触发的点击没有坐标，直接看点的是谁。
function pick(event){
  const own=event.target.closest('[data-i]'), finger=event.pointerType&&event.pointerType!=='mouse';
  const i=event.detail===0&&own?Number(own.dataset.i):nearest(event,finger?54:16);
  if(i>=0)emit('select',i);
}
// 只有选中的圆点能用 Tab 走到，其余用方向键。
function key(event){
  const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
  if(!step||event.ctrlKey||event.metaKey||event.altKey)return;
  event.preventDefault();emit('step',step);
}
watch(()=>[props.items,props.selected],async([items],[old])=>{
  if(items!==old)pointed.value=-1;
  if(!svg.value?.contains(document.activeElement))return;
  await nextTick();svg.value?.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
});
</script>

<template>
  <div class="rings">
    <svg ref="svg" :class="['rings-chart',{pointing:tip}]" :viewBox="'0 0 '+box.join(' ')" role="group" aria-label="年轮上的足迹，可以用左右方向键切换" @pointermove="hover" @pointerleave="leave" @click="pick" @keydown="key">
      <defs>
        <radialGradient id="ring-wash" cx="45%" cy="53%" r="63%"><stop offset="0%" class="ring-center"/><stop offset="46%" class="ring-mid"/><stop offset="84%" class="ring-edge"/><stop offset="100%" class="ring-end"/></radialGradient>
        <filter id="ring-fibre" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="3" seed="12" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="6"/></filter>
        <clipPath id="ring-clip"><path :d="edge"/></clipPath>
      </defs>
      <g v-once aria-hidden="true">
        <path :d="edge" fill="url(#ring-wash)" filter="url(#ring-fibre)"/>
        <g clip-path="url(#ring-clip)"><path v-for="(l,i) in ink" :key="i" class="ring-ink" :d="l.d" :opacity="l.opacity"/><path v-for="(l,i) in grain" :key="'g'+i" class="ring-grain" :d="l.d" :opacity="l.opacity"/></g>
      </g>
      <g aria-hidden="true"><path v-for="(d,i) in rounds" :key="i" class="ring-round" :d="d"/><text v-for="n in names" :key="n.name" :x="n.x" :y="n.y" dy=".35em" text-anchor="middle">{{n.name}}</text></g>
      <g v-for="(n,i) in nodes" :key="i" :data-i="i" :tabindex="i===selected?0:-1" role="button" :aria-pressed="i===selected" :aria-label="n.label+'，'+n.amount" @keydown.enter="emit('select',i)" @keydown.space.prevent="emit('select',i)">
        <circle v-if="i===selected" class="ring-halo" :cx="n.x" :cy="n.y" :r="n.r+5.5"/>
        <circle :class="['ring-dot',{on:i===selected}]" :cx="n.x" :cy="n.y" :r="n.r+(i===selected||i===pointed?1.2:0)"/>
        <circle v-if="n.note" class="ring-hole" :cx="n.x" :cy="n.y" :r="n.r*.42"/>
      </g>
    </svg>
    <p v-if="tip" class="chart-tip ring-tip" aria-hidden="true" :style="{left:'clamp(86px,'+tip.x/box[0]*100+'%,calc(100% - 86px))',top:tip.y/box[1]*100+'%'}"><b>{{tip.label}}</b>{{tip.amount}}</p>
  </div>
</template>
