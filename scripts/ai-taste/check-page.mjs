// 粘贴检查的网页。门槛取自网页在用的规则，误伤率取自查证结果，都不手写。
import { HABITS, HABIT_LINE, MIN_HAN, PILES } from '../../public/ai-taste/check.mjs';
import { percent } from './claims-page.mjs';
import { SITE, shell } from './layout.mjs';

export function renderCheck({ check }, home) {
  const title = '稿子哪里有 AI 味？', rates = check.lengths.map(length => length.human);
  const description = '粘贴稿子，标出反复出现、值得改的写法，也告诉你哪些词别删。不打分，不判断是不是 AI 写的，稿子不上传。';
  const [least, most] = [Math.min(...rates), Math.max(...rates)].map(percent);

  return shell({
    home, title, description, fullTitle: '稿子哪里有 AI 味？粘贴检查', url: `${SITE}/ai-taste/check`, published: '2026-12-25',
    note: '改文案请改 scripts/ai-taste/check-page.mjs', credit: '稿子只在你的浏览器里处理。', main: `    <header class="report-head">
      <p class="kicker">粘贴检查</p>
      <h1>${title}</h1>
      <p class="hero-summary">标出先改哪里、哪些别删。<strong>稿子不上传，也不判断是不是 AI 写的。</strong></p>
    </header>

    <div class="checker">
      <label class="sr" for="draft">你的稿子</label>
      <textarea id="draft" rows="9" placeholder="粘贴一整篇，${MIN_HAN} 字以上才数得准" autocomplete="off" spellcheck="false"></textarea>
      <p class="actions"><button type="button" class="button" id="run">检查</button><button type="button" class="text-link" id="sample">用示例试试</button></p>
      <noscript><p class="fine">检查在浏览器里运行，需要开启 JavaScript。</p></noscript>
      <div id="result" hidden>
        <div role="status"><h2 id="verdict"></h2></div>
        <p class="fine" id="counted"></p>
        <ol class="finds" id="finds"></ol>
        <p id="keep"></p>
        <p id="next"><a class="text-link" href="../#install-label">让 Agent 按这些改 →</a></p>
      </div>
    </div>

    <section class="group" aria-labelledby="limits">
      <h2 id="limits">准不准</h2>
      <p>拿查证用的稿子试过：${check.samples.human} 篇真人稿，约 ${percent(check.human)} 也会被标出来；${check.samples.ai} 篇 2025 年的 AI 稿，标出约 ${percent(check.ai)}。所以被标出来不等于是 AI 写的，没标出来也不等于写得好。</p>
      <details class="numbers"><summary>查哪几样，怎么算多</summary>
      <ul class="notes">
        <li><strong>${HABITS.map(rule => `“${rule.label}”`).join('')}</strong>合起来数，至少 ${HABIT_LINE.atLeast} 次，而且平均每 ${HABIT_LINE.every} 字有 1 次，才标出来。</li>
        ${PILES.map(rule => `<li><strong>${rule.label}</strong>至少 ${rule.atLeast} 处，而且平均每 ${rule.every} 字有 1 处。</li>`).join('\n        ')}
        <li>只数正文。标题、列表、引用和不到 15 字的短行不算。</li>
        <li>门槛跟着长度走。从 ${MIN_HAN} 字到 3000 字以上，各种长度的真人稿被标出 ${least} 到 ${most}。门槛就是对着这批稿子定的，换一批会有出入。</li>
        <li>内容空不空、事实对不对，它看不出来，要你自己看。</li>
      </ul></details>
      <p><a class="text-link" href="./claims.html">这些写法怎么查证的 →</a></p>
    </section>
    <script type="module" src="./check-page.js"></script>`,
  });
}
