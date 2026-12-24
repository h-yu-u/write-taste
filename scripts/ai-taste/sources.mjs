// 月报用到的公开数据：去哪取、怎么把一行原始数据变成一篇待统计的回答。这里只有纯函数，联网在 build-ai-taste.mjs。
// 一篇回答 = { set, id, model, family, date, question, text }。原文只留在本机缓存，不进仓库，也不上网页。
export const SOURCES = [
  { id: 'arena-2025', dataset: 'lmarena-ai/arena-human-preference-140k', config: 'default', where: '"language"=\'zh\' AND "is_code"=false', total: 6000, page: 100, toDocs: arenaDocs },
  { id: 'agent-2026', dataset: 'lmarena-ai/agent-arena-10k', config: 'sessions', where: '"first_user_message" LIKE \'%的%\'', total: 336, page: 8, toDocs: agentDocs },
  // 一百万条里等距取 60 段。
  { id: 'zhihu', dataset: 'wangrui6/Zhihu-KOL', config: 'default', total: 1_006_000, page: 100, step: 16_770, toDocs: zhihuDocs },
  { id: 'hc3', files: ['baike', 'psychology', 'open_qa'].map(name => `https://huggingface.co/datasets/Hello-SimpleAI/HC3-Chinese/resolve/main/${name}.jsonl`), toDocs: hc3Docs },
];

// ChatGPT 于 2022-11-30 发布。只有在那之前写的，才能放心当成真人写的。
export const HUMAN_BEFORE = '2022-12-01';
export const MIN_HAN = 100;

const FAMILIES = [['claude', 'Claude'], ['chatgpt', 'GPT'], ['gpt', 'GPT'], ['o3', 'GPT'], ['o4', 'GPT'], ['gemini', 'Gemini'], ['deepseek', 'DeepSeek'],
  ['qwen', 'Qwen'], ['qwq', 'Qwen'], ['grok', 'Grok'], ['mistral', 'Mistral'], ['magistral', 'Mistral'], ['llama', 'Llama'], ['gemma', 'Gemma'],
  ['kimi', 'Kimi'], ['glm', 'GLM'], ['minimax', 'MiniMax'], ['mimo', 'MiMo'], ['hunyuan', 'Hunyuan']];
export const familyOf = model => FAMILIES.find(([prefix]) => model.toLowerCase().startsWith(prefix))?.[1] ?? '其他';

export const hanCount = text => (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
const clean = text => text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```[\s\S]*?```/g, '');
// 太短的没法统计；汉字占比太低的多半是英文、代码或公式。
const usable = (text, minShare) => hanCount(text) >= Math.max(MIN_HAN, minShare * text.replace(/\s/g, '').length);
const partsText = content => typeof content === 'string' ? content : (content ?? []).filter(part => part.type === 'text').map(part => part.text ?? '').join('\n');

// 两个模型回答同一个问题。任何一边不能用就整组丢掉，保证对照始终是同题。
export function arenaDocs(row) {
  const question = partsText(row.conversation_a[0].content);
  if (hanCount(question) < 4 || row.category_tag?.['math_v0.1']?.math) return [];
  const docs = ['a', 'b'].map(side => ({ set: '2025', id: row.id, model: row['model_' + side], family: familyOf(row['model_' + side]),
    date: row.timestamp.slice(0, 10), question, text: clean(partsText(row['conversation_' + side][1].content)) }));
  return docs.every(doc => usable(doc.text, 0.5)) ? docs : [];
}

// Agent 会话只取每轮最后一条回复，中间过程和工具输出不算。
export function agentDocs(row) {
  const replies = [];
  let last = '';
  for (const message of row.messages) {
    if (message.role === 'user') { if (last) replies.push(last); last = ''; }
    else if (message.role === 'assistant' && message.content?.trim()) last = message.content;
  }
  if (last) replies.push(last);
  const text = clean(replies.join('\n'));
  return usable(text, 0.4) ? [{ set: '2026', id: row.session_id, model: row.model, family: familyOf(row.model), date: row.date, question: '', text }] : [];
}

export function zhihuDocs(row) {
  const date = JSON.parse(row.METADATA).answer_creation_time;
  if (!(date < HUMAN_BEFORE) || !usable(row.RESPONSE, 0)) return [];
  return [{ set: 'human', id: row.INSTRUCTION, model: '真人', family: '真人', date: date.slice(0, 7), question: row.INSTRUCTION, text: row.RESPONSE }];
}

// 真人和 ChatGPT 回答同一个问题，各取第一份。
export function hc3Docs(row) {
  const pair = [['human-same', '真人', row.human_answers?.[0]], ['2023', 'chatgpt-2023', row.chatgpt_answers?.[0]]];
  if (!pair.every(([, , text]) => text && usable(text, 0))) return [];
  return pair.map(([set, model, text]) => ({ set, id: row.question, model, family: set === '2023' ? 'GPT' : '真人', date: '', question: row.question, text }));
}

// 同一个问题被反复提交时只留第一次，免得一道题占很大比重。
export function dropRepeats(docs) {
  const first = new Map();
  return docs.filter(doc => {
    if (doc.set !== '2025') return true;
    const question = doc.question.trim();
    if (!first.has(question)) first.set(question, doc.id);
    return first.get(question) === doc.id;
  });
}
