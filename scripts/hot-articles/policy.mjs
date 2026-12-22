export const GRAINS = ['day', 'week', 'month', 'year'];
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const BEIJING_OFFSET = 8 * HOUR;
export const MIN_SAMPLE = 20;
export const TOP_PERCENT = 10;
export const TREND_MAX_P = 0.02;
export const POLICY = Object.freeze({
  // A rolling day rarely starts exactly on a snapshot: accept the nearest one up to baselineLookback before it,
  // and centre duration bands on whole buckets so that 23h55m and 24h05m stay comparable.
  day:   { boundarySlack: 6 * HOUR, durationBucket: 6 * HOUR, minSpan: 12 * HOUR, positiveBuckets: 0,
    baselineLookback: 6 * HOUR, bandOffset: 3 * HOUR },
  week:  { boundarySlack: DAY, durationBucket: DAY, minSpan: DAY, positiveBuckets: 2, cadence: 'day', maxStep: 36 * HOUR },
  month: { boundarySlack: 4 * DAY, durationBucket: 4 * DAY, minSpan: 7 * DAY, positiveBuckets: 2, cadence: 'week', maxStep: 9 * DAY },
  year:  { boundarySlack: 35 * DAY, durationBucket: 30 * DAY, minSpan: 28 * DAY, positiveBuckets: 0 }
});
