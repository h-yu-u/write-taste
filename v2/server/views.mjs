const DAY=86400000;
const dateFmt=tz=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
const dayString=(d)=>new Date(d).toISOString().slice(0,10);
const sourceLabel={claude:'Claude Code',codex:'Codex'};
const palette=['#234b37','#7d946e','#d3a753','#cc5a2b','#4a83a0','#8c4a6e'], reserved={'其他':'#a79a7d','未分类':'#cfc8b4'};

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
// 颜色跟着主题走：按全部记录中首次出现的先后定色，切换日期范围或排名变化都不换色。
function paint(names,everyLabel){
  const free=new Set(palette);
  return names.map(label=>{
    if(reserved[label])return {label,color:reserved[label]};
    let slot=everyLabel.indexOf(label)%palette.length;
    while(!free.has(palette[slot]))slot=(slot+1)%palette.length;
    free.delete(palette[slot]);return {label,color:palette[slot]};
  });
}
// 与镜子同一门槛：前后各至少 5 段已归类会话，占比相差至少 15 个百分点。
function shift(series,label,split){
  const share=part=>{
    let all=0,hit=0;
    for(const {topics} of part)for(const [name,n] of Object.entries(topics)){all+=n;if(name===label)hit+=n;}
    return all<5?null:hit/all;
  };
  const before=share(series.slice(0,split)),after=share(series.slice(split));
  return before===null||after===null?0:after-before;
}
function describe(series,names,days,classified,total){
  const enough=x=>Math.abs(x.delta)>=.15, half=Math.floor(series.length/2);
  const moves=names.map(label=>({label,delta:shift(series,label,half)})).filter(enough).sort((a,b)=>b.delta-a.delta);
  const up=moves[0]?.delta>0?moves[0].label:null, down=moves.at(-1)?.delta<0?moves.at(-1).label:null;
  const note=classified<total?'已归类 '+classified+' / '+total+' 段。':'';
  const text=up&&down?'你从「'+down+'」慢慢聊到了「'+up+'」。':up?'你越来越常聊到「'+up+'」。':down?'你聊「'+down+'」的次数变少了。':
    '记录了 '+total+' 段会话。';
  let marker=null, best=0;
  const size=part=>part.reduce((n,{topics})=>n+Object.values(topics).reduce((a,b)=>a+b,0),0);
  if(up)for(let i=1;i<series.length;i++){
    // 按两侧样本量加权，避免只凭最后几天就把变化标到末尾。
    const delta=shift(series,up,i), left=size(series.slice(0,i)), score=delta*Math.sqrt(left*(classified-left));
    if(series[i].topics[up]&&delta>=.15&&score>best){best=score;marker={day:series[i].day,topic:up,label:'「'+up+'」变多'};}
  }
  return {observation:'近 '+days+' 天，'+text+note,marker};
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
  const everyLabel=mode==='source'?Object.values(sourceLabel):[...new Set(summaries(store).sort((a,b)=>a.at-b.at||a.session.localeCompare(b.session)).map(row=>topics.get(identifier(row.source,row.session))).filter(Boolean))];
  const names=Object.entries(tally).filter(([name])=>!reserved[name]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4).map(([name])=>name)
    .sort((a,b)=>everyLabel.indexOf(a)-everyLabel.indexOf(b));
  const mainNames=new Set(names);if(Object.keys(tally).some(name=>!mainNames.has(name)&&name!=='未分类'))names.push('其他');
  if(tally['未分类'])names.push('未分类');
  const series=[...slots].map(([day,counts])=>{
    const groups={};for(const [key,n] of Object.entries(counts)){const label=mainNames.has(key)||key==='未分类'?key:'其他';groups[label]=(groups[label]??0)+n;}
    return {day,counts:groups,gap:offlineSources.length>0&&Object.keys(groups).length===0};
  });
  const topicSeries=[...slots].map(([day,counts])=>({day,topics:Object.fromEntries(Object.entries(counts).filter(([name])=>name!=='未分类'))}));
  const {observation,marker}=!total?{observation:'这段时间还没有可统计的会话。',marker:null}:
    mode==='source'?{observation:'近 '+days+' 天记录了 '+total+' 段会话。还没有主题分析，先按来源显示。',marker:null}:
    describe(topicSeries,names.filter(name=>!reserved[name]),days,classified,total);
  return {unit:'session',mode,coverage:[classified,total],legend:paint(names,everyLabel),series,observation,marker};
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
