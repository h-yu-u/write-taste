const DAY=86400000;
const dateFmt=tz=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
const dayString=(d)=>new Date(d).toISOString().slice(0,10);
const sourceLabel={codex:'Codex',claude:'Claude Code'};
const palette=['#234b37','#7d946e','#d3a753','#cc7140','#a79a7d','#769297'];

export function summaries(store){
  return store.q(`SELECT source,session,MIN(at) AS at FROM files JOIN events ON file=key GROUP BY source,session`);
}
function solved(store){
  return store.q('SELECT source,session,payload FROM analyses').map(row=>({...row,items:JSON.parse(row.payload)}));
}
const identifier=(s,id)=>s+'|'+id;
export function windowDays(days,tz,now=Date.now()){
  const fmt=dateFmt(tz), today=Date.parse(fmt.format(now)+'T00:00:00Z');
  return {fmt,dates:Array.from({length:days},(_,i)=>dayString(today-(days-1-i)*DAY))};
}
export function attention(store,days,tz,offlineSources=[],now=Date.now()) {
  const {fmt,dates}=windowDays(days,tz,now);
  const slots=new Map(dates.map(day=>[day,{}]));
  const topics=new Map(solved(store).flatMap(row=>{const topic=row.items.find(x=>x.kind==='topic');return topic?[[identifier(row.source,row.session),topic.label]]:[];}));
  const mode=topics.size?'topic':'source', tally={}; let total=0, classified=0;
  function add(counts,label){counts[label]=(Object.hasOwn(counts,label)?counts[label]:0)+1;}
  for(const row of summaries(store)){
    const counts=slots.get(fmt.format(row.at));if(!counts)continue;
    const topic=topics.get(identifier(row.source,row.session));
    total++;if(topic)classified++;
    const label=mode==='source'?(sourceLabel[row.source]??'其他'):topic??'未分类';
    if(!['__proto__','constructor','prototype'].includes(label)){add(counts,label);add(tally,label);}
    else {add(counts,'其他');add(tally,'其他');}
  }
  const names=Object.entries(tally).filter(([name])=>name!=='未分类').sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4).map(([name])=>name);
  const mainNames=new Set(names);if(Object.keys(tally).some(name=>!mainNames.has(name)&&name!=='未分类'))names.push('其他');
  if(tally['未分类'])names.push('未分类');
  const series=[...slots].map(([day,counts])=>{
    const groups={};for(const [key,n] of Object.entries(counts)){const label=mainNames.has(key)||key==='未分类'?key:'其他';groups[label]=(groups[label]??0)+n;}
    return {day,counts:groups,gap:offlineSources.length>0&&Object.keys(groups).length===0};
  });
  const observation=total?mode==='source'?'近 '+days+' 天记录了 '+total+' 段会话。当前按来源显示。':'近 '+days+' 天记录了 '+total+' 段会话，其中 '+classified+' 段已归类。':'这段时间还没有可统计的会话。';
  return {unit:'session',mode,coverage:[classified,total],legend:names.map((label,i)=>({label,color:palette[i]})),series,observation};
}
export function taste(store){
  const groups=new Map();
  for(const row of solved(store))for(const i of row.items){
    if(i.kind!=='preference')continue;
    const key=i.label+'|'+i.scope;
    const entry=groups.get(key)??{label:i.label,scope:i.scope,text:i.text,for:new Set(),against:new Set()};
    entry[i.stance].add(identifier(row.source,row.session)); groups.set(key,entry);
  }
  return [...groups.values()].filter(i=>i.for.size>=2&&!i.against.size)
    .sort((a,b)=>b.for.size-a.for.size||a.label.localeCompare(b.label)).slice(0,5)
    .map(i=>({label:i.label,scope:i.scope,text:i.text,weight:i.for.size}));
}
export function mirror(store,tz,now=Date.now()){
  const {fmt,dates}=windowDays(28,tz,now), wins=[[],[]];
  const topics=new Map(solved(store).flatMap(row=>{const topic=row.items.find(x=>x.kind==='topic');return topic?[[identifier(row.source,row.session),topic.label]]:[];}));
  for(const s of summaries(store)){
    const day=fmt.format(s.at),topic=topics.get(identifier(s.source,s.session));
    if(day>=dates[0]&&day<=dates.at(-1)&&topic)wins[day<dates[14]?0:1].push(topic);
  }
  if(wins.some(w=>w.length<5))return [];
  return [...new Set(wins.flat())].map(label=>{
    const [a,b]=wins.map(win=>win.filter(x=>x===label).length/win.length);
    return {label,delta:b-a};
  }).filter(x=>Math.abs(x.delta)>=.15).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,5).map(x=>({
    observation:'比起前一个两周，最近两周你'+(x.delta>0?'更常':'较少')+'聊到「'+x.label+'」。',
    question:'最近，「'+x.label+'」对你有什么变化？'
  }));
}
export function journey(store){
  const unique=new Map();
  for(const row of solved(store))for(const item of row.items)if(item.kind==='event'){
    unique.set(item.at+'|'+item.label,{day:item.at,month:Number(item.at.slice(5,7)),title:item.label,text:item.text});
  }
  return [...unique.values()].sort((a,b)=>a.day.localeCompare(b.day));
}
