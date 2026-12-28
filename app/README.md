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

**当前默认仅统计。** 会话统计、随手记和启动 Skill 可以使用。统计以首条有效用户输入的本地日期计会话，不代表时长。足迹按周、月、年合成本机的会话和随手记，分析得到的经历只做补充；镜子只列数得出来的观察并写明依据；品味用固定的说法规则（`server/wishes.mjs`）找出明确提过的要求并附原话，不归纳没说过的偏好；不内置虚构画像。分析与聊一聊已接通执行器接口，合成样本验证了授权、证据校验、持久化和撤销。真实 Claude 版本、受管设置/插件隔离和跨工具付费链路尚未验证，发布配置不应提前启用。Codex 作为执行器和 App Server 来源是后续验证项；目前用已知目录只读 JSONL 格式，未知来源不会被扫描。准确计数以导入后为准，设置在导入前显示会话文件数。

## 工程与验收

- `bin/`：启动、复用和停止仅绑定回环地址的服务；`server/`：事务与分析任务、会话来源、证据规则和页面数据；`web/`：Vue 3、Pinia 和 Vite，图表用 d3-shape 和 canvas。官网在仓库根目录的 `public/`。
- `npm test`：用 72 + 48 + 16 个合成样本验证选择范围、重复导入、半行、追加、撤销、票据和授权。未支持的 16 个样本不读入。把自建 Chromium 的可执行文件填到 `CHROMIUM_PATH`，可运行 `node --test tests/browser.mjs`。
- `npm run build && node tests/demo.mjs` 用虚构会话和模拟主题打开一个独立演示，页面顶部会标明；不读取本机会话，停止后删除数据。
- 已知限制：文件变化后按单会话重读并事务替换，未做大文件字节级续读和全量容量测试；未对真实历史的分支和压缩覆盖率做验收。SQLite 目前只有首版 schema，后续迁移需先实现备份与恢复测试。

打包和发布见[官网发布检查](https://github.com/h-yu-u/write-taste/blob/main/docs/deployment.md#更新应用)。
