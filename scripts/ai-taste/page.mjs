// 把一期月报的 json 变成网页。文中的数字全部取自 json，不手写，改了数据就不会对不上。
import { SITE, bar, escape, shell } from './layout.mjs';

const COPY = {
  '2026-12': { number: 1, month: '2026 年 12 月', published: '2026-12-23' },
};

const quote = label => escape(label).replace(/\|/g, '、');
// 固定一位小数，整数也写成 7.0，竖着看才对得齐。
const fixed = value => value.toFixed(1);
const times = value => value >= 10 ? Math.round(value) : value.toFixed(1);

// 两行横条：真人一行，AI 一行。每条都直接标数字，不靠颜色分辨。
function bars(rows, human, ai, names) {
  const max = Math.max(...rows.flatMap(row => [row[human].per10k, row[ai].per10k]));
  return `<div class="legend" aria-hidden="true"><span class="human">${names[0]}</span><span class="ai">${names[1]}</span><em>每万字出现次数</em></div>
      <ul class="bars">${rows.map(row => `
        <li><span class="term">${quote(row.label)}</span><span class="pair">${bar('human', names[0], row[human].per10k / max, fixed(row[human].per10k))}${bar('ai', names[1], row[ai].per10k / max, fixed(row[ai].per10k))}</span></li>`).join('')}
      </ul>`;
}

const SETS = [['human', '知乎真人'], ['human-same', '同题真人'], ['2023', '2023 年 ChatGPT'], ['2025', '2025 年 AI'], ['2026', '2026 年 Agent']];
const fullTable = rows => `<details class="numbers"><summary>看全部数字和误差范围</summary><div class="scroll"><table>
        <thead><tr><th scope="col">每万字</th>${SETS.map(([, name]) => `<th scope="col">${name}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(row => `<tr><th scope="row">${quote(row.label)}</th>${SETS.map(([set]) => `<td>${fixed(row[set].per10k)}<small>${fixed(row[set].low)}–${fixed(row[set].high)}</small></td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></details>`;

export function renderPage(data, home) {
  const copy = COPY[data.issue];
  if (!copy) throw new Error(`先在 page.mjs 的 COPY 里登记 ${data.issue}`);
  const find = (group, label) => data[group].find(row => row.label === label) ?? (() => { throw new Error(`${data.issue} 的数据里没有“${label}”`); })();
  const { samples } = data, wan = value => (value / 1e4).toFixed(1).replace(/\.0$/, '');
  const total = Object.values(samples).reduce((sum, set) => sum + set.answers, 0);
  const [actually, core, dimension, dash, first, besides, buzz, notBut] = [find('less', '其实'), find('more', '核心'), find('more', '维度'), ...['破折号', '首先', '此外', '赋能、无缝、闭环', '不是……而是……'].map(label => find('blamed', label))];
  const url = `${SITE}/ai-taste/${data.issue}`, title = 'AI 几乎不说“其实”';
  const description = `同样 ${samples['2023'].answers} 个问题，真人写了 ${actually['human-same'].hits} 次“其实”，2023 年的 ChatGPT 写了 ${actually['2023'].hits} 次。中文 AI 味月报第 ${copy.number} 期，数了 ${wan(total)} 万篇回答。`;
  const falling = data.shift.filter(row => row['2023'].per10k > row['2025'].per10k), rising = data.shift.filter(row => row['2023'].per10k <= row['2025'].per10k);
  const change = rows => rows.map(row => `<li><span>${quote(row.label)}</span><b>${fixed(row['2023'].per10k)}</b><i aria-hidden="true">→</i><b>${fixed(row['2025'].per10k)}</b><small>真人 ${fixed(row.human.per10k)}</small></li>`).join('');
  const spoken = data.families.filter(family => family.tics.length), silent = data.families.filter(family => !family.tics.length).map(family => family.family);

  return shell({
    home, url, title, description, published: copy.published, note: '改文案请改 scripts/ai-taste/page.mjs',
    fullTitle: `${title}：中文 AI 味月报第 ${copy.number} 期`, credit: '引用数据请注明“WriteTaste 中文 AI 味月报”。', main: `    <header class="report-head">
      <p class="kicker">中文 AI 味月报<span class="divider">/</span>第 ${copy.number} 期 · ${copy.month}</p>
      <h1>${title}</h1>
      <p class="hero-deck">同样 ${samples['2023'].answers} 个问题，真人写了 ${actually['human-same'].hits} 次，2023 年的 ChatGPT 写了 ${actually['2023'].hits} 次。</p>
      <p class="hero-summary">到 2025 年，每万字也只有 ${fixed(actually['2025'].per10k)} 次，知乎真人是 ${fixed(actually.human.per10k)} 次。我们数了 ${wan(total)} 万篇中文回答，AI 部分以 2025 年的 ${samples['2025'].models} 个模型为主。结果是：<strong>AI 味不只是多了“核心”“维度”，还少了真人说话时顺口带出来的那些小词。</strong></p>
    </header>

    <section aria-labelledby="less">
      <h2 id="less">AI 少说了什么</h2>
      <p>下面这些词，真人常用，AI 很少用。换到同题对照里看，结果也一样。</p>
      ${bars(data.less, 'human', '2025', ['知乎真人', '2025 年的 AI'])}
      <p>它们多半不带信息，却带着人：“其实”是要纠正你，“毕竟”是在讲情面，“怎么”是真的在问。删干净了，句子还通顺，说话的人不见了。</p>
      ${fullTable(data.less)}
    </section>

    <section aria-labelledby="more">
      <h2 id="more">AI 多说了什么</h2>
      <p>“核心”在 AI 笔下的频率是知乎真人的 ${times(core['2025'].per10k / core.human.per10k)} 倍，“维度”是 ${times(dimension['2025'].per10k / dimension.human.per10k)} 倍。单独出现都正常，一段里挤三四个，就像在念汇报。</p>
      ${bars(data.more.slice(0, 12), 'human', '2025', ['知乎真人', '2025 年的 AI'])}
      ${fullTable(data.more)}
    </section>

    <section aria-labelledby="shift">
      <h2 id="shift">AI 味会过期</h2>
      <p>2023 年的 ChatGPT 像客服，2025 年的 AI 像咨询顾问。照着旧词表改稿，会改错地方。</p>
      <div class="shift">
        <div><h3>已经过时</h3><p class="fine">每万字，2023 年 → 2025 年</p><ul>${change(falling)}</ul></div>
        <div><h3>后来冒出来的</h3><p class="fine">每万字，2023 年 → 2025 年</p><ul>${change(rising)}</ul></div>
      </div>
      <p class="fine">两年的题目不同，小幅变化不必当真，这里只列差距明显的。</p>
    </section>

    <section aria-labelledby="blamed">
      <h2 id="blamed">这几样，常被当成 AI 味</h2>
      <dl class="verdicts">
        <div><dt>破折号<span>分不出来</span></dt><dd>2025 年的 AI 每万字用 ${fixed(dash['2025'].per10k)} 次。真人自己就差得很远：知乎 ${fixed(dash.human.per10k)} 次，短问答 ${fixed(dash['human-same'].per10k)} 次。</dd></div>
        <div><dt>“首先”<span>冤枉了</span></dt><dd>AI 不比真人用得多：知乎 ${fixed(first.human.per10k)} 次，AI ${fixed(first['2025'].per10k)} 次。</dd></div>
        <div><dt>“此外”<span>过时了</span></dt><dd>2023 年是 ${fixed(besides['2023'].per10k)} 次，确实刺眼；2025 年降到 ${fixed(besides['2025'].per10k)} 次，和真人的 ${fixed(besides.human.per10k)} 次差不多。</dd></div>
        <div><dt>“赋能”“无缝”“闭环”<span>有，但少见</span></dt><dd>三个词加起来，AI 每万字也只有 ${fixed(buzz['2025'].per10k)} 次。只删它们，去不掉多少 AI 味。</dd></div>
        <div><dt>“不是……而是……”<span>不冤</span></dt><dd>AI 是真人的 ${times(notBut['2025'].per10k / notBut.human.per10k)} 倍（${fixed(notBut['2025'].per10k)} 对 ${fixed(notBut.human.per10k)}）。真人也用，别一见就删。</dd></div>
      </dl>
      <p><a class="text-link" href="./claims.html">常见说法逐条查证 →</a></p>
    </section>

    <section aria-labelledby="families">
      <h2 id="families">各家有各家的口头禅</h2>
      <p>让两个模型回答同一个问题，看谁总爱用哪个词。倍数是和对手相比，数据来自 2025 年 4 月到 7 月。</p>
      <dl class="families">${spoken.map(family => `
        <div><dt>${family.family}<small>${family.questions} 题</small></dt><dd>${family.tics.slice(0, 5).map(tic => `<span>${escape(tic.phrase)}<small>${times(tic.times)} 倍</small></span>`).join('')}</dd></div>`).join('')}
      </dl>
      <p class="fine">用一半题目挑词，另一半验证，两边都成立才列出来。${silent.join('、')} 没有通过验证的口头禅。</p>
    </section>

    <section aria-labelledby="use">
      <h2 id="use">改稿时怎么用</h2>
      <p>别往句子里硬塞“其实”。这些词是结果，不是办法：你有话要纠正，“其实”自己会出来。改稿时问三个问题：</p>
      <ol class="asks">
        <li><strong>这里有没有大家想错的地方？</strong>有，就直接说出来。</li>
        <li><strong>因为这件事，你后来做了什么？</strong>写出来，“所以”就有了着落。</li>
        <li><strong>这个“核心”“机制”指的是哪件事？</strong>说得出，就换成那件事；说不出，就删。</li>
      </ol>
      <div class="compare">
        <article class="before"><h3>改稿前</h3><p>远程办公的核心挑战在于沟通机制，团队需要持续优化协作流程，确保信息同步。</p></article>
        <article class="after"><h3>改稿后</h3><p>都说远程办公难在沟通。其实我们组卡在另一件事：没人知道该问谁。所以先列了张表，写清每件事归谁管。</p></article>
      </div>
      <p class="fine">示例为虚构。改稿后的事实只能由作者自己补，AI 不能替你编。</p>
      <p><a class="text-link" href="../#top">用 WriteTaste 改自己的稿子 →</a></p>
    </section>

    <section aria-labelledby="next">
      <h2 id="next">2026 年的新模型呢？</h2>
      <p>我们拿到了 ${samples['2026'].models} 个 2026 年模型的 ${samples['2026'].answers} 段中文会话，但大多是让 Agent 干活后的汇报，题材不同，这期不和前两年比高低。</p>
      <p>有一个苗头值得盯：破折号每万字 ${fixed(dash['2026'].per10k)} 次，是 2025 年的 ${times(dash['2026'].per10k / dash['2025'].per10k)} 倍。是模型变了，还是汇报本来就爱用，要等同题数据才能下结论。</p>
    </section>

    <section aria-labelledby="method">
      <h2 id="method">怎么算的，不能说明什么</h2>
      <ul class="notes">
        <li><strong>不能用来判断某一篇是不是 AI 写的。</strong>这些是上千篇的平均数，真人也会写“核心”，AI 也会写“其实”。</li>
        <li><strong>真人数据分两份。</strong>一份是 ${samples.human.answers} 篇知乎回答，全部写于 ChatGPT 发布之前；一份是 ${samples['human-same'].answers} 篇短问答，和 2023 年的 ChatGPT 回答同一批问题。</li>
        <li><strong>2025 年没有同题的真人回答。</strong>知乎随意，AI 是在答题，一部分差别来自场合。所以“少说了什么”要在同题的 2023 年数据里也成立才列出，“多说了什么”要同时高于两份真人数据。</li>
        <li><strong>误差按篇算。</strong>两边的 95% 误差范围不重叠，才说多或少。题目里已经有的词，不算进那篇回答。</li>
        <li><strong>没比加粗和列表。</strong>真人和 2023 年的数据只留了纯文字，比了不公平。</li>
        <li>少于 100 个汉字的回答、数学题、代码题和重复的问题都去掉了。</li>
      </ul>
      <h3>数据来源</h3>
      <ul class="notes">
        <li><a href="https://huggingface.co/datasets/lmarena-ai/arena-human-preference-140k">Arena Human Preference 140k</a>：2025 年，${samples['2025'].models} 个模型，${samples['2025'].answers} 篇。提问部分为 CC BY 4.0。</li>
        <li><a href="https://huggingface.co/datasets/lmarena-ai/agent-arena-10k">Agent Arena 10k</a>：2026 年 6 月到 12 月。提问部分为 CC BY 4.0。</li>
        <li><a href="https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese">HC3-Chinese</a>：2023 年，真人和 ChatGPT 同题。CC BY-SA 4.0。</li>
        <li><a href="https://huggingface.co/datasets/wangrui6/Zhihu-KOL">Zhihu-KOL</a>：2010 到 2022 年的知乎回答。数据集没有写明许可。</li>
      </ul>
      <p>本页只公布统计数字，不转载任何一篇回答。<a href="./${data.issue}.json">下载本期数据</a>，或查看<a href="https://github.com/h-yu-u/write-taste/tree/main/scripts/ai-taste">统计代码</a>。</p>
    </section>`,
  });
}
