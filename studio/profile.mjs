import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { articleTextDigest } from './lib/article-version.mjs';
import { collectDecisions } from './lib/decisions.mjs';
import { PLATFORMS } from './lib/platforms.mjs';
import { parseTimestamp as time } from './lib/timestamps.mjs';

export { PLATFORMS };
export const STAGES = Object.freeze({ draft:'草稿', in_review:'审核中', scheduled:'已排期', published:'已发布', deleted:'被删除', withdrawn:'已撤回' });
export const TRAITS = [
  { id:'scene', label:'从具体场景开场', hint:/具体场景|反常|开场|开头/, lead:true, cue:/周[一二三四五六日天]|凌晨|昨天|第一次|点开|打开|上线前|发版前|复盘时|那天/ },
  { id:'evidence', label:'判断旁边放证据', hint:/证据|报错|版本|日志|截图|实测/, cue:/日志|报错|截图|对照|实测|复测|Network|GraphQL|\d+(?:\.\d+)?\s*(?:ms|秒|次|分钟|条|%)|v\d+\.\d+/i },
  { id:'tradeoff', label:'说清选择和代价', hint:/取舍|代价|失败|改方向/, cue:/权衡|代价|舍弃|宁愿|暂不|优先|没选|放弃|没有选|换成|留给/ },
  { id:'boundary', label:'交代适用边界', hint:/边界|未验证|适用|范围|不说它能/, cue:/只适用|不适用|没有验证|尚未验证|未验证|不能推出|不能据此|仅在|只测了|不代表/ }
];
const DIMENSIONS = new Set(TRAITS.map(t=>t.id));
const STAGE_KEYS = new Set(Object.keys(STAGES));
const ACCESS = new Set(['public','login_required','not_found','check_failed']);
const DIGEST = /^[a-f0-9]{64}$/;
const DECISION_LIMIT = 50;
const PUBLICATION_STATES = new Set(['blocked','needs_review','passes_checked_rules']);
const nonempty = v => typeof v === 'string' && v.trim().length > 0;
const need = (v, message) => { if (!v) throw new Error(message); };
const sorted = (a,b) => time(b.checked_at ?? b.captured_at) - time(a.checked_at ?? a.captured_at);
const trim = (v, max) => [...v].slice(0,max).join('');
const absoluteHttp = value => {
  try { const url = new URL(value); return typeof value === 'string' && ['http:','https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
};
const samePublication = (a,b) => a && b && new URL(a).origin === new URL(b).origin && new URL(a).pathname === new URL(b).pathname &&
  new URL(a).search === new URL(b).search;
const paragraphs = text => text.replace(/\r\n/g,'\n').trim().split(/\n\s*\n/).filter(Boolean);
const sentenceList = text => text.match(/[^。！？；\n]+[。！？；]?/g) ?? [];
const soulLines = soul => soul.split(/\r?\n/).map(t=>t.replace(/^\s*(?:#+|[-*])\s*/,'').trim())
  .filter(t=>t && !t.startsWith('作者 ID') && !t.startsWith('资料性质'));

export async function readOptional(folder, file) {
  try { return await readFile(join(folder,file),'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}
const json = (raw, file, fallback) => {
  if (!raw.trim()) return fallback;
  try { return JSON.parse(raw); } catch { throw new Error(file+' JSON 格式错误'); }
};
export const jsonl = (raw,file) => raw.split(/\r?\n/).flatMap((line,i)=>line.trim() ? [json(line,file+' 第 '+(i+1)+' 行')] : []);

export async function loadStudio(folder, now = Date.now()) {
  const list = ['soul.md','publications.json','metrics.jsonl','article-evidence.jsonl','style-observations.jsonl','reviews.jsonl','decisions.jsonl'];
  const [soul, publicText, rawMetrics, rawEvidence, rawStyle, rawReviews, rawDecisions] = await Promise.all(list.map(name=>readOptional(folder,name)));
  const input = json(publicText,'publications.json',{publications:[]});
  return makeStudio({soul, input, metrics:jsonl(rawMetrics,'metrics.jsonl'), evidence:jsonl(rawEvidence,'article-evidence.jsonl'),
    style:jsonl(rawStyle,'style-observations.jsonl'), reviews:jsonl(rawReviews,'reviews.jsonl'),
    decisions:jsonl(rawDecisions,'decisions.jsonl'), now});
}

export function makeStudio({soul='',input={publications:[]},metrics=[],evidence=[],style=[],reviews=[],decisions=[],now=Date.now()}) {
  need(input && Array.isArray(input.publications) && Number.isFinite(now),'无效的作者档案或时间');
  const warnings = [];
  const pub = new Map();
  for (const row of input.publications) {
    need(row && nonempty(row.publication_id) && nonempty(row.work_id) && nonempty(row.title) &&
      Object.hasOwn(PLATFORMS,row.platform) && STAGE_KEYS.has(row.status),'无效的发布条目');
    need(!pub.has(row.publication_id),'重复的 publication_id：'+row.publication_id);
    const url = row.url == null ? null : absoluteHttp(row.url);
    if (row.url != null && !url) warnings.push('已隐藏无效链接：'+row.publication_id);
    if (row.status==='published' && !url) warnings.push('已发布但缺少可用链接：'+row.publication_id);
    pub.set(row.publication_id,{ publication_id:row.publication_id, work_id:row.work_id, platform:row.platform,
      scoreArticleId: nonempty(row.score_article_id) ? row.score_article_id : row.publication_id,
      title:row.title, format:nonempty(row.format)?row.format:'未分类', status:row.status, url,
      published_at:Number.isFinite(time(row.published_at))?row.published_at:null,
      deleted_at:row.status==='deleted'&&Number.isFinite(time(row.deleted_at))?row.deleted_at:null,
      scheduled_for:Number.isFinite(time(row.scheduled_for))?row.scheduled_for:null });
  }
  const ready = (row, field, name) => {
    if (!row || !pub.has(row.publication_id) || !Number.isFinite(time(row[field]))) {
      warnings.push(name+' 有无效时间或未知发布 ID，未计入。'); return false;
    }
    // Do not treat future observations as current.
    return time(row[field]) <= now;
  };
  const byPubMetrics = new Map();
  for (const row of metrics) {
    if (!ready(row,'checked_at','metrics.jsonl')) continue;
    if (!ACCESS.has(row.access) || !nonempty(row.source) ||
        (row.metrics != null && (typeof row.metrics!=='object'||Array.isArray(row.metrics)||
          Object.values(row.metrics).some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))))) {
      warnings.push('metrics.jsonl 有无效观测，未计入。'); continue;
    }
    const at = time(row.checked_at), points = byPubMetrics.get(row.publication_id) ?? new Map();
    const old = points.get(at);
    const entry = {checked_at:new Date(at).toISOString(),access:row.access,source:row.source,metrics:row.access==='public'?row.metrics??null:null};
    if (!old) points.set(at,entry);
    else if (old.access!=='conflict' && (old.access!==entry.access || old.source!==entry.source ||
        JSON.stringify(Object.entries(old.metrics??{}).sort())!==JSON.stringify(Object.entries(entry.metrics??{}).sort()))) {
      points.set(at,{checked_at:entry.checked_at,access:'conflict',source:null,metrics:null});
      warnings.push('同一时点的热度快照冲突，该时点没有可用数字。');
    }
    byPubMetrics.set(row.publication_id,points);
  }
  const byEvidence = new Map();
  for (const row of evidence) {
    if (!ready(row,'captured_at','article-evidence.jsonl') || !nonempty(row.text)) continue;
    const p = pub.get(row.publication_id), linked = samePublication(p.url,absoluteHttp(row.source_url));
    if (p.status==='published' && !linked) {warnings.push('已发布稿的原文未匹配发布链接，已跳过画像：'+p.publication_id);continue;}
    const records = byEvidence.get(p.publication_id)??[];
    records.push({...row,linked});byEvidence.set(p.publication_id,records);
  }
  const latestEvidence = new Map([...byEvidence].map(([id,rows])=>[id,rows.sort(sorted)[0]]));
  const approved = new Map();
  for (const row of style) {
    if (!ready(row,'checked_at','style-observations.jsonl') || !DIMENSIONS.has(row.dimension) ||
        !['supports','tension'].includes(row.result) || !nonempty(row.note) || !nonempty(row.quote) ||
        !nonempty(row.soul_quote) || !soul.includes(row.soul_quote)) {
      warnings.push('风格观察不完整或不再匹配 soul.md，未计入。'); continue;
    }
    const current = latestEvidence.get(row.publication_id);
    if (!current || !current.text.includes(row.quote) || time(row.checked_at)<time(current.captured_at)) {
      warnings.push('风格观察不再匹配当前原文版本，未计入。');continue;
    }
    const key = JSON.stringify([row.publication_id,row.dimension]);
    const old = approved.get(key);
    if (!old || time(row.checked_at)>time(old.checked_at)) approved.set(key,row);
  }

  const newestReview = new Map();
  for (const row of reviews) {
    if (!ready(row,'checked_at','reviews.jsonl')) continue;
    const r=row.report, q=r?.quality, p=pub.get(row.publication_id);
    if ((r?.articleId != null && r.articleId!==p.scoreArticleId) ||
        (r?.platform != null && r.platform!==p.platform)) {
      warnings.push('reviews.jsonl 有与发布条目不匹配的文章或平台，未计入。'); continue;
    }
    if (!q || !['scored','provisional'].includes(q.status) || ![85,100].includes(q.max) ||
        !Number.isFinite(q.earned)||q.earned<0||q.earned>q.max||
        !Number.isFinite(q.unresolvedMax)||q.unresolvedMax<0||q.earned+q.unresolvedMax>q.max||
        (q.status==='scored') !== (q.unresolvedMax===0) || !PUBLICATION_STATES.has(r.publication)) {
      warnings.push('reviews.jsonl 有无效评分项，未计入。');continue;
    }
    if (newestReview.has(row.publication_id) && time(newestReview.get(row.publication_id).checked_at)>=time(row.checked_at)) continue;
    const gaps = Array.isArray(r.needsWork) ? r.needsWork.filter(nonempty).slice(0,3) : [];
    const groups = Object.fromEntries(['base','fit','reference'].flatMap(key=>{
      const group=q.groups?.[key];
      return group && Number.isFinite(group.earned)&&Number.isFinite(group.max)&&group.max>0&&group.earned>=0&&group.earned<=group.max
        ? [[key,{earned:group.earned,max:group.max}]] : [];
    }));
    const contentDigest = r.articleId===p.scoreArticleId && r.platform===p.platform &&
      typeof r.articleTextSha256==='string' && DIGEST.test(r.articleTextSha256) ? r.articleTextSha256 : null;
    newestReview.set(row.publication_id,{contentDigest,checked_at:row.checked_at,status:q.status,earned:q.earned,max:q.max,
      unresolvedMax:q.unresolvedMax,publication:r.publication,groups,gaps});
  }

  const publishedEvidence = [...latestEvidence].filter(([id,row])=>pub.get(id).status==='published' && row.linked);
  const statements = soulLines(soul);
  const traits = TRAITS.map(t=>{
    const matches=[], tensions=[];
    for (const [id,row] of publishedEvidence) {
      const p = pub.get(id), finding = approved.get(JSON.stringify([id,t.id]));
      const pack = (quote, via, note=null, soulQuote=null)=>({ publication_id:id, work_id:p.work_id, title:p.title,
        platform:p.platform, url:p.url, quote:trim(quote,180), via, note:note?trim(note,160):null, soul_quote:soulQuote?trim(soulQuote,180):null });
      if (finding) (finding.result==='tension'?tensions:matches)
        .push(pack(finding.quote,'reviewed',finding.note,finding.soul_quote));
      else {
        const content=paragraphs(row.text), source=t.lead ? content[0]??'' : content.join('\n');
        const hit=sentenceList(source).map(s=>s.trim()).find(s=>t.cue.test(s));
        if(hit)matches.push(pack(hit,'candidate'));
      }
    }
    const n = new Set(matches.map(x=>x.work_id)).size, confirmed = new Set(matches.filter(x=>x.via==='reviewed').map(x=>x.work_id)).size;
    const tensionWorks = new Set(tensions.map(x=>x.work_id)).size;
    const status=tensionWorks ? (n?'mixed':'tension') : confirmed>=2?'aligned' : n?'candidate':'unknown';
    // Prefer reviewed evidence; show one excerpt per original work on first pass.
    const unique = list => [...new Map(list.map(x=>[x.work_id,x])).values()];
    return {id:t.id,label:t.label,intent:statements.find(s=>t.hint.test(s))??null,status,works:n,confirmedWorks:confirmed,
      tensionWorks,supports:unique([...matches.filter(x=>x.via==='candidate'),...matches.filter(x=>x.via==='reviewed')]).slice(0,4),
      tensions:unique(tensions).slice(0,4)};
  });

  const publications=[...pub.values()].map(p=>{
    const observations=[...(byPubMetrics.get(p.publication_id)?.values()??[])].sort(sorted), latest=observations[0]??null;
    const lastValid=observations.find(x=>x.access==='public'&&x.metrics&&Object.values(x.metrics).some(Number.isFinite))??null;
    const current=p.status==='published'&&latest===lastValid&&Boolean(latest);
    const prior=lastValid?observations.find(x=>x!==lastValid&&x.source===lastValid.source&&x.access==='public'&&x.metrics&&time(x.checked_at)<time(lastValid.checked_at)):null;
    const deltas=Object.fromEntries(Object.entries(current?lastValid.metrics:{}).flatMap(([k,v])=>
      Number.isFinite(v)&&Number.isFinite(prior?.metrics[k])&&v>=prior.metrics[k]?[[k,v-prior.metrics[k]]]:[]));
    const ageHours=lastValid?(now-time(lastValid.checked_at))/3_600_000:null;
    const {scoreArticleId, ...publication}=p;
    const review=newestReview.get(p.publication_id);
    const {contentDigest, ...visibleReview}=review??{};
    const captured=latestEvidence.get(p.publication_id);
    const competingCapture=captured && byEvidence.get(p.publication_id).some(row=>
      time(row.captured_at)===time(captured.captured_at) && row.text!==captured.text);
    const versionState=!contentDigest || !captured || competingCapture ? 'unverified' :
      contentDigest===articleTextDigest(captured.text) ? 'current' : 'outdated';
    return {...publication,hasEvidence:Boolean(captured),observation:latest?{checked_at:latest.checked_at,access:latest.access}:null,
      lastValid,current,deltas,stale:ageHours!==null&&ageHours>48,
      review:review?{...visibleReview,versionState,stale:versionState!=='current'}:null};
  }).sort((a,b)=>(time(b.published_at??b.scheduled_for)||0)-(time(a.published_at??a.scheduled_for)||0)||a.title.localeCompare(b.title,'zh-CN'));
  const recorded = collectDecisions(decisions,now);
  warnings.push(...recorded.warnings);
  const choices = recorded.decisions.map(({publication_id,...x})=>{
    const p = publication_id===null ? null : pub.get(publication_id);
    if (publication_id!==null && !p) warnings.push('取舍记录关联了未知的发布 ID：'+publication_id);
    const short = text => text===null ? null : trim(text,400);
    return {...x,before:short(x.before),suggested:short(x.suggested),final:short(x.final),reason:short(x.reason),
      platform:x.platform??p?.platform??null,title:p?.title??null};
  });
  const counts=Object.fromEntries(Object.keys(STAGES).map(stage=>[stage,publications.filter(p=>p.status===stage).length]));
  const author=nonempty(input.display_name)?trim(input.display_name,45):
    (soul.match(/^#\s+(.+)$/m)?.[1]?.replace(/^作者画像[:：]\s*/,'')||'我的写作画像');
  return {demo:input.is_demo===true,author,now:new Date(now).toISOString(),soul,traits,publications,counts,
    decisions:choices.slice(0,DECISION_LIMIT),decisionCount:choices.length,
    works:new Set(publications.map(p=>p.work_id)).size,evidenceArticles:publishedEvidence.length,
    evidenceWorks:new Set(publishedEvidence.map(([id])=>pub.get(id).work_id)).size,warnings:[...new Set(warnings)]};
}
