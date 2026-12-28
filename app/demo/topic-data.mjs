// 数字是视觉示例，不是访客记录。四条色带的形态来自已提供的设计图。
export const topics=[
  {label:'研发效率',color:'#254833'},
  {label:'产品探索',color:'#70926c'},
  {label:'阅读',color:'#d69b45'},
  {label:'生活',color:'#bb5422'}
];
export const contours=[
 [328,313,335,373,377,370,390,419,431,426,409,403,422,443,439,439,454,467,467,484,472,477],
 [671,637,607,598,610,601,591,555,524,508,462,437,449,461,454,450,464,482,488,487,492,483],
 [703,681,689,661,639,642,652,630,605,601,627,633,609,604,594,561,565,571,548,520,530,516],
 [772,752,763,765,740,723,706,715,739,741,713,689,702,703,675,663,670,640,612,573,558,565],
 [779,776,792,797,786,808,795,786,811,818,808,790,801,820,838,831,813,810,829,850,835,823]
];
export function edgeAt(row,t){
  const p=Math.max(0,Math.min(1,t))*(row.length-1),i=Math.floor(p),u=p-i;
  const a=row[Math.max(0,i-1)],b=row[i],c=row[Math.min(row.length-1,i+1)],d=row[Math.min(row.length-1,i+2)];
  return .5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u);
}
export function topicAttention(days){
  const total=90;
  const series=Array.from({length:total},(_,i)=>{
    const day=new Date(Date.UTC(2026,11,30)-(total-1-i)*86400000).toISOString().slice(0,10);
    const t=Math.max(0,(i-60)/29);
    const counts=Object.fromEntries(topics.map(({label},j)=>{
      const thickness=edgeAt(contours[j+1],t)-edgeAt(contours[j],t);
      const older=i<60?.84+.16*Math.sin(i*.29+j):1;
      return [label,Math.max(0,Math.round(thickness/22*older))];
    }));
    return {day,counts,gap:false};
  }).slice(-days);
  const marker={day:'2026-12-23',topic:'生活',label:'生活话题上升'};
  return {
    series,coverage:[series.length,series.length],legend:topics,showcase:days===30,
    marker:series.some(d=>d.day===marker.day)?marker:null,
    observation:days===30?'这个月，你从讨论效率，慢慢聊到了生活。':
      days===7?'最近几天，聊得更多的是生活。':'这段时间，聊天从研发效率慢慢延伸到生活。'
  };
}
