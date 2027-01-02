<script setup>
// 足迹的沙庭：一天（年视图是一个月）一块石头。每块石头都是真的按钮，画面只是衬在下面。
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { MOST, sandIn } from './sand.js';
const props=defineProps({items:{type:Array,required:true},selected:{type:Number,default:0},unit:String,grid:{type:Array,required:true}});
const emit=defineEmits(['select','step']);
const root=ref(null), canvas=ref(null), bed=ref(null), plain=ref(false), pointed=ref(-1), room=ref([0,0]);
// 同一天的石头每次都长一个样、放在同一处。
const chance=(id,n)=>{let h=n*374761393+17;for(const c of id)h=Math.imul(h^c.charCodeAt(0),668265263);h^=h>>>15;h=Math.imul(h,2246822519);return ((h^h>>>13)>>>0)/4294967296;};
const names=computed(()=>props.unit==='month'?[...'一二三四五六日']:[]);
const rocks=computed(()=>{
  const [cols,rows]=props.grid, [w,h]=room.value, px=w/cols, py=h/rows, most=Math.max(1,...props.items.map(i=>i.sessions));
  const big=props.unit==='month'?Math.min(px*.38,py*.34,44):Math.min(px*.33,py*.3,78);
  return props.items.slice(0,MOST).map(item=>{
    const [col,row]=item.spot, id=item.id, r=big*(.4+.6*Math.sqrt(item.sessions/most));
    const shift=props.unit==='week'&&row?.5:0, sway=props.unit==='month'?.24:.18;
    return {
      id,r,x:(col+shift+.5+(chance(id,1)-.5)*sway)*px,y:(row+.5+(chance(id,2)-.5)*sway-(props.unit==='month'?0:.06))*py,
      flat:.78+chance(id,3)*.2,tilt:(chance(id,4)-.5)*.7,seed:chance(id,5)*6.28,moss:item.noteCount?1:0,
      name:props.unit==='week'?item.label.split(' · ')[1]:props.unit==='year'?Number(id.slice(5))+' 月':'',
      label:item.label,amount:[item.sessions&&item.sessions+' 段会话',item.noteCount&&item.noteCount+' 条手记'].filter(Boolean).join('，')
    };
  });
});

let draw=null, frame=0, last=0, now=[], still=[], watcher=null, slow=false;
const night=matchMedia('(prefers-color-scheme: dark)'), calmly=matchMedia('(prefers-reduced-motion: reduce)');
const color=(style,name)=>{const v=style.getPropertyValue(name).trim();return [1,3,5].map(i=>parseInt(v.slice(i,i+2),16)/255);};
const box=(el,from)=>{const b=el?.getBoundingClientRect();return b?[b.left-from.left,b.top-from.top,b.right-from.left,b.bottom-from.top]:[0,0,0,0];};
// 文字底下、上下两边的沙是抹平的。
function quiet(from){
  const [text,top,foot]=['.step','.garden-top','.garden-foot'].map(name=>box(root.value.querySelector(name),from)), wide=from.width;
  const narrow=text[2]-text[0]>wide*.7;
  return [[-200,-200,wide+200,top[3]+(props.unit==='month'?30:4)],[-200,text[1]-(narrow?0:24),narrow?wide+200:text[2]+8,text[3]+(narrow?200:24)],[-200,foot[1]-2,wide+200,from.height+200]];
}
function paint(time){
  frame=0;
  if(!draw||!root.value)return;
  const from=root.value.getBoundingClientRect(), [dx,dy]=box(bed.value,from), jump=calmly.matches||slow||!last;
  if(!from.width)return;
  const ease=jump?1:1-Math.exp(-Math.max(0,Math.min(60,time-last))/95), old=new Map(now.map(s=>[s.id,s]));let moving=false;
  const near=(a,b)=>{const v=a+(b-a)*ease;if(Math.abs(b-v)<.01)return b;moving=true;return v;};
  now=rocks.value.map((s,i)=>{
    const was=old.get(s.id), on=i===props.selected?1:0, r=s.r*(on?1.1:1);
    return {id:s.id,x:dx+s.x,y:dy+s.y,flat:s.flat,tilt:s.tilt,seed:s.seed,moss:s.moss,r:near(was?.r??(jump?r:0),r),on:near(was?.on??on,on)};
  });
  const aim=quiet(from);still=still.length?still.map((b,i)=>b.map((v,k)=>near(v,aim[i][k]))):aim;
  const style=getComputedStyle(root.value), started=performance.now();
  draw({
    width:from.width,height:from.height,scale:Math.min(devicePixelRatio||1,slow?1:2),rake:from.width<680?7.5:10.5,night:night.matches?1:0,
    stones:now.map(s=>[s.x,s.y,s.r,s.flat]),looks:now.map(s=>[s.tilt,s.seed,s.on,s.moss]),calm:still,
    colors:{sand:color(style,'--sand'),rockA:color(style,'--rock-dark'),rockB:color(style,'--rock-light'),warm:color(style,'--stone-on'),moss:color(style,'--moss')}
  });
  if(performance.now()-started>120)slow=true;
  last=moving?time:time||1;
  if(moving)frame=requestAnimationFrame(paint);
}
const refresh=()=>{if(!frame){if(last)last=performance.now();frame=requestAnimationFrame(paint);}};
const measure=()=>{if(bed.value)room.value=[bed.value.clientWidth,bed.value.clientHeight];refresh();};
function start(){draw=sandIn(canvas.value);plain.value=!draw;refresh();}
onMounted(()=>{
  measure();start();
  canvas.value.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;});
  canvas.value.addEventListener('webglcontextrestored',start);
  watcher=new ResizeObserver(measure);
  for(const el of [root.value,bed.value,root.value.querySelector('.step')])if(el)watcher.observe(el);
  night.addEventListener('change',refresh);
});
onUnmounted(()=>{forget();cancelAnimationFrame(frame);draw?.free();draw=null;watcher?.disconnect();night.removeEventListener('change',refresh);});

function nearest(event,reach){
  const b=bed.value.getBoundingClientRect(), x=event.clientX-b.left, y=event.clientY-b.top;
  let found=-1, far=1e9;
  rocks.value.forEach((s,i)=>{const d=Math.hypot(s.x-x,s.y-y)-s.r;if(d<reach&&d<far){far=d;found=i;}});
  return found;
}
// 鼠标在石头上停一下就换成那天；快速划过（比如去够左边的文字）不换，离开以后留在最后那一天。
let wait=0, aim=-1, seen=[0,0,0];
const forget=()=>{clearTimeout(wait);wait=0;aim=-1;};
function hover(event){
  if(event.pointerType!=='mouse')return;
  const i=pointed.value=nearest(event,8), [x,y,at]=seen, speed=Math.hypot(event.clientX-x,event.clientY-y)/Math.max(1,event.timeStamp-at);
  seen=[event.clientX,event.clientY,event.timeStamp];
  if(i<0||i===props.selected||event.buttons)return forget();
  if(wait&&i===aim&&speed<.5)return;
  forget();aim=i;wait=setTimeout(()=>{wait=0;emit('select',i);},100);
}
function leave(){forget();pointed.value=-1;}
// 手指点不准小石头，点在附近就算选中最近的一块。读屏触发的点击没有坐标，直接看点的是谁。
function pick(event){
  forget();
  const own=event.target.closest('[data-i]');
  const i=event.detail===0&&own?Number(own.dataset.i):nearest(event,event.pointerType&&event.pointerType!=='mouse'?36:8);
  if(i>=0)emit('select',i);
}
// 只有选中的石头能用 Tab 走到，其余用方向键。
function key(event){
  const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
  if(!step||event.ctrlKey||event.metaKey||event.altKey)return;
  event.preventDefault();emit('step',step);
}
watch(()=>[props.items,props.selected],async([items],[old])=>{
  if(items!==old)leave();
  const held=bed.value?.contains(document.activeElement);
  await nextTick();measure();
  if(held)bed.value?.querySelector('[tabindex="0"]')?.focus({preventScroll:true});
});
</script>

<template>
  <section ref="root" :class="['garden','by-'+unit,{plain}]">
    <canvas ref="canvas" aria-hidden="true"/>
    <div class="garden-top"><slot name="top"/></div>
    <div ref="bed" :class="['stones',{pointing:pointed>=0}]" role="group" aria-label="每块石头是一段日子，可以用左右方向键切换" @pointermove="hover" @pointerleave="leave" @click="pick" @keydown="key">
      <i v-for="(name,i) in names" :key="name" aria-hidden="true" class="weekday" :style="{left:(i+.5)/7*100+'%'}">{{name}}</i>
      <button v-for="(s,i) in rocks" :key="s.id" type="button" class="stone" :data-i="i" :tabindex="i===selected?0:-1" :aria-pressed="i===selected" :aria-label="s.label+'，'+s.amount" :style="{left:s.x+'px',top:s.y+'px',width:s.r*2+'px',height:s.r*2+'px'}"><i v-if="s.name" aria-hidden="true">{{s.name}}</i></button>
    </div>
    <slot/>
    <div class="garden-foot"><slot name="foot"/></div>
  </section>
</template>
