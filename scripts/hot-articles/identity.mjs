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
    return { raw, platform: raw.platform, nativeId: raw.nativeId ?? null, canonical,
      urls: [...new Set([url, canonical, ...(raw.urlAliases ?? []).map(normalizePublicUrl)])] };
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
