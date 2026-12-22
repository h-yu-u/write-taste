# 文章评分脚本

WriteTaste 第一版使用 Node.js（`scripts/score-article.mjs`），只用标准库，测试使用 Node 内置的 `node:test`。JSON 适合 Agent 调用、保存审稿结果和做跨稿件统计，不需要依赖或 API Key。它不访问网站，不调用模型，不发文章。

## 运行

在仓库根目录：

```sh
node scripts/score-article.mjs prepare docs/examples/article-score.json
node scripts/score-article.mjs score docs/examples/article-score.json
node scripts/score-article.mjs batch articles.json
node --test tests/score-article.test.mjs
```

最后一个参数可以用 `-` 从标准输入读 JSON。示例是虚构短稿和人工填写的评审结果，不是 Agent 已完成评测。

## 维护入口

- `scripts/scoring/policy.mjs`：调整评分权重、关键词线索、支持平台、判定状态和审稿提示。
- `scripts/scoring/validation.mjs`：维护输入检查、原文引证校验和发布核查结果的读取。
- `scripts/scoring/text.mjs`：维护换行处理、段落编号和 Unicode 码点计数。
- `scripts/score-article.mjs`：保留 CLI 入口、计算和批量统计；其他脚本继续从这里导入。

## 串联流程

1. **固定输入**：提供 `article.id/platform/format/audience/text`；`reference` 是单个 `{id,text}` 对象，最多一篇，不用时为 `null`。审稿前从该篇固定 1–3 个适用特点，每个含 `id`、`behavior` 及 `sourceEvidence:{paragraphId,quote}`。不根据评分结果倒推该借哪些写法。
2. **准备证据**：`prepare` 给正文编号 `p1`、`p2`，输出每条标准及术语/同义线索候选段。词表只负责找线索；不命中也要扫原文，命中更不等于得分。
3. **让 Agent 或人工逐项审**：把核查结果填回 `judgments`。每个键是标准 ID，每项包含 `verdict`、`reason`，以及可选的 `evidence:[{paragraphId,quote}]`。判 `met` 或 `partial` 必须附逐字引文；同一句真实存在也不等于推理成立，语义仍需通过回评。作者的 `soul` 可随审稿任务带入，`styleReview` 记录冲突但不改分。
4. **发布单独判断**：从[平台规则](../platforms/README.md)挑与本次账号、场景相符的规则填 `platformRules`。必须由调用方提供核验过的规则标识、日期和来源；程序不自动判断官方规则真伪，不把发布建议当硬门槛。Agent 或人工以 `platformFindings` 回填语义规则状态；可机械检查的规则可选 `measurement:"unicode_code_points"` 与 `limit`，它**不是 X 的加权字符数**。另记录 `gateFindings.fact_integrity` 和 `gateFindings.rights`。普通状态为 `pass/fail/unknown`，平台专项还允许 `not_applicable`。未核验来源永远保持待复核。
5. **算分和统计**：`score` 一次一篇；`batch` 读取输入数组，输出逐篇报告以及按平台和满分分组的统计。不同满分（85/100）不混算；暂定分不进均值。

## 输出怎么读

- **60 / 25 / 15**：公共基础 60，平台适配 25，单篇参考 15。后者只检查选中的特点；没有参考时满分 85。此权重是初始策略，不是经盲评验证的常量。
- 满足拿满权重，部分满足拿一半，未体现拿 0。无法判断保留 `null`，不抹掉分母。例：`earned=65,max=100,unresolvedMax=20` 表示已确认得到 65 分，另有 20 分未决，不能把 65 除以 80 当最终分。
- `publication` 与质量分独立：`blocked` 有明确失败；`needs_review` 有未知或尚未检查到适用的可核规则；`passes_checked_rules` 仅指本次选入且已核查的规则通过，不保证平台审核或分发。
- `assessment` 说明判定来源：逐项 `verdict` 和发布核查都由调用方（Agent 或人工）填写，脚本只核对引文是否存在、可机械检查的上限和算术。填满 `met` 就会得满分，所以引用分数时要连同判定者和理由一起给出。
- `needsWork` 返回按失分排序的最多三项。待核项目从 `items[].verdict` 和发布检查细看。稳定性验证只覆盖计算与证据引用；Agent 的语义一致性需后续用人工标注的对照稿做盲评。

归档到 [Studio](../studio/README.md) 时，保留输出中的 `articleId`、`platform` 和脚本生成的 `articleTextSha256`。不同正文版本、仅有摘录或没有原文，都不能沿用“当前稿已核规则”。
