import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HUMAN_BEFORE, agentDocs, arenaDocs, dropRepeats, familyOf, hc3Docs, zhihuDocs } from '../scripts/ai-taste/sources.mjs';
import { clearlyMore, falseAlarms, phrases, random, rate, verbalTics } from '../scripts/ai-taste/stats.mjs';
import { renderPage } from '../scripts/ai-taste/page.mjs';
import { CLAIMS, HABITS as CHECKED_HABITS, RULE_SETS } from '../scripts/ai-taste/claims.mjs';
import { bodyText, judge, settle, unevenness } from '../scripts/ai-taste/verdict.mjs';
import { percent, renderClaims } from '../scripts/ai-taste/claims-page.mjs';
import { renderCheck } from '../scripts/ai-taste/check-page.mjs';
import { HABITS, HABIT_LINE, KEEP, PILES, checkText, excerpt } from '../public/ai-taste/check.mjs';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const read = path => readFileSync(file(path), 'utf8');
const issues = readdirSync(file('public/ai-taste')).filter(name => /^\d{4}-\d{2}\.json$/.test(name)).map(name => name.slice(0, -5));
const long = '这是一段足够长的中文回答用来凑够字数'.repeat(8);
const doc = (text, question = '') => ({ text, question });

test('rates count per ten thousand Han characters and skip answers whose question has the word', () => {
  const docs = [doc('其实' + '好'.repeat(98)), doc('好'.repeat(100)), doc('其实'.repeat(50), '其实是什么意思')];
  const result = rate(docs, /其实/g);
  assert.deepEqual([result.per10k, result.hits, result.docs], [50, 1, 2]);
  assert.throws(() => rate([], /其实/g), /No text/);
});
test('one answer repeating a word is weaker evidence than many answers using it once', () => {
  const plain = Array.from({ length: 99 }, () => doc('好'.repeat(100)));
  const repeated = rate([doc('核心'.repeat(50)), ...plain], /核心/g);
  const spread = rate([...Array.from({ length: 50 }, () => doc('核心' + '好'.repeat(98))), ...Array.from({ length: 50 }, () => doc('好'.repeat(100)))], /核心/g);
  assert.equal(repeated.per10k, spread.per10k);
  assert.equal(repeated.low, 0);
  assert(spread.low > 30);
  const none = rate(plain, /核心/g);
  assert.equal(clearlyMore(spread, none), true);
  assert.equal(clearlyMore(repeated, none), false);
});
test('phrases never cross punctuation and ignore words from the question', () => {
  const found = phrases(doc('我们聊聊维度。核心问题', '什么是维度'));
  assert(found.has('核心'));
  assert(!found.has('维度'));
  assert(![...found.keys()].some(phrase => phrase.includes('度核')));
});
test('a real verbal tic is found and swapping identities finds nothing', () => {
  const next = random(3), side = share => ({ length: 200, phrases: new Map([...(next() < share ? [['确实', 1]] : []), ...(next() < 0.3 ? [['问题', 1]] : [])]) });
  const pairs = Array.from({ length: 600 }, () => [side(0.4), side(0.08)]);
  assert.deepEqual(verbalTics(pairs, ['确实', '问题']).map(tic => tic.phrase), ['确实']);
  assert.equal(falseAlarms(pairs, ['确实', '问题']), 0);
});
test('only answers written before ChatGPT count as human', () => {
  const row = date => ({ INSTRUCTION: '问题', RESPONSE: long, METADATA: JSON.stringify({ answer_creation_time: date }) });
  assert.equal(HUMAN_BEFORE, '2022-12-01');
  assert.equal(zhihuDocs(row('2022-11-30T10:00:00.000Z')).length, 1);
  assert.equal(zhihuDocs(row('2022-12-01T00:00:00.000Z')).length, 0);
  assert.equal(zhihuDocs({ ...row(), METADATA: '{}' }).length, 0);
});
test('paired sources keep both answers or neither', () => {
  const reply = text => [{ content: '怎么写好开头' }, { content: [{ type: 'text', text }] }];
  const row = { id: '1', model_a: 'claude-x', model_b: 'o3-2025', timestamp: '2025-06-01T00:00:00', conversation_a: reply(long), conversation_b: reply(long) };
  assert.deepEqual(arenaDocs(row).map(item => item.family), ['Claude', 'GPT']);
  assert.equal(arenaDocs({ ...row, conversation_b: reply('太短') }).length, 0);
  assert.equal(hc3Docs({ question: '问', human_answers: [long], chatgpt_answers: ['太短'] }).length, 0);
  const docs = [...arenaDocs(row), ...arenaDocs({ ...row, id: '2' })];
  assert.deepEqual(dropRepeats(docs).map(item => item.id), ['1', '1']);
  assert.equal(familyOf('someone-else'), '其他');
});
test('agent sessions keep only the last reply of each turn', () => {
  const messages = [{ role: 'user', content: '做' }, { role: 'assistant', content: '过程' }, { role: 'tool', content: '输出' }, { role: 'assistant', content: long }];
  const [result] = agentDocs({ session_id: 's', model: 'Kimi K3', date: '2026-08-01', messages });
  assert.equal(result.text, long);
  assert.equal(result.question, '');
});
test('every published issue matches its data and stays inside the evidence rules', () => {
  assert(issues.length > 0);
  for (const issue of issues) {
    const data = JSON.parse(read(`public/ai-taste/${issue}.json`)), html = read(`public/ai-taste/${issue}.html`);
    assert.equal(html, renderPage(data, read('public/index.html')), `运行 node scripts/build-ai-taste.mjs page ${issue}`);
    for (const row of data.less) assert(row['human-same'].low > row['2023'].high && row.human.low > row['2025'].high, row.label);
    for (const row of data.more) assert(row['2025'].low > row.human.high && row['2025'].low > row['human-same'].high, row.label);
    for (const family of data.families) assert(family.falseAlarms < 0.5, family.family);
    for (const [, path] of html.matchAll(/(?:href|src)="(\.\.?\/[^"#]*)/g)) assert(existsSync(fileURLToPath(new URL(path, new URL('../public/ai-taste/', import.meta.url)))), path);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert(html.includes(`id="${id}"`), id);
    assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]).url, `https://writetaste.com/ai-taste/${issue}`);
    assert(read('public/sitemap.xml').includes(`<loc>https://writetaste.com/ai-taste/${issue}</loc>`));
  }
});
test('published data holds counts only, never source text', () => {
  for (const issue of issues) {
    const strings = [];
    JSON.stringify(JSON.parse(read(`public/ai-taste/${issue}.json`)), (key, value) => { if (typeof value === 'string') strings.push(value); return value; });
    assert(strings.every(text => text.length <= 40), strings.find(text => text.length > 40));
  }
});

const near = value => ({ value, low: value * 0.9, high: value * 1.1 });
const sets = (human, same, y2023, y2025) => ({ human: near(human), 'human-same': near(same), 2023: near(y2023), 2025: near(y2025) });

test('body text drops headings, lists, tables, code and short lines', () => {
  const kept = '这一段是正文，长度足够，应该原样留下来。';
  assert.equal(bodyText(`# 标题也写得很长很长很长很长很长\n${kept}\n- 列表里的一项，写得再长也不算正文内容\n1. 编号列表里的一项，写得再长也不算\n| 表格 | 里的内容写得再长也不算正文 |\n短行\n\`\`\`\n代码里的注释写得再长也不算正文内容\n\`\`\``), kept);
  assert.equal(bodyText('这一段里有**加粗**，只去掉星号，文字全部留下来。'), '这一段里有加粗，只去掉星号，文字全部留下来。');
});
test('a paragraph opening with an amount is body text, numbered items and headings are not', () => {
  for (const line of ['2.5 倍速看完这门课以后我发现自己什么都没有记住。', '一、二线城市的房价在过去几年里变化其实很大。', '三、四年前我们也讨论过一模一样的问题没有结果。']) assert.equal(bodyText(line), line);
  for (const line of ['1.先把手机放到客厅充电然后再去洗漱睡觉吧。', '2.5 内容营销和搜索引擎优化的具体执行步骤说明', '一、先把手机放到客厅充电然后再去洗漱睡觉吧。', '一、三个原因让我决定把手机放到客厅里面充电。', '（二）先把手机放到客厅充电然后再去洗漱睡觉。']) assert.equal(bodyText(line), '');
});
test('a claim holds only when AI beats both human samples', () => {
  assert.equal(judge(sets(1, 1, 1, 4), {}, {}).verdict, '成立');
  assert.equal(judge(sets(1, 3, 1, 4), {}, {}).verdict, '偏弱');
  assert.equal(judge(sets(1, 4, 1, 4), {}, {}).verdict, '分不出');
  assert.equal(judge(sets(6, 5, 0, 1), {}, {}).verdict, '反了');
  assert.equal(judge(sets(2, 2, 9, 1), {}, {}).verdict, '过时了');
  assert.equal(judge(sets(6, 5, 0, 1), {}, { less: true }).verdict, '成立');
  assert.deepEqual(judge(sets(1, 1, 1, 1), { GPT: near(1), Qwen: near(5) }, {}), { verdict: '看模型', loud: ['Qwen'], quiet: ['GPT'] });
});
test('the final verdict needs the two controlled passes to agree', () => {
  assert.equal(settle(['过时了', '成立', '成立'], 3), '成立');
  assert.equal(settle(['成立', '成立', '成立'], 0.2), '少见');
  assert.equal(settle(['反了', '反了', '分不出'], 3), '不稳');
  assert.equal(settle(['反了', '反了', '反了'], 3), '反了');
  assert.equal(settle(['分不出', '分不出', '分不出'], 3), '分不出');
});
test('unevenness is zero for equal sentences and skips short texts', () => {
  assert.equal(unevenness('五个字的句。'.repeat(6)), 0);
  assert.equal(unevenness('五个字的句。'.repeat(5)), null);
  assert(unevenness('短句。这一句要比前面那一句长得多。'.repeat(4)) > 0.5);
});
test('every checked claim is backed by at least four known rule sets', () => {
  assert.equal(new Set(CLAIMS.map(claim => claim.id)).size, CLAIMS.length);
  for (const { id, stance, pattern, even, format } of CLAIMS) {
    const names = Object.values(stance).flatMap(list => list.split(' '));
    assert(names.length >= 4 && new Set(names).size === names.length && names.every(name => RULE_SETS[name]), id);
    assert(even || format || pattern.global, id);
  }
});
test('the claims page matches its data, and its verdicts follow from the three passes', () => {
  const data = JSON.parse(read('public/ai-taste/claims.json')), html = read('public/ai-taste/claims.html'), home = read('public/index.html');
  assert.equal(html, renderClaims(data, home), '运行 node scripts/build-ai-taste.mjs page claims');
  assert.deepEqual(data.claims.map(claim => claim.id), CLAIMS.map(claim => claim.id), '运行 node scripts/build-ai-taste.mjs claims');
  for (const [i, claim] of data.claims.entries()) {
    assert.deepEqual(claim.stance, Object.fromEntries(Object.entries(CLAIMS[i].stance).map(([side, names]) => [side, names.split(' ')])), claim.id);
    if (claim.views) assert.equal(claim.verdict, settle(claim.views, CLAIMS[i].less || CLAIMS[i].even ? Infinity : claim.similar['2025'].value), claim.id);
    assert.equal(html.split(`id="${claim.id}"`).length, 2, claim.id);
  }
  for (const [, path] of html.matchAll(/(?:href|src)="(\.\.?\/[^"#]*)/g)) assert(existsSync(fileURLToPath(new URL(path, new URL('../public/ai-taste/', import.meta.url)))), path);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert(html.includes(`id="${id}"`), id);
  assert(read('public/sitemap.xml').includes('<loc>https://writetaste.com/ai-taste/claims</loc>'));
  const { unit, ...rest } = data;
  JSON.stringify(rest, (key, value) => { assert(typeof value !== 'string' || value.length <= 60, value); return value; });
});
test('the homepage and README quote the same figures as the checked data', () => {
  const { claims, ruleSets } = JSON.parse(read('public/ai-taste/claims.json')), home = read('public/index.html'), readme = read('README.md');
  const rows = [...home.matchAll(/<li>\s*<h3><a href="\.\/ai-taste\/claims\.html#(\w+)">[\s\S]+?<\/li>/g)];
  assert.equal(rows.length, 3);
  for (const [row, id] of rows) {
    const { share } = claims.find(claim => claim.id === id);
    assert.deepEqual([...row.matchAll(/<b>(.+?)<\/b>/g)].map(x => x[1]), [percent(share.human), percent(share.ai)], id);
    const [human, ai] = [...row.matchAll(/width:([\d.]+)%/g)].map(x => Number(x[1]));
    assert(Math.abs(human - share.human * 3) <= 1.5 && Math.abs(ai - share.ai * 3) <= 1.5, id + ' 的横条长度和数字对不上');
  }
  for (const text of [home, readme]) assert.deepEqual([...new Set([...text.matchAll(/(\d+) 条(?:常见)?说法/g)].map(x => Number(x[1])))], [claims.length]);
  assert(readme.includes(`${Object.keys(ruleSets).length} 个规则库`));
});

// 每句 21 个字，不含任何要查的写法。
const plain = count => '昨天下午我们在楼下的小店里坐了很久才回家去。\n'.repeat(count);

test('the paste check counts exactly what was verified', () => {
  const source = id => CLAIMS.find(claim => claim.id === id).pattern.source;
  assert.deepEqual(HABITS.map(rule => rule.pattern.source), CHECKED_HABITS.map(pattern => pattern.source));
  for (const rule of [...PILES, ...KEEP]) assert.equal(rule.pattern.source, source(rule.id), rule.id);
  const { claims } = JSON.parse(read('public/ai-taste/claims.json'));
  for (const { id } of KEEP) {
    const { verdict, share } = claims.find(claim => claim.id === id);
    assert(['反了', '过时了', '分不出'].includes(verdict) || share.human > share.ai, id + ' 不该劝人留着');
  }
});
test('the paste check needs repetition, and the line rises with length', () => {
  const once = '这件事的核心在于每天都要留出一点安静的时间。\n', twice = once + '我们可以从两个维度来看这个问题到底出在哪里。\n';
  assert.deepEqual(checkText(plain(10) + once).fix, []);
  assert.deepEqual(checkText(plain(10) + once).few, [{ label: '核心', count: 1 }]);
  assert.deepEqual(checkText(plain(10) + twice).fix.map(rule => rule.id), ['core', 'dimension']);
  assert.deepEqual(checkText(plain(60) + twice).fix, []);
  const quotes = '他说这就是所谓的“成长”，也是大家说的“格局”。\n';
  assert.deepEqual(checkText(quotes.repeat(3)).fix, []);
  assert.deepEqual(checkText(quotes.repeat(4)).fix.map(rule => [rule.id, rule.hits.length]), [['quote', 8]]);
});
test('the paste check skips non-body lines and points at the original text', () => {
  const text = '# 这个标题里写了核心和维度不过标题本来就不该算进去\r\n- 列表里的核心也不应该被算进去因为它不是正文内容\n```\n代码块里的核心和维度同样不应该被算进去才对吧\n```\n　　这**不是**技术上的问题，**而是**大家愿不愿意开口的问题，其实很简单。\r\n这件事的**核心**在于有没有人愿意先把话说出来。';
  const { fix, keep } = checkText(text);
  assert.deepEqual(fix.flatMap(rule => rule.hits.map(hit => text.slice(hit.start, hit.end))), ['不是**技术上的问题，**而是', '核心']);
  assert.deepEqual(keep, [{ label: '其实', count: 1 }]);
  assert.deepEqual(excerpt(text, fix[0].hits[0]), ['这', '不是技术上的问题，而是', '大家愿不愿意开口的问题，其实很简…']);
  assert.deepEqual(excerpt('他说这叫“成长”。', { start: 4, end: 5 }), ['他说这叫', '“成长”', '']);
  assert.deepEqual(checkText(''), { han: 0, fix: [], few: [], keep: [] });
});
test('inline or nested code fences never hide the rest of a draft', () => {
  const body = '这件事的核心在于每天都要留出一点安静的时间。\n', { han } = checkText(body), code = '代码块里的核心不应该被算进去因为它不是正文内容\n';
  assert.equal(checkText('```npm install```\n' + body).han, han);
  assert.equal(checkText('````md\n```\n' + code + '```\n````\n' + body).han, han);
  assert.equal(checkText('```js\n' + code + '```\n' + body).han, han);
  assert.equal(checkText('```js\n' + code).han, 0);
});
test('the paste check page matches its data and keeps the draft in the browser', () => {
  const data = JSON.parse(read('public/ai-taste/claims.json')), html = read('public/ai-taste/check.html');
  assert.equal(html, renderCheck(data, read('public/index.html')));
  assert.equal(data.check.lengths.length, 4);
  for (const { min, human, ai } of data.check.lengths) assert(human <= 10 && ai >= human * 4, min + ' 字起的误伤太高');
  for (const [, path] of html.matchAll(/(?:href|src)="(\.\.?\/[^"#]*)/g)) assert(existsSync(fileURLToPath(new URL(path, new URL('../public/ai-taste/', import.meta.url)))), path);
  const page = read('public/ai-taste/check-page.js');
  for (const id of page.match(/= \[('draft'.+?)\]\.map/)[1].match(/\w+/g)) assert(html.includes(`id="${id}"`), id);
  for (const code of [page, read('public/ai-taste/check.mjs')]) assert.doesNotMatch(code, /fetch|XMLHttp|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|innerHTML|https?:/);
  assert.deepEqual(checkText(page.match(/SAMPLE = `([^`]+)`/)[1]).fix.map(rule => rule.id), HABITS.map(rule => rule.id));
  assert(read('public/sitemap.xml').includes('<loc>https://writetaste.com/ai-taste/check</loc>'));
});
test('the edit skill draws the same line as the paste check', () => {
  const skill = read('skills/writetaste-edit/references/ai-habits.md'), { touched } = JSON.parse(read('public/ai-taste/claims.json'));
  const lines = Object.fromEntries([...skill.matchAll(/^\| (.+?) \| (\d+) [次处] \| 每 (\d+) 字 1 [次处] \|$/gm)].map(([, name, atLeast, every]) => [name, [Number(atLeast), Number(every)]]));
  const line = ({ atLeast, every }) => [atLeast, every], pile = id => line(PILES.find(rule => rule.id === id));
  assert.deepEqual([lines['前四种合起来'], lines['一口气并列三项'], lines['引号']], [line(HABIT_LINE), pile('three'), pile('quote')]);
  for (const han of [1500, 3000]) assert(skill.includes(`${han} 字${han === 1500 ? '的稿子合起来' : ''}要有 ${han / HABIT_LINE.every} 次`), han + ' 字的例子算错了');
  assert(skill.includes(`真人稿约 ${percent(touched.habits.human)} 会被碰到，AI 稿约 ${percent(touched.habits.ai)}`));
});
test('the edit skill quotes the same shares and sample sizes as the checked data', () => {
  const skill = read('skills/writetaste-edit/references/ai-habits.md'), { claims, samples } = JSON.parse(read('public/ai-taste/claims.json'));
  const rows = { '不是 A，而是 B': 'notbut', '不仅 A，更（还、也）B': 'notonly', '一口气并列三项以上，有 3 处以上的稿子': 'three', '引号，有 3 处以上的稿子': 'quote', '冒号，有 3 处以上的稿子': 'colon', '其实': 'actually', '句尾「吧、呢、啊、嘛」': 'spoken', '一句里好几个「的」': 'de', '此外、另外': 'besides', '首先、其次': 'first', '「被」字句': 'passive', '破折号': 'dash' };
  for (const [label, id] of Object.entries(rows)) {
    const { share } = claims.find(claim => claim.id === id);
    assert(skill.includes(`\n| ${label} | ${percent(share.human)} | ${percent(share.ai)} |`), label);
  }
  for (const text of [`真人 ${samples.human.toLocaleString('en-US')} 篇`, `AI ${samples.ai.toLocaleString('en-US')} 篇`]) assert(skill.includes(text), text);
});
