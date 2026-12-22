// 把 skills/ 打包到官网目录，供 npx skills add https://writetaste.com 安装。
// 用法：node scripts/build-skill-packages.mjs [--check]。--check 只比较，不写文件。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLISH_PATH, skillPackages } from './skill-packages/index.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'skills');
const target = join(root, 'public', PUBLISH_PATH);
const check = process.argv.includes('--check');

// 跳过 .DS_Store 之类的隐藏文件；固定顺序，保证每次打包结果相同。
const filesIn = folder => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(folder, join(entry.parentPath ?? entry.path, entry.name)).split(sep).join('/'))
  .filter(path => !path.split('/').some(part => part.startsWith('.')))
  .sort();

const skills = readdirSync(source, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
  .map(entry => entry.name)
  .sort()
  .map(folder => ({ folder, files: filesIn(join(source, folder)).map(path => [path, readFileSync(join(source, folder, path))]) }));

const outputs = skillPackages(skills);
const published = existsSync(target) ? readdirSync(target) : [];
const changed = [...outputs].filter(([name, content]) => !published.includes(name) || !readFileSync(join(target, name)).equals(content));
const stale = published.filter(name => !outputs.has(name));

if (check) {
  for (const name of [...changed.map(([name]) => name), ...stale]) console.error(`需要同步 public/${PUBLISH_PATH}/${name}`);
  if (changed.length || stale.length) {
    console.error('运行 node scripts/build-skill-packages.mjs 重新生成');
    process.exitCode = 1;
  }
} else {
  mkdirSync(target, { recursive: true });
  for (const [name, content] of changed) writeFileSync(join(target, name), content);
  for (const name of stale) rmSync(join(target, name));
  console.log(`已打包 ${skills.length} 个 Skill，更新 ${changed.length} 个文件，移除 ${stale.length} 个`);
}
