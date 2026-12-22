import { parseTimestamp } from '../../studio/lib/timestamps.mjs';
import { DAY, BEIJING_OFFSET, GRAINS } from './policy.mjs';

export const iso = ms => new Date(ms).toISOString();

export function toTime(value, field) {
  const ms = parseTimestamp(value);
  if (!Number.isFinite(ms)) throw new Error(field + ' must be an ISO date-time with a timezone');
  return ms;
}

function utcDate(year, month, day) {
  const date = new Date(0);
  return date.setUTCFullYear(year, month, day);
}

export function period(grain, anchor, asOf) {
  if (!GRAINS.includes(grain)) throw new Error('Invalid grain: ' + grain);
  if (grain === 'day') return { grain, mode: 'rolling', start: anchor - DAY, end: anchor, watermark: anchor };
  const local = new Date(anchor + BEIJING_OFFSET);
  const year = local.getUTCFullYear(), month = local.getUTCMonth(), day = local.getUTCDate();
  let start, end;
  if (grain === 'week') {
    const monday = day - (local.getUTCDay() + 6) % 7;
    start = utcDate(year, month, monday);
    end = utcDate(year, month, monday + 7);
  } else if (grain === 'month') {
    start = utcDate(year, month, 1);
    end = utcDate(year, month + 1, 1);
  } else {
    start = utcDate(year, 0, 1);
    end = utcDate(year + 1, 0, 1);
  }
  start -= BEIJING_OFFSET;
  end -= BEIJING_OFFSET;
  return { grain, mode: 'calendar', start, end, watermark: Math.min(asOf, end) };
}

export function describeWindow(window, asOf) {
  const { grain, mode, start, end, watermark } = window;
  return { grain, mode, timezone: 'Asia/Shanghai', startAt: iso(start), endAt: iso(end), observedThrough: iso(watermark),
    state: mode === 'rolling' ? 'rolling' : asOf < end ? 'open' : 'closed' };
}

export function activityBucket(grain, at) {
  if (grain === 'day') return Math.floor((at + BEIJING_OFFSET) / DAY);
  return period('week', at, at).start;
}
