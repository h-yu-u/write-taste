// 构建 app/ 并打成官网上的安装包，供 npx https://writetaste.com/releases/… 直接运行。
// 用法：node scripts/build-release.mjs [--check]。--check 只比较包内文件，不写文件。
// npx 按网址缓存安装包，已经上线的版本不能改内容：先改 app/package.json 的版本号，再重新打包。
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = join(root, 'app');
const { version } = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
const release = join(root, 'public/releases', `writetaste-${version}.tgz`);
const temp = mkdtempSync(join(tmpdir(), 'wt-release-'));

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')}\n${result.stderr || result.stdout}`);
  return result.stdout;
}
function unpack(file, name) {
  const folder = join(temp, name);
  mkdirSync(folder);
  run('tar', ['-xzf', file, '-C', folder], temp);
  return new Map(readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .map(path => [relative(folder, path), readFileSync(path)]));
}

try {
  run('npm', ['run', 'build'], app);
  const [{ filename }] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temp], app));
  const packed = join(temp, filename);
  if (!process.argv.includes('--check')) {
    mkdirSync(join(root, 'public/releases'), { recursive: true });
    copyFileSync(packed, release);
    console.log(`已生成 ${relative(root, release)}`);
  } else if (!existsSync(release)) {
    throw new Error(`缺少 ${relative(root, release)}，运行 node scripts/build-release.mjs 生成`);
  } else {
    const fresh = unpack(packed, 'fresh'), published = unpack(release, 'published');
    const names = new Set([...fresh.keys(), ...published.keys()]);
    const changed = [...names].filter(name => !fresh.get(name)?.equals(published.get(name) ?? Buffer.alloc(0)));
    if (changed.length) throw new Error(`安装包和 app/ 不一致：\n${changed.join('\n')}\n改版本号后运行 node scripts/build-release.mjs`);
    console.log(`安装包 ${version} 与 app/ 一致`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
