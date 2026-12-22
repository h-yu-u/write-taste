# 热门文章：评榜和平台索引

采集端保存文章元数据和追加式快照；评榜端读取快照，生成面向页面、API 或 Agent 的 JSON。榜单不等于案例库：入库仍需记录可迁移的写法和原文证据，写作任务只选一篇参考。不采集或保存文章全文作为评榜输入。

## 查询结构

```js
const view = feed.byPlatform['wechat-official'].week;
const articles = view.hotArticleIds.map(id => feed.articles[id]);
const evidenceByGroup = view.metricCohorts.filter(group => group.hot.length);
```

- `schemaVersion` 是输出契约版本；`asOf` 是数据查询时点，不是各来源最后一次采样时间。`dataKind` 区分 `observed`、`synthetic`、`unspecified`，由输入声明，不是来源认证。
- 固定平台键：`zhihu`、`wechat-official`、`xiaohongshu`、`juejin`、`x`；每个平台都返回 `day/week/month/year`，哪怕没有符合条件的文章。顶层 `articles[id]` 保存发布元数据，`works[workId]` 只关联已确认同源的各平台发布，不加总互动数；`sources[platform][sourceId]` 给出采集口径和分周期增量门槛。
- 每个周期：`window`（开始、结束、最多观察到何时、状态）、`hotArticleIds`（去重的便捷入口，按 ID 稳定排列，不是总排名）、`metricCohorts[].hot`（同组热文，携带实际覆盖、增量、组内排名、样本量）、`boardSignals`（平台榜位观测，不自动入增长榜）、`watch`（未晋级和原因）。`week.trends` 是独立的主题趋势，不参与晋级。热文和待观察记录带 `reason`、`reasonText`、`checks`，页面可以直接解释入榜或未入榜原因；仅原榜位不算增长证据。
- `new` 是本周期发布；`resurfaced` 是周期开始前已发布。同一组的排名以 `metricCohorts[].hot` 为准，用 `articles[id]` 取标题和链接。不同来源、主题、指标、周期都不合并排名。

## 输入与复算

```sh
node scripts/build-hot-articles.mjs docs/examples/hot-articles-input.json > hot-articles.json
node --test tests/hot-articles.test.mjs
```

也可传 `-` 从标准输入读 JSON，或直接导入 `buildHotArticles(input)`。示例里只有掘金的**合成样本**；会产生一篇周榜热文，其余平台返回空结果，不代表实际平台表现。

1. `asOf` 必填。`articles[]` 提供 `id/platform/title/url/topic/format/publishedAt`；可选 `authorId` 供趋势统计。采集端先归一链接并给同一平台的同一文章分配稳定、全局唯一的 ID。
2. `sources[]` 提供 `platform/id`，按来源固定 `metric`（如 `favorites`）或 `board`，可以两者都有。可选 `url` 指向来源。查询分组包含来源，不将不同采集入口的同名数字混算。可对计数来源配置 `minDelta: { day, week, month, year }`，每项是该来源指标对应周期的正整数门槛。未配置的周期只观察，不自动放行。示例的阈值仅用于合成数据。
3. `snapshots[]` 提供 `articleId/sourceId/observedAt`，加 `value`、`rank` 或两者。计数是累计非负整数；榜位从 1 开始。完全重复的观测折叠，同一时点的冲突值拒绝。所有时间需要显式时区。缺测不要补 0。
4. 日窗口是截至 `asOf` 的近 24 小时；自然周从北京时间周一开始，月、年按北京时间自然周期。可用 `anchors.{day,week,month,year}` 指定历史窗口。`open` 仍会变动；`closed` 仅指窗口结束。正式封榜请把当时输入版本、输出和策略版本归档：补录旧数据后重跑会得到修订结果，不自动覆盖历史发布版。

## 抓取前去重与落库归并

```sh
node scripts/prepare-hot-observations.mjs plan discoveries.json > fetch-plan.json
node scripts/prepare-hot-observations.mjs normalize observations.json > normalized.json
node scripts/build-hot-articles.mjs normalized.json > hot-articles.json
```

- `plan` 接收 `{candidates, knownPublications}`。候选至少有 `platform/url/sourceId`；已知记录是已缓存的详情。可补平台确认过的 `nativeId/canonicalUrl/urlAliases`。输出每组的 `fetchDetails`、所有发现来源和仍需取样的 `observeSourceIds`；已知文章默认不重复抓详情，但会继续计划取样。可按需传 `refreshDetails:true` 或对已观测来源传 `observe:false`。计划不执行网络请求，也不替调度器判断采样时刻。
- `normalize` 接收评分前的观测包。按平台分开，原生 ID 优先；无原生 ID 才以规范 URL 做临时标识。仅移除 `utm_*` 追踪参数，不擅自丢掉可能有意义的查询或片段。已确认旧链接应传 `urlAliases`，让带旧 ID 和新 ID 的记录一起归并。把要合并的旧记录和新记录一起传入，旧快照、周样本引用会重映射；不会改写仓库中的原始快照。
- 五个平台的常见文章链接会自动识别原生 ID，不必手填；分享参数、尾斜杠、`twitter.com` 与 `x.com` 等差别不影响归并。自己填写时用下面的格式，与链接里的 ID 不一致会报错：

  | 平台 | `nativeId` | 例子 |
  | --- | --- | --- |
  | 知乎 | 类型加数字：`question:`、`answer:` 或 `article:` | `answer:42` |
  | 微信公众号 | `__biz:mid:idx` | `MzA==:7:1` |
  | 小红书、掘金、X | 链接里的 ID | `42` |

  公众号短链接 `/s/...` 不含 ID。要与长链接归并，需从文章页取得长链接写入 `urlAliases`，或直接填写 `nativeId`。
- 按规范发布 ID、来源、观测时间将快照去重；一致的重复值折叠，能合并同一观测的计数和榜位，冲突值拒绝。原生 ID 冲突、关键分类冲突要人工核对，不靠标题或最大值猜结果。
- 有明确同源证据时，发布记录可带 `work:{id,relation,evidenceUrl}`。支持原创、同步、转载、改写、翻译和节选（`original/syndication/reprint/adaptation/translation/excerpt`）。审核人或采集端提供已确认的关联，脚本不自动判重、判原创或抓取证据页。跨平台合并互动数永远不允许；每个平台照常入自己的榜。
- 已经保证发布 ID 唯一的观测包可直接调用评榜脚本；新采集或多批合并建议先走 `normalize`。旧数据不需要强制重写。

## 晋级口径

- 只计算同一累计指标的有效端点差，按周期容许有限的缺口（6 小时、1 天、4 天、35 天）。从周期开始或发布时间中的较晚者起找第一条，不凭空补发布时的值。日榜例外：窗口开始前 6 小时内若有更接近起点的真实快照，就用它作起点，因此每天抓一次也能评日榜；实际时长写在 `coverage` 和理由里，可能略多于 24 小时。覆盖过短、端点离边界太远、计数回落保留为待观察。代码中的起步参数需要根据真实采样密度调校。
- 比较组：平台 × 来源/指标 × 主题 × 文体 × 发布时间档 × 实际观测时长档 × 新文/回温。长度档由策略配置，保证比较的是相近覆盖时长，不能人为合并不足的组。组内至少 20 条有效样本，正增量且并列末位仍在前 10% 才有资格晋级；这是本批样本排名，不是平台总体排名。相对排名通过后仍要达到该来源及周期的最小有效增量：即使排第一，只涨 1 也可能被留在观察池。等有真实快照后按平台、指标和周期用历史样本校准，不统一套阈值。
- 周榜要求两个不同北京时间日的可信正增长区间；月榜要求两个不同自然周。过稀的快照不能用来证明持续性。日、年不额外要求持续桶，年度没有足够的观测则不出增量榜。日榜、周榜名次不会加总进更长周期，也无需先登日榜才晋升周榜。
- `discoveryWeeks[]` 可选：按平台提交同一 `scopeId` 下连续五个完整自然周的去重发现名单（`platform/scopeId/weekStart/complete/articleIds`）。`scopeId` 要覆盖来源、主题筛选和采样口径；变化时换 ID。每周至少 20 篇且作者已知。标 `rising` 要同时满足：目标周的样本占比和不同作者数都高于前四周平均；至少两位作者；`pValue` 不超过 0.02。`pValue` 是占比其实没变、只因抽样碰巧涨到这么多的概率，用单侧 Fisher 精确检验计算，门槛在 `policy.mjs`。样本少时容易漏掉真实上升：模拟中占比从 10% 升到 25%，每周 50 篇能识别约 65%，100 篇约 92%，建议每周至少 100 篇。每个主题单独判断，主题越多，某周碰巧出现一个误报的机会越大。这是样本趋势，不等于全站趋势。

维护按职责拆分：`scripts/hot-articles/policy.mjs` 放参数、`windows.mjs` 处理时间窗口、`decision.mjs` 负责晋级门槛和理由、`trends.mjs` 算主题趋势、`index.mjs` 评榜并生成索引。当前提供候选去重计划、快照归并、评榜和索引；真实平台采集器、周期调度、数据归档和对外 API 尚未接入。
