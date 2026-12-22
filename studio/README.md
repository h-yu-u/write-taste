# WriteTaste Studio · 本地作者工作台

需要 Node.js 20+，不用装依赖或注册账号。从项目根目录（可看到 `studio/` 和 `skills/` 的目录）运行。只监听 `127.0.0.1`，页面读取你指定的目录，不上传、不抓第三方平台、不修改稿件或 `soul.md`，不发文。

```sh
# 看虚构演示；浏览器打开 http://127.0.0.1:4177
node studio/server.mjs

# 初始化空白档案，再启动（初始化不会覆盖已有文件）
node studio/init-profile.mjs "$HOME/WriteTaste/profile"
node studio/server.mjs --profile "$HOME/WriteTaste/profile"
```

打开终端打印的链接；终端保持打开，按 Ctrl+C 停止。端口冲突可用 `--port 4178`。用户名、文件名都不用公开。修改档案后在页面点「刷新档案」。演示目录固定为样例日期，不代表实时数据。

## 怎么和 Skills 连起来

按 [Skills 安装说明](../skills/README.md) 在支持项目 Skills 的 Agent 里打开完整项目；若只把 `writetaste-studio` 安装到个人 Skills 目录，还需告诉 Agent 本地服务目录在哪里。也可以完全不用 Agent，手动启动并维护档案。Agent 在云端运行时，它启动的 localhost 不是用户电脑；请在本机终端启动。网页服务不会上传文件，但云端 Agent 可能把提供给它的稿件发给模型。

| 想做什么 | 由谁处理 | 工作台看到什么 |
| --- | --- | --- |
| 改稿 | `writetaste-edit` 按作者提供的 `soul.md` 和以前的取舍修改正文 | 不自动生成记录 |
| 记住取舍 | 作者说「记住这次取舍」后，`writetaste-edit` 追加到 `decisions.jsonl` | 改稿取舍 |
| 给稿件打分 | `writetaste-review` 输出完整报告；授权后归档到 `reviews.jsonl` | 创作进度 |
| 登记已发布文章 | `writetaste-studio` 记录平台链接；有原文或热度观测再补 | 文章状态、写作习惯 |
| 找爆款参考 | `writetaste-collect` 写入独立案例库 | 不参与作者画像 |

例如对 Agent 说：「用 `writetaste-studio` 打开我的本地工作台」，或者「这篇发到掘金了，把链接登记到我的档案，原文用我指定的文件」。配套的 edit、review、collect Skills 和评分工具来自完整 WriteTaste 仓库；Studio 启动不依赖它们。

## 私有目录

| 文件 | 内容 |
| --- | --- |
| `soul.md` | 作者自述。自述独立折叠展示；工作台绝不反写 |
| `publications.json` | `display_name` 与 `publications[]`。每项含 `publication_id/work_id/platform/title/format/status`；已发布时记录 `url` 与 `published_at`。确认删除可设 `deleted` 并填 `deleted_at`；一次查询失败不标删除 |
| `metrics.jsonl` | 每行 `publication_id/checked_at/access/source/metrics`。没有可见数字就 `null`；已公开后查不到不等于撤回 |
| `article-evidence.jsonl` | 每行 `publication_id/source_url/captured_at/text`。`text` 是你允许使用的原文或摘录。已发布稿必须能通过 `source_url` 对到发布链接；仅有 URL 不推断风格 |
| `style-observations.jsonl` | 每行 `publication_id/checked_at/dimension/result/quote/soul_quote/note`。四维是 `scene/evidence/tradeoff/boundary`；结论 `supports/tension`。两段引用分别来自当前本地原文及 `soul.md`；修改后引用不匹配就不会采信 |
| `reviews.jsonl` | 每行 `{publication_id, checked_at, report}`；`report` 是整份 `score-article.mjs score` 输出。文章、平台和正文版本核对后，才显示当前稿的发布条件 |
| `decisions.jsonl` | 每行一次改稿取舍：`decided_at/before/suggested/final/reason`，可选 `platform/publication_id`。采纳、保留、删掉或重写由三段文字推导，不另填。字段见[取舍记录](../skills/writetaste-edit/references/decisions.md) |

起步最少只需 `soul.md` 和 `publications.json`；其余没有就显示缺口。用初始化命令创建空白档案，不要把虚构演示拷进真实档案。不要把个人目录放进公开仓库或 `studio/web/`。

### 记录和读取改稿取舍

```sh
# 追加一条；用 - 可从标准输入读
node studio/decisions.mjs add "$HOME/WriteTaste/profile" decision.json

# 取出下次改稿要参考的几条：同平台优先，其次是写了理由的，再按时间
node studio/decisions.mjs recent "$HOME/WriteTaste/profile" --platform juejin --limit 8
```

`add` 只追加，不改旧记录；网页服务仍然只读。想撤回一条，直接在 `decisions.jsonl` 里删掉那一行。取舍不会自动变成 `soul.md` 里的偏好，没写理由的记录也不会被当成规则。

### 归档评分时绑定稿件版本

1. 默认让评分输入的 `article.id` 等于 `publication_id`，`article.platform` 与发布条目一致。若评分系统已有独立的稿件 ID，可以在对应发布条目显式设置 `score_article_id`；跨平台的 `work_id` 不能代替稿件 ID。
2. 把评分用的**完整正文**原样追加到 `article-evidence.jsonl`，同时归档整份报告。报告里的 `articleTextSha256` 由评分脚本生成，只做本地正文版本核对；摘录、删改或空白变化都不能证明是同版。
3. 旧报告缺版本证明、只有链接或同一时点存入不同正文，均保留历史分数、显示待复核；如果原文已变，重新运行评分。文章或平台明确不匹配的报告不计入。

## 如何从链接形成画像

1. 用链接确认哪一篇发布，记录作者可用的原文或摘录。从公开平台获取内容只走允许的入口；拿不到就只登记链接，不能依据链接或点赞猜文风。配套 Skill 可帮你整理证据。
2. 风格图显示四类写法各在多少篇有原文的作品中找到线索。点击才显示原句；文字线索不是质量分。需要语义核对时再录入 `style-observations.jsonl`，不必默认对比。相同 `work_id` 的跨平台版本不重复计算为多篇作品。
3. 在「文章状态」里只看已发布和被删除的条目；已撤回的旧记录不冒充删除。这里可以看平台、链接、热度和观测时间；同一来源才比较增量。同一时点记录冲突或最近一次核查失败时，历史数字不会冒充现值，超过 48 小时标待刷新。再到「创作进度」查看尚未发布的稿件、分数/满分、发布门禁与改稿建议。两页共用平台筛选，不把 85 分制与 100 分制混成均值。

文件示例都在 `studio/demo/`。这不是 AI 人格测验：只辅助描述作者在已登记作品中呈现的写作方式。
