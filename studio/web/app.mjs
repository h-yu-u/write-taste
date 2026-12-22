const platforms={juejin:'掘金',zhihu:'知乎',x:'X','wechat-official':'微信公众号',xiaohongshu:'小红书'};
const publicationStates={published:'已发布',deleted:'被删除'};
const unfinished=new Set(['draft','in_review','scheduled']);
const isUnfinished=p=>unfinished.has(p.status);
const access={public:'公开可访问',login_required:'需要登录',not_found:'本次未找到',check_failed:'本次核查失败',conflict:'本次快照冲突'};
const rules={passes_checked_rules:'已核规则通过',needs_review:'发布条件待核',blocked:'发布阻断'};
const facets={base:'表达基础',fit:'平台适配',reference:'参考写法'};
const outcomes={accepted:'采纳改法',kept:'保留原句',deleted:'删掉',rewritten:'自己重写'};
const needs={'base.intent':'收紧立意','base.evidence':'补齐证据','base.structure':'整理结构','base.language':'清理表述','fit.format':'调整平台形式','fit.audience':'补足读者背景'};
const labels={views:'阅读',likes:'点赞',favorites:'收藏',upvotes:'赞同',comments:'评论',shares:'转发',reposts:'转发',bookmarks:'书签'};
const times=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'});
const num=new Intl.NumberFormat('zh-CN');
const $=id=>document.getElementById(id);
const views={
  portrait:{title:null,subtitle:''},
  decisions:{title:'改稿取舍',subtitle:'你留下了什么、删了什么。下次改稿时，Agent 先读这里。'},
  library:{title:'文章状态',subtitle:'按平台查看已发布和被删除的文章。历史数据不当现值。'},
  progress:{title:'创作进度',subtitle:'只看还没发布的稿件，以及离发布还差哪一步。'}
};

function currentView(){
  const id=window.location.hash.slice(1);
  return Object.hasOwn(views,id)?id:'portrait';
}

function applyView({scroll=false}={}){
  const id=currentView();
  openSelect?.close();
  document.body.dataset.view=id;
  for(const [key] of Object.entries(views)) $(key).hidden=!state||key!==id;
  if(state) $('author').textContent=views[id].title??state.author;
  $('page-intro').textContent=views[id].subtitle;
  $('page-intro').hidden=!views[id].subtitle;
  for(const link of document.querySelectorAll('.rail nav a')){
    if(link.hash==='#'+id)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if(scroll)window.scrollTo(0,0);
}
const date=v=>v?times.format(new Date(v)):'—';
const fmt=v=>num.format(v);
const n=(tag,cls,value)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!=null)node.textContent=String(value);
  return node;
};
const add=(to,...children)=>{to.append(...children.filter(Boolean));return to;};
const chip=(label,kind='')=>n('span','chip '+kind,label);
const panel=(title,note)=>add(n('article','panel'),add(n('div','panel-head'),n('h3','',title),n('p','muted',note)));
const anchor=(label,url)=>{
  if(!url)return n('span','muted',label);
  const a=n('a','plain-link',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
};

let state;
let first=true;
const query={platform:'all',stage:'all',page:1,pageSize:5};
let openSelect=null;
let articlePlatform, progressPlatform;

const styleNames={scene:'场景开头',evidence:'引用证据',tradeoff:'说明取舍',boundary:'交代边界'};

function styleBar(count,total){
  const svg=(tag,attrs)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    return el;
  };
  return add(svg('svg',{class:'style-bar',width:'100%',height:'8','aria-hidden':'true'}),
    svg('rect',{class:'style-track',width:'100%',height:'8',rx:'4'}),
    svg('rect',{class:'style-fill',width:(100*count/total)+'%',height:'8',rx:'4'}));
}

function portrait(data){
  const target=$('portrait-body');target.replaceChildren();
  const total=data.evidenceWorks;
  if(total){
    const graph=n('div','style-graph');
    for(const t of data.traits){
      const count=t.works, label=styleNames[t.id]??t.label;
      const profile=add(n('div','style-line'),n('span','style-label',label),styleBar(count,total),
        n('span','style-count',fmt(count)+' / '+fmt(total)));
      const section=n('details','style-row');
      const summary=add(n('summary','style-toggle'),profile);
      summary.setAttribute('aria-label',label+'：'+fmt(total)+' 篇里 '+fmt(count)+' 篇找到线索');
      section.append(summary);
      section.addEventListener('toggle',()=>{
        if(section.open)for(const row of graph.querySelectorAll('.style-row[open]'))if(row!==section)row.open=false;
      });
      const proof=n('div','style-proof');
      if(!count)proof.append(n('p','muted','这批样本里还没找到线索。'));
      for(const row of t.supports){
        const chipLabel=row.via==='reviewed'?'已审稿':'待核实';
        proof.append(add(n('div','evidence'),add(n('div','evidence-top'),chip(chipLabel),anchor(platforms[row.platform]+' · '+row.title,row.url)),
          n('blockquote','','“'+row.quote+'”')));
      }
      section.append(proof);
      graph.append(section);
    }
    target.append(graph,n('p','style-caption','条形表示找到线索的篇数，不是评分。'));
  }else{
    target.append(n('p','empty','还没有文章原文，暂不能生成画像。'));
  }
  if(data.soul.trim()){
    target.append(add(n('details','full-soul style-soul'),n('summary','','作者自述'),n('pre','',data.soul)));
  }
}

function decisionLog(data){
  const target=$('decisions-body');target.replaceChildren();
  if(!data.decisions.length){
    target.append(n('p','empty','还没有取舍记录。改完稿后，对 Agent 说「记住这次取舍」。'));
    return;
  }
  const list=n('div','article-list');
  for(const d of data.decisions){
    const context=[d.platform&&platforms[d.platform],d.title,date(d.decided_at)].filter(Boolean).join(' · ');
    const line=(label,value,cls='')=>add(n('p','decision-line '+cls),n('span','small-label',label),n('span','decision-text',value));
    list.append(add(n('article','decision-row'),
      add(n('div','evidence-top'),chip(outcomes[d.outcome],d.outcome),n('span','muted small',context)),
      line('原句',d.before,d.outcome==='kept'?'is-final':'is-dropped'),
      d.suggested!==null&&d.suggested!==d.final?line('没采用',d.suggested||'（建议删掉）','is-dropped'):null,
      d.final&&d.outcome!=='kept'?line('定稿',d.final,'is-final'):null,
      n('p','muted small',d.reason?'理由：'+d.reason:'没有记录理由，不代表长期偏好。')));
  }
  target.append(list);
  if(data.decisionCount>data.decisions.length)target.append(n('p','style-caption','显示最近 '+data.decisions.length+' 条，共 '+fmt(data.decisionCount)+' 条。'));
}

function makeSelect(id, label, items, initial, onChange){
  const host=$(id);
  host.className='select-menu';
  const toggle=n('button','select-toggle');
  toggle.type='button';
  toggle.setAttribute('role','combobox');
  toggle.setAttribute('aria-label',label);
  toggle.setAttribute('aria-haspopup','listbox');
  toggle.setAttribute('aria-expanded','false');
  const list=n('ul','select-list');
  list.id=id+'-list';list.hidden=true;list.setAttribute('role','listbox');list.setAttribute('aria-label',label);
  toggle.setAttribute('aria-controls',list.id);
  let index=Math.max(0,items.findIndex(([value])=>value===initial));
  let active=index;
  function drawSelection(){
    toggle.textContent=items[index][1];
    list.querySelectorAll('[role="option"]').forEach((item,i)=>item.setAttribute('aria-selected',String(i===index)));
  }
  function point(i){
    active=(i+items.length)%items.length;
    const rows=list.querySelectorAll('[role="option"]');
    rows.forEach((row,j)=>row.classList.toggle('is-active',j===active));
    toggle.setAttribute('aria-activedescendant',rows[active].id);
    rows[active].scrollIntoView({block:'nearest'});
  }
  function close(){
    list.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.removeAttribute('aria-activedescendant');
    if(openSelect?.host===host)openSelect=null;
  }
  function open(first=index){
    if(openSelect?.host!==host)openSelect?.close();
    list.hidden=false;openSelect={host,close};toggle.setAttribute('aria-expanded','true');point(first);
  }
  function choose(i){
    const changed=index!==i;
    index=i;drawSelection();close();toggle.focus({preventScroll:true});
    if(changed)onChange(items[index][0]);
  }
  for(const [i,[,caption]] of items.entries()){
    const row=n('li','select-option',caption);row.id=id+'-option-'+i;row.setAttribute('role','option');
    row.addEventListener('mousedown',event=>event.preventDefault());
    row.addEventListener('click',()=>choose(i));
    list.append(row);
  }
  toggle.addEventListener('click',()=>list.hidden?open():close());
  toggle.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!list.hidden){e.preventDefault();close();return;}
    if(e.key==='Tab'){close();return;}
    if(e.key==='Enter'||e.key===' '){e.preventDefault();if(list.hidden)open();else choose(active);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();
    if(list.hidden)open(e.key==='Home'?0:e.key==='End'?items.length-1:index);
    else if(e.key==='Home'||e.key==='End')point(e.key==='Home'?0:items.length-1);
    else point(active+(e.key==='ArrowDown'?1:-1));
  });
  host.replaceChildren(toggle,list);drawSelection();
  return {setValue(value){ const next=items.findIndex(([v])=>v===value);if(next>=0){index=next;drawSelection();} }};
}

function initFilters(){
  const reset=(key,value)=>{query[key]=value;query.page=1;posts();};
  const platformItems=[['all','全部平台'],...Object.entries(platforms)];
  const applyPlatform=value=>{
    query.platform=value;query.page=1;
    articlePlatform.setValue(value);progressPlatform.setValue(value);
    posts();progress(state);
  };
  articlePlatform=makeSelect('platform','筛选平台',platformItems,query.platform,applyPlatform);
  progressPlatform=makeSelect('progress-platform','筛选平台',platformItems,query.platform,applyPlatform);
  makeSelect('stage','筛选文章状态',[['all','全部状态'],...Object.entries(publicationStates)],query.stage,v=>reset('stage',v));
  makeSelect('page-size','每页条数',[5,10,20,50].map(k=>[k,k+' 条']),query.pageSize,v=>reset('pageSize',v));
}

function pageList(page,total){
  const keep=new Set([1,total,page-1,page,page+1].filter(i=>i>0&&i<=total));
  const seq=[...keep].sort((a,b)=>a-b);
  return seq.flatMap((p,i)=>i&&p-seq[i-1]>1?[p-seq[i-1]===2?seq[i-1]+1:'…',p]:[p]);
}

function drawPages(total,count,start,focus){
  const container=$('page-buttons');
  container.replaceChildren();
  $('page-range').textContent=count?`显示 ${start+1}–${Math.min(start+query.pageSize,count)} 条，共 ${count} 条`:'没有可分页的文章';
  if(!count)return;
  const button=(caption,to,label,current=false)=>{
    const btn=n('button','page-button',caption);
    btn.type='button';btn.disabled=to<1||to>total;
    btn.setAttribute('aria-label',label);
    if(current)btn.setAttribute('aria-current','page');
    btn.addEventListener('click',()=>{
      if(to!==query.page){query.page=to;posts(true);}
    });
    container.append(btn);
  };
  button('上一页',query.page-1,'上一页');
  for(const p of pageList(query.page,total)){
    if(p==='…')container.append(n('span','page-gap','…'));
    else button(p,p,'第 '+p+' 页',p===query.page);
  }
  button('下一页',query.page+1,'下一页');
  if(focus)container.querySelector('[aria-current="page"]')?.focus({preventScroll:true});
}

function readingMetrics(p){
  if(!p.lastValid)return n('p','muted',p.observation?access[p.observation.access]+' · 没有可用数字':'暂无热度快照');
  const current=p.current&&!p.stale;
  const wrap=n('div','reading');
  const tag=current?'快照':p.current?'待刷新 · 上次可见':'历史 · 本次未知';
  wrap.append(n('span','muted small',tag+' '+date(p.lastValid.checked_at)));
  const inline=n('div','metric-list');
  for(const [k,v] of Object.entries(p.lastValid.metrics)){
    const delta=current&&Number.isFinite(p.deltas[k])&&p.deltas[k]>0?' (+'+fmt(p.deltas[k])+')':'';
    inline.append(n('span','metric',(labels[k]??k)+' '+(v===null?'未知':fmt(v))+delta));
  }
  wrap.append(inline);
  if(p.observation && p.observation.checked_at!==p.lastValid.checked_at)wrap.append(n('span','muted small',date(p.observation.checked_at)+' · '+access[p.observation.access]));
  return wrap;
}

function posts(focusPage=false){
  if(!state)return;
  const root=$('article-list');root.replaceChildren();
  const rows=state.publications.filter(p=>Object.hasOwn(publicationStates,p.status)&&(query.platform==='all'||p.platform===query.platform)&&(query.stage==='all'||p.status===query.stage));
  const total=Math.max(1,Math.ceil(rows.length/query.pageSize));
  query.page=Math.min(query.page,total);
  const start=(query.page-1)*query.pageSize;
  $('filtered').textContent=rows.length+' 条';
  drawPages(total,rows.length,start,focusPage);
  if(!rows.length){root.append(n('p','empty','没有符合条件的文章。'));return;}
  for(const p of rows.slice(start,start+query.pageSize)){
    const title=add(n('h3',''),anchor(p.title,p.url));
    const topic=add(n('div','row-name'),title,n('p','muted small',platforms[p.platform]+' · '+p.format+(p.deleted_at?' · 删除于 '+date(p.deleted_at):p.published_at?' · '+date(p.published_at):'')));
    const flags=add(n('div','row-flags'),chip(publicationStates[p.status],p.status),n('span','muted small',p.status==='deleted'?'保留历史记录':p.hasEvidence?'有原文证据':p.url?'仅链接':'未登记链接'));
    const row=add(n('article','article-row'),topic,flags,readingMetrics(p));
    root.append(row);
  }
}

function progress(data){
  const target=$('progress-body');target.replaceChildren();
  const drafts=data.publications.filter(x=>isUnfinished(x)&&(query.platform==='all'||x.platform===query.platform));
  $('progress-filtered').textContent=drafts.length+' 篇进行中';
  const statusbar=n('div','progress-strip');
  const reviewed=x=>x.review&&!x.review.stale&&x.review.status==='scored'&&x.review.publication==='passes_checked_rules';
  for(const [value,label] of [[drafts.length,'待发布'],[drafts.filter(x=>!x.review).length,'未评分'],[drafts.filter(x=>x.review&&!reviewed(x)).length,'待复核'],[drafts.filter(reviewed).length,'已核规则']]){
    statusbar.append(add(n('div',''),n('strong','',value),n('span','muted',label)));
  }
  target.append(statusbar);
  const cards=n('div','progress-grid');
  for(const a of [...drafts].sort((x,y)=>Number(Boolean(y.review))-Number(Boolean(x.review)))){
    const r=a.review;
    const card=add(n('article','review-card'),add(n('div','review-head'),n('span','muted small',platforms[a.platform]),chip(!r?'未评分':reviewed(a)?'已核规则':'待复核')),
      add(n('h3',''),anchor(a.title,a.url)));
    if(r){
      const status = r.versionState==='unverified' ? '未核对稿件版本 · 待复核' : r.stale ? '正文与评分版本不一致 · 待重评' : r.status==='provisional' ? '暂定分 · '+r.unresolvedMax+' 分待确认' : '已审稿';
      card.append(add(n('div','score-row'),n('strong','score',fmt(r.earned)+'/'+r.max),n('p','muted small',status)));
      const group=n('div','score-groups');
      for(const [k,v] of Object.entries(r.groups))group.append(n('span','',facets[k]+' '+fmt(v.earned)+'/'+v.max));
      if(group.childElementCount)card.append(group);
      card.append(r.stale ? chip('当前稿未确认') : chip(rules[r.publication],r.publication));
      if(r.gaps.length)card.append(n('p','next','审稿建议：'+r.gaps.map(x=>needs[x]??x).join('、')));
      card.append(n('p','muted small',date(r.checked_at)+' · 由 Agent 或人工判定，脚本只核引文和算分'));
    }else card.append(n('p','muted','还没导入评分。'),n('p','next',a.status==='draft'?'下一步：补完正文，再跑审稿。':'下一步：导入评分报告，记录要改的地方。'));
    cards.append(card);
  }
  if(!drafts.length)cards.append(n('p','empty','此筛选下没有待发布的稿件。'));
  target.append(cards);
}

function render(data){
  state=data;$('mode').textContent=data.demo?'虚构演示 · 不是真实发布':'本地档案 · 只读';
  $('snapshot').textContent='档案视图 '+date(data.now)+' · 北京时间';
  $('portrait-note').textContent=data.evidenceWorks ? fmt(data.evidenceWorks)+' 篇有原文的作品' : '';
  if(first){initFilters();first=false;}
  portrait(data);decisionLog(data);posts();progress(data);
  applyView();
  const notice=$('notice');notice.hidden=!data.warnings.length;notice.replaceChildren(...data.warnings.map(x=>n('p','',x)));
}

async function refresh(){
  $('reload').disabled=true;
  const info=$('load-state');info.hidden=false;info.textContent='正在读取本地档案…';
  try{
    const r=await fetch('/api/profile',{cache:'no-store'});const data=await r.json();
    if(!r.ok)throw new Error(data.error||'读取失败。');
    render(data);info.hidden=true;
  }catch(e){info.textContent='无法刷新档案：'+e.message+(state?'。下方保留上次成功视图。':'');}
  finally{$('reload').disabled=false;}
}

$('reload').addEventListener('click',refresh);
document.addEventListener('pointerdown',event=>{if(openSelect&&!openSelect.host.contains(event.target))openSelect.close();});
document.addEventListener('click',event=>{
  if(event.defaultPrevented || event.button!==0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return;
  const link=event.target.closest('a[href^="#"]');
  if(!link)return;
  const target=link.hash.slice(1);
  if(!Object.hasOwn(views,target)&&!link.classList.contains('brand'))return;
  event.preventDefault();
  const view=link.classList.contains('brand')?'portrait':target;
  if(currentView()!==view || window.location.hash!=='#'+view)history.pushState(null,'','#'+view);
  applyView({scroll:true});
  $('author').focus({preventScroll:true});
});
window.addEventListener('popstate',()=>applyView({scroll:true}));
window.addEventListener('hashchange',()=>applyView({scroll:true}));
applyView();
refresh();
