<script setup>
// 设置里的「聊一聊」：选一个自己电脑上的 AI 来连接，和发出去过什么。
import { ref, computed, onMounted } from 'vue';
import { api } from './state.js';
import { tools as about } from './tools.js';
const state=ref(null), consent=ref(false), busy=ref(false), notice=ref(''), sure=ref(false), picked=ref('');
const list=computed(()=>state.value?.tools??[]), ready=computed(()=>list.value.filter(t=>t.found?.ready)), chosen=computed(()=>ready.value.find(t=>t.id===picked.value)??ready.value[0]);
const missing=computed(()=>list.value.filter(t=>!t.found).map(t=>t.label)), stuck=computed(()=>list.value.filter(t=>t.found&&!t.found.ready));
const either=names=>names.length>1?names.slice(0,-1).join('、')+' 或 '+names.at(-1):names[0];
async function load(){try{state.value=await api('assistant');}catch{notice.value='暂时没有读到连接状态。';}}
async function act(path,body,done){busy.value=true;notice.value='';try{await api(path,body);consent.value=false;sure.value=false;await load();notice.value=done;}catch{notice.value='没有成功，请再试一次。';}finally{busy.value=false;}}
const time=at=>new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const results={failed:'，没有成功',cancelled:'，中途停下'};
onMounted(load);
</script>

<template>
  <section v-if="state?.offered||state?.sends.length" class="settings-card link-card">
    <h2>聊一聊</h2>
    <p class="muted">找自己说过的话，只在本机进行，不用连接。<template v-if="state.linked">想换一个来回答，先断开再选。</template><template v-else-if="list.length">连接电脑上的 {{either(list.map(t=>t.label))}} 以后，可以让它根据找到的话回答。</template></p>
    <div v-if="state.linked" class="row linked"><p><b>已连接 {{state.linked.label}} {{list[0]?.found?.version}}</b><small class="muted">{{list[0]?.found?.path??'原来的位置已经找不到了，断开后重新连接。'}}</small></p><button class="quiet" :disabled="busy" @click="act('assistant/disconnect',{},'已断开。之前发出去的内容收不回来。')">断开</button></div>
    <template v-else-if="chosen">
      <fieldset class="tools" aria-label="用哪一个回答"><label v-for="t in ready" :key="t.id" class="source"><span><input type="radio" name="tool" :value="t.id" :checked="t===chosen" @change="picked=t.id;consent=false">{{t.label}} {{t.found.version}}</span><small>{{t.found.path}}</small></label></fieldset>
      <label class="approval"><input type="checkbox" v-model="consent"> 我知道：每次点「让 {{chosen.label}} 说说看」，写明的那几句话会去掉密码、邮箱和号码，{{about[chosen.id].terms}}</label>
      <div class="footer-actions"><button class="primary" :disabled="!consent||busy" @click="act('assistant/connect',{id:chosen.id,path:chosen.found.path,consent:true},'已连接。到「此刻」切到「聊一聊」，问一个问题试试。')">连接 {{chosen.label}}</button></div>
    </template>
    <template v-for="t in stuck" :key="t.id">
      <p v-if="t.found.broken" class="muted">这台电脑上的 {{t.label}} 没有装完整。在终端运行下面这条命令补装，登录以后再回到这里。<br><code>npm i -g @anthropic-ai/claude-code --allow-scripts=@anthropic-ai/claude-code</code></p>
      <p v-else class="muted">{{t.label}} {{t.found.version}} 版本太旧。在终端运行 <code>{{about[t.id].update}}</code> 更新后再试。</p>
    </template>
    <p v-if="!state.linked&&missing.length" class="muted">没有找到 {{missing.join('、')}}。安装并登录{{missing.length>1&&!chosen?'其中一个':''}}以后，再回到这里。</p>
    <p v-if="notice" class="notice" role="status">{{notice}}</p>
    <details v-if="state.sends.length" class="sends"><summary>发送记录，{{state.sends.length}} 次</summary>
      <ul><li v-for="s in state.sends" :key="s.id"><details><summary><span>{{s.question}}</span><small class="muted">{{time(s.at)}} · {{s.tool}} · {{s.kind==='words'?'只发了问题':s.count+' 句'}}，{{s.chars}} 字{{results[s.status]}}</small></summary><p v-for="(line,i) in s.lines" :key="i">{{line}}</p><p v-if="s.lines.length<s.count" class="muted">另外 {{s.count-s.lines.length}} 句已经从本机删除。</p></details></li></ul>
      <button class="quiet" :disabled="busy" @click="sure?act('sends/clear',{},'发送记录已清空。'):sure=true">{{sure?'确认清空，不能恢复':'清空发送记录'}}</button>
    </details>
  </section>
</template>
