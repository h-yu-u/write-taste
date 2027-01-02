// 从自己说过的话里找原话。只在本机运行，不调用 AI；官网示例也直接用这一份。
import { DAY, dayString } from './periods.mjs';

// 问句里的虚词和“我说过”这类话不说明要找什么，先拿掉。长的排前面，免得被拆开。
const filler=new RegExp('为什么|有没有|是不是|会不会|能不能|要不要|想不想|什么时候|哪些时候|这段时间|那段时间|'+
  '什么样|什么|怎么样|怎么|怎样|如何|哪些|哪个|哪里|哪儿|哪天|哪次|多少|几次|几天|第一次|上一次|上次|最后一次|'+
  '最近|近来|这阵子|以前|之前|过去|从前|曾经|后来|现在|当时|那时候|时候|'+
  '总是|老是|经常|常常|一直|总在|反复|一共|到底|究竟|其实|可能|应该|'+
  '说过|提到|提过|聊过|聊到|写过|写到|想过|问过|记得|觉得|认为|关于|有关|对于|'+
  '帮我|告诉|看看|找找|找出|列出|一下|一些|那些|这些|那个|这个|哪一|自己|我们|他们|她们|你们|事情|东西|问题|的话|'+
  '还是|或者|但是|因为|所以|如果|可以|'+
  '[的了吗呢吧啊呀嘛么我你您他她它们是在有和跟与及都也还就才又再很太最更被把给让对从到这那哪几谁说聊提问想要做用过着会能该些个]','g');
const english=new Set('a an the i me my mine you your we our it its is are was were be been am do did does done have has had what when where who whom which why how about of in on at to for from with and or but if so than then that this these those not no any some lately recently ever always often say said tell told talk talked think thought feel felt want can could would should will just'.split(' '));
const seasons={春:[3,5],夏:[6,8],秋:[9,11],冬:[12,2]};
const digits={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,十一:11,十二:12,半:.5};
const number=s=>digits[s]??Number(s);
const two=n=>String(n).padStart(2,'0');
const monthSpan=(y,m)=>[`${y}-${two(m)}-01`,dayString(Date.UTC(y,m,0))];
const moved=(y,m,by)=>{const t=new Date(Date.UTC(y,m-1+by,1));return [t.getUTCFullYear(),t.getUTCMonth()+1];};

// 认出问题里的时间，返回首尾两天和去掉时间后的问题。认不出就不限时间。
export function timeIn(question,today){
  const [y,m,d]=today.split('-').map(Number), base=Date.parse(today), ago=n=>dayString(base-n*DAY), monday=(new Date(base).getUTCDay()+6)%7;
  const num='(\\d{1,3}|十一|十二|[一二两三四五六七八九十半])';
  const rules=[
    [/大前天/,()=>[ago(3),ago(3)]],[/前天/,()=>[ago(2),ago(2)]],[/昨[天晚]/,()=>[ago(1),ago(1)]],[/今[天晚]/,()=>[today,today]],
    [/上上(?:个)?(?:周|星期|礼拜)/,()=>[ago(monday+14),ago(monday+8)]],[/上(?:个)?(?:周|星期|礼拜)(?!末)/,()=>[ago(monday+7),ago(monday+1)]],
    [/上(?:个)?周末/,()=>[ago(monday+2),ago(monday+1)]],[/[这本](?:个)?(?:周|星期|礼拜)/,()=>[ago(monday),today]],
    [/上上个月/,()=>monthSpan(...moved(y,m,-2))],[/上(?:个)?月/,()=>monthSpan(...moved(y,m,-1))],[/(?:[这本](?:个)?|当)月/,()=>[monthSpan(y,m)[0],today]],
    [/(20\d\d)\s*年\s*(\d{1,2}|十一|十二|[一二三四五六七八九十])\s*月(?:\s*(\d{1,2})\s*[日号])?/,(_,a,b,c)=>{const n=number(b);if(n>12)return null;return c?[`${a}-${two(n)}-${two(c)}`,`${a}-${two(n)}-${two(c)}`]:monthSpan(Number(a),n);}],
    [new RegExp('(去年|前年|今年|20\\d\\d\\s*年)?(?:的)?([春夏秋冬])[天季]'),(_,w,s)=>{
      const [a,b]=seasons[s];let year=w==='去年'?y-1:w==='前年'?y-2:/\d/.test(w??'')?parseInt(w):y;
      if(!w&&(a>m))year--;
      return [`${year}-${two(a)}-01`,monthSpan(b<a?year+1:year,b)[1]];}],
    [new RegExp('(去年|前年|今年)(?:的)?\\s*'+num+'\\s*月'),(_,w,n)=>{const k=number(n);return k>=1&&k<=12?monthSpan(w==='今年'?y:w==='去年'?y-1:y-2,k):null;}],
    [/(20\d\d)\s*年/,(_,a)=>[a+'-01-01',a+'-12-31']],
    [/前年/,()=>[y-2+'-01-01',y-2+'-12-31']],[/去年/,()=>[y-1+'-01-01',y-1+'-12-31']],[/今年|这一年/,()=>[y+'-01-01',today]],
    [new RegExp('(?:最近|近|过去|这)\\s*'+num+'\\s*(天|周|个?星期|个月|年)'),(_,n,u)=>{const k=number(n);return k?[ago(Math.round(k*(u==='天'?1:/周|星期/.test(u)?7:u==='个月'?30:365))),today]:null;}],
    [/(?:最近|近|过去|这)?半年/,()=>[ago(182),today]],
    [/(?:^|[^\d])(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/,(_,a,b)=>{if(a>12||b>31)return null;const day=w=>`${w}-${two(a)}-${two(b)}`,w=day(y)>today?y-1:y;return [day(w),day(w)];}],
    [new RegExp('(?:^|[^\\d个])(\\d{1,2}|十一|十二|[一二三四五六七八九十])\\s*月(?!亮|饼|经|薪)'),(_,a)=>{const n=number(a);return n>=1&&n<=12?monthSpan(n>m?y-1:y,n):null;}]
  ];
  for(const [pattern,span] of rules){
    const hit=question.match(pattern), found=hit&&span(...hit);
    if(found)return {from:found[0],to:found[1]>today?today:found[1],rest:question.replace(hit[0],' ')};
  }
  return {from:null,to:null,rest:question};
}
// 中文按相邻两个字去找，单个字只在没有别的线索时用；英文和数字按整个词。
export function wordsIn(text){
  const left=text.normalize('NFKC').toLowerCase().replace(filler,' '), out=new Set(), single=new Set();
  for(const [word] of left.matchAll(/[a-z][a-z0-9+#.-]*|\d{2,}|[\p{Script=Han}]+/gu)){
    if(/^[a-z0-9]/.test(word)){const w=word.replace(/[.-]+$/,'');if(w.length>1&&!english.has(w))out.add(w);continue;}
    const chars=[...word];
    if(chars.length===1)single.add(word);
    else for(let i=0;i+1<chars.length;i++)out.add(chars[i]+chars[i+1]);
  }
  return out.size?[...out]:[...single];
}
const has=(body,word)=>/^[a-z0-9]/.test(word)?new RegExp('(?<![a-z0-9])'+word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![a-z0-9])').test(body):body.includes(word);
// 长的只取提到的那一段，让人看得出在说什么。
export function excerpt(body,words,size=300){
  const chars=[...body.replace(/\s+/g,' ').trim()];
  if(chars.length<=size)return chars.join('');
  const low=chars.join('').toLowerCase(), at=Math.min(...words.map(w=>low.indexOf(w)).filter(i=>i>=0),Infinity);
  const start=at===Infinity?0:Math.max(0,Math.min([...low.slice(0,at)].length-60,chars.length-size));
  return (start?'……':'')+chars.slice(start,start+size).join('')+(start+size<chars.length?'……':'');
}
// 回答镜子等问题时写的手记，第一行是问题，不是自己说的话。
export const ownWords=body=>body.replace(/^「[^」\n]*」\n/,'');
const size=body=>body.match(/[\p{L}\p{N}]/gu)?.length??0;
// 像在说一件事的话：不太短，也不是命令、路径或贴进来的内容。
export const telling=body=>{const line=body.trim();return size(line)>=7&&line.length<=400&&!/^[/<{[$#]/.test(line)&&/\p{Script=Han}{3}|[a-z]+ [a-z]+ [a-z]+/iu.test(line);};

// rows：{key,at,source,body}，body 已经脱敏。extra 是另外给的近义词。
export function recall(question,rows,{format,now=Date.now(),extra=[],limit=20,budget=6000,open=90}={}){
  const today=format(now), time=timeIn(question,today), asked=wordsIn(time.rest);
  // 说了时间，剩下的只有“忙”“去”这种单字，就看那段时间的全部。
  const words=[...new Set([...time.from&&asked.every(w=>[...w].length===1)?[]:asked,...extra.map(w=>w.normalize('NFKC').toLowerCase().trim()).filter(w=>[...w].length>1)])];
  const inside=row=>{const day=format(row.at);return day>=time.from&&day<=time.to;};
  const pool=time.from?rows.filter(inside):rows;
  const seen=new Set(), unique=list=>list.filter(({body})=>{const k=body.replace(/\s+/g,'');if(seen.has(k))return false;seen.add(k);return true;});
  let picked=[], used=[];
  if(words.length){
    const low=pool.map(row=>row.body.toLowerCase()), counts=words.map(w=>low.reduce((n,body)=>n+(has(body,w)?1:0),0));
    // 越少见的词越能说明要找的是哪件事；几乎每句都有的词不算。
    const weight=words.map((w,i)=>counts[i]?(Math.log(1+pool.length/counts[i])+.1)*(/^[不没得]/.test(w)?.35:1):0);
    const scored=pool.map((row,i)=>{let score=0;const hit=[];words.forEach((w,k)=>{if(weight[k]&&has(low[i],w)){score+=weight[k];hit.push(w);}});return {...row,score,hit};}).filter(r=>r.score);
    const best=scored.reduce((n,r)=>Math.max(n,r.score),0);
    // 找到的太少时，把只提到最关键那几个词的也带上，排在后面。
    const near=scored.filter(r=>r.score>=best*.45), key=Math.max(...weight)*.8, close=r=>words.some((w,i)=>weight[i]>=key&&r.hit.includes(w));
    picked=unique((near.length<6?scored.filter(r=>near.includes(r)||close(r)):near).sort((a,b)=>b.score-a.score||b.at-a.at)).slice(0,limit);
    used=words.filter((w,i)=>counts[i]&&picked.some(r=>r.hit.includes(w)));
  }else{
    // 问得很开：从一段时间里均匀地取，随手记优先，每天最多两句。
    const range=time.from?pool:pool.filter(r=>r.at>now-open*DAY), days=new Map();
    for(const row of unique([...range].filter(r=>telling(r.body)).sort((a,b)=>(b.source==='note')-(a.source==='note')||a.at-b.at))){
      const day=format(row.at);if(!days.has(day))days.set(day,[]);days.get(day).push(row);
    }
    const order=[...days.keys()].sort(), want=Math.min(limit,order.length), step=order.length/Math.max(1,want);
    const notes=order.flatMap(day=>days.get(day).filter(r=>r.source==='note')).slice(-Math.ceil(limit/3)), chosen=new Set(notes);
    for(let i=0;i<want&&chosen.size<limit;i++){const row=days.get(order[Math.floor(i*step)]).find(r=>!chosen.has(r));if(row)chosen.add(row);}
    for(const day of order){if(chosen.size>=limit)break;const row=days.get(day).find(r=>!chosen.has(r));if(row)chosen.add(row);}
    picked=[...chosen];
  }
  let left=budget;const quotes=[];
  for(const row of picked){
    const text=excerpt(row.body,used), cost=[...text].length;
    if(!text||cost>left)continue;
    left-=cost;quotes.push({key:row.key,at:row.at,day:format(row.at),source:row.source,text});
  }
  quotes.sort((a,b)=>b.at-a.at);
  return {from:time.from,to:time.to,words,by:words.length?'words':'open',quotes,chars:quotes.reduce((n,q)=>n+[...q.text].length,0)};
}
// 点开一句原话：同一段会话里前后各两句，和那天别的会话、手记。rows 同上，talk 是它所在的会话。
export function around(key,rows,{format,near=2,limit=4}){
  const row=rows.find(r=>r.key===key);if(!row)return null;
  const squeeze=body=>body.replace(/\s+/g,''), seen=new Set([squeeze(row.body)]), day=format(row.at);
  const fresh=r=>{const k=squeeze(r.body);if(seen.has(k))return false;seen.add(k);return true;};
  const real=r=>size(r.body)>=4&&!/^[/<{[$#]/.test(r.body.trim()), line=r=>excerpt(r.body,[],120);
  const talk=row.talk?rows.filter(r=>r.talk===row.talk&&r!==row&&real(r)).sort((a,b)=>a.at-b.at).filter(fresh):[];
  // 别的会话只取开头像样的一句。
  const others=new Map();
  for(const r of rows.filter(r=>r!==row&&(!r.talk||r.talk!==row.talk)&&format(r.at)===day&&telling(r.body)).sort((a,b)=>a.at-b.at))if(!others.has(r.talk??r.key)&&fresh(r))others.set(r.talk??r.key,r);
  return {text:excerpt(row.body,[],2000),before:talk.filter(r=>r.at<=row.at).slice(-near).map(line),after:talk.filter(r=>r.at>row.at).slice(0,near).map(line),others:[...others.values()].slice(0,limit).map(line)};
}
