// 一期月报量什么。候选表达由编辑列出，能不能上榜由数据决定：误差范围重叠的一律不写进网页。
import { clearlyMore, falseAlarms, phrases, rate, shuffled, verbalTics } from './stats.mjs';
import { hanCount } from './sources.mjs';

const word = text => ({ label: text, pattern: new RegExp(text, 'g') });

const LESS = [word('其实'), word('所以'), word('而且'), word('怎么'), word('真的'), word('觉得'), word('然后'), word('一下'), word('但是|不过'),
  { label: '句尾的吧、呢、啊、嘛', pattern: /[吧呢啊嘛][。，！？\n~…]/g }, { label: '毕竟、居然、竟然、反正', pattern: /毕竟|居然|竟然|反正/g }];
const MORE = ['核心', '关键', '提升', '机制', '确保', '挑战', '优化', '策略', '评估', '维度', '构建', '强调', '深入', '场景', '持续', '赋能'].map(word);
const SHIFT = [word('抱歉'), word('此外'), { label: '总的来说、综上所述', pattern: /总的来说|总而言之|综上所述/g }, word('并且'), word('核心'), word('机制'), word('提升'), word('维度'), word('强调'), word('策略')];
const BLAMED = [{ label: '破折号', pattern: /——/g }, word('首先'), word('此外'), { label: '赋能、无缝、闭环', pattern: /赋能|无缝|闭环/g }, { label: '不是……而是……', pattern: /(?:不是|并非)[^。！？\n]{1,40}而是/g }];
const FAMILIES = ['Claude', 'GPT', 'Gemini', 'DeepSeek', 'Qwen', 'Grok', 'Mistral', 'Llama'];
const MIN_QUESTIONS = 200;

const round = (value, digits = 1) => Number(value.toFixed(digits));
// 多留几位小数，网页上算倍数才不会被四舍五入带偏。
const shown = ({ per10k, low, high, hits }) => ({ per10k: round(per10k, 4), low: round(low, 4), high: round(high, 4), hits });

export function measure(docs, issue) {
  const sets = Object.fromEntries(['human', 'human-same', '2023', '2025', '2026'].map(set => [set, docs.filter(doc => doc.set === set)]));
  for (const [set, list] of Object.entries(sets)) if (list.length < 100) throw new Error(`${set} 只有 ${list.length} 篇，不够出报告`);
  const row = ({ label, pattern }) => ({ label, ...Object.fromEntries(Object.entries(sets).map(([set, list]) => [set, rate(list, pattern)])) });
  const publish = item => ({ label: item.label, ...Object.fromEntries(Object.keys(sets).map(set => [set, shown(item[set])])) });

  // “少了什么”要过两关：同题的 2023 年对照，和换了题目的 2025 年对照。
  const less = LESS.map(row).filter(item => clearlyMore(item['human-same'], item['2023']) && clearlyMore(item.human, item['2025']) && item.human.per10k >= 2 * item['2025'].per10k);
  // 2025 年没有同题的真人回答，所以要求同时高于两份真人数据。
  const more = MORE.map(row).filter(item => clearlyMore(item['2025'], item.human) && clearlyMore(item['2025'], item['human-same']) && item['2025'].per10k >= 2 * item.human.per10k);
  const shift = SHIFT.map(row).filter(item => clearlyMore(item['2023'], item['2025']) || clearlyMore(item['2025'], item['2023']));
  const by = set => (p, q) => q[set].per10k - p[set].per10k;

  const answers = sets['2025'].map(doc => ({ family: doc.family, id: doc.id, length: hanCount(doc.text), phrases: phrases(doc) }));
  const seen = new Map();
  for (const answer of answers) for (const phrase of answer.phrases.keys()) seen.set(phrase, (seen.get(phrase) ?? 0) + 1);
  const vocabulary = [...seen].filter(([, count]) => count >= answers.length * 0.01).map(([phrase]) => phrase);
  const groups = Map.groupBy ? [...Map.groupBy(answers, answer => answer.id).values()] : Object.values(answers.reduce((all, answer) => ((all[answer.id] ??= []).push(answer), all), {}));
  const families = FAMILIES.map(family => {
    const pairs = shuffled(groups.filter(pair => pair.length === 2 && (pair[0].family === family) !== (pair[1].family === family)).map(pair => pair[0].family === family ? pair : [pair[1], pair[0]]), 20261223);
    if (pairs.length < MIN_QUESTIONS) return null;
    return { family, questions: pairs.length, falseAlarms: round(falseAlarms(pairs, vocabulary)), tics: verbalTics(pairs, vocabulary).map(tic => ({ phrase: tic.phrase, times: round(tic.times), low: round(tic.low), share: round(100 * tic.share, 0) })) };
  }).filter(Boolean);

  const dates = list => { const all = list.map(doc => doc.date).filter(Boolean).sort(); return [all[0], all.at(-1)]; };
  return {
    issue, unit: '每万个汉字出现的次数；low 和 high 是 95% 误差范围',
    samples: Object.fromEntries(Object.entries(sets).map(([set, list]) => [set, { answers: list.length, han: list.reduce((sum, doc) => sum + hanCount(doc.text), 0), models: new Set(list.map(doc => doc.model)).size, dates: dates(list) }])),
    less: less.sort(by('human')).map(publish), more: more.sort(by('2025')).map(publish), shift: shift.map(publish), blamed: BLAMED.map(row).map(publish), families,
  };
}
