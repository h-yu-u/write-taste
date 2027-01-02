<script setup>
// 设置里的「聊一聊」：连接用户自己的 Claude Code，和发出去过什么。
import { ref, onMounted } from 'vue';
import { api } from './state.js';
const state=ref(null), consent=ref(false), busy=ref(false), notice=ref(''), sure=ref(false);
async function load(){try{state.value=await api('assistant');}catch{notice.value='暂时没有读到连接状态。';}}
async function act(path,body,done){busy.value=true;notice.value='';try{await api(path,body);consent.value=false;sure.value=false;await load();notice.value=done;}catch{notice.value='没有成功，请再试一次。';}finally{busy.value=false;}}
const time=at=>new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const results={failed:'，没有成功',cancelled:'，中途停下'};
onMounted(load);
</script>

<template>
  <section class="settings-card link-card">
    <h2>聊一聊</h2>
    <p class="muted">找自己说过的话，只在本机进行，不用连接。连接 Claude Code 以后，可以让它根据找到的话回答。</p>
    <p v-if="!state" class="muted">{{notice||'正在找这台电脑上的 Claude Code……'}}</p>
    <template v-else>
      <div v-if="state.linked" class="row linked"><p><b>已连接 Claude Code {{state.found?.version}}</b><small class="muted">{{state.found?.path??'原来的位置已经找不到了，断开后重新连接。'}}</small></p><button class="quiet" :disabled="busy" @click="act('assistant/disconnect',{},'已断开。之前发出去的内容收不回来。')">断开</button></div>
      <p v-else-if="!state.found" class="muted">没有找到 Claude Code。安装并登录以后，再回到这里。</p>
      <p v-else-if="state.found.broken" class="muted">这台电脑上的 Claude Code 没有装完整。在终端运行下面这条命令补装，登录以后再回到这里。<br><code>npm i -g @anthropic-ai/claude-code --allow-scripts=@anthropic-ai/claude-code</code></p>
      <p v-else-if="!state.found.ready" class="muted">找到的是 Claude Code {{state.found.version}}，版本太旧。在终端运行 claude update 更新后再试。</p>
      <template v-else>
        <div class="row linked"><p><b>Claude Code {{state.found.version}}</b><small class="muted">{{state.found.path}}</small></p><button class="primary" :disabled="!consent||busy" @click="act('assistant/connect',{path:state.found.path,consent:true},'已连接。到「此刻」切到「聊一聊」，问一个问题试试。')">连接</button></div>
        <label class="approval"><input type="checkbox" v-model="consent"> 我知道：每次点「让 Claude Code 说说看」，写明的那几句话会去掉密码、邮箱和号码，用我自己的账号和额度发给 Claude。发出去就收不回来，保存多久由我的 Claude 账号设置决定。</label>
      </template>
      <p v-if="notice" class="notice" role="status">{{notice}}</p>
      <details v-if="state.sends.length" class="sends"><summary>发送记录，{{state.sends.length}} 次</summary>
        <ul><li v-for="s in state.sends" :key="s.id"><details><summary><span>{{s.question}}</span><small class="muted">{{time(s.at)}} · {{s.tool}} · {{s.kind==='words'?'只发了问题':s.count+' 句'}}，{{s.chars}} 字{{results[s.status]}}</small></summary><p v-for="(line,i) in s.lines" :key="i">{{line}}</p><p v-if="s.lines.length<s.count" class="muted">另外 {{s.count-s.lines.length}} 句已经从本机删除。</p></details></li></ul>
        <button class="quiet" :disabled="busy" @click="sure?act('sends/clear',{},'发送记录已清空。'):sure=true">{{sure?'确认清空，不能恢复':'清空发送记录'}}</button>
      </details>
    </template>
  </section>
</template>
