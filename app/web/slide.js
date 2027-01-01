// 导航下划线从旧标签滑到新标签。位置没法比较，或系统要求减少动态效果时，直接换。
export const calm=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export function slide(from,to){
  if(!from||!to||from===to||calm())return;
  const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
  if(!a.width||!b.width||Math.abs(a.top-b.top)>2)return;
  to.animate([{transform:`translateX(${a.left-b.left}px) scaleX(${a.width/b.width})`},{transform:'none'}],
    {duration:340,easing:'cubic-bezier(.3,.7,.2,1)',pseudoElement:'::after'});
}
