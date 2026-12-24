// 粘贴检查的规则。网页、统计脚本和测试用同一份：只处理传进来的文字，不联网，不保存。
// 数法和 scripts/ai-taste/claims.mjs 查证过的一致，由测试核对。

// 门槛跟着长度走：几条规则都只看次数的话，1500 字以上的真人稿会有一半以上被标。
// 四种写法合起来数：至少 2 次，而且平均每 300 字有 1 次，才标出来。
export const HABIT_LINE = { atLeast: 2, every: 300 };
export const HABITS = [
  { id: 'notbut', label: '不是……而是……', pattern: /(?:不是|并非)[^。！？\n]{1,40}而是/g, advice: '没人以为是前一样，就直接说后一样。真有人误会才留。' },
  { id: 'notonly', label: '不仅……更……', pattern: /不仅[^。！？\n]{1,40}(?:更|还|也)/g, advice: '前后说的是一件事，留一个就行。' },
  { id: 'core', label: '核心', pattern: /核心/g, advice: '说出具体是哪一步、哪条理由。术语不用改。' },
  { id: 'dimension', label: '维度', pattern: /维度/g, advice: '直接列出比的是哪几项。说数据和数学时不用改。' },
];
// 真人也常用，堆得很密才标出来。
export const PILES = [
  { id: 'three', label: '一口气并列三项', atLeast: 5, every: 150, pattern: /[\u4e00-\u9fff]{2,6}、[\u4e00-\u9fff]{2,6}(?:、|和|与|以及)[\u4e00-\u9fff]{2,6}/g, advice: '逐项问：删掉它，读者少知道什么？凑数的删，步骤和清单留。' },
  { id: 'quote', label: '引号', atLeast: 8, every: 75, pattern: /[“「『]|"[^"\n]{1,40}"/g, advice: '普通词不用靠引号强调。原话、对话和专名不用改。' },
];
// 常被当成 AI 味，数据不支持。只提醒别删。
export const KEEP = [
  { id: 'actually', label: '其实', pattern: /其实/g },
  { id: 'spoken', label: '句尾的吧、呢、啊', pattern: /[吧呢啊嘛][。，！？\n~…]/g },
  { id: 'besides', label: '此外、另外', pattern: /此外|另外/g },
  { id: 'first', label: '首先、其次', pattern: /首先|其次/g },
  { id: 'dash', label: '破折号', pattern: /—+/g },
];

// 误伤率是用 300 字以上的稿子测的，更短的数不出反复。
export const MIN_HAN = 300;

export const hanCount = text => (text.match(/[\u4e00-\u9fff]/g) ?? []).length;

// 只数正文：标题、列表、表格、引用和短行不算。AI 爱用列表，算进去就成了比排版。
// “2.5 倍”和“一、二线城市”这样开头的是正文；“2.5 某某”多半是小标题的编号，照样不算。
const AMOUNT = /^\d+\.\d+\s?(?:[倍万亿%％]|小时|分钟|公里|公斤)|^(?:一、二|二、三|三、四|四、五|五、六|六、七|七、八|八、九|九、十)/;
const MARKUP = /^(#|[-*+•·]\s|\d+[.、)）]|[（(]?[一二三四五六七八九十]+[、)）]|\||>|\*\*[^*]+\*\*[：:]?$)/;
export const isBody = line => (AMOUNT.test(line.trim()) || !MARKUP.test(line.trim())) && hanCount(line) >= 15;

// 代码块从单独一行的 ``` 开始，到至少一样长的 ``` 结束。同一行里就收尾的不是代码块，否则后面的正文会全被跳过。
const FENCE = /^(`{3,})([^`]*)$/;

// 去掉加粗的星号再数，同时记住每个字在原文的位置，点结果时才能选中原句。
function bodyLines(text) {
  const lines = [];
  let offset = 0, open = '';
  for (const raw of text.split('\n')) {
    const [, ticks, info] = raw.trim().match(FENCE) ?? [];
    if (open) { if (ticks?.length >= open.length && !info) open = ''; }
    else if (ticks) open = ticks;
    else if (isBody(raw)) {
      const at = [];
      for (let i = 0; i < raw.length; i++) raw.startsWith('**', i) ? i++ : at.push(i);
      lines.push({ text: at.map(i => raw[i]).join('') + '\n', at: at.map(i => i + offset), han: hanCount(raw) });
    }
    offset += raw.length + 1;
  }
  return lines;
}

const find = (lines, { pattern }) => lines.flatMap(line => [...line.text.matchAll(pattern)].map(match => {
  const last = Math.min(match.index + match[0].length, line.at.length) - 1;
  return { start: line.at[match.index], end: line.at[last] + 1 };
}));

export const dense = (count, han, { atLeast, every }) => count >= Math.max(atLeast, han / every);

export function checkText(text) {
  const lines = bodyLines(text), han = lines.reduce((sum, line) => sum + line.han, 0);
  const show = ({ id, label, advice, pattern }) => ({ id, label, advice, hits: find(lines, { pattern }) });
  const count = rule => ({ label: rule.label, count: find(lines, rule).length });
  const habits = HABITS.map(show).filter(({ hits }) => hits.length);
  const many = dense(habits.reduce((sum, { hits }) => sum + hits.length, 0), han, HABIT_LINE);
  const piles = PILES.filter(rule => dense(find(lines, rule).length, han, rule)).map(show);
  return {
    han,
    fix: [...(many ? habits : []), ...piles],
    few: many ? [] : habits.map(({ label, hits }) => ({ label, count: hits.length })),
    keep: KEEP.map(count).filter(rule => rule.count),
  };
}

// 截出命中所在的那句话，太长就只留前后几个字。引号从左引号标到右引号。
const AROUND = 16, STOP = /[。！？!?\n]/;
export function excerpt(text, { start, end }) {
  const close = { '“': '”', '「': '」', '『': '』' }[text.slice(start, end)];
  const closing = close ? text.slice(end, end + 40).search(new RegExp(`[${close}\\n]`)) : -1;
  if (closing >= 0 && text[end + closing] === close) end += closing + 1;
  const left = text.slice(0, start).split(STOP).at(-1), right = text.slice(end).split(STOP)[0], clean = part => part.replace(/\*\*/g, '');
  const before = clean(left).trimStart(), after = clean(right).trimEnd();
  return [
    before.length > AROUND ? '…' + before.slice(-AROUND) : before,
    clean(text.slice(start, end)),
    after.length > AROUND ? after.slice(0, AROUND) + '…' : after,
  ];
}
