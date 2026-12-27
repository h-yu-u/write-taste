const prompt='请使用 writetaste-start 在本机启动 WriteTaste。若未安装，请先运行 npx skills add https://writetaste.com -g -y 安装该 Skill。打开本机页面，由我在页面中选择数据源。不要代我读取会话或提交导入。';
const button=document.querySelector('#copy'), text=button.querySelector('span'), fallback=document.querySelector('#fallback'), field=document.querySelector('#instruction');
let timer;
field.value=prompt;
button.addEventListener('click',async()=>{
  clearTimeout(timer);
  try{await navigator.clipboard.writeText(prompt);fallback.hidden=true;text.textContent='已复制';timer=setTimeout(()=>text.textContent='复制 Skill 指令',1700);}
  catch{fallback.hidden=false;field.focus();field.select();}
});

// “看看里面”：没有脚本时五段说明依次排开；有脚本时由顶部导航切换，并在快滚到时才载入示例窗口。
const tabs=[...document.querySelectorAll('.tabs a')], views=tabs.map(tab=>document.querySelector(tab.hash)), pages=tabs.map(tab=>tab.hash.slice(5));
const inside=document.querySelector('#inside'), demo=document.querySelector('#demo'), next=document.querySelector('.next'), menu=document.querySelector('#menu');
let current=0, seen=false;
const mark=()=>tabs.forEach((tab,i)=>{if(seen&&i===current)tab.setAttribute('aria-current','true');else tab.removeAttribute('aria-current');});
function pick(index,tell=true){
  current=index;views.forEach((view,i)=>{view.hidden=i!==index;});mark();
  const after=tabs[(index+1)%tabs.length];next.hash=after.hash;next.textContent='下一个：'+after.textContent;
  if(tell)demo.contentWindow?.postMessage({writetaste:{page:pages[index]}},location.origin);
}
const go=()=>inside.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
const fromHash=()=>tabs.findIndex(tab=>tab.hash===location.hash);
views[0].parentElement.classList.add('tabbed');
for(const link of [...tabs,next])link.addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey)return;
  event.preventDefault();
  if(location.hash!==link.hash)history.pushState(null,'',link.hash);
  if(menu.matches('[popover]:popover-open'))menu.hidePopover();
  pick(fromHash());go();
});
window.addEventListener('popstate',()=>{if(fromHash()>=0)pick(fromHash());});
demo.hidden=false;
pick(fromHash()<0?1:fromHash());
// 浏览器会先滚到说明文字那里，载入完再对齐到这一块的开头。
if(fromHash()>=0)window.addEventListener('load',()=>setTimeout(()=>inside.scrollIntoView()));
window.addEventListener('message',event=>{
  if(event.source!==demo.contentWindow||event.origin!==location.origin)return;
  const {page,height}=event.data?.writetaste??{};
  if(height)demo.style.height=height+2+'px';
  // 在窗口里点了问题会跳到“此刻”，导航跟着换。
  if(pages.includes(page)&&page!==pages[current]){
    pick(pages.indexOf(page),false);
    if(demo.getBoundingClientRect().top<60)go();
  }
});
// 滚到这一块才在导航上标出当前项。
new IntersectionObserver(([entry])=>{seen=entry.isIntersecting;mark();},{rootMargin:'-45% 0px -45%'}).observe(inside);
new IntersectionObserver((entries,watcher)=>{
  if(!entries.some(entry=>entry.isIntersecting))return;
  watcher.disconnect();demo.src='/demo/#'+pages[current];
},{rootMargin:'500px'}).observe(demo);
