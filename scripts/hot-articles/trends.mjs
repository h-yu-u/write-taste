import { PLATFORMS } from '../scoring/policy.mjs';
import { DAY } from './policy.mjs';
import { iso, period, toTime } from './windows.mjs';

const WEEK = 7 * DAY;

export function weeklyTrends(discoveryWeeks, articlesById, asOf, anchor) {
  if (!Array.isArray(discoveryWeeks)) throw new Error('discoveryWeeks must be an array');
  const batches = new Map();
  for (const batch of discoveryWeeks) {
    if (!batch || !PLATFORMS.has(batch.platform) || typeof batch.scopeId !== 'string' ||
        !batch.scopeId.trim() || typeof batch.complete !== 'boolean' || !Array.isArray(batch.articleIds))
      throw new Error('Invalid discovery week');
    const start = toTime(batch.weekStart, 'weekStart');
    if (period('week', start, asOf).start !== start) throw new Error('weekStart must be Monday 00:00 Beijing');
    const key = JSON.stringify([batch.platform, batch.scopeId]);
    const weeks = batches.get(key) ?? new Map();
    if (weeks.has(start)) throw new Error('Duplicate discovery week');
    const articles = [...new Set(batch.articleIds)].map(id => {
      const a = articlesById.get(id);
      if (!a || a.platform !== batch.platform || a.published < start || a.published >= start + WEEK || a.published > asOf)
        throw new Error('Invalid discovery article: ' + id);
      return a;
    });
    weeks.set(start, { complete: batch.complete, articles });
    batches.set(key, weeks);
  }
  const start = period('week', anchor, asOf).start;
  const current = start + WEEK <= asOf ? start : start - WEEK;
  const result = Object.fromEntries([...PLATFORMS].map(platform => [platform, []]));
  for (const [key, weeks] of [...batches].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const [platform, scopeId] = JSON.parse(key);
    const rows = Array.from({ length: 5 }, (_, i) => weeks.get(current - i * WEEK));
    const info = { scopeId, weekStart: iso(current), baselineWeeks: 4 };
    if (!rows.every(row => row?.complete && row.articles.length >= 20 && row.articles.every(a => a.authorId))) {
      result[platform].push({ ...info, status: 'insufficient_comparable_weeks', topics: [] });
      continue;
    }
    const summarize = (row, topic) => {
      const matching = row.articles.filter(a => a.topic === topic);
      return { share: matching.length / row.articles.length,
        authors: new Set(matching.map(a => a.authorId)).size, articleCount: matching.length, sampleSize: row.articles.length };
    };
    const topics = [...new Set(rows[0].articles.map(a => a.topic))].sort().map(topic => {
      const now = summarize(rows[0], topic);
      const baseline = rows.slice(1).map(row => summarize(row, topic));
      const mean = key => baseline.reduce((sum, v) => sum + v[key], 0) / baseline.length;
      const baselineShare = mean('share'), baselineAuthors = mean('authors');
      return { topic, ...now, baselineShare, baselineAuthors,
        rising: now.authors >= 2 && now.share > baselineShare && now.authors > baselineAuthors };
    });
    result[platform].push({ ...info, status: 'compared', topics });
  }
  return result;
}
