import { PLATFORMS } from '../scoring/policy.mjs';
import { DAY, TREND_MAX_P } from './policy.mjs';
import { iso, period, toTime } from './windows.mjs';

const WEEK = 7 * DAY;

// One-sided Fisher exact test: the chance of seeing at least `hits` this week if the topic's share had not changed.
// Exact rather than approximate, because rare topics often have only a handful of articles.
export function chanceOfRise(hits, sample, baseHits, baseSample) {
  const total = sample + baseSample, topicTotal = hits + baseHits;
  const logFactorial = [0];
  for (let i = 1; i <= total; i++) logFactorial.push(logFactorial[i - 1] + Math.log(i));
  const logChoose = (n, k) => logFactorial[n] - logFactorial[k] - logFactorial[n - k];
  let chance = 0;
  for (let k = Math.max(hits, topicTotal - baseSample); k <= Math.min(sample, topicTotal); k++)
    chance += Math.exp(logChoose(sample, k) + logChoose(baseSample, topicTotal - k) - logChoose(total, topicTotal));
  return Number(Math.min(1, chance).toPrecision(3));
}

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
      const sum = key => baseline.reduce((total, v) => total + v[key], 0), mean = key => sum(key) / baseline.length;
      const baselineShare = mean('share'), baselineAuthors = mean('authors');
      const pValue = chanceOfRise(now.articleCount, now.sampleSize, sum('articleCount'), sum('sampleSize'));
      return { topic, ...now, baselineShare, baselineAuthors, pValue,
        rising: now.authors >= 2 && now.share > baselineShare && now.authors > baselineAuthors && pValue <= TREND_MAX_P };
    });
    result[platform].push({ ...info, status: 'compared', topics });
  }
  return result;
}
