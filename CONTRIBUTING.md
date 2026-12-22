# 贡献指南

文档、规则与代码改动请从最新 `main` 建分支，通过 PR 说明改动和验证结果。修订平台规则时，附官方来源与核对日期；改动脚本时，运行 `node --test tests/*.test.mjs studio/studio.test.mjs`；改动 `skills/` 里的 Skill 时，再运行 `node scripts/build-skill-packages.mjs`，把更新后的安装包一起提交。

下面说明如何用 Agent 贡献可公开的文章观测。

欢迎用自己的 Agent 给 WriteTaste 补公开文章线索和可复核的热度快照。**一次 PR 提交一个平台的一批观测**；只有一条有效快照的文章也欢迎，不需要先证明是热门。维护者收到的是观测证据，不是贡献者宣布的热榜。

## 1. 先让 Agent 读规则

从 [热点 Agent 手册](docs/agents/hot-article-agent.md) 开始，再读[各平台采集方案与登录边界](platforms/collection.md)和[热榜数据契约](docs/hot-articles.md)。先选一个平台、一个主题和一个允许使用的公开来源。支持的平台键：`zhihu`、`wechat-official`、`xiaohongshu`、`juejin`、`x`。

- 分别确认来源允许采集和允许公开；能登录或看到数字不代表可推送到 GitHub。只用你有权访问和公开引用的来源。入口不允许采集、需要绕过访问限制或读不出计数时，就跳过该项并记录原因。
- 保留可复核的文章链接、时间、指标口径和来源入口；不要提交文章全文、评论原文、截图压缩包、登录凭据、私人数据或带访问令牌的链接。
- 读到原榜位就记 `rank`，读到累计量就记 `value`。读不到的不填，不补 0；同一文章的不同来源或不同指标不混算。一次观测不计算增量。

## 2. 整理贡献文件

将真实可公开观测存为一个 JSON 文件，例如 `contributions/hot-articles/juejin/2026-12-22/tech-search-你的GitHub用户名.json`。日期按北京时间写本批 `asOf` 的日期；目录首次贡献时创建，不要改 `public/` 或合成样例。

| 字段 | 怎么填 |
| --- | --- |
| `dataKind`、`asOf` | 真实数据填 `observed`；`asOf` 使用带时区的 ISO 时间，不早于本批最后一次观测 |
| `articles[]` | `id/platform/title/url/topic/format/publishedAt`，可选 `authorId`。优先复用仓库已有 ID，否则基于平台原生内容 ID 生成全局唯一的稳定 ID；可补已核实的 `nativeId`、`canonicalUrl` 或 `urlAliases`，不要按标题合并。同一文章复抓不换 ID。发布时间未知只写 PR 备注，不用抓取时间冒充 |
| `sources[]` | `platform/id`、固定的 `metric` 或 `board`、可核对的公开 `url`。同一来源与采样口径复用 ID；口径不同要分开。贡献者不新增或修改 `minDelta`，由维护者用历史样本校准 |
| `snapshots[]` | `articleId/sourceId/observedAt` 与 `value` 或 `rank`；复抓追加观测，不覆盖旧文件。时间写实际采样时点，排名从 1 开始 |

字段格式可参考 [合成输入示例](docs/examples/hot-articles-input.json)，不要把示例本身复制成真实数据。纯链接线索或无可用快照的文章，可以列在 PR 备注里，不伪造一条快照来通过校验。可选的一句写法拆解也放在 PR 备注，写明「学什么」和证据位置；是否收为案例另行判断。

## 3. 本地验证，再推送 PR

Fork 并从最新 `main` 建分支。对本批输入跑零依赖 Node.js 脚本（下例路径须换成实际文件）：

```sh
node scripts/prepare-hot-observations.mjs normalize 'contributions/hot-articles/juejin/2026-12-22/tech-search-USERNAME.json' > /tmp/writetaste-normalized.json
node scripts/build-hot-articles.mjs /tmp/writetaste-normalized.json > /tmp/writetaste-hot-review.json
git diff --check
git status --short
```

退出成功只证明结构可读，不证明来源真实，更不证明文章是热点。无阈值、只有一条快照或样本不足导致空榜属于正常结果。生成的热榜文件留在本地，不提交；请人工确认链接、时间、数字和即将公开的 diff。

确认后只暂存本批 JSON，提交并推到自己的 fork，向上游 `main` 发 PR；不要直接推上游 `main`。让 Agent 代操作时，先检查它给出的变更，再授权实际推送。

PR 标题示例：`数据：掘金 AI 工程观测（YYYY-MM-DD）`。正文写：

- 平台、主题、观察起止时间、来源入口和指标；
- 新增文章数、复抓文章数、快照数，以及跳过或缺失的项目；
- 为何可公开、验证命令和结果；若是修正旧观测，附原路径、改正依据和影响范围。

## 可直接交给 Agent 的任务

> 先阅读 `CONTRIBUTING.md`、`docs/agents/hot-article-agent.md` 和 `docs/hot-articles.md`。从我提供的公开来源采样 `[平台]` 的 `[主题]`，只记录实际看到且可公开的链接、来源、时间和互动指标或榜位。按约定路径生成一份 `observed` JSON，单次观测不判热点，缺值不补造，也不配置晋级阈值。运行本地校验，最后给我看差异、观察结果和 PR 草稿。等我确认后再推送到我的 fork 并发 PR。
