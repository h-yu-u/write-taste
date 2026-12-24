// 把查证结果的 json 变成网页。数字全部取自 json；每条说法的改稿建议写在 ADVICE 里。
import { SITE, bar, escape, shell } from './layout.mjs';

const PUBLISHED = '2026-12-25';
const NAMES = { human: '真人', ai: '2025 年的 AI' };
const fixed = value => value.toFixed(1);
const percent = value => (value > 0 && value < 1 ? value.toFixed(1) : Math.round(value)) + '%';

const ADVICE = {
  notbut: () => '没人以为是前一样，就直接说后一样。真有人误会，或者要排除范围，就留着。',
  notonly: () => '前后说的是一件事，留一个就行。后一项确实多给了信息，再留。',
  three: () => '全篇有 3 处以上才算。逐项问：删掉它，读者少知道什么？凑数的删，步骤和清单留。',
  rhythm: () => '图上数的是句子长短变化很小的稿子，AI 占了一半。两句本来是一件事就合并，一句塞了几件事就拆开，别为了显得像人故意切碎。',
  spoken: () => '图上数的是用了这些字的稿子。作者写了就留，没写也别硬塞。',
  quote: () => '全篇有 3 处以上才算。普通词不用靠引号强调，原话、专名和正在讨论的词留着。',
  colon: () => '全篇有 3 处以上才算。去掉“核心是：”这类预告，直接说。引出原话和清单的留着。',
  however: () => '后面没有转折就删。',
  sum: ({ similar }) => `2023 年的 ChatGPT 最爱用，每万字 ${fixed(similar['2023'].value)} 次；2025 年降到 ${fixed(similar['2025'].value)} 次，仍比真人多。重复前文就删。`,
  hope: () => '聊天留下的客套，进了文章就删。',
  notable: () => '去掉这几个字，句子多半照样成立。不过它本来就不多。',
  loop: () => '说不清在做什么，就换成具体动作。专门去搜它们，去不掉多少 AI 味。',
  empower: ({ share }) => `最出名的 AI 词，${percent(share.ai)} 的 AI 稿里才有。`,
  expert: () => '写清是谁说的。找不到出处就删掉这句判断。',
  goodq: () => '聊天时才说，文章里几乎碰不到。',
  actually: () => '真人更爱用。删光了，反而更像 AI。',
  de: () => '真人堆得更多。读不顺再拆，那是为了好读。',
  besides: ({ similar }) => `2023 年的 ChatGPT 确实爱用，每万字 ${fixed(similar['2023'].value)} 次。2025 年只剩 ${fixed(similar['2025'].value)} 次，比真人还少。`,
  dash: ({ similar }) => `真人自己就差得很远：知乎每万字 ${fixed(similar.human.value)} 次，短问答 ${fixed(similar['human-same'].value)} 次。打断阅读时再改。`,
  passive: () => '两边用得差不多。看不出是谁做的，再改成主动。',
  carry: () => '短问答里的真人用得比 AI 还多。能直接说动词就直接说，这样更好读。',
  along: () => '两边都少见。',
  maybe: () => '各家模型差得多，数法一换结论就变。真不确定就留着，别把话说死。',
  first: () => '数全文，真人用得更多；只比长短相近的回答，又分不出来。至少不能说 AI 更爱用。',
  question: () => '只看正文，真人问得更多；算上标题和列表，就分不出来。',
  metaphor: () => '这里只数了提示词。比喻贴不贴切，得人来看。',
  person: () => '图上数的是用了“我”的稿子。题目影响太大，很多题本来就不用 AI 说自己。没有亲身经历，别硬加。',
  today: () => '太少见，数不出可靠的结论。',
  essence: ({ loud, quiet }) => `${loud.join('、')} 爱用，${quiet.join('、')} 不比真人多。`,
  list: () => '真人的语料只留了文字，看不出原来有没有列表。按平台和读者的需要决定。',
  bold: () => '同上，比不出来。',
};

const GROUPS = [
  { id: 'fix', title: '值得改', verdicts: ['成立'], text: 'AI 明显更爱这么写。出现一次不算问题，反复出现再动手。' },
  { id: 'keep', title: '别当 AI 味删', verdicts: ['反了', '过时了', '分不出'], text: '数据不支持这几条。读着别扭可以改，别为了去 AI 味改。' },
  { id: 'rare', title: '有，但很少见', verdicts: ['少见'], text: 'AI 用得比真人多，可是大多数 AI 稿里一次也没有。只查这些词，改不了多少。' },
  { id: 'unsure', title: '换个算法，结论就变', verdicts: ['看模型', '不稳'], text: '每条我们查三遍。这几条三遍的结果对不上，或者各家模型差别很大，先别当规则。' },
  { id: 'untested', title: '测不了', verdicts: ['测不了'], text: '规则库常提，可是没有能比的真人数据。' },
];

const said = stance => {
  const parts = [['fix', '要改'], ['depends', '看情况'], ['keep', '别改']].filter(([side]) => stance[side]).map(([side, name]) => `${stance[side].length} 家${name}`);
  return `${Object.values(stance).flat().length} 家提到：${parts.join('，')}`;
};
const pair = (share, max) => `<span class="pair">${['human', 'ai'].map(who => bar(who, NAMES[who], share[who] / max, percent(share[who]))).join('')}</span>`;
const legend = `<div class="legend" aria-hidden="true"><span class="human">${NAMES.human}</span><span class="ai">${NAMES.ai}</span><em>多少稿子里出现过</em></div>`;

const COLUMNS = [['human', '知乎真人'], ['human-same', '短问答真人'], ['2023', '2023 年 ChatGPT'], ['2025', '2025 年 AI']];
const table = claims => `<details class="numbers"><summary>看每条的次数、误差范围和三遍结果</summary><div class="scroll"><table>
        <thead><tr><th scope="col">每万字</th>${COLUMNS.map(([, name]) => `<th scope="col">${name}</th>`).join('')}<th scope="col">全文 / 正文 / 长短相近</th></tr></thead>
        <tbody>${claims.filter(claim => claim.similar).map(claim => `<tr><th scope="row">${escape(claim.label)}</th>${COLUMNS.map(([set]) => { const { value, low, high } = claim.similar[set]; return `<td>${value.toFixed(2)}<small>${low.toFixed(2)}–${high.toFixed(2)}</small></td>`; }).join('')}<td>${claim.views.join(' / ')}</td></tr>`).join('')}</tbody>
      </table></div><p class="fine">次数只数 200 到 600 字的回答。“句子长短太齐”那行是句长的离散程度，越小越齐。</p></details>`;

export function renderClaims(data, home) {
  const { claims, samples, touched } = data, count = verdict => claims.filter(claim => claim.verdict === verdict).length;
  const missing = claims.find(claim => !ADVICE[claim.id] || !GROUPS.some(group => group.verdicts.includes(claim.verdict)));
  if (missing) throw new Error(`“${missing.label}”还没写建议，或结论没有归组`);
  const rules = Object.values(data.ruleSets), max = Math.max(touched.popular.human, ...claims.filter(claim => claim.share).flatMap(claim => [claim.share.human, claim.share.ai]));
  const title = `去 AI 味的 ${claims.length} 条说法，哪些站得住？`, holds = count('成立') + count('少见');
  const description = `${rules.length} 个去 AI 味规则库常说的 ${claims.length} 条，拿 ${samples.human} 篇真人回答和 ${samples.ai} 篇 AI 回答逐条查证：${holds} 条成立，“其实”“此外”等不该当 AI 味删。`;
  const groups = GROUPS.map(group => ({ ...group, claims: group.verdicts.flatMap(verdict => claims.filter(claim => claim.verdict === verdict)) }));
  const item = claim => `
        <li id="${claim.id}"><div><h3>${escape(claim.label)}<span class="tag">${claim.verdict}</span></h3><p>${ADVICE[claim.id](claim)}</p><p class="fine">${said(claim.stance)}</p></div>${claim.share ? pair(claim.share, max) : ''}</li>`;

  return shell({
    home, title, description, fullTitle: title, url: `${SITE}/ai-taste/claims`, published: PUBLISHED,
    note: '改文案请改 scripts/ai-taste/claims-page.mjs', credit: '引用数据请注明“WriteTaste 说法查证”。', main: `    <header class="report-head">
      <p class="kicker">去 AI 味说法查证<span class="divider">/</span>${data.checked.slice(0, 7).replace('-', ' 年 ')} 月</p>
      <h1 class="phrases">${title.split('，').map((phrase, i, all) => `<span>${phrase}${i < all.length - 1 ? '，' : ''}</span>`).join('')}</h1>
      <p class="hero-deck">${rules.length} 个规则库说法不一，我们拿真人和 AI 的回答逐条数了一遍。</p>
      <p class="hero-summary">成立的有 ${holds} 条，其中 ${count('少见')} 条很少见。“其实”“此外”和一句里好几个“的”站不住，真人用得更多。剩下的分不出、说不准，或者没法测。<strong>见词就删，真人稿被误伤的比例，比 AI 稿被改到的还高。</strong></p>
      <ul class="jump">${groups.map(group => `<li><a href="#${group.id}">${group.title}<b>${group.claims.length}</b></a></li>`).join('')}</ul>
    </header>

    <section aria-labelledby="harm">
      <h2 id="harm">见词就删，误伤有多大</h2>
      <p>把破折号、“其实”、“此外”、“首先”、“被”和“赋能”这类词都当成 AI 味，见到就改，会动到 ${percent(touched.popular.human)} 的真人稿，却只碰到 ${percent(touched.popular.ai)} 的 AI 稿。</p>
      <p>换个办法：只盯“不是……而是……”“不仅……更……”“核心”“维度”四样，出现两种，或同一种出现两次，才动手。真人稿只碰到 ${percent(touched.habits.human)}，AI 稿碰到 ${percent(touched.habits.ai)}。</p>
      ${legend.replace('多少稿子里出现过', '多少稿子会被动到')}
      <ul class="bars">
        <li><span class="term">见词就删</span>${pair(touched.popular, max)}</li>
        <li><span class="term">反复出现才改</span>${pair(touched.habits, max)}</li>
      </ul>
      <p class="fine">第一种办法里的六样，是查完以后挑出来做对照的，没有哪一家的规则正好是这样。</p>
    </section>
${groups.map(group => `
    <section aria-labelledby="${group.id}">
      <h2 id="${group.id}">${group.title}</h2>
      <p>${group.text}</p>${group.claims.some(claim => claim.share) ? '\n      ' + legend : ''}
      <ul class="claims">${group.claims.map(item).join('')}
      </ul>
    </section>
`).join('')}
    <section aria-labelledby="method">
      <h2 id="method">怎么查的，不能说明什么</h2>
      <ul class="notes">
        <li><strong>名单不是挑的。</strong>${rules.length} 个中文规则库里，至少 4 家明确表态的说法全部收进来。各家的立场由我们读完规则后登记，日期是 ${data.checked}。</li>
        <li><strong>每条查三遍。</strong>先数全文，再去掉标题和列表只数正文，最后只比长短相近的回答。后两遍都成立，才算成立。</li>
        <li><strong>要赢过两份真人数据。</strong>一份是 ChatGPT 发布前的知乎回答，一份是短问答。两边的 95% 误差范围不重叠，才说多或少。</li>
        <li><strong>AI 回答来自 ${samples.models} 个模型，${samples.dates.join(' 到 ')}。</strong>之后的新模型没有测，结论可能会变。</li>
        <li><strong>两边回答的不是同一批题。</strong>知乎随意，AI 是在答题，一部分差别来自场合。</li>
        <li><strong>不能用来判断某一篇是不是 AI 写的。</strong>这些是一大批稿子的平均。图上的比例来自 300 到 1500 字的回答：真人 ${samples.human} 篇，AI ${samples.ai} 篇。</li>
        <li>和<a href="./2026-12.html">月报</a>里的次数不一样，因为月报数全文，这里只数正文。</li>
      </ul>
      ${table(claims)}
      <h3>查了哪 ${rules.length} 家</h3>
      <p>WriteTaste 自己也做改稿 Skill，和他们是同行，所以数据和代码都公开。登记错了请<a href="https://github.com/h-yu-u/write-taste/issues">提 Issue</a>，我们改。</p>
      <ul class="rules">${rules.map(repo => `<li><a href="https://github.com/${repo}">${repo}</a></li>`).join('')}</ul>
      <p>其中 lieflat-less-ai-tone 做过同题对照研究，更早指出“赋能”和“首先、其次”区分不了现在的 AI。句子长短这条和它的结论相反：它的同题复测没测出差别，我们测出 AI 更齐。题材和模型都不同，两种结果都先记着。</p>
      <p>本页只公布统计数字。<a href="./claims.json">下载数据</a>，里面有每一家的立场；或查看<a href="https://github.com/h-yu-u/write-taste/tree/main/scripts/ai-taste">统计代码</a>和<a href="./2026-12.html#method">语料来源</a>。</p>
      <p><a class="text-link" href="../#top">用 WriteTaste 改自己的稿子 →</a></p>
    </section>`,
  });
}
