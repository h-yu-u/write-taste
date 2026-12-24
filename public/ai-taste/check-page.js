// 粘贴检查的界面。稿子只留在输入框里：不联网，不写本地存储；内容一律按纯文字放进页面。
import { MIN_HAN, checkText, excerpt } from './check.mjs';

const SHOWN = 3;
const SAMPLE = `很多人以为，坚持早起靠的是意志力。其实真正起作用的不是意志力，而是前一天晚上的安排。如果你十二点还在刷手机，第二天闹钟响三遍也没有用。

早起的核心在于建立稳定的节奏。它不仅能让你多出一段安静的时间，更能让你重新掌控自己的生活。从精力、情绪、效率三个维度来看，规律作息带来的改变都是实实在在的。

具体怎么做呢？可以先把睡觉时间提前半小时，把手机放到客厅充电，再给早上安排一件你真想做的事。我自己试过冲一杯咖啡，坐在阳台上看二十分钟书。头三天很难受，第四天开始就没那么困了，中午也不用再趴在桌上补觉。

此外，不要一上来就要求自己五点起床。目标定得太高，坚持不了几天就会放弃。早起不是为了比别人更努力，而是为了让每一天都有一个从容的开始。找到适合自己的节奏，才是这件事的核心。`;

const [draft, run, sample, result, verdict, counted, finds, keep, next] = ['draft', 'run', 'sample', 'result', 'verdict', 'counted', 'finds', 'keep', 'next'].map(id => document.getElementById(id));

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

// 点一处，就在输入框里选中它。浏览器不一定会滚到选中的地方，所以用一个同样宽的隐藏框量出它的高度。
function jump(hit) {
  const ruler = element('div', 'ruler', draft.value.slice(0, hit.end));
  ruler.style.width = draft.clientWidth + 'px';
  draft.after(ruler);
  const bottom = ruler.offsetHeight;
  ruler.remove();
  draft.setSelectionRange(hit.start, hit.end);
  draft.focus({ preventScroll: true });
  draft.scrollTop = bottom - draft.clientHeight / 2;
  draft.scrollIntoView({ block: 'center' });
}

function place(text, hit) {
  const [before, match, after] = excerpt(text, hit);
  const button = element('button', '', before, element('mark', '', match), after);
  button.type = 'button';
  button.addEventListener('click', () => jump(hit));
  return element('li', '', button);
}

function finding(text, { label, advice, hits }) {
  const places = hits.map(hit => place(text, hit));
  const item = element('li', '', element('h3', '', label, element('small', '', `${hits.length} 处`)), element('p', '', advice), element('ul', '', ...places.slice(0, SHOWN)));
  if (places.length > SHOWN) item.append(element('details', '', element('summary', '', `还有 ${places.length - SHOWN} 处`), element('ul', '', ...places.slice(SHOWN))));
  return item;
}

function show() {
  const text = draft.value, { han, fix, few, keep: kept } = checkText(text), short = han < MIN_HAN;
  const say = message => { if (verdict.textContent !== message) verdict.textContent = message; };
  result.hidden = false;
  if (!text.trim()) say('先贴一篇稿子');
  else if (!han) say('没有找到能数的正文');
  else say(fix.length ? '先看这几处' : '没有反复出现的写法');
  counted.textContent = [
    han ? `数了 ${han} 字正文。` : '标题、列表和不到 15 字的短行不算正文。',
    han && short ? `不到 ${MIN_HAN} 字，太短，结果只作参考。` : '',
    han && !fix.length ? '不用为了去 AI 味改它，内容和事实还要你自己看。' : '',
    few.length ? `${few.map(rule => `“${rule.label}”${rule.count} 处`).join('，')}，不算多，不用管。` : '',
  ].join('');
  counted.hidden = !text.trim();
  finds.replaceChildren(...fix.map(rule => finding(text, rule)));
  keep.replaceChildren(...(kept.length ? [element('strong', '', '这些别当 AI 味删：'), `${kept.map(rule => `${rule.label} ${rule.count} 处`).join('；')}。真人也常这么写。`] : []));
  keep.hidden = !kept.length;
  next.hidden = !fix.length;
}

let timer;
run.addEventListener('click', () => { show(); if (!draft.value.trim()) draft.focus(); else result.scrollIntoView({ block: 'nearest' }); });
sample.addEventListener('click', () => { draft.value = SAMPLE; show(); });
// 查过一次以后，边改边更新，否则点结果会选错位置。
draft.addEventListener('input', () => { clearTimeout(timer); if (!result.hidden) timer = setTimeout(show, 250); });
