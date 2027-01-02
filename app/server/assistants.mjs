// 能替用户回答的命令行 AI。都是用户自己装、自己登录的；只找不连，在设置里看过路径、点了「连接」才会调用。
import { claudeRunner, findClaude } from './claude.mjs';
import { codexRunner, findCodex } from './codex.mjs';
import { findOpenCode, openCodeRunner } from './opencode.mjs';
const one=(id,label,find,runner)=>({id,label,find:path=>find(path?{override:path}:{}),runner});
export const assistants=[one('claude','Claude Code',findClaude,claudeRunner),one('codex','Codex',findCodex,codexRunner),one('opencode','OpenCode',findOpenCode,openCodeRunner)];
