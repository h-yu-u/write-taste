import { PLATFORMS } from '../scoring/policy.mjs';
import { HOUR, DAY, GRAINS, POLICY } from './policy.mjs';
import { activityBucket, describeWindow, iso, period, toTime } from './windows.mjs';

import { weeklyTrends } from './trends.mjs';
import { assessPromotion, readMinimums, WATCH_TEXT } from './decision.mjs';
import { readWorkLink } from './identity.mjs';

const nonempty = v => typeof v === 'string' && v.trim() !== '';
const natural = v => Number.isSafeInteger(v) && v >= 0;
const tuple = (...values) => JSON.stringify(values);
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const ageBucket = ms => ms <= DAY ? '0-1d' : ms <= 3 * DAY ? '1-3d' : ms <= 7 * DAY ? '3-7d'
  : ms <= 30 * DAY ? '7-30d' : ms <= 90 * DAY ? '30-90d' : '90d+';

function readInput(input) {
  const { asOf: rawAsOf, articles, sources, snapshots } = input ?? {};
  const asOf = toTime(rawAsOf, 'asOf');
  if (![articles, sources, snapshots].every(Array.isArray)) throw new Error('articles, sources and snapshots must be arrays');
  const articlesById = new Map();
  for (const a of articles) {
    if (!a || ![a.id, a.title, a.topic, a.format].every(nonempty) || !PLATFORMS.has(a.platform) ||
        !nonempty(a.url) || !/^https?:\/\/[^\s]+$/i.test(a.url) || articlesById.has(a.id))
      throw new Error('Invalid article or duplicate article id');
    const published = toTime(a.publishedAt, a.id + '.publishedAt');
    articlesById.set(a.id, { id: a.id, title: a.title, url: a.url, platform: a.platform, topic: a.topic,
      format: a.format, authorId: nonempty(a.authorId) ? a.authorId : null, publishedAt: iso(published), published, ...(a.work != null && { work: readWorkLink(a.work) }) });
  }
  const sourcesByKey = new Map();
  for (const s of sources) {
    if (!s || !nonempty(s.id) || !PLATFORMS.has(s.platform) ||
        !(nonempty(s.metric) || s.metric == null) || !(nonempty(s.board) || s.board == null) ||
        (!s.metric && !s.board) || (s.url != null && (typeof s.url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(s.url)))) throw new Error('Invalid source');
    const key = tuple(s.platform, s.id);
    if (sourcesByKey.has(key)) throw new Error('Duplicate source: ' + s.id);
    sourcesByKey.set(key, { ...s, key, minDelta: readMinimums(s.minDelta, s.metric) });
  }
  const series = new Map();
  for (const p of snapshots) {
    if (!p || !articlesById.has(p.articleId)) throw new Error('Unknown article in snapshot');
    const a = articlesById.get(p.articleId);
    const source = sourcesByKey.get(tuple(a.platform, p.sourceId));
    const at = toTime(p.observedAt, 'snapshot.observedAt');
    if (!source || at < a.published || (p.value == null && p.rank == null) ||
        (p.value != null && (!source.metric || !natural(p.value))) ||
        (p.rank != null && (!source.board || !natural(p.rank) || p.rank === 0))) throw new Error('Invalid snapshot for ' + a.id);
    const key = tuple(a.id, source.key);
    const row = series.get(key) ?? { a, source, points: new Map() };
    const old = row.points.get(at);
    if (old && ((old.value != null && p.value != null && old.value !== p.value) ||
                (old.rank != null && p.rank != null && old.rank !== p.rank)))
      throw new Error('Conflicting snapshots for ' + a.id + ' at ' + iso(at));
    row.points.set(at, { at, value: p.value ?? old?.value ?? null, rank: p.rank ?? old?.rank ?? null });
    series.set(key, row);
  }
  return { asOf, articlesById, sourcesByKey, series: [...series.values()].map(r => ({ ...r, points: [...r.points.values()].sort((a,b) => a.at-b.at) })) };
}

function assess(series, window) {
  const { a, source, points } = series;
  const { start, watermark, grain } = window;
  const policy = POLICY[grain];
  const effectiveStart = Math.max(start, a.published);
  const left = points.findIndex(p => p.at >= effectiveStart);
  const inWindow = left < 0 ? [] : points.slice(left).filter(p => p.at <= watermark);
  const current = inWindow.at(-1);
  if (!current) return null;
  const ranked = inWindow.filter(p => p.rank != null && (window.mode === 'rolling' || p.at < window.end));
  const peak = ranked.reduce((best, p) => !best || p.rank <= best.rank ? p : best, null);
  const board = peak && { articleId: a.id, sourceId: source.id, board: source.board,
    bestRank: peak.rank, bestObservedAt: iso(peak.at), lastRank: ranked.at(-1).rank, lastObservedAt: iso(ranked.at(-1).at), reason: 'platform_board_signal',
    reasonText: '平台榜位单独记录，不凭榜位晋级增量榜。' };
  const base = { articleId: a.id, sourceId: source.id, metric: source.metric ?? null };
  const measured = inWindow.filter(p => p.value != null);
  const baseline = policy.baselineLookback && points.findLast(p => p.value != null && p.at < start);
  if (baseline && start - baseline.at <= policy.baselineLookback &&
      (!measured.length || start - baseline.at < measured[0].at - start)) measured.unshift(baseline);
  if (!source.metric) return { board };
  const watch = (reason, extra = {}) => ({ board, watch: { ...base, reason, reasonText: WATCH_TEXT[reason], checks: { coverage: 'fail' }, ...extra } });
  if (measured.length < 2) return watch('insufficient_snapshots');
  const first = measured[0], last = measured.at(-1);
  const span = last.at - first.at;
  const coverage = { from: iso(first.at), to: iso(last.at), hours: span / HOUR, snapshots: measured.length };
  if (Math.abs(first.at - effectiveStart) > policy.boundarySlack || watermark - last.at > policy.boundarySlack || span < policy.minSpan)
    return watch('insufficient_coverage', { coverage });
  const positive = new Set();
  for (let i = 1; i < measured.length; i++) {
    const prev = measured[i - 1], point = measured[i];
    if (point.value < prev.value) return watch('counter_decreased', { coverage });
    if (policy.cadence && point.value > prev.value && point.at - prev.at <= policy.maxStep)
      positive.add(activityBucket(policy.cadence, point.at));
  }
  const age = ageBucket(watermark - a.published);
  const durationBand = Math.floor((span + (policy.bandOffset ?? 0)) / policy.durationBucket);
  return { board, measured: { ...base, delta: last.value - first.value, coverage, positiveBuckets: positive.size,
    ageBucket: age, durationBand, topic: a.topic, format: a.format, minimumDelta: source.minDelta[grain] ?? null,
    edition: a.published >= start ? 'new' : 'resurfaced' } };
}

function buildWindow(data, window) {
  const byPlatform = Object.fromEntries([...PLATFORMS].map(p => [p, { metricCohorts: [], boardSignals: [], watch: [] }]));
  const cohorts = new Map();
  for (const row of data.series) {
    const assessed = assess(row, window);
    if (!assessed) continue;
    const view = byPlatform[row.a.platform];
    if (assessed.board) view.boardSignals.push(assessed.board);
    if (assessed.watch) view.watch.push(assessed.watch);
    if (!assessed.measured) continue;
    const { topic, format, sourceId, metric, ageBucket, durationBand, edition } = assessed.measured;
    const profile = { topic, format, sourceId, metric, ageBucket, durationBand, edition };
    const id = tuple(row.a.platform, ...Object.values(profile));
    const group = cohorts.get(id) ?? { platform: row.a.platform, profile, candidates: [] };
    group.candidates.push(assessed.measured);
    cohorts.set(id, group);
  }
  for (const [id, { platform, profile, candidates }] of [...cohorts].sort(([a],[b]) => cmp(a,b))) {
    const view = byPlatform[platform];
    candidates.sort((a, b) => b.delta - a.delta || cmp(a.articleId,b.articleId));
    const cohort = { id, ...profile, sampleSize: candidates.length, hot: [] };
    view.metricCohorts.push(cohort);
    for (let i = 0; i < candidates.length;) {
      let end = i + 1;
      while (end < candidates.length && candidates[end].delta === candidates[i].delta) end++;
      const tied = end - i > 1;
      for (; i < end; i++) {
        const { articleId, delta, coverage, positiveBuckets, minimumDelta } = candidates[i];
        const item = { articleId, delta, coverage, positiveBuckets, rank: end, sampleSize: candidates.length,
          topShare: end / candidates.length };
        const decision = assessPromotion(item, window.grain, profile.metric, minimumDelta, tied);
        if (decision.reason !== 'qualified')
          view.watch.push({ ...item, ...decision, cohortId: id, sourceId: profile.sourceId, metric: profile.metric });
        else cohort.hot.push({ ...item, ...decision });
      }
    }
  }
  for (const view of Object.values(byPlatform)) {
    view.boardSignals.sort((a,b) => cmp(a.sourceId,b.sourceId) || a.bestRank-b.bestRank || cmp(a.articleId,b.articleId));
    view.watch.sort((a,b) => cmp(a.articleId,b.articleId) || cmp(a.sourceId,b.sourceId));
  }
  return byPlatform;
}

export function buildHotArticles(input) {
  const data = readInput(input);
  const dataKind = input.dataKind ?? 'unspecified';
  if (!['synthetic', 'observed', 'unspecified'].includes(dataKind)) throw new Error('Invalid dataKind');
  const latest = Object.fromEntries([...PLATFORMS].map(platform => [platform, {}]));
  for (const grain of GRAINS) {
    const anchor = input.anchors?.[grain] == null ? data.asOf : toTime(input.anchors[grain], 'anchors.' + grain);
    if (anchor > data.asOf) throw new Error('Window anchor cannot be after asOf: ' + grain);
    const window = period(grain, anchor, data.asOf);
    const views = buildWindow(data, window);
    const meta = describeWindow(window, data.asOf);
    for (const platform of PLATFORMS) latest[platform][grain] = { window: meta, ...views[platform] };
  }
  const weekAnchor = input.anchors?.week == null ? data.asOf : toTime(input.anchors.week, 'anchors.week');
  const trends = weeklyTrends(input.discoveryWeeks ?? [], data.articlesById, data.asOf, weekAnchor);
  for (const platform of PLATFORMS) {
    latest[platform].week.trends = trends[platform];
    for (const view of Object.values(latest[platform])) {
      view.hotArticleIds = [...new Set(view.metricCohorts.flatMap(c => c.hot.map(item => item.articleId)))].sort(cmp);
    }
  }
  const articles = Object.fromEntries([...data.articlesById.values()].filter(a => a.published <= data.asOf)
    .sort((a,b) => cmp(a.id,b.id)).map(({ published, ...a }) => [a.id, a]));
  const sources = Object.fromEntries([...PLATFORMS].map(platform => [platform, Object.fromEntries(
    [...data.sourcesByKey.values()].filter(s => s.platform === platform).sort((a,b) => cmp(a.id,b.id))
      .map(s => [s.id, { metric: s.metric ?? null, board: s.board ?? null, url: s.url ?? null, minDelta: s.minDelta }])
  )]));
  const works = new Map();
  for (const { id, platform, work } of Object.values(articles)) {
    if (!work) continue;
    const members = works.get(work.id) ?? [];
    members.push({ articleId: id, platform, relation: work.relation, evidenceUrl: work.evidenceUrl });
    works.set(work.id, members);
  }
  return { schemaVersion: '1.3.0', dataKind, asOf: iso(data.asOf), timezone: 'Asia/Shanghai', sources, articles, works: Object.fromEntries(works), byPlatform: latest };
}
