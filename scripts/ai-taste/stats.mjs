// 月报的统计方法。全部是纯函数：同样的输入，每次结果都一样。
import { hanCount } from './sources.mjs';

const Z95 = 1.96;
const memo = new WeakMap();
const lengthOf = doc => memo.get(doc) ?? memo.set(doc, hanCount(doc.text)).get(doc);

// 每万个汉字出现几次。误差按“篇”算，不按“字”算：一篇里连说十次，不等于十个人各说一次。
// 问题里已经有这个词的回答不参加统计，否则数到的是题目，不是写法。
export function rate(docs, pattern) {
  const used = docs.filter(doc => !doc.question.match(pattern));
  const counts = used.map(doc => (doc.text.match(pattern) ?? []).length);
  const total = used.reduce((sum, doc) => sum + lengthOf(doc), 0);
  if (!total) throw new Error('No text to count');
  const hits = counts.reduce((sum, count) => sum + count, 0), mean = hits / total;
  const spread = used.reduce((sum, doc, i) => sum + (counts[i] - mean * lengthOf(doc)) ** 2, 0);
  const margin = Z95 * Math.sqrt(spread) / total * 1e4, per10k = mean * 1e4;
  return { per10k, low: Math.max(0, per10k - margin), high: per10k + margin, hits, docs: used.length };
}

// 两边的误差范围不重叠，才说“多”或“少”。
export const clearlyMore = (a, b) => a.low > b.high;

const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const HAN_ONLY = /^[\u4e00-\u9fff]+$/, CAP = 5;

// 词和相邻两词的组合。单篇最多计 5 次，免得一篇文章决定结果。
export function phrases(doc) {
  const counts = new Map();
  let previous = '';
  for (const { segment } of segmenter.segment(doc.text)) {
    if (!HAN_ONLY.test(segment)) { previous = ''; continue; }
    for (const phrase of [segment, previous && previous + segment])
      if (phrase.length >= 2 && phrase.length <= 6 && !doc.question.includes(phrase)) counts.set(phrase, Math.min(CAP, (counts.get(phrase) ?? 0) + 1));
    previous = segment;
  }
  return counts;
}

// 同题对照：这一家每万字用的次数，是对手的几倍。
function lift(pairs, phrase) {
  let mine = 0, mineLength = 0, other = 0, otherLength = 0, present = 0;
  for (const [a, b] of pairs) {
    const count = a.phrases.get(phrase) ?? 0;
    mine += count; mineLength += a.length; other += b.phrases.get(phrase) ?? 0; otherLength += b.length;
    if (count) present++;
  }
  const x = (mine + 0.5) / mineLength, y = (other + 0.5) / otherLength;
  let variance = 0;
  for (const [a, b] of pairs)
    variance += (((a.phrases.get(phrase) ?? 0) - x * a.length) / (x * mineLength) - ((b.phrases.get(phrase) ?? 0) - y * b.length) / (y * otherLength)) ** 2;
  const log = Math.log(x / y), error = Math.sqrt(variance);
  return { phrase, times: Math.exp(log), low: Math.exp(log - Z95 * error), score: (log - Math.log(1.3)) / error, share: present / pairs.length };
}

// 用一半题目挑口头禅，另一半验证。只报验证那一半的倍数，挑选时碰巧偏高的部分就不会带进来。
// 出现在不到 7% 回答里的不算口头禅，那多半是个别题目带出来的词。
const MIN_SHARE = 0.07;
export function verbalTics(pairs, vocabulary) {
  const half = index => pairs.filter((_, i) => i % 2 === index);
  const [search, confirm] = [half(0), half(1)];
  return vocabulary.map(phrase => lift(search, phrase))
    .filter(found => found.score > 4 && found.times >= 2 && found.share >= MIN_SHARE)
    .map(found => lift(confirm, found.phrase))
    .filter(found => found.low > 1.3 && found.share >= MIN_SHARE)
    .sort((a, b) => b.share * Math.log(b.times) - a.share * Math.log(a.times))
    .filter((found, i, all) => !all.slice(0, i).some(kept => kept.phrase.includes(found.phrase) || found.phrase.includes(kept.phrase)));
}

export function random(seed) {
  let state = seed;
  return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
}

export function shuffled(items, seed) {
  const next = random(seed), result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

// 随机互换每组两篇的身份后再挑一遍。此时不该有任何口头禅，挑出来的都是误报。
export function falseAlarms(pairs, vocabulary, rounds = 3, seed = 7) {
  const next = random(seed);
  let found = 0;
  for (let round = 0; round < rounds; round++) found += verbalTics(pairs.map(([a, b]) => next() < 0.5 ? [a, b] : [b, a]), vocabulary).length;
  return found / rounds;
}
