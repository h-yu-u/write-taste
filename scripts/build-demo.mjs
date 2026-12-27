// 用应用的真实界面和 app/demo/ 里的虚构数据，生成官网的示例窗口 public/demo/。
// 用法：node scripts/build-demo.mjs [--check]。--check 只比较，不写文件。重新生成后运行 python3 scripts/build-fonts.py。
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const { build } = await import(pathToFileURL(createRequire(join(root, 'app/package.json')).resolve('vite/package.json').replace('package.json', 'dist/node/index.js')));
const check = process.argv.includes('--check'), published = join(root, 'public/demo');
const temp = mkdtempSync(join(tmpdir(), 'wt-demo-build-')), outDir = check ? temp : published;
const files = folder => new Map(readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name)).map(path => [relative(folder, path), readFileSync(path)]));
try {
  await build({ configFile: join(root, 'app/demo/vite.config.mjs'), logLevel: 'warn', build: { outDir } });
  if (check) {
    const fresh = files(temp), old = files(published);
    const changed = [...new Set([...fresh.keys(), ...old.keys()])].filter(name => !fresh.has(name) || !old.has(name) || !fresh.get(name).equals(old.get(name)));
    if (changed.length) throw new Error(`示例窗口和 app/ 不一致：\n${changed.join('\n')}\n运行 node scripts/build-demo.mjs`);
  }
  console.log(check ? '示例窗口与 app/ 一致' : '已生成 public/demo/');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
