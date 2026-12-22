import { PLATFORMS } from './platforms.mjs';
import { parseTimestamp } from './timestamps.mjs';

const FIELDS = new Set(['decided_at','before','suggested','final','reason','platform','publication_id']);
const need = (ok, message) => { if (!ok) throw new Error(message); };
const optionalText = (value, name) => {
  need(value == null || typeof value === 'string', name+' 必须是文字或 null');
  return value == null ? null : value.trim();
};

// Derived from the three texts, so a record can never contradict its own label.
export function outcomeOf({ before, suggested, final }) {
  if (final === before) return 'kept';
  if (final === '') return 'deleted';
  return suggested !== null && final === suggested ? 'accepted' : 'rewritten';
}

export function normalizeDecision(row) {
  need(row !== null && typeof row === 'object' && !Array.isArray(row), '取舍记录必须是一个对象');
  need(Number.isFinite(parseTimestamp(row.decided_at)), 'decided_at 必须是带时区的时间');
  const before = optionalText(row.before, 'before'), final = optionalText(row.final, 'final');
  const suggested = optionalText(row.suggested, 'suggested');
  need(before, 'before 需要原句');
  need(final !== null, 'final 需要作者最后留下的文字，删掉时填空字符串');
  need(suggested === null || suggested !== before, 'suggested 和原句相同，没有可记录的取舍');
  need(final !== before || suggested !== null, '保留原句时需要写明没采用的改法 suggested');
  const platform = row.platform ?? null, publication_id = optionalText(row.publication_id, 'publication_id') || null;
  need(platform === null || Object.hasOwn(PLATFORMS, platform), 'platform 不受支持');
  const decision = { decided_at: row.decided_at, before, suggested, final,
    reason: optionalText(row.reason, 'reason') || null, platform, publication_id };
  return { ...decision, outcome: outcomeOf(decision) };
}

// New records reject unknown fields: a misspelled "reason" must not vanish silently.
export function createDecision(input, now) {
  need(input !== null && typeof input === 'object' && !Array.isArray(input), '取舍记录必须是一个对象');
  const unknown = Object.keys(input).filter(key => !FIELDS.has(key));
  need(!unknown.length, '不认识的字段：'+unknown.join('、'));
  const { outcome, ...record } = normalizeDecision({ ...input, decided_at: input.decided_at ?? new Date(now).toISOString() });
  need(parseTimestamp(record.decided_at) <= now, 'decided_at 不能晚于现在');
  return record;
}

// Newest first. Repeating the same choice keeps only its latest record.
export function collectDecisions(rows, now) {
  const warnings = [], valid = [];
  rows.forEach((row, index) => {
    try { valid.push(normalizeDecision(row)); }
    catch (error) { warnings.push('decisions.jsonl 第 '+(index+1)+' 条记录未计入：'+error.message+'。'); }
  });
  const unique = new Map();
  for (const decision of valid.filter(x => parseTimestamp(x.decided_at) <= now)
    .sort((a,b) => parseTimestamp(b.decided_at) - parseTimestamp(a.decided_at))) {
    const key = JSON.stringify([decision.before, decision.suggested, decision.final]);
    if (!unique.has(key)) unique.set(key, decision);
  }
  return { decisions: [...unique.values()], warnings };
}

// For the next edit: same platform first, then choices the author explained, then newest.
export function selectDecisions(decisions, { platform = null, limit = 8 } = {}) {
  const rank = x => (platform !== null && x.platform === platform ? 2 : 0) + (x.reason ? 1 : 0);
  return [...decisions].sort((a,b) => rank(b) - rank(a) ||
    parseTimestamp(b.decided_at) - parseTimestamp(a.decided_at)).slice(0, limit);
}
