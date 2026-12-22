import { GRAINS, MIN_SAMPLE, TOP_PERCENT, POLICY } from './policy.mjs';

const PERIOD_LABELS = { day: '今日', week: '本周', month: '本月', year: '本年' };

export const WATCH_TEXT = Object.freeze({
  insufficient_snapshots: '有效快照少于两次，不能确认增量。',
  insufficient_coverage: '快照未覆盖足够长的时段，或距评榜窗口边界过远。',
  counter_decreased: '累计计数回落，需核对口径，暂不计算热度。',
  insufficient_cohort: `同组有效样本不足 ${MIN_SAMPLE} 篇。`,
  no_growth: '未观测到正增长。',
  outside_top_band: `未进入同组前 ${TOP_PERCENT}%，并列按末位计算。`,
  single_burst_or_sparse: '观测到的独立增长时段不足。',
  minimum_delta_unconfigured: '该来源在本周期的最小有效增量未配置，只保留观察。',
  below_minimum_delta: '增量低于该来源在本周期的门槛。'
});

export function readMinimums(raw, metric) {
  if (raw === undefined) return {};
  if (!metric || raw === null || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.entries(raw).some(([grain, n]) => !GRAINS.includes(grain) || !Number.isSafeInteger(n) || n < 1)) {
    throw new Error('minDelta requires a metric and positive integer thresholds keyed by day/week/month/year');
  }
  return { ...raw };
}

export function assessPromotion(item, grain, metric, minimumDelta, tied) {
  const minimumPositiveBuckets = POLICY[grain].positiveBuckets;
  const checks = {
    coverage: 'pass',
    sampleSize: item.sampleSize >= MIN_SAMPLE ? 'pass' : 'fail',
    positiveGrowth: item.delta > 0 ? 'pass' : 'fail',
    relativeRank: item.sampleSize < MIN_SAMPLE ? 'not_evaluated'
      : item.rank * 100 <= item.sampleSize * TOP_PERCENT ? 'pass' : 'fail',
    persistence: !minimumPositiveBuckets ? 'not_required'
      : item.positiveBuckets >= minimumPositiveBuckets ? 'pass' : 'fail',
    minimumDelta: minimumDelta === null ? 'unconfigured' : item.delta >= minimumDelta ? 'pass' : 'fail'
  };
  const reason = checks.sampleSize === 'fail' ? 'insufficient_cohort' : checks.positiveGrowth === 'fail' ? 'no_growth'
    : checks.relativeRank === 'fail' ? 'outside_top_band'
    : checks.persistence === 'fail' ? 'single_burst_or_sparse'
    : checks.minimumDelta === 'unconfigured' ? 'minimum_delta_unconfigured'
    : checks.minimumDelta === 'fail' ? 'below_minimum_delta' : 'qualified';
  const observed = `实测 ${Number(item.coverage.hours.toFixed(2))} 小时，${metric} 净增 ${item.delta}`;
  const rank = `同组 ${item.sampleSize} 篇，${tied ? '按并列末位排' : '排'}第 ${item.rank}`;
  const sustained = !minimumPositiveBuckets ? '' :
    `，${item.positiveBuckets} 个独立${grain === 'week' ? '日' : '周'}观测桶增长（至少 ${minimumPositiveBuckets} 个）`;
  const reasonText = reason === 'qualified'
    ? `${PERIOD_LABELS[grain]}入榜：${observed}（门槛 ${minimumDelta}），${rank}${sustained}。`
    : `${PERIOD_LABELS[grain]}待观察：${observed}，${rank}${sustained}。${WATCH_TEXT[reason]}`;
  return { reason, reasonText, checks, minimumDelta, minimumPositiveBuckets };
}
