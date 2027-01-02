<script setup>
// 「聊一聊」下半部分：先列出本机找到的原话，点了才把写明的这几句发给 AI。
import { ref, computed, nextTick, onUnmounted, watch } from 'vue';
import { api, monitor, tz, useRoom } from './state.js';
import { tools } from './tools.js';
const room=useRoom(), emit=defineEmits(['day','again']);
const props=defineProps({linked:Object,offered:Boolean});
const erasing=ref(''), lit=ref([]), list=ref(null), waiting=ref('');
let stream=null, jobId=null, clock=0;
const found=computed(()=>room.found), answer=computed(()=>room.answer);
const FIRST=6, shown=computed(()=>found.value.all?found.value.quotes:found.value.quotes.slice(0,FIRST));
const names={claude:'Claude Code',codex:'Codex',note:'随手记'};
// 十个月以内的日子不写年份，不会看错。
const say=day=>{const [y,m,d]=day.split('-').map(Number);return (Date.now()-Date.parse(day)<300*86400000?'':y+' 年 ')+m+' 月 '+d+' 日';};
const title=computed(()=>{
  const f=found.value, when=f.from?(f.from===f.to?say(f.from):say(f.from)+'到 '+say(f.to)):'';
  if(!f.quotes.length)return when?when+'，没有找到相关的话。':'没有找到相关的话。';
  return (when?when+'，':'')+(f.by==='open'?(f.from?'你说过的 ':'最近三个月，你说过的 ')+f.quotes.length+' 句话':'找到你说过的 '+f.quotes.length+' 句话');
});
const problems={'runner-signed-out':t=>t.label+' 还没有登录。在终端运行 '+tools[t.id].login+' 登录后再试。','runner-limit':t=>t.label+' 的额度暂时用完了，过一会儿再试。','runner-timeout':()=>'等了两分钟还没有回答，先停下了。',
  'runner-unavailable':t=>'没有找到之前连接的 '+t.label+'，到设置里重新连接。','runner-unsafe':t=>t.label+' 想用不该用的工具，已经停下，没有采用它的回答。','runner-invalid-response':t=>t.label+' 没有按要求的格式回答，可以再试一次。','expired':()=>'这几句话是早些时候找的，请重新问一次。'};
watch(()=>found.value?.id,()=>{erasing.value='';lit.value=[];});
// 一句话依据的几天，同一天只写一次。
const days=refs=>[...new Set(refs.map(n=>found.value.quotes[n-1].day))].sort().map(day=>({day,refs:refs.filter(n=>found.value.quotes[n-1].day===day)}));
async function point(refs){
  if(refs.some(n=>n>FIRST))found.value.all=true;
  lit.value=refs;await nextTick();
  list.value?.querySelector('[data-ref="'+refs[0]+'"]')?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
}
// 点一句话，在原地展开前后说的话。可以同时展开几句，别的行不会跳。
async function unfold(q){
  const {opened}=found.value;
  if(opened[q.key]){delete opened[q.key];return;}
  room.problemText='';
  try{opened[q.key]=await api('around?tz='+tz+'&key='+encodeURIComponent(q.key));}catch{room.problemText='没能打开这句话，请重试。';}
}
async function send(kind){
  const id=found.value.id;
  room.asking=kind;room.problemText='';waiting.value='正在看这些话……';
  clock=setTimeout(()=>{waiting.value='还在看，再等一会儿……';},12_000);
  try{
    const job=await api(kind,{id,consent:true});jobId=job.jobId;
    const end=await monitor(jobId,()=>{},s=>stream=s);
    if(found.value?.id!==id)return;
    if(end.status==='cancelled')return;
    if(end.status!=='done'||!end.result)throw Error(end.error||'failed');
    if(kind==='words')emit('again',end.result.words);else room.answer={...end.result,by:props.linked?.label};
  }catch(e){if(found.value?.id===id)room.problemText=problems[e.message]?.(props.linked)??'这次没有成功，可以再试一次。';}
  finally{clearTimeout(clock);jobId=null;room.asking='';}
}
// 手记可以在这里删掉；删完重新找一次。
async function erase(key){
  if(erasing.value!==key){erasing.value=key;return;}
  try{await api('notes/'+key.slice(2)+'/delete',{});emit('again');}catch{room.problemText='没能删除，请重试。';}
}
const stop=()=>jobId&&api('jobs/'+jobId+'/cancel',{}).catch(()=>{});
onUnmounted(()=>{stream?.close();clearTimeout(clock);});
</script>

<template>
  <section v-if="found" class="found fade" :key="found.id">
    <h2>{{found.question}}</h2>
    <p v-if="found.urgent||answer?.care" class="care" role="status">如果你正在想伤害自己，请先找一个人说说。中国大陆可以拨打 <a href="tel:12356">12356</a>，台湾可以拨打 <a href="tel:1925">1925</a>，都是 24 小时。其他地方的电话见 <a href="https://findahelpline.com" target="_blank" rel="noreferrer">findahelpline.com</a>。</p>
    <div v-else-if="found.quotes.length&&(props.linked||props.offered)" class="reply" aria-live="polite">
      <template v-if="answer">
        <p v-for="(s,i) in answer.sentences" :key="i" class="said">{{s.text}}<span class="basis"><button v-for="d in days(s.refs)" :key="d.day" type="button" class="from" :aria-label="'看依据：'+say(d.day)+'说的话'" @click="point(d.refs)">{{say(d.day)}}</button></span></p>
        <p v-if="!answer.sentences.length" class="muted">从这些话里看不出答案。</p>
        <p class="muted by"><span>{{answer.by}} 根据下面的话写的，可能理解错。</span><button type="button" class="quiet" @click="room.ask(found.question)">写下我的想法</button></p>
      </template>
      <p v-else-if="room.asking" class="muted">{{waiting}}<button type="button" class="quiet" @click="stop">停下</button></p>
      <template v-else-if="props.linked"><button type="button" class="primary" @click="send('ask')">让 {{props.linked.label}} 说说看</button><small class="muted">会把问题和下面这 {{found.quotes.length}} 句发给{{tools[props.linked.id].to}}，共 {{found.chars}} 字</small></template>
      <button v-else type="button" class="quiet link" @click="room.change('settings')">连接电脑上的 AI，让它根据这些话回答</button>
    </div>
    <p v-if="room.problemText" class="notice" role="status">{{room.problemText}}</p>
    <p class="muted count">{{title}}</p>
    <template v-if="!found.quotes.length&&!found.urgent">
      <p class="muted">换个词试试，或者只问一段时间，比如「上个月」。</p>
      <p v-if="room.asking" class="muted">正在想几个近义词……</p>
      <p v-else-if="props.linked&&found.by==='words'&&!found.extra" class="reply"><button type="button" class="quiet link" @click="send('words')">让 {{props.linked.label}} 想几个近义词再找</button><small class="muted">只发出这个问题</small></p>
    </template>
    <ol v-else ref="list" class="quotes">
      <li v-for="q in shown" :key="q.key" :data-ref="q.ref" :class="{lit:lit.includes(q.ref)}">
        <button type="button" class="line" :aria-expanded="Boolean(found.opened[q.key])" @click="unfold(q)"><small>{{say(q.day)}}<i>{{names[q.source]}}</i></small><span>{{found.opened[q.key]?.text??q.text}}</span><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8.5l4 4 4-4"/></svg></button>
        <div v-if="found.opened[q.key]" class="around fade">
          <template v-for="[label,lines] in [['这句之前',found.opened[q.key].before],['接着说',found.opened[q.key].after],['那天还说过',found.opened[q.key].others]]" :key="label"><div v-if="lines.length"><small>{{label}}</small><p v-for="(line,i) in lines" :key="i">{{line}}</p></div></template>
          <p v-if="!['before','after','others'].some(k=>found.opened[q.key][k].length)" class="alone">那天只留下这一句。</p>
          <p class="ends"><button type="button" class="quiet" @click="emit('day',q.day)">去足迹看这一天</button><button v-if="q.source==='note'" type="button" class="quiet remove" @click="erase(q.key)">{{erasing===q.key?'确认删除，不能恢复':'删除这条'}}</button></p>
        </div>
      </li>
    </ol>
    <button v-if="found.quotes.length>shown.length" type="button" class="quiet" @click="found.all=true">再看 {{found.quotes.length-shown.length}} 句</button>
  </section>
</template>
