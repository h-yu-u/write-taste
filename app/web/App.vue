<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { api, monitor, useRoom, pages, tz } from './state.js';
import Art from './Art.vue';
import Pick from './Pick.vue';
import River from './River.vue';

const room=useRoom();
const caps=ref(null), picked=ref([]), runner=ref(''), consent=ref(false), removal=ref(false);
const task=ref(null), importing=ref(false), writing=ref(false), notice=ref(''), readerror=ref(false);
const data=ref(null), days=ref(30), unit=ref('month'), period=ref(null), selected=ref(0), swipeX=ref(null);
const questionConsent=ref(false), showConsent=ref(false);
const readySources=computed(()=>caps.value?.sources.filter(s=>s.status==='ready')??[]);
const visibleSources=computed(()=>caps.value?.sources.filter(s=>s.status!=='empty'||room.settings.sourceIds.includes(s.id))??[]);
const all=computed(()=>readySources.value.length>0&&readySources.value.every(s=>picked.value.includes(s.id)));
const some=computed(()=>!all.value&&readySources.value.some(s=>picked.value.includes(s.id)));
const removed=computed(()=>room.settings.sourceIds.some(id=>!picked.value.includes(id)));
const canSubmit=computed(()=>!importing.value&&(!removed.value||removal.value)&&(!runner.value||consent.value));
const maybeRunner=computed(()=>caps.value?.runners.some(r=>r.id===room.settings.runner));
const ranges=[7,30,90].map(value=>({value,label:'近 '+value+' 天'}));
const runnerOptions=computed(()=>[{value:'',label:'仅统计'},...(caps.value?.runners??[]).map(r=>({value:r.id,label:r.label}))]);
const units=[['week','周'],['month','月'],['year','年']];
const statsOnly=computed(()=>!room.settings.runner);
const removing=ref(false);
const activeItem=computed(()=>data.value?.items?.[selected.value]);
const activeMirror=computed(()=>Array.isArray(data.value)?data.value[selected.value]:null);
const selectedTaste=computed(()=>Array.isArray(data.value)?data.value[selected.value]:null);
let requestSequence=0;
let viewStream=null;

async function reload(init=true){
  const seq=++requestSequence;
  const page=room.page;
  if(init){data.value=null;notice.value='';}
  readerror.value=false;
  try{
    if(page==='settings'){
      const r=await api('capabilities');
      if(seq!==requestSequence)return;
      caps.value=r;
      if(init){
        room.settings=r.settings;
        picked.value=r.settings.ready?[...r.settings.sourceIds]:r.sources.filter(s=>s.status==='ready').map(s=>s.id);
        runner.value=r.runners.some(item=>item.id===r.settings.runner)?r.settings.runner:'';
        consent.value=false;removal.value=false;
        if(r.job&&!importing.value)void trackImport(r.job.id,false);
      }
      return;
    }
    const query='?tz='+tz+(page==='attention'?'&days='+days.value:page==='journey'?'&unit='+unit.value+(period.value?'&key='+period.value:''):'');
    const r=await api(page+query);
    if(seq===requestSequence){data.value=r;if(page==='journey')selected.value=Math.max(0,r.items.length-1);}
  }catch(e){if(seq===requestSequence){if(e.message==='locked')room.locked=true;else readerror.value=true;}}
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
      if(go){const added=result.result?.added??0;room.change('now');setTimeout(()=>{notice.value=(added?'新导入 '+added+' 段会话，可以到注意力看看。':'没有新的会话。')+(result.status==='partial'?'部分记录暂不能读取，可到设置重试。':'');},0);}
    }else notice.value=result.status==='cancelled'?'已取消导入；已保存的批次保留。':'导入未完成，可以重新扫描再试。';
  }catch{notice.value='进度已断开，请重新打开设置查看。';}
  finally{importing.value=false;viewStream=null;}
}
async function saveSettings(empty=false){
  if(!canSubmit.value)return;
  const sourceIds=empty?[]:picked.value;
  importing.value=true;notice.value='';
  try{
    const r=await api('imports',{sourceIds,runnerId:empty?null:runner.value||null,revision:room.settings.revision,key:crypto.randomUUID(),
      allowEmpty:empty||!sourceIds.length,confirmRemove:removal.value,consent:consent.value});
    await trackImport(r.jobId,true);
  }catch(e){notice.value=e.message==='version-conflict'?'设置已变化，请重新扫描后重试。':'未能保存设置，请确认来源与推理授权。';importing.value=false;}
}
async function analyze(){
  if(!consent.value||importing.value)return;
  importing.value=true;notice.value='';
  try{
    const r=await api('analysis',{consent:true});task.value={id:r.jobId,status:'queued'};
    const done=await monitor(r.jobId,j=>task.value=j,s=>viewStream=s);
    notice.value=done.status==='done'?'分析已保存，可以回到品味或镜子。':done.status==='cancelled'?'已取消。':'分析未全部完成，已保存可用结果。';
  }catch{notice.value='未能启动分析。请先保存推理设置。';}finally{importing.value=false;}
}
async function submit(){
  const value=room.draft.trim();if(!value||writing.value)return;
  notice.value='';
  if(room.mode==='chat'&&!data.value?.runner){notice.value='目前是仅统计模式。可先记下想法，或到设置选择已验证的推理工具。';return;}
  if(room.mode==='chat'&&!questionConsent.value){showConsent.value=true;return;}
  writing.value=true; const mode=room.mode, context=room.context;
  try{
    if(mode==='note'){
      await api('notes',{body:room.asked?'「'+room.asked.replace(/[「」\n]+/g,' ').trim()+'」\n'+value:value});room.asked='';
      if(room.draft.trim()===value)room.draft='';
      await reload(false);notice.value='已保存在本机。';
    }else{
      const r=await api('chat',{question:value,context,consent:true});questionConsent.value=false;showConsent.value=false;
      if(room.draft.trim()===value)room.draft='';room.context='';
      const end=await monitor(r.jobId,()=>{});
      if(end.status!=='done')throw Error();
      room.pairs.push({question:value,answer:end.result?.answer??'已有记录不足，无法判断。'});
    }
  }catch{if(!room.draft)room.draft=value;notice.value='没能完成这一步，输入已保留。';}
  finally{writing.value=false;}
}
async function removeNote(){
  if(!removing.value){removing.value=true;return;}
  removing.value=false;
  try{await api('notes/'+data.value.note.id+'/delete',{});await reload(false);notice.value='已删除这条手记。';}
  catch{notice.value='没能删除，请重试。';}
}
function shift(delta){
  if(room.page==='mirror'&&data.value?.length)selected.value=(selected.value+delta+data.value.length)%data.value.length;
  if(room.page==='journey'&&data.value?.items?.length)selected.value=(selected.value+delta+data.value.items.length)%data.value.items.length;
}
function swipeEnd(event){if(swipeX.value===null)return;const diff=event.changedTouches[0].clientX-swipeX.value;if(Math.abs(diff)>45)shift(diff<0?1:-1);swipeX.value=null;}
function setUnit(next){if(unit.value!==next){unit.value=next;period.value=null;}}
function count(sessions,notes){return [sessions&&sessions+' 段会话',notes&&notes+' 条手记'].filter(Boolean).join('，');}
watch(()=>room.page,()=>{selected.value=0;showConsent.value=false;removing.value=false;void reload();});
watch(days,()=>void reload(false));
watch([unit,period],()=>void reload(false));
onMounted(async()=>{window.addEventListener('popstate',room.applyPath);await room.boot();if(!room.locked&&!room.problem)void reload();});
onUnmounted(()=>{window.removeEventListener('popstate',room.applyPath);viewStream?.close();});
</script>

<template>
  <div class="app-shell">
    <p v-if="room.demo" class="demo">演示：会话是虚构的，主题是模拟结果，不是你的记录，也不是真实 AI 分析。</p>
    <header class="top">
      <a class="wordmark" href="/now" @click.prevent="room.change('now')"><picture><source srcset="/logo-night.svg" media="(prefers-color-scheme: dark)"><img src="/logo.svg" width="2160" height="385" alt="WriteTaste"></picture></a>
      <nav aria-label="主要页面"><a v-for="[id,label] in pages" :key="id" :href="'/'+id" :aria-current="room.page===id?'page':undefined" @click.prevent="room.change(id)">{{label}}</a></nav>
      <a class="gear" href="/settings" aria-label="设置" :aria-current="room.page==='settings'?'page':undefined" @click.prevent="room.change('settings')"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3h3.4l.5 2.6 1.6.9 2.5-.9 1.7 3-2 1.7v1.9l2 1.7-1.7 3-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-3 2-1.7v-1.9l-2-1.7 1.7-3 2.5.9 1.6-.9z" transform="translate(0 .7)"/><circle cx="12" cy="12" r="3"/></svg></a>
    </header>
    <main :class="['screen',room.page]">
      <p v-if="!room.ready" class="empty">正在打开本机空间……</p>
      <section v-else-if="room.locked||room.problem" class="empty">
        <h1>回到你的本机空间</h1>
        <p>{{room.problem||'这个打开链接已失效。请让你的 AI 助手重新启动 WriteTaste，或在终端运行 writetaste start --open。'}}</p>
      </section>
      <p v-else-if="readerror" class="empty">暂时没有读到数据。<button class="quiet" @click="reload()">重试</button></p>
      <template v-else-if="room.page==='settings'">
        <section class="settings-card">
          <div class="row"><div><h1>导入会话</h1><p class="muted">{{caps?'本机发现 '+readySources.length+' 个可读取的 Harness':'正在扫描已知会话目录……'}}</p></div><button class="quiet" :disabled="importing" @click="reload(false)"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 10a6.5 6.5 0 1 1-2-4.7M16.5 2.800V6H13.3"/></svg>重新扫描</button></div>
          <template v-if="caps">
          <fieldset :disabled="importing"><legend class="sr-only">选择要导入的来源</legend>
            <label class="source"><span><input type="checkbox" :checked="all" :indeterminate.prop="some" :disabled="!readySources.length" @change="toggleAll"> 全选</span><small>会话文件数</small></label>
            <label v-for="s in visibleSources" :key="s.id" class="source"><span><input type="checkbox" v-model="picked" :value="s.id" :disabled="s.status!=='ready'&&!picked.includes(s.id)"> {{s.label}}</span><small>{{s.status==='ready'?s.count:'暂不可读'}}</small></label>
            <p v-if="!visibleSources.length" class="muted">没有找到可读的会话。也可以先从一条随手记开始。</p>
          </fieldset>
          <div class="row runner"><label for="runner">推理工具</label><Pick id="runner" v-model="runner" :options="runnerOptions" :disabled="importing"/></div>
          <p v-if="!caps.runners.length" class="muted">当前环境没有通过验证的推理工具。仅统计不会把内容发到云端。</p>
          <label v-if="runner" class="approval"><input type="checkbox" v-model="consent"> 我知道使用所选工具分析时，脱敏片段可能被发到云端并消耗额度。</label>
          <label v-if="removed" class="approval"><input type="checkbox" v-model="removal"> 清除取消选择的来源及其关联分析。本机原会话与手记不会删除。</label>
          <div class="row footer-actions"><small class="muted">已选 {{picked.length}} 个 · {{visibleSources.filter(s=>picked.includes(s.id)).reduce((n,s)=>n+(s.count||0),0)}} 个会话文件</small>
            <button class="primary" :disabled="!canSubmit" @click="saveSettings(!picked.length&&!room.settings.ready)">{{picked.length?'导入所选':room.settings.ready?'保存设置':'不导入，先使用'}}</button></div>
          <button v-if="maybeRunner" class="quiet" :disabled="!consent||importing" @click="analyze">分析当前已导入的记录</button>
          </template>
          <div v-if="importing&&task" class="progress" aria-live="polite"><progress :value="task.progress||0" :max="Math.max(1,task.total||0)"/><span>{{task.progress||0}} / {{task.total||0}}</span><button class="quiet" @click="api('jobs/'+task.id+'/cancel',{})">取消</button></div>
          <p class="notice" v-if="notice" role="status">{{notice}}</p>
        </section>
      </template>
      <template v-else-if="room.page==='now'">
        <section class="now-card">
          <h1>最近，你有好好关注自己吗？</h1>
          <p v-if="room.asked&&room.mode==='note'" class="asked"><span>{{room.asked}}</span><button class="quiet" aria-label="不回答这个问题" @click="room.asked=''">×</button></p>
          <form class="editor" @submit.prevent="submit">
            <textarea v-model="room.draft" :placeholder="room.mode==='note'?'写下此刻脑海里的任何东西……':'你想问过去的自己什么？'" :aria-label="room.mode==='note'?'随手记':'聊一聊'" :maxlength="room.mode==='note'?5800:1200" @keydown.ctrl.enter.prevent="submit"></textarea>
            <div class="editor-bar"><div class="switch" aria-label="写作方式"><button type="button" :aria-pressed="room.mode==='note'" @click="room.setMode('note')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l.8-3.4L13.5 4a1.6 1.6 0 0 1 2.4 2.4L7.3 15.2 4 16ZM12 5.5 14.5 8"/></svg>随手记</button><button type="button" :aria-pressed="room.mode==='chat'" @click="room.setMode('chat')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3.5c4 0 7 2.6 7 6s-3 6-7 6c-.9 0-1.7-.1-2.5-.4L4 16.500l.9-3C3.7 12.5 3 11.1 3 9.500c0-3.4 3-6 7-6ZM7 9.500h0M10 9.500h0M13 9.500h0"/></svg>聊一聊</button></div><button type="submit" class="send" :disabled="!room.draft.trim()||writing" aria-label="提交"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4.500M5 9l5-5 5 5"/></svg></button></div>
          </form>
          <p v-if="room.context&&room.mode==='chat'" class="muted">带入观察：{{room.context}}</p>
          <p v-if="room.mode==='chat'&&showConsent" class="notice">相关脱敏片段可能经所选工具发往云端。<button class="quiet" @click="questionConsent=true;submit()">确认发送</button></p>
          <p v-if="notice" class="notice" role="status">{{notice}}</p>
          <div v-if="room.mode==='note'" class="prompts">
            <button v-if="data?.note" class="quiet note" @click="room.ask(statsOnly?'再看这条手记：'+data.note.body.replace(/\s+/g,' ').slice(0,60):data.note.body.slice(0,1200))"><small><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4.300l2.8 1.6"/></svg>过去的我</small><span>{{data.note.body}}</span></button>
            <button v-if="data?.note" class="quiet remove" @click="removeNote">{{removing?'确认删除，不能恢复':'删除这条'}}</button>
            <button class="quiet prompt" @click="room.ask('今天，哪一刻让你觉得自在？')"><svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17v-6M10 11C10 7 7 5.5 2.5 5.5 2.5 9.5 5.5 11.5 10 11ZM10 10c0-3.5 2.5-5.5 7.5-5.500C17.5 8.5 14.5 10.5 10 10"/></svg>今天，哪一刻让你觉得自在？</button>
          </div>
          <div v-else-if="room.pairs.length" aria-live="polite" class="chat"><div v-for="(turn,i) in room.pairs" :key="i"><p><b>我</b> {{turn.question}}</p><p><b><img src="/favicon.svg" width="16" height="16" alt="WriteTaste"></b> {{turn.answer}}</p></div></div>
        </section>
      </template>
      <template v-else-if="room.page==='attention'">
        <div class="row"><h1>注意力的流向</h1><Pick plain label="日期范围" v-model="days" :options="ranges"/></div>
        <p class="lead">{{data?.observation||'正在整理会话数量……'}}</p>
        <River v-if="data?.coverage[1]" :data="data"/>
        <p v-else-if="data" class="empty">可以在设置中导入会话。这里不会生成示例趋势。</p>
        <p class="chart-caption">按每日会话数，曲线已平滑</p>
      </template>
      <template v-else-if="room.page==='taste'">
        <h1>我的品味</h1>
        <template v-if="selectedTaste">
          <div class="journey-content">
            <Art kind="taste" :items="data" :selected="selected" @select="selected=$event"/>
            <div aria-live="polite" class="step">
              <small>在 {{selectedTaste.weight}} 段会话或手记里提过</small>
              <h2>{{selectedTaste.label}}</h2>
              <p v-if="selectedTaste.text">{{selectedTaste.text}}</p>
              <blockquote v-for="quote in selectedTaste.quotes" :key="quote.text" :class="{own:quote.from==='随手记'}"><small>{{quote.day}} · {{quote.from}}</small>{{quote.text}}</blockquote>
              <button class="mirror-question" @click="room.ask('说到「'+selectedTaste.label+'」，你现在还在意吗？')">你现在还在意吗？</button>
            </div>
          </div>
          <p class="chart-caption">只归拢你自己明确提过的要求，色块越大提得越多。</p>
        </template>
        <div v-else-if="data" class="empty"><p>还没有找到你明确提过的要求。</p><p class="muted">在会话或随手记里说过「简单一点」「别太啰嗦」这类话，就会出现在这里。</p></div>
      </template>
      <template v-else-if="room.page==='mirror'">
        <section class="mirror-body" @touchstart.passive="swipeX=$event.touches[0].clientX" @touchend.passive="swipeEnd" @keydown.left="shift(-1)" @keydown.right="shift(1)">
          <template v-if="activeMirror">
            <div aria-live="polite">
              <div class="stack"><h1 v-for="(x,i) in data" :key="i" :class="{on:selected===i}">{{x.observation}}</h1></div>
              <div class="stack"><p v-for="(x,i) in data" :key="i" :class="['muted',{on:selected===i}]">{{x.basis}}</p></div>
            </div>
            <div class="stack"><button class="mirror-question on" @click="room.ask(activeMirror.question,activeMirror.observation+'。'+activeMirror.basis)">{{activeMirror.question}}</button><span v-for="(x,i) in data" :key="i" class="mirror-question" aria-hidden="true">{{x.question}}</span></div>
          </template>
          <h1 v-else>镜子</h1>
          <p v-if="data&&!activeMirror" class="muted">还没有最近的记录。导入会话，或写几条随手记，再来照一照。</p>
          <div v-if="data?.length>1" class="dots"><button class="step-by" aria-label="上一条观察" @click="shift(-1)">‹</button><button class="dot" v-for="(x,i) in data" :key="i" :aria-pressed="selected===i" :aria-label="'第 '+(i+1)+' 条观察'" @click="selected=i"></button><button class="step-by" aria-label="下一条观察" @click="shift(1)">›</button></div>
          <picture><source srcset="/lake-night.webp" media="(prefers-color-scheme: dark)"><img src="/lake.webp" alt="" width="1585" height="302" class="lake"></picture>
          <p v-if="activeMirror" class="chart-caption">只数本机的会话和随手记，不推测原因。</p>
        </section>
      </template>
      <template v-else-if="room.page==='journey'">
        <div class="row journey-head"><h1>我的足迹</h1><div class="switch" role="group" aria-label="查看范围"><button v-for="[id,label] in units" :key="id" type="button" :aria-pressed="unit===id" @click="setUnit(id)">{{label}}</button></div></div>
        <template v-if="data?.items">
          <div class="year period"><button class="quiet" aria-label="更早" :disabled="!data.prev" @click="period=data.prev">‹</button><span aria-live="polite">{{data.label}}</span><button class="quiet" aria-label="更近" :disabled="!data.next" @click="period=data.next">›</button></div>
          <div v-if="activeItem" class="journey-content">
            <Art kind="rings" :items="data.items" :selected="selected" @select="selected=$event"/>
            <div aria-live="polite" class="step">
              <small>{{activeItem.label}}</small>
              <h2>{{activeItem.events[0]?.title??count(activeItem.sessions,activeItem.noteCount)}}</h2>
              <p v-for="(event,i) in activeItem.events" :key="i"><b v-if="i">{{event.title}}</b> {{event.text}}</p>
              <p v-if="activeItem.events.length" class="muted">{{count(activeItem.sessions,activeItem.noteCount)}}</p>
              <blockquote v-if="activeItem.opening"><small>{{activeItem.sessions>1?'聊得最多的一段里，你说':'你说'}}</small>{{activeItem.opening}}</blockquote>
              <blockquote v-for="(note,i) in activeItem.notes" :key="'n'+i" class="own"><small>随手记</small><span>{{note}}</span></blockquote>
              <p v-if="activeItem.noteCount>activeItem.notes.length" class="muted">还有 {{activeItem.noteCount-activeItem.notes.length}} 条手记。</p>
              <p v-if="activeItem.busiest" class="muted">{{activeItem.busiest.day}}聊得最多，有 {{activeItem.busiest.sessions}} 段。</p>
              <div v-if="data.items.length>1" class="year"><button class="quiet" aria-label="上一个足迹" @click="shift(-1)">←</button><button class="quiet" aria-label="下一个足迹" @click="shift(1)">→</button></div>
            </div>
          </div>
          <p v-if="activeItem" class="chart-caption">{{data.total.active}} 天留下了足迹，共 {{count(data.total.sessions,data.total.notes)||data.items.length+' 件事'}}。越靠外日子越近，圆点越大会话越多。</p>
          <p v-else class="empty">还没有足迹。导入会话，或写一条随手记，就会出现在这里。</p>
        </template>
      </template>
    </main>
  </div>
</template>
