// 周、月、年的划分。本机服务和界面共用，不依赖 Node。日期一律写成 2026-12-27，月份写成 2026-12。
export const DAY=86400000;
export const dayString=d=>new Date(d).toISOString().slice(0,10);
// 周一是 0，周日是 6。
export const weekday=day=>(new Date(Date.parse(day)).getUTCDay()+6)%7;
export const periodOf={
  week:day=>dayString(Date.parse(day)-weekday(day)*DAY),
  month:day=>day.slice(0,7),
  year:day=>day.slice(0,4)
};
// 一天或一个月（取 1 日）落在哪一周、哪个月、哪一年。
export const periodKey=(unit,id)=>periodOf[unit](id.length===7?id+'-01':id);
// 换范围以后还停在原来那天；那天没有记录就停在它之前最近的一天。
export function nearest(items,id){
  const before=item=>{const n=Math.min(item.id.length,id.length);return item.id.slice(0,n)<=id.slice(0,n);};
  return Math.max(0,items.findLastIndex(before));
}
