import { appendFile, readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectDecisions, createDecision, selectDecisions } from './lib/decisions.mjs';
import { PLATFORMS } from './lib/platforms.mjs';
import { jsonl, readOptional } from './profile.mjs';

const FILE = 'decisions.jsonl';
const USAGE = '用法：node studio/decisions.mjs add <作者私有目录> <取舍.json|->\n' +
  '      node studio/decisions.mjs recent <作者私有目录> [--platform <平台>] [--limit <1–50>]';

async function requireFolder(path) {
  const folder = resolve(path);
  if (!(await stat(folder).catch(() => null))?.isDirectory()) throw new Error('作者档案目录不存在。');
  return folder;
}

export async function addDecision(path, input, now = Date.now()) {
  const folder = await requireFolder(path), record = createDecision(input, now);
  const existing = await readOptional(folder, FILE);
  // A hand-edited file may lack its final newline; never join two records.
  const separator = existing && !existing.endsWith('\n') ? '\n' : '';
  await appendFile(join(folder, FILE), separator+JSON.stringify(record)+'\n', { mode: 0o600 });
  return record;
}

export async function recentDecisions(path, { platform = null, limit = 8, now = Date.now() } = {}) {
  const folder = await requireFolder(path);
  const { decisions, warnings } = collectDecisions(jsonl(await readOptional(folder, FILE), FILE), now);
  return { decisions: selectDecisions(decisions, { platform, limit }), total: decisions.length, warnings };
}

function parseRecentOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const [key, value] = [args[i], args[i+1]];
    if (key === '--platform' && Object.hasOwn(PLATFORMS, value ?? '')) options.platform = value;
    else if (key === '--limit' && /^\d+$/.test(value ?? '') && Number(value) >= 1 && Number(value) <= 50) options.limit = Number(value);
    else throw new Error(USAGE);
  }
  return options;
}

export async function main([mode, path, ...rest]) {
  if (mode === 'add' && path && rest.length === 1) {
    const raw = rest[0] === '-' ? readFileSync(0, 'utf8') : await readFile(rest[0], 'utf8');
    let input;
    try { input = JSON.parse(raw); } catch { throw new Error('取舍记录 JSON 格式错误'); }
    return addDecision(path, input);
  }
  if (mode === 'recent' && path) return recentDecisions(path, parseRecentOptions(rest));
  throw new Error(USAGE);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
