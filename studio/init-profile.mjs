import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const starter = {
  'soul.md': '',
  'publications.json': '{\n  "publications": []\n}\n'
};

export async function initProfile(path) {
  const directory = resolve(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const created = [], preserved = [];
  for (const [name, contents] of Object.entries(starter)) {
    try {
      await writeFile(join(directory, name), contents, { flag: 'wx', mode: 0o600 });
      created.push(name);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      preserved.push(name);
    }
  }
  return { created, preserved };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path, ...rest] = process.argv.slice(2);
  try {
    if (!path || rest.length) throw new Error('用法：node studio/init-profile.mjs <作者私有目录>');
    const { created, preserved } = await initProfile(path);
    if (created.length) console.log('已创建：' + created.join('、'));
    if (preserved.length) console.log('保留已有文件：' + preserved.join('、'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
