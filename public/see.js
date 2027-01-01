// 此刻、注意力、品味、镜子、足迹五页共用一个示例窗口：切换时只换说明文字和窗口里的页面，不重新载入。
// 没有脚本时，每一页都是能直接打开的普通网页。“初心”没有示例窗口，直接打开。
const demo=document.querySelector('#demo'), menu=document.querySelector('#menu'), tabs=[...document.querySelectorAll('.tabs a:not(.origin)')];
const pages=tabs.map(tab=>tab.pathname), here=()=>location.pathname.replace(/\/$/,'');
const saved=new Map(), calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let shown=here(), turn=0;
// 窗口第一次画好之前先藏着，画好再淡入，不露空白框；等太久就直接显示。
const reveal=()=>document.documentElement.classList.remove('waiting');
document.documentElement.classList.add('waiting');setTimeout(reveal,2500);
const load=path=>{
  if(!saved.has(path))saved.set(path,fetch(path).then(reply=>{if(!reply.ok)throw Error();return reply.text();}).catch(error=>{saved.delete(path);throw error;}));
  return saved.get(path);
};
// 导航下划线从旧标签滑到新标签。
function mark(path){
  const from=tabs.find(tab=>tab.hasAttribute('aria-current')), to=tabs.find(tab=>tab.pathname===path);
  tabs.forEach(tab=>{if(tab===to)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');});
  if(!from||!to||from===to||calm())return;
  const a=from.getBoundingClientRect(), b=to.getBoundingClientRect();
  if(!a.width||Math.abs(a.top-b.top)>2)return;
  from.animate([{opacity:0},{opacity:0}],{duration:240,pseudoElement:'::after'});
  to.animate([{transform:`translateX(${a.left-b.left}px) scaleX(${a.width/b.width})`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.3,.7,.2,1)',pseudoElement:'::after'});
}
const tell=()=>demo.contentWindow?.postMessage({writetaste:{page:shown.slice(1)}},location.origin);
async function show(path,{push=false,ask=true}={}){
  const mine=++turn;
  if(menu.matches('[popover]:popover-open'))menu.hidePopover();
  // 先换网址、导航和窗口，不等说明文字。
  if(push){history.pushState(null,'',path);scrollTo({top:0,behavior:calm()?'auto':'smooth'});}
  shown=path;mark(path);if(ask)tell();
  try{
    const page=new DOMParser().parseFromString(await load(path),'text/html');
    if(mine!==turn)return;
    document.title=page.title;
    for(const part of ['.intro','.continue-link']){const next=page.querySelector(part);next.classList.add('swapped');document.querySelector(part).replaceWith(next);}
    document.querySelector('link[rel=canonical]').href=page.querySelector('link[rel=canonical]').href;
  }catch{if(mine===turn)location.assign(path);}
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if(!link||event.button||event.metaKey||event.ctrlKey||event.shiftKey||link.origin!==location.origin||!pages.includes(link.pathname))return;
  event.preventDefault();
  if(link.pathname===here())scrollTo({top:0,behavior:calm()?'auto':'smooth'});
  void show(link.pathname,{push:link.pathname!==here()});
});
// 指到链接就先取好那一页的说明。
document.addEventListener('pointerover',event=>{const link=event.target.closest?.('a');if(link?.origin===location.origin&&pages.includes(link.pathname))load(link.pathname).catch(()=>{});});
window.addEventListener('popstate',()=>void show(here()));
window.addEventListener('message',event=>{
  if(event.source!==demo.contentWindow||event.origin!==location.origin)return;
  const {page,height,ready}=event.data?.writetaste??{};
  if(height)demo.style.height=height+2+'px';
  if(ready)reveal();
  // 在窗口里点了问题会跳到“此刻”，网址和说明跟着换。
  if(pages.includes('/'+page)&&'/'+page!==shown)void show('/'+page,{push:true,ask:false});
});
