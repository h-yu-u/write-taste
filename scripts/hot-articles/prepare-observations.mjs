import { compare, groupPublications, nonempty, readWorkLink } from './identity.mjs';
import { iso, toTime } from './windows.mjs';

export function planArticleFetches(input) {
  const { candidates, knownPublications = [] } = input ?? {};
  if (!Array.isArray(candidates) || !Array.isArray(knownPublications))
    throw new Error('candidates and knownPublications must be arrays');
  const known = knownPublications.map(article => ({ ...article, known: true }));
  const found = candidates.map(article => {
    if (!nonempty(article?.sourceId)) throw new Error('Discovery requires sourceId');
    return { ...article, known: false };
  });
  return groupPublications([...known, ...found]).flatMap(({ records, ...identity }) => {
    const sightings = records.filter(r => !r.known);
    if (!sightings.length) return [];
    const cached = records.some(r => r.known);
    return [{ ...identity, cached, fetchDetails: !cached || sightings.some(r => r.refreshDetails === true),
      discoverySourceIds: [...new Set(sightings.map(r => r.sourceId))].sort(compare),
      observeSourceIds: [...new Set(sightings.filter(r => r.observe !== false).map(r => r.sourceId))].sort(compare) }];
  });
}

function unanimous(records, field) {
  const values = [...new Set(records.map(r => r[field]).filter(nonempty))];
  if (values.length > 1) throw new Error('Conflicting publication ' + field + '; review before merging');
  return values[0];
}

function consolidate(identity, records) {
  const ordered = [...records].sort((a,b) => compare(a.id,b.id) || compare(a.title ?? '',b.title ?? ''));
  const times = ordered.map(r => r.publishedAt == null ? r : ({ ...r, publishedAt: iso(toTime(r.publishedAt, 'publishedAt')) }));
  const works = ordered.map(r => readWorkLink(r.work)).filter(Boolean);
  if (new Set(works.map(w => JSON.stringify([w.id,w.relation]))).size > 1)
    throw new Error('Conflicting work links for ' + identity.id);
  const title = ordered.find(r => nonempty(r.title))?.title;
  const discoveredVia = [...new Set(ordered.flatMap(r => {
    if (r.discoveredVia == null) return [];
    if (!Array.isArray(r.discoveredVia) || !r.discoveredVia.every(nonempty)) throw new Error('Invalid discoveredVia');
    return r.discoveredVia;
  }))].sort(compare);
  const { platform, id, url, nativeId, urlAliases } = identity;
  const topic = unanimous(ordered, 'topic'), format = unanimous(ordered, 'format');
  const publishedAt = unanimous(times, 'publishedAt');
  if (![title, topic, format, publishedAt].every(nonempty)) throw new Error('Incomplete article metadata: ' + id);
  return { id, platform, url, nativeId, urlAliases, discoveredVia, title, topic,
    format, authorId: unanimous(ordered, 'authorId') ?? null,
    publishedAt, work: works.sort((a,b) => compare(a.evidenceUrl,b.evidenceUrl))[0] ?? null };
}

export function normalizeObservationBatch(input) {
  if (!Array.isArray(input?.articles) || !Array.isArray(input?.snapshots))
    throw new Error('articles and snapshots must be arrays');
  const names = new Map();
  const articles = groupPublications(input.articles).map(({ records, ...identity }) => {
    for (const r of records) {
      if (!nonempty(r.id)) throw new Error('Input articles require local IDs');
      if (names.has(r.id) && names.get(r.id) !== identity.id) throw new Error('Local article ID reused: ' + r.id);
      names.set(r.id, identity.id);
    }
    return consolidate(identity, records);
  });
  const canonicalId = id => {
    if (!names.has(id)) throw new Error('Unknown observation article: ' + id);
    return names.get(id);
  };
  const byKey = new Map();
  for (const p of input.snapshots) {
    if (!p || !nonempty(p.sourceId)) throw new Error('Snapshot requires sourceId');
    const articleId = canonicalId(p.articleId), observedAt = iso(toTime(p.observedAt, 'observedAt'));
    const key = JSON.stringify([articleId, p.sourceId, observedAt]);
    const previous = byKey.get(key);
    if (previous && ['rank','value'].some(field => previous[field] != null && p[field] != null && previous[field] !== p[field]))
      throw new Error('Conflicting snapshots at ' + observedAt + ' for ' + articleId + ' via ' + p.sourceId);
    const value = p.value ?? previous?.value, rank = p.rank ?? previous?.rank;
    byKey.set(key, { articleId, sourceId: p.sourceId, observedAt, ...(value != null && { value }), ...(rank != null && { rank }) });
  }
  const discoveryWeeks = input.discoveryWeeks?.map(row => ({...row, articleIds: [...new Set(row.articleIds.map(canonicalId))].sort(compare)}));
  return { ...input, articles, snapshots: [...byKey].sort(([a],[b]) => compare(a,b)).map(([,p]) => p),
    ...(discoveryWeeks !== undefined && { discoveryWeeks }) };
}
