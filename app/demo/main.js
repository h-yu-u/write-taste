// 官网里的示例窗口：真实界面加虚构数据，由外层页面的标签切换。
import { createApp, nextTick, watch } from 'vue';
import { createPinia } from 'pinia';
import App from '../web/App.vue';
import '../web/style.css';
import './demo.css';
import { pages, useRoom } from './state.js';

const send=message=>parent.postMessage({writetaste:message},location.origin);
if(parent===window)location.replace('/'+(pages.find(([id])=>id===location.hash.slice(1))?.[0]??'attention'));
else{
  // 应用切换页面会改网址；窗口里不改，免得影响外层页面的后退。
  history.pushState=history.replaceState=()=>{};
  // 窗口高度跟着内容走，注意力的河流不能反过来再跟着窗口高度变。
  Object.defineProperty(window,'innerHeight',{get:()=>window.innerWidth>760?752:800});
  const pinia=createPinia(), app=createApp(App).use(pinia), room=useRoom(pinia), tip=document.querySelector('#tip'), root=document.querySelector('#app');
  const show=id=>{if(pages.some(([page])=>page===id)){tip.hidden=true;room.change(id);}};
  show(location.hash.slice(1));
  app.mount(root);
  document.addEventListener('submit',event=>{
    if(room.mode==='chat')return;
    event.preventDefault();event.stopPropagation();
    tip.style.top=event.target.getBoundingClientRect().bottom+8+'px';tip.hidden=false;
  },true);
  document.addEventListener('input',()=>{tip.hidden=true;});
  window.addEventListener('message',event=>{if(event.source===parent&&event.origin===location.origin)show(event.data?.writetaste?.page);});
  watch(()=>room.page,page=>{tip.hidden=true;send({page});});
  // 第一页画好了再告诉外层，外层才把窗口显示出来。
  const height=()=>Math.ceil(root.getBoundingClientRect().height);
  const first=()=>root.querySelector('.screen:not(:has(.boot))')&&nextTick(()=>{drawn.disconnect();send({height:height(),ready:true});});
  const drawn=new MutationObserver(first);drawn.observe(root,{childList:true,subtree:true});first();
  new ResizeObserver(()=>send({height:height()})).observe(root);
}
