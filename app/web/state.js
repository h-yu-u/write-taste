import { defineStore } from 'pinia';
import { ref } from 'vue';
export const pages=[['now','此刻'],['attention','注意力'],['taste','品味'],['mirror','镜子'],['journey','足迹']];
export const tz=encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
export async function api(path,body){
  const r=await fetch('/api/v1/'+path,body===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json','X-WriteTaste-Client':'1'},body:JSON.stringify(body)});
  if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'request-error');
  return r.json();
}
export const useRoom=defineStore('room',()=>{
  const page=ref('now'), mode=ref('note'), draft=ref(''), held=ref(''), context=ref(''), asked=ref(''), pairs=ref([]), locked=ref(false);
  const ready=ref(false), settings=ref({ready:false,revision:0,sourceIds:[],runner:null}), problem=ref(''), demo=ref(false);
  function change(target,replace=false){
    page.value=target; const url='/'+target;
    if(location.pathname!==url) history[replace?'replaceState':'pushState']({},'',url);
  }
  function applyPath(){
    const requested=location.pathname.slice(1);
    change(requested==='settings'||pages.some(([id])=>id===requested)?requested:'now',true);
  }
  function ask(question,observation=''){
    // 没有推理工具时，问题留给自己回答：写成随手记，不丢掉正在写的内容。
    if(!settings.value.runner){setMode('note');asked.value=question.slice(0,120);change('now');return;}
    if(draft.value.trim()&&!held.value)held.value=draft.value;
    context.value=observation;draft.value=question;mode.value='chat';change('now');
  }
  function setMode(value){
    if(value==='note'&&held.value){draft.value=held.value;held.value='';}
    if(value==='note')context.value='';
    mode.value=value;
  }
  async function boot(){
    try{
      const ticket=new URLSearchParams(location.hash.slice(1)).get('ticket');
      if(ticket){
        history.replaceState({},'',location.pathname);
        await api('session',{ticket});
      }
      const next=await api('capabilities');settings.value=next.settings;demo.value=next.demo===true;
      // 第一次打开先到设置，之后可以自由切换；没有数据的页面会自己说明。
      if(next.settings.ready)applyPath();else change('settings',true);
    }catch(e){
      if(['locked','invalid-ticket'].includes(e.message))locked.value=true;
      else problem.value='没有连上本机服务。请重启 WriteTaste 后再试。';
    }finally{ready.value=true;}
  }
  return {page,mode,draft,held,context,asked,pairs,locked,ready,settings,problem,demo,change,applyPath,ask,setMode,boot};
});
export async function monitor(id,onStep,onLink=()=>{}){
  let stream;
  try{
    await new Promise((ok,fail)=>{
      stream=new EventSource('/api/v1/jobs/'+id+'/events');onLink(stream);
      stream.onmessage=e=>{const job=JSON.parse(e.data);onStep(job);if(['done','partial','failed','cancelled'].includes(job.status)){stream.close();ok();}};
      stream.onerror=()=>{stream.close();fail(Error('stream'));};
    });
    return await api('jobs/'+id);
  }finally{stream?.close();}
}
