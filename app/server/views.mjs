import { wishesIn } from './wishes.mjs';
import { topicNames, topicOf as guess } from './topics.mjs';
import { DAY, dayString, periodOf, weekday } from './periods.mjs';
import { clean } from './sources.mjs';
import { excerpt, ownWords, telling } from './recall.mjs';
import { createHash } from 'node:crypto';
const dateFmt=tz=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
const sourceLabel={claude:'Claude Code',codex:'Codex'};
const palette=['#25482e','#6d936f','#dca650','#d1561d','#4a83a0','#8c4a6e'], reserved={'其他':'#a79a7d','未分类':'#b5ab92'};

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
// 前后各至少 5 段已归类会话，占比相差至少 15 个百分点。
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
    if(series[i].topics[up]&&delta>=.15&&score>best){best=score;marker={day:series[i].day,topic:up,label:up+'话题上升'};}
  }
  return {observation:'近 '+days+' 天，'+text+note,marker};
}
// 没有 AI 分析时，按用户自己话里的常见词在本机归类。
function guessed(store,from){
  const said=new Map();
  for(const {source,session,body} of store.q('SELECT source,session,body,MIN(at) AS at FROM files JOIN events ON file=key WHERE at>=? GROUP BY source,session,event ORDER BY at',from)){
    const id=identifier(source,session);if(!said.has(id))said.set(id,[]);said.get(id).push(body);
  }
  return new Map([...said].flatMap(([id,messages])=>{const label=guess(messages);return label?[[id,label]]:[];}));
}
export function attention(store,days,tz,offlineSources=[],now=Date.now()) {
  const {fmt,dates}=windowDays(days,tz,now);
  const slots=new Map(dates.map(day=>[day,{}]));
  const analysed=new Map(solved(store).flatMap(row=>{const topic=row.items.find(x=>x.kind==='topic');return topic?[[identifier(row.source,row.session),topic.label]]:[];}));
  const local=!analysed.size, topics=local?guessed(store,Date.parse(dates[0])-DAY):analysed;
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
  const everyLabel=mode==='source'?Object.values(sourceLabel):local?topicNames:[...new Set(summaries(store).sort((a,b)=>a.at-b.at||a.session.localeCompare(b.session)).map(row=>topics.get(identifier(row.source,row.session))).filter(Boolean))];
  const names=Object.entries(tally).filter(([name])=>!reserved[name]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,local?6:4).map(([name])=>name)
    .sort((a,b)=>everyLabel.indexOf(a)-everyLabel.indexOf(b));
  const mainNames=new Set(names);if(Object.keys(tally).some(name=>!mainNames.has(name)&&name!=='未分类'))names.push('其他');
  if(tally['未分类'])names.push('未分类');
  const series=[...slots].map(([day,counts])=>{
    const groups={};for(const [key,n] of Object.entries(counts)){const label=mainNames.has(key)||key==='未分类'?key:'其他';groups[label]=(groups[label]??0)+n;}
    return {day,counts:groups,gap:offlineSources.length>0&&Object.keys(groups).length===0};
  });
  const topicSeries=[...slots].map(([day,counts])=>({day,topics:Object.fromEntries(Object.entries(counts).filter(([name])=>name!=='未分类'))}));
  const {observation,marker}=!total?{observation:'这段时间还没有可统计的会话。',marker:null}:
    mode==='source'?{observation:'近 '+days+' 天记录了 '+total+' 段会话。还看不出主题，先按来源显示。',marker:null}:
    describe(topicSeries,names.filter(name=>!reserved[name]),days,classified,total);
  return {unit:'session',mode,local,coverage:[classified,total],legend:paint(names,everyLabel),series,observation,marker};
}
// 分析得到的偏好排在前面；其余从用户自己的话里找明确提过的要求。每个色块都附原话，不下结论。
export function taste(store,tz='UTC'){
  const fmt=dateFmt(tz), groups=new Map(), said=new Map();
  for(const row of solved(store))for(const i of row.items){
    if(i.kind!=='preference'||!['for','against'].includes(i.stance))continue;
    const key=i.label+'|'+i.scope;
    const entry=groups.get(key)??{label:i.label,text:i.text,for:new Set(),against:new Set()};
    entry[i.stance].add(identifier(row.source,row.session)); groups.set(key,entry);
  }
  const add=(place,at,from,body)=>{
    for(const {label,quote} of wishesIn(body)){
      const entry=said.get(label)??{places:new Set(),quotes:new Map()};
      entry.places.add(place);
      if(!entry.quotes.has(quote)||entry.quotes.get(quote).at<at)entry.quotes.set(quote,{at,from});
      said.set(label,entry);
    }
  };
  for(const row of store.q('SELECT source,session,at,body FROM files JOIN events ON file=key'))add(identifier(row.source,row.session),row.at,sourceLabel[row.source]??'其他',row.body);
  for(const note of store.q('SELECT id,at,body FROM notes'))add('note|'+note.id,note.at,'随手记',ownWords(note.body));
  const quotesOf=label=>[...said.get(label)?.quotes??[]].sort((a,b)=>b[1].at-a[1].at).slice(0,3).map(([text,{at,from}])=>({text,from,day:monthDay(fmt.format(at))}));
  const rank=(a,b)=>b.weight-a.weight||a.label.localeCompare(b.label);
  const known=[...groups.values()].filter(i=>i.for.size>i.against.size).map(i=>({label:i.label,text:i.text,weight:i.for.size,quotes:quotesOf(i.label)})).sort(rank);
  const names=new Set(known.map(i=>i.label));
  const own=[...said].filter(([label])=>!names.has(label)).map(([label,{places}])=>({label,text:'',weight:places.size,quotes:quotesOf(label)})).sort(rank);
  return [...known,...own].slice(0,5);
}
const plain=(text,n)=>{const all=[...text.replace(/\s+/g,' ').trim()];return all.length>n?all.slice(0,n).join('')+'……':all.join('');};
// 只说数得出来的事：每条都带依据，不推测原因。标题要短到手机上一行放得下，时间范围和原话写在依据里。
// 按先后排好所有说得出的观察，最该看见的在前；打开镜子时由 mirror 从里面挑一条。
export function observations(store,tz,now=Date.now()){
  const {fmt,dates}=windowDays(30,tz,now), clock=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const inside=at=>{const day=fmt.format(at);return day>=dates[0]&&day<=dates.at(-1);};
  const since=now-32*DAY, halves=[[],[]], topics=[[],[]], recent=[], out=[];
  const topicOf=new Map(solved(store).flatMap(row=>{const topic=row.items.find(x=>x.kind==='topic');return topic?[[identifier(row.source,row.session),topic.label]]:[];}));
  for(const row of store.q('SELECT source,session,MIN(at) AS at,COUNT(DISTINCT event) AS size FROM files JOIN events ON file=key GROUP BY source,session HAVING MIN(at)>=?',since)){
    if(!inside(row.at))continue;
    const i=fmt.format(row.at)<dates[15]?0:1;
    recent.push(row);halves[i].push(row);const topic=topicOf.get(identifier(row.source,row.session));if(topic)topics[i].push(topic);
  }
  const said=store.q('SELECT DISTINCT source,session,event,at,body FROM files JOIN events ON file=key WHERE at>=?',since).filter(e=>inside(e.at));

  // 看每句话的时间，不看会话从几点开始：晚上十点聊到凌晨两点也算。凌晨的话归到前一晚。
  const nights=new Map();
  for(const {at} of said){
    const [h,m]=clock.format(at).split(':').map(Number);if(h>=5&&h<23)continue;
    const night=h<5?dayString(Date.parse(fmt.format(at))-DAY):fmt.format(at), late=(h+1)%24*60+m;
    if(night>=dates[0]&&!(nights.get(night)?.late>=late))nights.set(night,{late,day:fmt.format(at),time:(h<5?'凌晨 ':'晚上 ')+h+':'+String(m).padStart(2,'0')});
  }
  if(nights.size>=2){
    const last=[...nights.values()].reduce((a,b)=>b.late>a.late?b:a);
    out.push({key:'night',observation:'你有 '+nights.size+' 晚聊到了深夜',basis:'最近 30 天，晚上 11 点后还在聊。最晚一次是 '+monthDay(last.day)+last.time+'。',question:'今晚，你想把时间留给谁？'});
  }

  if(topics.every(w=>w.length>=3))out.push(...[...new Set(topics.flat())].map(label=>{
    const [a,b]=topics.map(win=>win.filter(x=>x===label).length);
    return {label,a,b,delta:b/topics[1].length-a/topics[0].length};
  }).filter(x=>Math.abs(x.delta)>=.15).sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta)||y.delta-x.delta).slice(0,3).map(x=>({
    key:'topic',observation:'你'+(x.delta>0?'更常':'较少')+'聊到「'+x.label+'」',
    basis:'已归类的会话里，前 15 天 '+x.a+' / '+topics[0].length+' 段，最近 15 天 '+x.b+' / '+topics[1].length+' 段。',
    question:'最近，「'+x.label+'」对你有什么变化？'})));

  const hurry=said.filter(e=>/更快|快一点|快点|尽快|赶快|赶紧/.test(e.body)).length;
  if(hurry>=2)out.push({key:'hurry',observation:'你 '+hurry+' 次提到「快一点」',basis:'最近 30 天，也算上「更快」「尽快」「赶紧」。',question:'省下来的时间，你想怎么过？'});

  const notes=store.q('SELECT id,at,body FROM notes WHERE at<? ORDER BY at DESC',now-DAY), note=notes.find(n=>n.at<now-7*DAY)??notes[0];
  // 回答问题写下的手记，第一行是带「」的问题，这里只引用回答。
  const wrote=note&&plain(ownWords(note.body),40);
  if(wrote)out.push({key:'note|'+note.id,observation:monthDay(fmt.format(note.at))+'，你写下这句话',basis:'随手记：「'+wrote+'」',question:'现在再看，你还这么想吗？'});

  // 记录不满一个月时，从有记录那天算起，不把更早的日子说成没聊天。
  const first=store.row('SELECT MIN(at) AS at FROM events')?.at, begin=first?fmt.format(first):null, days=new Set(said.map(e=>fmt.format(e.at)));
  const span=begin?dates.filter(day=>day>=begin).length:0, off=span-days.size;
  if(days.size>=3&&off>=3)out.push({key:'off',observation:'你有 '+off+' 天没和 AI 聊天',basis:(span<30?'从 '+monthDay(begin)+'有记录算起':'最近 30 天')+'，只看已导入的来源。',question:'那几天，你过得怎么样？'});

  const weekend=recent.filter(s=>[0,6].includes(new Date(fmt.format(s.at)).getUTCDay())).length;
  if(weekend>=2)out.push({key:'weekend',observation:'周末，你也聊了 '+weekend+' 段',basis:'最近 30 天，周六和周日开始的会话。',question:'周末的时间，你想留给什么？'});

  const [before,after]=halves.map(x=>x.length), counts='最近 15 天 '+after+' 段会话，前 15 天 '+before+' 段。';
  if(before>=3&&Math.abs(after-before)/Math.max(after,before)>=.3)
    out.push(after>before?{key:'pace',observation:'你和 AI 聊得比之前多了',basis:counts,question:'多出来的这些，是你真正想聊的吗？'}:
      {key:'pace',observation:'你和 AI 聊得比之前少了',basis:counts,question:'空出来的时间，去了哪里？'});

  const longest=recent.reduce((a,b)=>!a||b.size>a.size?b:a,null);
  if(longest?.size>=5){
    const [line]=openings(store,[longest],1);
    out.push({key:'longest',observation:'最长的一段，你说了 '+longest.size+' 次话',basis:'最近 30 天说得最多的一段'+(line?'，你说：「'+plain(line,26)+'」':'，按你发出的消息数计算。'),question:'那件事，后来怎么样了？'});
  }
  if(recent.length)out.push({key:'count',observation:'你和 AI 聊了 '+recent.length+' 段',basis:'最近 30 天，按会话开始的日期计算。',question:'其中哪一段，你现在还记得？'});
  return out;
}
// 打开只给一条。同一天里不换；看过的一周内不再出现，都看过了就给最久没见的那条。
export function mirror(store,tz,now=Date.now()){
  const list=observations(store,tz,now), today=dateFmt(tz).format(now);
  if(!list.length)return {};
  return store.tx(()=>{
    store.run('DELETE FROM seen WHERE day<=?',dayString(Date.parse(today)-7*DAY));
    const seen=new Map(store.q('SELECT key,day FROM seen').map(x=>[x.key,x.day])), shown=x=>seen.get(x.key)??'';
    const {key,...item}=list.find(x=>shown(x)===today)??list.reduce((a,b)=>shown(b)<shown(a)?b:a);
    store.run('INSERT OR REPLACE INTO seen VALUES(?,?)',key,today);
    return item;
  });
}
const weekdays='日一二三四五六';
const monthDay=day=>Number(day.slice(5,7))+' 月 '+Number(day.slice(8,10))+' 日';
const periodLabel=(unit,key)=>{
  if(unit==='year')return key+' 年';
  if(unit==='month')return key.slice(0,4)+' 年 '+Number(key.slice(5))+' 月';
  return monthDay(key)+' – '+monthDay(dayString(Date.parse(key)+6*DAY));
};
// 会话开头常是命令或一句“继续”，每段只取看得出在聊什么的一句，聊得多的在前，说过一样的只留一次。
function openings(store,sessions,limit=5){
  const lines=new Set();
  for(const {source,session} of sessions.slice(0,24)){
    for(const {body} of store.q('SELECT body FROM files JOIN events ON file=key WHERE source=? AND session=? ORDER BY at LIMIT 3',source,session)){
      const line=body.split('\n').map(x=>x.trim()).find(x=>!/^[/<{[$#]/.test(x)&&(x.match(/[\p{L}\p{N}]/gu)?.length??0)>=6);
      if(line){lines.add([...line].length>64?[...line].slice(0,64).join('')+'……':line);break;}
    }
    if(lines.size===limit)break;
  }
  return [...lines];
}
// 一段日子的头一天和最后一天。
function periodDays(unit,key){
  if(unit==='week')return [key,dayString(Date.parse(key)+6*DAY)];
  if(unit==='year')return [key+'-01-01',key+'-12-31'];
  return [key+'-01',dayString(Date.UTC(Number(key.slice(0,4)),Number(key.slice(5)),0))];
}
const recentLabel={week:'最近一周',month:'最近一个月',year:'最近一年'};
// 足迹先用本机记录：周和月按天、年按月合成一个点。分析得到的经历只做补充，没有也照常显示。
// 当前这一周、月、年换成到今天为止的最近一段，月初和周一打开也不会只剩一两个点。
export function journey(store,{unit='month',key=null,tz='UTC',now=Date.now()}={}){
  const fmt=dateFmt(tz), days=new Map();
  const at=day=>{if(!days.has(day))days.set(day,{sessions:[],notes:[],events:[]});return days.get(day);};
  for(const row of store.q('SELECT source,session,MIN(at) AS at,COUNT(DISTINCT event) AS size FROM files JOIN events ON file=key GROUP BY source,session'))at(fmt.format(row.at)).sessions.push(row);
  for(const note of store.q('SELECT at,body FROM notes ORDER BY at'))at(fmt.format(note.at)).notes.push(note.body);
  const seen=new Set();
  for(const row of solved(store))for(const item of row.items){
    if(item.kind!=='event'||seen.has(item.at+'|'+item.label))continue;
    seen.add(item.at+'|'+item.label);at(item.at).events.push({title:item.label,text:item.text});
  }
  const byMonth=unit==='year', of=periodOf[unit], id=day=>byMonth?day.slice(0,7):day;
  const active=[...days.keys()].sort(), end=fmt.format(now), today=of(end);
  // 最近一个月取 31 天，这个月的 1 日才不会漏掉。
  const since=byMonth?Number(end.slice(0,4))-(end.slice(5,7)==='12'?0:1)+'-'+String(Number(end.slice(5,7))%12+1).padStart(2,'0')+'-01':dayString(Date.parse(end)-(unit==='week'?6:30)*DAY);
  const recent=active.filter(day=>day>=since&&day<=end);
  const keys=[...new Set([...active.map(of).filter(k=>k<today),...recent.length?[today]:[]])].sort();
  const current=keys.includes(key)?key:keys.at(-1)??today, rolling=current===today;
  const [first,last]=rolling?[since,end]:periodDays(unit,current);
  const shown=rolling?recent:active.filter(day=>of(day)===current), buckets=new Map();
  for(const day of shown){
    if(!buckets.has(id(day)))buckets.set(id(day),[]);
    buckets.get(id(day)).push({day,...days.get(day)});
  }
  // 石头的位置：月视图一行一周、一列是同一个星期几；周和年按先后排，一行四块。
  const week=day=>Date.parse(periodOf.week(day)), monthsSince=day=>(day.slice(0,4)-first.slice(0,4))*12+(day.slice(5,7)-first.slice(5,7));
  const spot=day=>{if(unit==='month')return [weekday(day),(week(day)-week(first))/DAY/7];const n=byMonth?monthsSince(day):(Date.parse(day)-Date.parse(first))/DAY;return [n%4,Math.floor(n/4)];};
  const items=[...buckets].map(([id,list])=>{
    const sessions=list.flatMap(d=>d.sessions).sort((a,b)=>b.size-a.size||a.at-b.at), notes=list.flatMap(d=>d.notes).reverse();
    const busiest=list.reduce((a,b)=>b.sessions.length>a.sessions.length?b:a), [opening=null,...others]=openings(store,sessions), day=list[0].day;
    return {
      id,label:byMonth?(rolling?periodLabel('month',id):Number(id.slice(5))+' 月'):monthDay(id)+' · 周'+weekdays[new Date(id).getUTCDay()],
      spot:spot(day),
      sessions:sessions.length,notes,noteCount:notes.length,
      events:list.flatMap(d=>d.events.map(event=>({...event,day:monthDay(d.day)}))),
      opening,others,
      busiest:byMonth&&list.length>1&&busiest.sessions.length>1?{day:monthDay(busiest.day),sessions:busiest.sessions.length}:null
    };
  });
  const index=keys.indexOf(current), sum=pick=>items.reduce((n,i)=>n+pick(i),0);
  const before=shown.length?active.findLast(day=>id(day)<id(shown[0])):null, after=shown.length?active.find(day=>id(day)>id(shown.at(-1))&&day<=end):null;
  return {unit,key:current,recent:rolling,label:rolling?recentLabel[unit]:periodLabel(unit,current),prev:keys[index-1]??null,next:index<0?null:keys[index+1]??null,
    before:before?id(before):null,after:after?id(after):null,grid:unit==='month'?[7,spot(last)[1]+1]:[4,byMonth?3:2],
    total:{active:shown.length,sessions:sum(i=>i.sessions),notes:sum(i=>i.noteCount)},items};
}

// 「过去的我」：一周前的随手记，和一个月前说过的、在讲自己想法的话，每天换一句。没有就不显示。
const mine=/我(?:想|觉得|希望|喜欢|不想|不喜欢|决定|打算|担心|害怕|有点|舍不得|后悔|高兴)|想清楚|决定|舍不得|值得/;
export function past(store,tz,skip=0,now=Date.now()){
  const fmt=dateFmt(tz), today=fmt.format(now), order=x=>createHash('sha256').update(today+x.key).digest('hex');
  const sorted=list=>list.map(x=>({...x,order:order(x)})).sort((a,b)=>a.order<b.order?-1:1);
  const notes=sorted(store.q("SELECT id,id AS key,at,'note' AS source,body FROM notes WHERE at<?",now-7*DAY).map(n=>({...n,body:ownWords(n.body)})));
  const said=new Map();
  for(const row of store.q('SELECT event AS key,MIN(at) AS at,source,body FROM events JOIN files ON file=key WHERE at<? AND length(body)<=200 GROUP BY body',now-30*DAY))if(mine.test(row.body)&&telling(row.body))said.set(row.key,row);
  const spoken=sorted([...said.values()]), mixed=[];
  for(let i=0;i<Math.max(notes.length,spoken.length);i++)mixed.push(...[notes[i],spoken[i]].filter(Boolean));
  // 往年的今天排在最前。
  const same=x=>fmt.format(x.at).slice(5)===today.slice(5), list=[...mixed.filter(same),...mixed.filter(x=>!same(x))], item=list[skip%list.length];
  if(!item)return null;
  const day=fmt.format(item.at), years=Number(today.slice(0,4))-Number(day.slice(0,4));
  return {id:item.id??null,day,when:same(item)&&years?(years===1?'去年的今天':years+' 年前的今天'):(years?day.slice(0,4)+' 年 ':'')+monthDay(day),
    source:sourceLabel[item.source]??'随手记',text:excerpt(item.body,[],120),more:list.length>1};
}
// 发送记录：对得上的原话从本机取出来给人看，撤销了来源的只剩数量。
export function sends(store){
  const body=key=>{
    const [kind,a,...rest]=key.split(':');
    const row=kind==='n'?store.row('SELECT at,body FROM notes WHERE id=?',a):store.row('SELECT at,body FROM events WHERE file=? AND event=?',a,rest.join(':'));
    return row?excerpt(clean(ownWords(row.body)),[],80):null;
  };
  return store.q('SELECT * FROM sends ORDER BY at DESC LIMIT 50').map(({refs,...row})=>{const keys=JSON.parse(refs), lines=keys.map(body).filter(Boolean);return {...row,count:keys.length,lines};});
}
