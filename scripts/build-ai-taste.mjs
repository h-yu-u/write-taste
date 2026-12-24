// 生成《中文 AI 味月报》和说法查证页。用法：
//   node scripts/build-ai-taste.mjs collect            下载公开数据到 .ai-taste/（已下载的跳过）
//   node scripts/build-ai-taste.mjs report 2026-12     统计并写出 public/ai-taste/2026-12.json 和 .html
//   node scripts/build-ai-taste.mjs page 2026-12       只按已有的 json 重新生成网页
//   node scripts/build-ai-taste.mjs claims             逐条查证，写出 public/ai-taste/claims.json 和 .html，并更新粘贴检查页
//   node scripts/build-ai-taste.mjs page claims        只重新生成查证页
//   node scripts/build-ai-taste.mjs page check         只重新生成粘贴检查页
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES, dropRepeats } from './ai-taste/sources.mjs';
import { measure } from './ai-taste/issue.mjs';
import { renderPage } from './ai-taste/page.mjs';
import { checkClaims } from './ai-taste/verdict.mjs';
import { renderClaims } from './ai-taste/claims-page.mjs';
import { renderCheck } from './ai-taste/check-page.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = join(root, '.ai-taste');
const [command, issue] = process.argv.slice(2);
const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000));
const offsets = source => Array.from({ length: Math.ceil(source.total / (source.step ?? source.page)) }, (_, i) => i * (source.step ?? source.page));

// 限流或超时就停一会儿再试，三次不行就跳过这一段并报出来；不换身份、不绕过限制。
async function fetchText(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(150_000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.text();
    } catch (error) {
      if (attempt === 3) throw error;
      await wait(5 * attempt);
    }
  }
}

function save(path, docs) {
  writeFileSync(path + '.tmp', JSON.stringify(docs));
  renameSync(path + '.tmp', path);
}

// 一个数据源要下载的全部分段。
function segments(source) {
  const folder = join(cache, source.id);
  return source.files
    ? source.files.map((url, i) => ({ path: join(folder, i + '.json'), url }))
    : offsets(source).map(offset => {
      const query = new URLSearchParams({ dataset: source.dataset, config: source.config, split: 'train', offset, length: source.page, ...(source.where && { where: source.where }) });
      return { path: join(folder, offset + '.json'), url: `https://datasets-server.huggingface.co/${source.where ? 'filter' : 'rows'}?${query}` };
    });
}

async function collect(source) {
  mkdirSync(join(cache, source.id), { recursive: true });
  const jobs = segments(source);
  const queue = jobs.filter(job => !existsSync(job.path));
  let failed = 0;
  await Promise.all([0, 1, 2].map(async () => {
    for (let job; (job = queue.shift());) {
      try {
        const text = await fetchText(job.url);
        const rows = source.files ? text.split('\n').filter(Boolean).map(line => JSON.parse(line)) : JSON.parse(text).rows.filter(row => !row.truncated_cells?.length).map(row => row.row);
        save(job.path, rows.flatMap(source.toDocs));
      } catch (error) {
        failed++;
        console.error(`${source.id} 跳过一段：${error.message}`);
      }
    }
  }));
  console.log(`${source.id}：${jobs.length - failed}/${jobs.length} 段`);
  if (failed) process.exitCode = 1;
}

function loadDocs() {
  const docs = SOURCES.flatMap(source => {
    const folder = join(cache, source.id);
    if (!existsSync(folder)) throw new Error(`缺少 ${source.id}，先运行 collect`);
    const missing = segments(source).filter(job => !existsSync(job.path)).length;
    if (missing) console.error(`注意：${source.id} 还缺 ${missing} 段，统计结果会偏。再运行一次 collect 补齐后再发布`);
    return readdirSync(folder).filter(name => name.endsWith('.json')).sort((a, b) => parseInt(a) - parseInt(b)).flatMap(name => JSON.parse(readFileSync(join(folder, name), 'utf8')));
  });
  return dropRepeats(docs);
}

// 要重新统计就先写 json，再由 json 生成网页。网页和数据不同名时，用 data 指明数据。
function publish(name, count, render, data = name) {
  const file = path => join(root, 'public/ai-taste', path), json = file(`${data}.json`);
  if (count) writeFileSync(json, JSON.stringify(count(), null, 1) + '\n');
  writeFileSync(file(`${name}.html`), render(JSON.parse(readFileSync(json, 'utf8')), readFileSync(join(root, 'public/index.html'), 'utf8')));
  console.log(`已生成 public/ai-taste/${name}.html`);
}

const usage = () => { console.error('用法：node scripts/build-ai-taste.mjs collect | report YYYY-MM | claims | page YYYY-MM | page claims | page check'); process.exit(1); };
if (command === 'collect') for (const source of SOURCES) await collect(source);
else if (command === 'claims' && !issue) { publish('claims', () => checkClaims(loadDocs()), renderClaims); publish('check', null, renderCheck, 'claims'); }
else if (command === 'page' && issue === 'claims') publish('claims', null, renderClaims);
else if (command === 'page' && issue === 'check') publish('check', null, renderCheck, 'claims');
else if ((command === 'report' || command === 'page') && /^\d{4}-\d{2}$/.test(issue ?? '')) publish(issue, command === 'report' && (() => measure(loadDocs(), issue)), renderPage);
else usage();
