import { PLATFORMS } from '../scoring/policy.mjs';

export const nonempty = value => typeof value === 'string' && value.trim() !== '';
export const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const key = (...tuple) => JSON.stringify(tuple);
const RELATIONS = new Set(['original', 'syndication', 'reprint', 'adaptation', 'translation', 'excerpt']);

export function normalizePublicUrl(value) {
  if (!nonempty(value)) throw new Error('Invalid article URL');
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid article URL'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Article URL must be public HTTP(S) without credentials');
  // Preserve fragments and non-tracking query parameters: their meaning is platform-specific.
  const raw = url.search.slice(1);
  if (raw) {
    const parts = raw.split('&');
    const remaining = parts.filter(part => !/^utm_/i.test(part.split('=')[0]));
    if (remaining.length !== parts.length) url.search = remaining.join('&');
  }
  return url.href;
}

const LINK_IDS = {
  juejin: { hosts: ['juejin.cn'], read: ({ path }) => path.match(/^\/post\/(\d+)$/)?.[1] },
  x: { hosts: ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'],
    read: ({ path }) => path.match(/^\/(?:i\/web|i|\w+)\/status\/(\d+)(?:\/(?:photo|video)\/\d+)?$/)?.[1] },
  xiaohongshu: { hosts: ['www.xiaohongshu.com', 'xiaohongshu.com', 'www.rednote.com', 'rednote.com'],
    read: ({ path }) => path.match(/^\/(?:explore|discovery\/item)\/([0-9a-f]{24})$/)?.[1] },
  // Zhihu numbers questions, answers and columns separately, so the type is part of the ID.
  zhihu: { hosts: ['www.zhihu.com', 'zhihu.com', 'zhuanlan.zhihu.com'], read: ({ host, path }) => {
    const article = host === 'zhuanlan.zhihu.com' && path.match(/^\/p\/(\d+)$/)?.[1];
    if (article) return 'article:' + article;
    const [, question, answer] = path.match(/^(?:\/question\/(\d+))?(?:\/answer\/(\d+))?$/) ?? [];
    return answer ? 'answer:' + answer : question ? 'question:' + question : null;
  } },
  // Short /s/<token> links carry no ID; supply the long link as an alias.
  'wechat-official': { hosts: ['mp.weixin.qq.com'], read: ({ path, query }) => {
    const parts = ['__biz', 'mid', 'idx'].map(name => query.get(name));
    return path === '/s' && parts.every(nonempty) ? parts.join(':') : null;
  } }
};

export function nativeIdFromUrl(platform, value) {
  const url = new URL(value), rule = LINK_IDS[platform];
  if (!rule?.hosts.includes(url.hostname)) return null;
  return rule.read({ host: url.hostname, path: url.pathname.replace(/\/+$/, ''), query: url.searchParams }) ?? null;
}

function resolveNativeId(platform, declared, urls) {
  const linked = [...new Set(urls.map(url => nativeIdFromUrl(platform, url)).filter(Boolean))];
  const untyped = platform === 'zhihu' && linked.length === 1 && linked[0].split(':')[1] === declared;
  const ids = [...new Set([...linked, ...(declared == null || untyped ? [] : [declared])])];
  if (ids.length > 1) throw new Error('Conflicting native IDs for one publication on ' + platform + ': ' + ids.join(', '));
  return ids[0] ?? null;
}

export function readWorkLink(work) {
  if (work == null) return null;
  if (typeof work !== 'object' || !nonempty(work.id) || !RELATIONS.has(work.relation))
    throw new Error('work requires an id, supported relation and public evidenceUrl');
  return { id: work.id, relation: work.relation, evidenceUrl: normalizePublicUrl(work.evidenceUrl) };
}

export function groupPublications(records) {
  const rows = records.map(raw => {
    if (!raw || !PLATFORMS.has(raw.platform) || (raw.nativeId != null && !nonempty(raw.nativeId)) ||
        (raw.urlAliases != null && !Array.isArray(raw.urlAliases))) throw new Error('Invalid publication identity');
    const url = normalizePublicUrl(raw.url);
    const canonical = normalizePublicUrl(raw.canonicalUrl ?? url);
    const urls = [...new Set([url, canonical, ...(raw.urlAliases ?? []).map(normalizePublicUrl)])];
    return { raw, platform: raw.platform, nativeId: resolveNativeId(raw.platform, raw.nativeId, urls), canonical, urls };
  });
  const parents = rows.map((_, i) => i);
  const root = i => {
    while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; }
    return i;
  };
  const found = new Map();
  rows.forEach((row, i) => {
    const keys = row.urls.map(url => key(row.platform, 'url', url));
    if (row.nativeId !== null) keys.push(key(row.platform, 'native', row.nativeId));
    for (const k of keys) {
      if (found.has(k)) parents[root(i)] = root(found.get(k));
      else found.set(k, i);
    }
  });
  const groups = new Map();
  rows.forEach((row, i) => {
    const r = root(i);
    const group = groups.get(r) ?? [];
    group.push(row);
    groups.set(r, group);
  });
  return [...groups.values()].map(group => {
    const platform = group[0].platform;
    const natives = [...new Set(group.map(r => r.nativeId).filter(Boolean))];
    if (natives.length > 1) throw new Error('Conflicting native IDs for URL aliases on ' + platform + ': ' + natives.join(', '));
    const nativeId = natives[0] ?? null;
    const preferred = group.filter(r => (nativeId == null || r.nativeId === nativeId) && r.raw.canonicalUrl != null);
    const eligible = preferred.length ? preferred : group.filter(r => nativeId == null || r.nativeId === nativeId);
    const canonicalUrl = eligible.map(r => r.canonical).sort(compare)[0];
    const id = nativeId === null ? platform + ':url:' + encodeURIComponent(canonicalUrl)
      : platform + ':native:' + encodeURIComponent(nativeId);
    return { id, platform, nativeId, url: canonicalUrl,
      urlAliases: [...new Set(group.flatMap(r => r.urls))].filter(x => x !== canonicalUrl).sort(compare),
      records: group.map(r => r.raw) };
  }).sort((a,b) => compare(a.id,b.id));
}
