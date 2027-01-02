# WriteTaste 应用

在本机运行的写作品味。普通用户请看[使用说明](https://writetaste.com/start)，这里写给开发者。

## 从源码运行

需要 Node.js 24 或更新版本，在仓库根目录运行：

```sh
cd app
npm ci
npm run build
node bin/writetaste.mjs start --open
```

如果环境不能打开浏览器，可用 `node bin/writetaste.mjs start --foreground`，把终端显示的一次性链接直接粘贴在同一台电脑的浏览器里。不要把这个链接发给别人。CLI 另提供 `status --json`、`stop --json`；机器可读输出不会包含打开票据。默认数据目录是当前账户的 `~/.writetaste/`，SQLite 无静态加密，建议使用系统磁盘加密。可用 `WRITETASTE_DATA_DIR` 明确指定要使用的目录。

首次进入设置。可多选来源，不筛目录；可先不导入，只写一条随手记。后续启动只同步上次确认的来源。撤销来源会清除此应用中的相应副本、派生内容和缓存答案，不改原始会话、不删手记，也无法撤回已经发送给外部工具的内容。

**不连接 AI 也能用。** 统计以首条有效用户输入的本地日期计会话，不代表时长。注意力用固定的常见词（`server/topics.mjs`）在本机把会话归到六个主题，看不出来的算“未分类”。足迹按周、月、年合成本机的会话和随手记；镜子每次只给一条数得出来的观察并写明依据，看过的一周内尽量不重复；品味用固定的说法规则（`server/wishes.mjs`）找出明确提过的要求并附原话，不归纳没说过的偏好；不内置虚构画像。目前用已知目录只读 JSONL 格式，未知来源不会被扫描。准确计数以导入后为准，设置在导入前显示会话文件数。

**聊一聊。** 让 AI 回答还没有对所有人开放（`server/open.mjs` 里列出开放哪几个，现在是空的）。自己试用时运行一次 `start --open --with-ai`，这台电脑以后就会在设置里列出找到的 Claude Code、Codex 和 OpenCode，选一个连接。`server/recall.mjs` 在本机找原话：认出问题里的时间，去掉虚词，按相邻两个字匹配，越少见的词越重要；官网示例在浏览器里跑的是同一份代码。`server/ask.mjs` 写明交给 AI 的内容和格式，并逐句核对回答：编号要真有，句子里的日期要在依据的原话里，对不上就不显示。

`server/assistants.mjs` 列出能回答的命令行工具，每个都只有 `find` 和 `run` 两件事，共用的部分在 `server/cli.mjs`。都用用户自己的登录，不读取登录信息；只接受属于当前用户或系统、别人不能改的可执行文件，路径和版本给用户看过、点了“连接”才用；每次在空的临时文件夹里运行，用完就删。

| | 最低版本 | 怎样不让它动手 | 怎样按格式返回 |
| --- | --- | --- | --- |
| Claude Code | 2.1.248 | 不带个人指令、钩子、插件、MCP 和工具；启动事件里出现多余的工具就停下 | `--json-schema` |
| Codex | 0.179.0 | 终端、联网、插件等逐个关掉，加只读沙箱。剩下的内部工具读不了文件、跑不了命令；只要它用了任何工具就停下。会带上用户全局的 `AGENTS.md` | `--output-schema` |
| OpenCode 1.x | 1.14.22 | 用一个什么都不准用的角色，一个工具也不带；插件不加载，MCP 不启动，会话写进临时数据库。会带上用户全局的 `AGENTS.md` | 写在说明里，拿回来再取出 JSON |
| OpenCode 2.x | 2.5.1 | 同样一个工具也不带；插件、MCP、技能和 `AGENTS.md` 整类关掉；用 `--standalone`，不碰常驻的服务。登录存在它的数据库里，不能换库，所以会话建成归档的，答完就删 | 同上 |

- 换工具版本后，先用模拟的模型服务看一遍它实际发出的请求，再改最低版本。
- 每次发送都由页面上的一次点击触发，只发 `/recall` 刚返回的那几句，发送前记入 `sends` 表。回答只在内存里留最近几条。

`node tests/trial.mjs` 用虚构记录和真实的工具试跑，会用掉运行者的少量额度，所以不在 `npm test` 里；`TOOL=codex` 或 `TOOL=opencode` 换一个。找不到可执行文件时，用 `WRITETASTE_CLAUDE_BIN`、`WRITETASTE_CODEX_BIN`、`WRITETASTE_OPENCODE_BIN` 指定。从会话里提炼偏好和经历的接口（`/analysis`）保留着，界面没有开放。

## 工程与验收

- `bin/`：启动、复用和停止仅绑定回环地址的服务；`server/`：事务与分析任务、会话来源、证据规则和页面数据；`web/`：Vue 3、Pinia 和 Vite，图表用 d3-shape 和 canvas。官网在仓库根目录的 `public/`。
- `npm test`：用 72 + 48 + 16 个合成样本验证选择范围、重复导入、半行、追加、撤销、票据和授权。未支持的 16 个样本不读入。把自建 Chromium 的可执行文件填到 `CHROMIUM_PATH`，可运行 `node --test tests/browser.mjs`。
- `npm run build && node tests/demo.mjs` 用虚构会话和模拟主题打开一个独立演示，页面顶部会标明；不读取本机会话，停止后删除数据。
- 已知限制：文件变化后按单会话重读并事务替换，未做大文件字节级续读和全量容量测试；未对真实历史的分支和压缩覆盖率做验收。SQLite 目前只有首版 schema，后续迁移需先实现备份与恢复测试。

打包和发布见[官网发布检查](https://github.com/h-yu-u/write-taste/blob/main/docs/deployment.md#更新应用)。
