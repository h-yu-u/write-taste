<script setup>
import { computed,onMounted,onUnmounted,ref,watch,nextTick } from 'vue';
import { layout,lift,paint } from './river.js';
import { calm } from './slide.js';
const props=defineProps({data:{type:Object,required:true}});
const frame=ref(null), canvas=ref(null), former=ref(null), turning=ref(false), size=ref({w:0,h:0}), day=ref(null);
const night=window.matchMedia('(prefers-color-scheme: dark)'), dark=ref(night.matches), follow=()=>{dark.value=night.matches;};
const shown=computed(()=>dark.value?{...props.data,legend:props.data.legend.map(i=>({...i,color:lift(i.color)}))}:props.data);
const rows=computed(()=>props.data.series);
const river=computed(()=>size.value.w?layout(shown.value,size.value.w,size.value.h,props.data.marker?54:18):null);
const ticks=computed(()=>[...new Set((size.value.w<480?[0,.5,1]:rows.value.length<=7?[0,1/3,2/3,1]:[0,.25,.5,.75,1]).map(n=>Math.round(n*(rows.value.length-1))))]);
const unnamed=computed(()=>river.value?.bands.filter(b=>!b.tag)??[]);
const detail=computed(()=>{
  const row=rows.value[day.value];if(!row)return null;
  const items=shown.value.legend.filter(i=>row.counts[i.label]).map(i=>({...i,n:row.counts[i.label]}));
  const text=row.gap?'来源当前不可用，记录可能不完整':items.map(i=>i.label+' '+i.n+' 段').join('，')||'0 段会话';
  return {day:row.day,items:row.gap?[]:items,text};
});
const short=day=>day.slice(5).replace('-','.');
let watcher=null;
function measure(){
  const w=Math.round(frame.value?.clientWidth??0);if(!w)return;
  // 桌面上尽量一屏看完整条河。
  const room=window.innerHeight-frame.value.getBoundingClientRect().top-window.scrollY-104;
  const h=Math.round(w<680?Math.min(340,Math.max(270,room)):Math.min(w*.36,Math.max(320,room)));
  // 大小没变就不重画，画一次要几十毫秒。
  if(w!==size.value.w||h!==size.value.h)size.value={w,h};
}
function draw(){
  const c=canvas.value;if(!c||!river.value)return;
  const dpr=Math.min(3,window.devicePixelRatio||1),{w,h}=size.value;
  c.width=w*dpr;c.height=(h+8)*dpr;const ctx=c.getContext('2d');ctx.scale(dpr,dpr);paint(ctx,river.value);
}
// 换日期时，旧的河淡出、新的河淡入，名字滑到新位置。
let settle;
watch(()=>props.data,()=>{
  const now=canvas.value,old=former.value;if(!now?.width||calm())return;
  old.width=now.width;old.height=now.height;old.getContext('2d').drawImage(now,0,0);
  const time={duration:380,easing:'ease'};
  old.animate([{opacity:1},{opacity:0}],time);now.animate([{opacity:0},{opacity:1}],time);
  turning.value=true;clearTimeout(settle);settle=setTimeout(()=>turning.value=false,400);
});
watch(river,()=>nextTick(draw));
const outside=event=>{if(!frame.value?.contains(event.target))day.value=null;};
onMounted(()=>{
  measure();watcher=new ResizeObserver(measure);watcher.observe(frame.value);
  night.addEventListener('change',follow);window.addEventListener('resize',measure);document.addEventListener('pointerdown',outside);
});
onUnmounted(()=>{clearTimeout(settle);watcher?.disconnect();night.removeEventListener('change',follow);window.removeEventListener('resize',measure);document.removeEventListener('pointerdown',outside);});
function step(delta){const last=rows.value.length-1;day.value=Math.min(last,Math.max(0,day.value===null?last:day.value+delta));}
function point(event){
  const box=frame.value.getBoundingClientRect(),i=Math.round((event.clientX-box.left)/box.width*(rows.value.length-1));
  day.value=Math.min(rows.value.length-1,Math.max(0,i));
}
</script>

<template>
  <div ref="frame" :class="['river',{turning}]">
    <div v-if="river" class="river-plot" :style="{height:river.h+8+'px'}" tabindex="0" role="slider" aria-label="按日期展示会话数量" aria-orientation="horizontal"
      aria-valuemin="0" :aria-valuemax="rows.length-1" :aria-valuenow="day??rows.length-1" :aria-valuetext="detail?detail.day+'，'+detail.text:data.observation"
      @pointermove="point" @pointerdown="point" @pointerleave="$event.pointerType==='mouse'&&(day=null)" @blur="day=null"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.home.prevent="day=0" @keydown.end.prevent="day=rows.length-1" @keydown.esc="day=null">
      <canvas ref="former" class="former" aria-hidden="true"></canvas><canvas ref="canvas" aria-hidden="true"></canvas>
      <span v-for="b in river.bands.filter(b=>b.tag)" :key="b.label" class="river-name" :style="{left:b.tag.x+'px',top:b.tag.y+'px',fontSize:b.tag.size+'px'}">{{b.label}}</span>
      <svg v-if="river.mark" :key="data.marker.day+rows.length" class="river-mark fade" :width="river.w" :height="river.h+8" aria-hidden="true">
        <path class="out" :d="`M${river.mark.x} 40V${river.mark.top}M${river.mark.x} ${river.mark.bottom}V${river.h+8}`"/>
        <path class="in" :d="`M${river.mark.x} ${river.mark.top}V${river.mark.bottom}`"/>
        <path class="hook" :d="`M${river.mark.x+(river.mark.x>river.w*.8?-24:24)} 30Q${river.mark.x+(river.mark.x>river.w*.8?-20:20)} 46 ${river.mark.x+(river.mark.x>river.w*.8?-6:6)} 52`"/>
        <circle :cx="river.mark.x" :cy="river.mark.y" r="7"/>
      </svg>
      <span v-if="river.mark" :key="'note'+data.marker.day+rows.length" class="river-note fade" :style="river.mark.x>river.w*.8?{right:river.w-river.mark.x-14+'px'}:{left:Math.max(12,river.mark.x-52)+'px'}">{{river.mark.label}}</span>
      <i v-if="detail" class="river-day" :style="{left:river.X(day)+'px'}"></i>
      <output v-if="detail" class="chart-tip" :style="river.X(day)>river.w/2?{right:river.w-river.X(day)+14+'px'}:{left:river.X(day)+14+'px'}">
        <b>{{detail.day}}</b><span v-for="i in detail.items" :key="i.label"><i :style="{background:i.color}"></i>{{i.label}} {{i.n}} 段</span><span v-if="!detail.items.length">{{detail.text}}</span>
      </output>
    </div>
    <div v-if="river" class="river-axis" aria-hidden="true"><span v-for="(i,k) in ticks" :key="i" :style="k===0?{left:0}:k===ticks.length-1?{right:0}:{left:`calc(${river.X(i)}px - var(--inset))`,transform:'translateX(-50%)'}">{{short(rows[i].day)}}</span></div>
    <div v-if="unnamed.length" class="legend" aria-label="图例"><span v-for="i in unnamed" :key="i.label"><i :style="{background:i.color}"/>{{i.label}}</span></div>
  </div>
</template>
