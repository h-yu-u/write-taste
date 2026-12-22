---
name: writetaste-collect
description: "从获准公开的来源发现热门文章、追加热度快照、评日周月年榜，或准备 WriteTaste 文章线索贡献 PR 草稿。覆盖知乎、微信公众号、小红书、掘金和 X；不用于登录绕过或后台爬虫。"
---

# WriteTaste · 发现与贡献文章

先确认平台、主题、采样时段和来源许可。优先使用平台的正式分享、获准的订阅源或官方 API。浏览权限、取数许可、公开再分发许可分别核对；有登录或验证阻拦就停止自动取数。让用户通过官方客户端正常查看、分享允许公开的链接，不索取密码、Cookie 或访问令牌。没有数据时提供观察缺口或仅链接线索。

## 在 WriteTaste 仓库中工作

以[平台采集方案](https://github.com/h-yu-u/write-taste/blob/main/platforms/collection.md)确认来源和登录边界，以[热点 Agent 手册](https://github.com/h-yu-u/write-taste/blob/main/docs/agents/hot-article-agent.md)核对晋级规则，以[贡献说明](https://github.com/h-yu-u/write-taste/blob/main/CONTRIBUTING.md)确认公开 PR 口径。只有 Skill、没有仓库时，先交可复核的链接清单与缺口；不要假称跑过评榜或已经提交。

1. 轻抓候选 → 按平台和原生发布 ID 去重 → 抓可公开的详情或刷新历史候选 → 追加按来源区分的真实快照。没有原生 ID 时才用规范链接，后来拿到 ID 再归并。跨平台只在证据明确时填相同的 `work.id`，不合并数据。
2. 只写可核对的文章 ID、链接、来源、观测时间和获准公开的数值或榜位。缺失不补 0，近似值不伪装成精确数字；两次不同时间的真实观测才谈增量。平台原榜位只作为独立信号。
3. 有输入时在仓库根目录 `plan` 生成去重任务；经外部许可来源获取实际数据后 `normalize`，再评榜：

   ```sh
   node scripts/prepare-hot-observations.mjs plan discoveries.json
   node scripts/prepare-hot-observations.mjs normalize observations.json > normalized.json
   node scripts/build-hot-articles.mjs normalized.json
   ```

4. 热榜结论以脚本为准。比较需要同类样本、增量与已配置下限；周/月另看持续性，年不能用当前累计量倒推。未够样本或只拿到一条快照仍可贡献观察，不称热门；只提交获准公开的字段。

## 交付和提交

说明本次来源、链接数/快照数、哪些真的入榜及原因、还缺哪些观测。要贡献时准备一份平台数据和 PR 草稿，先让用户审阅 diff，再按本次明确授权推分支并提 PR。不得自动合并、发稿、批准持续登录或创建定时采集任务。
