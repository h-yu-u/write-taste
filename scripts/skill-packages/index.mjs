import { createHash } from 'node:crypto';
import { storedZip } from './zip.mjs';

// 官网上的发布路径。安装工具按约定读取 <域名>/.well-known/agent-skills/index.json。
// 规范：https://github.com/cloudflare/agent-skills-discovery-rfc （0.2.0）
export const PUBLISH_PATH = '.well-known/agent-skills';

function frontmatterField(skill, key) {
  const text = String(new Map(skill.files).get('SKILL.md') ?? '');
  const value = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1].match(new RegExp(`^${key}: (.+)$`, 'm'))?.[1];
  if (!value) throw new Error(`${skill.folder}/SKILL.md 缺少 ${key}`);
  return value.startsWith('"') ? JSON.parse(value) : value;
}

// skills 是 [{ folder, files: [[路径, 内容]] }]；返回发布目录里的 文件名 → 内容。
export function skillPackages(skills) {
  const outputs = new Map();
  const entries = skills.map(skill => {
    const name = frontmatterField(skill, 'name');
    if (name !== skill.folder) throw new Error(`${skill.folder}/SKILL.md 的 name 要和文件夹名一致`);
    const zip = storedZip(skill.files);
    outputs.set(`${name}.zip`, zip);
    return {
      name,
      type: 'archive',
      description: frontmatterField(skill, 'description'),
      url: `/${PUBLISH_PATH}/${name}.zip`,
      digest: `sha256:${createHash('sha256').update(zip).digest('hex')}`
    };
  });
  const index = { $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json', skills: entries };
  return outputs.set('index.json', Buffer.from(JSON.stringify(index, null, 2) + '\n'));
}
