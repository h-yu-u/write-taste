// 查证一条说法。同一条说法查三遍：全文、只看正文、只比长短相近的回答。全部是纯函数。
import { clearlyMore, rate } from './stats.mjs';
import { MIN_HAN, hanCount } from './sources.mjs';
import { CHECKED, CLAIMS, HABITS, POPULAR, RULE_SETS } from './claims.mjs';
import { HABIT_LINE, MIN_HAN as CHECK_HAN, checkText, dense, isBody } from '../../public/ai-taste/check.mjs';

const SETS = ['human', 'human-same', '2023', '2025'];
const FAMILIES = ['Claude', 'GPT', 'Gemini', 'DeepSeek', 'Qwen', 'Grok', 'Mistral', 'Llama'];
const round = (value, digits = 2) => Number(value.toFixed(digits));

// 只留正文，哪些行算正文和粘贴检查用同一条规则。
export const bodyText = text => text.replace(/```[\s\S]*?(```|$)/g, '').split('\n').map(line => line.trim())
  .filter(isBody).join('\n').replace(/\*\*/g, '');

const between = (docs, min, max) => docs.filter(doc => { const han = hanCount(doc.text); return han >= min && han <= max; });

// 每篇的句长离散度：标准差除以平均数。越小，句子越一般长。不到 6 句的不算。
export function unevenness(text) {
  const lengths = text.split(/[。！？!?\n]+/).map(hanCount).filter(han => han > 1);
  if (lengths.length < 6) return null;
  const mean = lengths.reduce((a, b) => a + b) / lengths.length;
  return Math.sqrt(lengths.reduce((sum, han) => sum + (han - mean) ** 2, 0) / lengths.length) / mean;
}
function average(values) {
  if (!values.length) throw new Error('No sentences to measure');
  const value = values.reduce((a, b) => a + b) / values.length;
  const margin = 1.96 * Math.sqrt(values.reduce((sum, item) => sum + (item - value) ** 2, 0)) / values.length;
  return { value, low: value - margin, high: value + margin };
}
export function measureSet(docs, claim) {
  if (claim.even) return average(docs.map(doc => unevenness(doc.text)).filter(value => value !== null));
  const { per10k, low, high } = rate(claim.common ? docs.map(doc => ({ text: doc.text, question: '' })) : docs, claim.pattern);
  return { value: per10k, low, high };
}

// 只看一遍时的结论。两份真人数据都要赢过才算数，差 2 倍以上才叫“成立”（句长差四分之一以上）。
export function judge(sets, families, claim) {
  const [lower, upper] = [sets.human, sets['human-same']].sort((a, b) => a.value - b.value);
  const less = claim.less || claim.even, factor = claim.even ? 1.25 : 2;
  const some = less ? x => clearlyMore(lower, x) : x => clearlyMore(x, upper);
  const much = less ? x => some(x) && lower.value >= factor * x.value : x => some(x) && x.value >= factor * upper.value;
  const opposite = less ? x => clearlyMore(x, upper) : x => clearlyMore(lower, x);
  const names = Object.keys(families);
  const loud = names.filter(name => much(families[name]));
  const quiet = names.filter(name => less ? families[name].value >= lower.value : families[name].value <= upper.value);
  const verdict = much(sets['2025']) ? '成立' : loud.length && quiet.length ? '看模型' : much(sets['2023']) && !some(sets['2025']) ? '过时了'
    : some(sets['2025']) ? '偏弱' : opposite(sets['2025']) ? '反了' : '分不出';
  return { verdict, loud, quiet };
}

// 三遍合起来下结论。去掉排版和长短的影响后仍然成立，才算成立；三遍说法不一就写“不稳”。
export function settle(verdicts, value) {
  const holds = verdict => verdict === '成立' || verdict === '偏弱', fails = verdict => verdict === '反了' || verdict === '过时了';
  if (verdicts.every(fails)) return verdicts[2];
  if (holds(verdicts[1]) && holds(verdicts[2])) return value < 1 ? '少见' : '成立';
  if (verdicts.filter(verdict => verdict === '看模型').length >= 2) return '看模型';
  return verdicts.every(verdict => verdict === '分不出') ? '分不出' : '不稳';
}

const times = (doc, pattern) => (doc.text.match(pattern) ?? []).length;
const percent = (docs, test) => round(100 * docs.filter(test).length / docs.length, 1);
const shows = claim => claim.even ? doc => (unevenness(doc.text) ?? 1) < 0.4 : doc => times(doc, claim.pattern) >= (claim.atLeast ?? 1);

// 粘贴检查会标出多少稿子。按长度分开报：平均数看着低，可能只是短稿多。
const LENGTHS = [[CHECK_HAN, 600], [600, 1500], [1500, 3000], [3000, Infinity]];
function checkRates(body) {
  const seen = body.filter(doc => doc.set !== '2023').map(doc => ({ ai: doc.set === '2025', ...checkText(doc.full) }));
  const rates = (min, max) => {
    const [human, ai] = [false, true].map(side => seen.filter(doc => doc.ai === side && doc.han >= min && doc.han < max));
    return { human: percent(human, doc => doc.fix.length), ai: percent(ai, doc => doc.fix.length), samples: { human: human.length, ai: ai.length } };
  };
  return { ...rates(CHECK_HAN, Infinity), lengths: LENGTHS.map(([min, max]) => ({ min, ...rates(min, max) })) };
}

export function checkClaims(docs) {
  const bySet = filter => Object.fromEntries(SETS.map(set => [set, filter(docs.filter(doc => doc.set === set))]));
  const body = docs.filter(doc => SETS.includes(doc.set)).map(doc => ({ ...doc, full: doc.text, text: bodyText(doc.text) }));
  const bodySet = (min, max) => Object.fromEntries(SETS.map(set => [set, between(body.filter(doc => doc.set === set), min, max)]));
  const views = { full: bySet(list => list), body: bodySet(MIN_HAN, Infinity), similar: bodySet(200, 600) };
  const shared = bodySet(300, 1500), human = [...shared.human, ...shared['human-same']], ai = shared['2025'];
  for (const [name, view] of Object.entries({ ...views, shared })) for (const set of SETS)
    if (view[set].length < 100 && !(name === 'shared' && set === '2023')) throw new Error(`${name} 里 ${set} 只有 ${view[set].length} 篇，不够下结论`);

  const claims = CLAIMS.map(claim => {
    const { id, label, stance } = claim, base = { id, label, stance: Object.fromEntries(Object.entries(stance).map(([side, names]) => [side, names.split(' ')])) };
    if (claim.format) return { ...base, verdict: '测不了' };
    const seen = Object.values(views).map(view => {
      const sets = Object.fromEntries(SETS.map(set => [set, measureSet(view[set], claim)]));
      return { sets, ...judge(sets, Object.fromEntries(FAMILIES.map(name => [name, measureSet(view['2025'].filter(doc => doc.family === name), claim)])), claim) };
    });
    const last = seen[2], split = seen.findLast(view => view.verdict === '看模型'), rare = claim.less || claim.even ? Infinity : last.sets['2025'].value;
    const verdict = settle(seen.map(view => view.verdict), rare);
    return {
      ...base, verdict, views: seen.map(view => view.verdict),
      share: { human: percent(human, shows(claim)), ai: percent(ai, shows(claim)) }, ...(claim.atLeast && { atLeast: claim.atLeast }),
      similar: Object.fromEntries(SETS.map(set => [set, Object.fromEntries(Object.entries(last.sets[set]).map(([key, value]) => [key, round(value)]))])),
      ...(split && verdict === '看模型' && { loud: split.loud, quiet: split.quiet }),
    };
  });
  const popular = doc => POPULAR.some(pattern => times(doc, pattern));
  const habits = doc => dense(HABITS.reduce((sum, pattern) => sum + times(doc, pattern), 0), hanCount(doc.text), HABIT_LINE);
  const dates = ai.map(doc => doc.date).sort();
  return {
    checked: CHECKED, unit: 'share 是 300 到 1500 字的回答里出现过的百分比；similar 是 200 到 600 字的回答每万字出现的次数，rhythm 是句长离散度',
    samples: { human: human.length, ai: ai.length, models: new Set(ai.map(doc => doc.model)).size, dates: [dates[0], dates.at(-1)], similar: Object.fromEntries(SETS.map(set => [set, views.similar[set].length])) },
    touched: { popular: { human: percent(human, popular), ai: percent(ai, popular) }, habits: { human: percent(human, habits), ai: percent(ai, habits) } },
    check: checkRates(body),
    ruleSets: Object.fromEntries(Object.entries(RULE_SETS).map(([key, { repo }]) => [key, repo])), claims,
  };
}
