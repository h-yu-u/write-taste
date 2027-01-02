<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { api, monitor, useRoom, pages, tz } from './state.js';
import Art from './Art.vue';
import Ask from './Ask.vue';
import Garden from './Garden.vue';
import Link from './Link.vue';
import Pick from './Pick.vue';
import River from './River.vue';
import { slide } from './slide.js';
import { nearest, periodKey } from '../server/periods.mjs';

const room=useRoom();
// room.page 是要去的页面，view 是正显示的页面：数据到了才换，中间不露空白。
const view=ref(''), nav=ref(null), turned=ref(false);
const stage=computed(()=>room.locked||room.problem?'locked':room.ready&&view.value||'boot');
const caps=ref(null), picked=ref([]), removal=ref(false);
const task=ref(null), importing=ref(false), writing=ref(false), notice=ref(''), readerror=ref(false);
const data=ref(null), days=ref(30), unit=ref('month'), period=ref(null), selected=ref(0);
const undo=ref(null), skip=ref(0);
const examples=['我最近总在想什么？','上个月我在忙什么？'];
const readySources=computed(()=>caps.value?.sources.filter(s=>s.status==='ready')??[]);
const visibleSources=computed(()=>caps.value?.sources.filter(s=>s.status!=='empty'||room.settings.sourceIds.includes(s.id))??[]);
const all=computed(()=>readySources.value.length>0&&readySources.value.every(s=>picked.value.includes(s.id)));
const some=computed(()=>!all.value&&readySources.value.some(s=>picked.value.includes(s.id)));
const removed=computed(()=>room.settings.sourceIds.some(id=>!picked.value.includes(id)));
const canSubmit=computed(()=>!importing.value&&(!removed.value||removal.value));
const ranges=[7,30,90].map(value=>({value,label:'近 '+value+' 天'}));
const units=[['week','周'],['month','月'],['year','年']];
const removing=ref(false);
const activeItem=computed(()=>data.value?.items?.[selected.value]);
// 右边先放原话。没有像样的一句就放随手记，再没有才放数量。
const words=computed(()=>{
  const i=activeItem.value;if(!i)return null;
  const note=!i.events.length&&!i.opening?i.notes[0]:undefined, title=i.events[0]?.title??i.opening??note, amount=count(i.sessions,i.noteCount);
  // 换行只在标点后面断，一句话不会从词中间折开。
  return {title:(title??amount).split(/(?<=[，。？！；：])/),amount:title?amount:'',by:note?'，你写下':'',quote:i.events.length?i.opening:null,notes:note?i.notes.slice(1):i.notes};
});
const activeMirror=computed(()=>view.value==='mirror'&&data.value?.observation?data.value:null);
const selectedTaste=computed(()=>Array.isArray(data.value)?data.value[selected.value]:null);
// 切换周月年或前后翻的时候，记着要停在哪一天。
let wanted=null;
let requestSequence=0;
let viewStream=null, arrival='';

async function reload(init=true){
  const seq=++requestSequence;
  const page=room.page;
  const enter=next=>{
    if(view.value!==page){turned.value=view.value!=='';view.value=page;selected.value=0;removing.value=false;undo.value=null;notice.value=arrival;arrival='';}
    else if(init)notice.value='';
    data.value=next;readerror.value=false;
  };
  // 等得太久就先换过去，让人看见有反应。
  const late=init&&view.value!==page?setTimeout(()=>{if(seq===requestSequence)enter(null);},250):0;
  try{
    if(page==='settings'){
      const r=await api('capabilities');
      if(seq!==requestSequence)return;
      caps.value=r;
      if(init){
        room.settings=r.settings;
        picked.value=r.settings.ready?[...r.settings.sourceIds]:r.sources.filter(s=>s.status==='ready').map(s=>s.id);
        removal.value=false;
        if(r.job&&!importing.value)void trackImport(r.job.id,false);
      }
      enter(null);
      return;
    }
    const query='?tz='+tz+(page==='attention'?'&days='+days.value:page==='journey'?'&unit='+unit.value+(period.value?'&key='+period.value:''):page==='now'&&skip.value?'&skip='+skip.value:'');
    const r=await api(page+query);
    if(seq===requestSequence){enter(r);if(page==='journey'){selected.value=wanted?nearest(r.items,wanted):Math.max(0,r.items.length-1);wanted=null;}}
  }catch(e){if(seq===requestSequence){if(e.message==='locked')room.locked=true;else{enter(null);readerror.value=true;}}}
  finally{clearTimeout(late);}
}
function toggleAll(event){
  const ids=readySources.value.map(r=>r.id), other=picked.value.filter(id=>!ids.includes(id));
  picked.value=event.target.checked?[...other,...ids]:other;
}
async function trackImport(id,go){
  importing.value=true;task.value={id,status:'queued',progress:0,total:0};
  try{
    const result=await monitor(id,j=>{task.value=j},s=>viewStream=s);
    if(['done','partial'].includes(result.status)){
      const r=await api('capabilities');room.settings=r.settings;
      if(go){
        const added=result.result?.added??0, text=(added?'新导入 '+added+' 段会话，可以到注意力看看。':'没有新的会话。')+(result.status==='partial'?'部分记录暂不能读取，可到设置重试。':'');
        if(room.page==='now')notice.value=text;else{arrival=text;room.change('now');}
      }
    }else notice.value=result.status==='cancelled'?'已取消导入；已保存的批次保留。':'导入未完成，可以重新扫描再试。';
  }catch{notice.value='进度已断开，请重新打开设置查看。';}
  finally{importing.value=false;viewStream=null;}
}
async function saveSettings(empty=false){
  if(!canSubmit.value)return;
  const sourceIds=empty?[]:picked.value;
  importing.value=true;notice.value='';
  try{
    const r=await api('imports',{sourceIds,revision:room.settings.revision,key:crypto.randomUUID(),
      allowEmpty:empty||!sourceIds.length,confirmRemove:removal.value});
    await trackImport(r.jobId,true);
  }catch(e){notice.value=e.message==='version-conflict'?'设置已变化，请重新扫描后重试。':'未能保存设置，请重新扫描后再试。';importing.value=false;}
}
async function submit(){
  const value=room.draft.trim();if(!value||writing.value)return;
  notice.value='';undo.value=null;writing.value=true;
  try{
    if(room.mode==='chat'){await search(value);if(room.draft.trim()===value)room.draft='';}
    else{
      const saved=await api('notes',{body:room.asked?'「'+room.asked.replace(/[「」\n]+/g,' ').trim()+'」\n'+value:value});room.asked='';
      if(room.draft.trim()===value)room.draft='';
      await reload(false);notice.value='已保存在本机。';undo.value={id:saved.id,value};
    }
  }catch{if(!room.draft)room.draft=value;notice.value=room.mode==='chat'?'没能找成，输入已保留。':'没能完成这一步，输入已保留。';}
  finally{writing.value=false;}
}
// 只在本机找，不发给 AI。words 是 AI 想的近义词。
async function search(question,words){
  const next=await api('recall?tz='+tz,{question,words});
  room.answer=null;room.problemText='';room.found={...next,extra:words??null,all:false,opened:{}};
}
const searchAgain=words=>search(room.found.question,words??room.found.extra??undefined).catch(()=>{notice.value='没能再找一次，请重试。';});
function goDay(day){visit('month',day);room.change('journey');}
// 刚写完可以撤回；「过去的我」里的手记可以删掉。
async function removeNote(id,back){
  if(!back&&!removing.value){removing.value=true;return;}
  removing.value=false;undo.value=null;
  try{await api('notes/'+id+'/delete',{});await reload(false);notice.value=back?'已撤回。':'已删除这条手记。';if(back&&!room.draft)room.draft=back;}
  catch{notice.value='没能删除，请重试。';}
}
function visit(next,id){wanted=id;unit.value=next;period.value=id?periodKey(next,id):null;}
// 走到这一段的尽头就接着去前一段或后一段，再没有记录就停住。
function shift(delta){
  const d=data.value, next=selected.value+delta;
  if(room.page!=='journey'||!d?.items?.length)return;
  if(d.items[next])selected.value=next;
  else if(delta<0?d.before:d.after)visit(unit.value,delta<0?d.before:d.after);
}
// 正看着最近一周或一个月，换到更大的范围还是最近一段，不跳到上一年。
function setUnit(next){
  if(unit.value===next)return;
  const order=units.map(([id])=>id), wider=data.value?.recent&&order.indexOf(next)>order.indexOf(unit.value);
  visit(next,activeItem.value?.id);if(wider)period.value=null;
}
function count(sessions,notes){return [sessions&&sessions+' 段会话',notes&&notes+' 条手记'].filter(Boolean).join('，');}
const tab=id=>nav.value?.children[pages.findIndex(([page])=>page===id)];
watch(()=>room.page,(to,from)=>{void reload();slide(tab(from),tab(to));},{flush:'post'});
watch(days,()=>void reload(false));
watch([unit,period],()=>void reload(false));
watch(skip,()=>{removing.value=false;void reload(false);});
onMounted(async()=>{window.addEventListener('popstate',room.applyPath);await room.boot();if(!room.locked&&!room.problem)void reload();});
onUnmounted(()=>{window.removeEventListener('popstate',room.applyPath);viewStream?.close();});
</script>

<template>
  <div :class="['app-shell',{turned}]">
    <p v-if="room.demo" class="demo">演示：会话是虚构的，主题是模拟结果，不是你的记录，也不是真实 AI 分析。</p>
    <header class="top">
      <a class="wordmark" href="/now" @click.prevent="room.change('now')"><picture><source srcset="/logo-night.svg" media="(prefers-color-scheme: dark)"><img src="/logo.svg" width="2160" height="385" alt="WriteTaste"></picture></a>
      <nav ref="nav" aria-label="主要页面"><a v-for="[id,label] in pages" :key="id" :href="'/'+id" :aria-current="room.page===id?'page':undefined" @click.prevent="room.change(id)">{{label}}</a></nav>
      <a class="gear" href="/settings" aria-label="设置" :aria-current="room.page==='settings'?'page':undefined" @click.prevent="room.change('settings')"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3h3.4l.5 2.6 1.6.9 2.5-.9 1.7 3-2 1.7v1.9l2 1.7-1.7 3-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-3 2-1.7v-1.9l-2-1.7 1.7-3 2.5.9 1.6-.9z" transform="translate(0 .7)"/><circle cx="12" cy="12" r="3"/></svg></a>
    </header>
    <Transition name="page" mode="out-in" :css="turned"><main :key="stage" :class="['screen',view]">
      <p v-if="stage==='boot'" class="empty boot">正在打开本机空间……</p>
      <section v-else-if="stage==='locked'" class="empty">
        <h1>回到你的本机空间</h1>
        <p>{{room.problem||'这个打开链接已失效。请让你的 AI 助手重新启动 WriteTaste，或在终端运行 writetaste start --open。'}}</p>
      </section>
      <p v-else-if="readerror" class="empty">暂时没有读到数据。<button class="quiet" @click="reload()">重试</button></p>
      <template v-else-if="view==='settings'">
        <section class="settings-card">
          <div class="row"><div><h1>导入会话</h1><p class="muted">{{caps?'本机发现 '+readySources.length+' 个可读取的 Harness':'正在扫描已知会话目录……'}}</p></div><button class="quiet" :disabled="importing" @click="reload(false)"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 10a6.5 6.5 0 1 1-2-4.7M16.5 2.800V6H13.3"/></svg>重新扫描</button></div>
          <template v-if="caps">
          <fieldset :disabled="importing"><legend class="sr-only">选择要导入的来源</legend>
            <label class="source"><span><input type="checkbox" :checked="all" :indeterminate.prop="some" :disabled="!readySources.length" @change="toggleAll"> 全选</span><small>会话文件数</small></label>
            <label v-for="s in visibleSources" :key="s.id" class="source"><span><input type="checkbox" v-model="picked" :value="s.id" :disabled="s.status!=='ready'&&!picked.includes(s.id)"> {{s.label}}</span><small>{{s.status==='ready'?s.count:'暂不可读'}}</small></label>
            <p v-if="!visibleSources.length" class="muted">没有找到可读的会话。也可以先从一条随手记开始。</p>
          </fieldset>
          <p class="muted">导入和统计只在本机进行，不会把内容发到云端。</p>
          <label v-if="removed" class="approval"><input type="checkbox" v-model="removal"> 清除取消选择的来源及其关联分析。本机原会话与手记不会删除。</label>
          <div class="row footer-actions"><small class="muted">已选 {{picked.length}} 个 · {{visibleSources.filter(s=>picked.includes(s.id)).reduce((n,s)=>n+(s.count||0),0)}} 个会话文件</small>
            <button class="primary" :disabled="!canSubmit" @click="saveSettings(!picked.length&&!room.settings.ready)">{{picked.length?'导入所选':room.settings.ready?'保存设置':'不导入，先使用'}}</button></div>
          </template>
          <div v-if="importing&&task" class="progress" aria-live="polite"><progress :value="task.progress||0" :max="Math.max(1,task.total||0)"/><span>{{task.progress||0}} / {{task.total||0}}</span><button class="quiet" @click="api('jobs/'+task.id+'/cancel',{})">取消</button></div>
          <p class="notice" v-if="notice" role="status">{{notice}}</p>
        </section>
        <Link/>
      </template>
      <template v-else-if="view==='now'">
        <section class="now-card">
          <h1>最近，你有好好关注自己吗？</h1>
          <p v-if="room.asked&&room.mode==='note'" class="asked"><span>{{room.asked}}</span><button class="quiet" aria-label="不回答这个问题" @click="room.asked=''">×</button></p>
          <form class="editor" @submit.prevent="submit">
            <textarea v-model="room.draft" :placeholder="room.mode==='note'?'写下此刻脑海里的任何东西……':'你想问过去的自己什么？'" :aria-label="room.mode==='note'?'随手记':'聊一聊'" :maxlength="room.mode==='note'?5800:1200" @keydown.ctrl.enter.prevent="submit"></textarea>
            <div class="editor-bar"><div class="switch" aria-label="写作方式"><button type="button" :aria-pressed="room.mode==='note'" @click="room.setMode('note')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l.8-3.4L13.5 4a1.6 1.6 0 0 1 2.4 2.4L7.3 15.2 4 16ZM12 5.5 14.5 8"/></svg>随手记</button><button type="button" :aria-pressed="room.mode==='chat'" @click="room.setMode('chat')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5c4 0 7 2.6 7 6s-3 6-7 6c-.9 0-1.7-.1-2.5-.4L4 16.500l.9-3C3.7 12.5 3 11.1 3 9.500c0-3.4 3-6 7-6ZM7 9.500h0M10 9.500h0M13 9.500h0"/></svg>聊一聊</button></div><button type="submit" class="send" :disabled="!room.draft.trim()||writing" aria-label="提交"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4.500M5 9l5-5 5 5"/></svg></button></div>
          </form>
          <p v-if="notice" class="notice fade" role="status"><span>{{notice}}</span><button v-if="undo" type="button" class="quiet" @click="removeNote(undo.id,undo.value)">撤回</button></p>
          <div v-if="room.mode==='note'" class="prompts">
            <template v-if="data?.past">
              <button class="quiet note" @click="room.ask('再看'+(data.past.when.endsWith('今天')?data.past.when:' '+data.past.when)+'的这句：'+data.past.text.slice(0,60))"><small><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4.300l2.800 1.600"/></svg>过去的我<i>{{data.past.when}}</i></small><span :key="data.past.text" class="fade">{{data.past.text}}</span></button>
              <p class="past-more"><button v-if="data.past.more" type="button" class="quiet again" @click="skip++">换一句</button><button v-if="data.past.id" type="button" class="quiet remove" @click="removeNote(data.past.id)">{{removing?'确认删除，不能恢复':'删除这条'}}</button></p>
            </template>
            <button class="quiet prompt" @click="room.ask('今天，哪一刻让你觉得自在？')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17v-6M10 11C10 7 7 5.5 2.5 5.5 2.5 9.5 5.5 11.5 10 11ZM10 10c0-3.5 2.5-5.5 7.5-5.500C17.5 8.5 14.5 10.5 10 10"/></svg>今天，哪一刻让你觉得自在？</button>
          </div>
          <template v-else>
            <p v-if="!room.found" class="prompts tries"><span class="muted">可以问</span><button v-for="q in examples" :key="q" type="button" class="quiet" @click="room.draft=q;submit()">{{q}}</button></p>
            <Ask v-else :linked="data?.linked??undefined" :offered="Boolean(data?.offered)" @day="goDay" @again="searchAgain"/>
          </template>
        </section>
      </template>
      <template v-else-if="view==='attention'">
        <div class="row"><h1>注意力的流向</h1><Pick plain label="日期范围" v-model="days" :options="ranges"/></div>
        <p class="lead fade" :key="data?.observation">{{data?.observation||'正在整理会话数量……'}}</p>
        <River v-if="data?.coverage[1]" :data="data"/>
        <p v-else-if="data" class="empty">可以在设置中导入会话。这里不会生成示例趋势。</p>
        <p class="chart-caption">按每日会话数，曲线已平滑<template v-if="data?.local&&data.mode==='topic'">。主题按你话里的常见词在本机归类，难免有错</template></p>
      </template>
      <template v-else-if="view==='taste'">
        <h1>我的品味</h1>
        <template v-if="selectedTaste">
          <div class="journey-content">
            <Art :items="data" :selected="selected" @select="selected=$event"/>
            <!-- 几类叠在同一格里，位置按最长的一类留好，切换时宽窄高低都不变。 -->
            <div aria-live="polite" class="step tastes"><div v-for="(item,i) in data" :key="item.label" :class="{fade:i===selected}" :inert="i!==selected">
              <small>在 {{item.weight}} 段会话或手记里提过</small>
              <h2>{{item.label}}</h2>
              <p v-if="item.text">{{item.text}}</p>
              <blockquote v-for="quote in item.quotes" :key="quote.text" :class="{own:quote.from==='随手记'}"><small>{{quote.day}} · {{quote.from}}</small>{{quote.text}}</blockquote>
              <button class="mirror-question" @click="room.ask('说到「'+item.label+'」，你现在还在意吗？')">你现在还在意吗？</button>
            </div></div>
          </div>
          <p class="chart-caption">只归拢你自己明确提过的要求，色块越大提得越多。</p>
        </template>
        <div v-else-if="data" class="empty"><p>还没有找到你明确提过的要求。</p><p class="muted">在会话或随手记里说过「简单一点」「别太啰嗦」这类话，就会出现在这里。</p></div>
      </template>
      <template v-else-if="view==='mirror'">
        <section class="mirror-body">
          <template v-if="activeMirror">
            <h1>{{activeMirror.observation}}</h1>
            <p class="muted">{{activeMirror.basis}}</p>
            <button class="mirror-question" @click="room.ask(activeMirror.question)">{{activeMirror.question}}</button>
          </template>
          <h1 v-else>镜子</h1>
          <p v-if="data&&!activeMirror" class="muted">还没有最近的记录。导入会话，或写几条随手记，再来照一照。</p>
          <picture><source srcset="/lake-night.webp" media="(prefers-color-scheme: dark)"><img src="/lake.webp" alt="" width="1585" height="302" class="lake"></picture>
          <p v-if="activeMirror" class="chart-caption">只数本机的会话和随手记，不推测原因。</p>
        </section>
      </template>
      <template v-else-if="view==='journey'">
        <h1 class="unseen">我的足迹</h1>
        <Garden v-if="activeItem" :items="data.items" :unit="data.unit" :grid="data.grid" :selected="selected" @select="selected=$event" @step="shift">
          <template #top>
            <div class="period"><button class="quiet" aria-label="更早" :disabled="!data.prev" @click="period=data.prev">‹</button><span aria-live="polite">{{data.label}}</span><button class="quiet" aria-label="更近" :disabled="!data.next" @click="period=data.next">›</button></div>
            <div class="units" role="group" aria-label="查看范围"><button v-for="[id,label] in units" :key="id" type="button" :aria-pressed="unit===id" @click="setUnit(id)">{{label}}</button></div>
          </template>
          <div aria-live="polite" class="step"><div :key="data.label+selected" class="fade">
            <p class="when">{{activeItem.label+words.by}}<span v-if="words.amount">{{words.amount}}</span></p>
            <h2 :class="{long:words.title.join('').length>26}"><span v-for="(part,i) in words.title" :key="i">{{part}}</span></h2>
            <p v-for="(event,i) in activeItem.events" :key="i"><b v-if="i">{{event.title}}</b> {{event.text}}</p>
            <p v-if="words.quote">你说：{{words.quote}}</p>
            <p v-for="(note,i) in words.notes.slice(0,2)" :key="'n'+i" class="jot">{{i?'':'你写下：'}}{{note}}</p>
            <details v-if="words.notes.length>2"><summary>还有 {{words.notes.length-2}} 条手记</summary><p v-for="(note,i) in words.notes.slice(2)" :key="i" class="jot">{{note}}</p></details>
            <div v-if="activeItem.others.length" class="also"><small>{{data.unit==='year'?'那个月还聊了':'那天还聊了'}}</small><p v-for="line in activeItem.others.slice(0,3)" :key="line">{{line}}</p></div>
            <button v-if="data.unit==='year'" class="quiet into" @click="setUnit('month')">看这个月的每一天 →</button></div>
            <div class="turn"><button class="quiet" aria-label="上一个足迹" :disabled="!selected&&!data.before" @click="shift(-1)">←</button><button class="quiet" aria-label="下一个足迹" :disabled="selected===data.items.length-1&&!data.after" @click="shift(1)">→</button></div>
          </div>
          <template #foot><p>{{data.unit==='year'?'一个月':'一天'}}一块石头，越大聊得越多<template v-if="data.total.notes">，长青苔的写过随手记</template>。</p><p>{{data.total.active}} 天留下了足迹，共 {{count(data.total.sessions,data.total.notes)||data.items.length+' 件事'}}。</p></template>
        </Garden>
        <p v-else-if="data?.items" class="empty">还没有足迹。导入会话，或写一条随手记，就会出现在这里。</p>
      </template>
    </main></Transition>
  </div>
</template>
