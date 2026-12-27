const prompt='请使用 writetaste-start 在本机启动 WriteTaste。若未安装，请先运行 npx skills add https://writetaste.com -g -y 安装该 Skill。打开本机页面，由我在页面中选择数据源。不要代我读取会话或提交导入。';
const button=document.querySelector('#copy'), text=button.querySelector('span'), fallback=document.querySelector('#fallback'), field=document.querySelector('#instruction');
let timer;
field.value=prompt;
button.addEventListener('click',async()=>{
  clearTimeout(timer);
  try{await navigator.clipboard.writeText(prompt);fallback.hidden=true;text.textContent='已复制';timer=setTimeout(()=>text.textContent='复制 Skill 指令',1700);}
  catch{fallback.hidden=false;field.focus();field.select();}
});

// “看看里面”：没有脚本时五段说明依次排开；有脚本时变成标签页，并在快滚到时才载入示例窗口。
const tabs=[...document.querySelectorAll('.tabs a')], views=tabs.map(tab=>document.querySelector(tab.hash)), demo=document.querySelector('#demo'), bar=tabs[0].parentElement;
const pages=tabs.map(tab=>tab.hash.slice(5));
let current=0;
function pick(index,tell=true){
  current=index;
  tabs.forEach((tab,i)=>{tab.setAttribute('aria-selected',i===index);tab.tabIndex=i===index?0:-1;views[i].hidden=i!==index;});
  if(tell)demo.contentWindow?.postMessage({writetaste:{page:pages[index]}},location.origin);
}
bar.setAttribute('role','tablist');views[0].parentElement.classList.add('tabbed');
tabs.forEach((tab,i)=>{
  tab.id='tab-'+pages[i];tab.setAttribute('role','tab');tab.setAttribute('aria-controls',views[i].id);
  views[i].setAttribute('role','tabpanel');views[i].setAttribute('aria-labelledby',tab.id);
  tab.addEventListener('click',event=>{event.preventDefault();pick(i);});
  tab.addEventListener('keydown',event=>{
    const next={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1,' ':i}[event.key];
    if(next===undefined)return;
    event.preventDefault();pick(next);tabs[next].focus();
  });
});
pick(Math.max(1,tabs.findIndex(tab=>tab.hash===location.hash)));
demo.hidden=false;
window.addEventListener('message',event=>{
  if(event.source!==demo.contentWindow||event.origin!==location.origin)return;
  const {page,height}=event.data?.writetaste??{};
  if(height)demo.style.height=height+2+'px';
  // 在窗口里点了问题会跳到“此刻”，标签跟着换。
  if(pages.includes(page)&&page!==pages[current]){
    pick(pages.indexOf(page),false);
    if(bar.getBoundingClientRect().top<90)bar.scrollIntoView({block:'start'});
  }
});
new IntersectionObserver((entries,watcher)=>{
  if(!entries.some(entry=>entry.isIntersecting))return;
  watcher.disconnect();demo.src='/demo/#'+pages[current];
},{rootMargin:'500px'}).observe(demo);
