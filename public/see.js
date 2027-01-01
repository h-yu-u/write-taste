// 此刻、注意力、品味、镜子、足迹五页共用一个示例窗口：切换时只换说明文字和窗口里的页面，不重新载入。
// 没有脚本时，每一页都是能直接打开的普通网页。“初心”没有示例窗口，照常打开，不在这里切换。
const demo=document.querySelector('#demo'), menu=document.querySelector('#menu'), tabs=[...document.querySelectorAll('.tabs a:not(.origin)')];
const pages=tabs.map(tab=>tab.pathname), here=()=>location.pathname.replace(/\/$/,'');
let shown=here(), turn=0;
const tell=()=>demo.contentWindow?.postMessage({writetaste:{page:shown.slice(1)}},location.origin);
async function show(path,{push=false,ask=true}={}){
  const mine=++turn;
  if(menu.matches('[popover]:popover-open'))menu.hidePopover();
  try{
    const reply=await fetch(path);if(!reply.ok)throw Error();
    const page=new DOMParser().parseFromString(await reply.text(),'text/html');
    if(mine!==turn)return;
    if(push)history.pushState(null,'',path);
    shown=path;document.title=page.title;
    for(const part of ['.intro','.continue-link'])document.querySelector(part).replaceWith(page.querySelector(part));
    document.querySelector('link[rel=canonical]').href=page.querySelector('link[rel=canonical]').href;
    tabs.forEach(tab=>{if(tab.pathname===path)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');});
    if(ask)tell();
    if(push)scrollTo(0,0);
  }catch{if(mine===turn)location.assign(path);}
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if(!link||event.button||event.metaKey||event.ctrlKey||event.shiftKey||link.origin!==location.origin||!pages.includes(link.pathname))return;
  event.preventDefault();
  if(link.pathname===here())scrollTo(0,0);
  void show(link.pathname,{push:link.pathname!==here()});
});
window.addEventListener('popstate',()=>void show(here()));
window.addEventListener('message',event=>{
  if(event.source!==demo.contentWindow||event.origin!==location.origin)return;
  const {page,height}=event.data?.writetaste??{};
  if(height){demo.style.height=height+2+'px';demo.classList.add('ready');}
  // 在窗口里点了问题会跳到“此刻”，网址和说明跟着换。
  if(pages.includes('/'+page)&&'/'+page!==shown)void show('/'+page,{push:true,ask:false});
});
