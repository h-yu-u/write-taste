// 足迹的年轮：同一条曲线既用来画木纹，也用来放圆点，圆点才会正好落在圈上。
const cx=210, cy=185;
export const box=[420,370];
const at=(r,a,variant=0)=>{
  const ripple=1+.045*Math.cos(a*2-.62)+.065*Math.sin(a*3+.9)+.032*Math.cos(a*5-.5)+.021*Math.sin(a*8+.3)+.008*Math.sin(a*15+r*.04);
  const d=r*ripple+.45*Math.sin(a*19+variant*.76)+.55*Math.sin(a*11+variant*.23);
  return [cx-7+10*Math.pow(r/187,1.5)+Math.cos(a)*d,cy+8-11*r/187+Math.sin(a)*d*.887];
};
// turn 是转了几圈，0 在正上方，顺时针。
export const point=(r,turn)=>at(r,(turn-.25)*Math.PI*2);
export const contour=(r,variant=0)=>'M'+Array.from({length:128},(_,i)=>at(r,i/64*Math.PI,variant).map(v=>v.toFixed(1)).join(',')).join('L')+'Z';
export const edge=contour(181.4);
export const ink=Array.from({length:67},(_,i)=>({d:contour(8+i*2.64+Math.sin(i*1.8)*.55,i),opacity:(.19+.13*(1+Math.cos(i*.68))/2).toFixed(2)}));
const rand=i=>{const s=Math.sin(i*419.271+17.23)*48271.862;return s-Math.floor(s);};
export const grain=Array.from({length:260},(_,i)=>({
  d:'M'+(20+rand(i*5)*380).toFixed(1)+','+(15+rand(i*5+1)*340).toFixed(1)+'l'+(.4+rand(i*5+2)*1.8).toFixed(1)+','+(.1+rand(i*5+3)*.8).toFixed(1),
  opacity:(.13+rand(i*5+4)*.34).toFixed(2)
}));
