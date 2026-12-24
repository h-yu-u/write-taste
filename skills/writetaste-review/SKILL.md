---
name: writetaste-review
description: "用 WriteTaste 创作并审稿，或给知乎、公众号、小红书、掘金和 X 的稿件打分、核事实和权益、判定发布前是否通过。用户问‘打几分’‘能不能发’‘参考一篇文章改写’时使用。"
---

# WriteTaste · 创作与审稿

启动后先确认目标平台、文体、读者、核心结论与可用素材。用户要求创作时先写，要求审稿时保留原稿并输出诊断。优先采用作者确认的偏好；缺少目标平台但仍能做通用审稿时，先做通用部分，只将平台适配与门禁标为待核。

## 定稿前的证据

1. 按平台、文体和目标从用户提供或认可的文章里挑**最多一篇**参考。先固定 1–3 个可迁移的写法（比如先写故障现象再给日志），附参考原文段落证据；只借方法，不抄措辞，也不因为它热门就选。没有合适的参考就不用。
2. 核事实、引用、权益、隐私与目标平台本次适用的规则。分别记录来源、规则核查日期、证据位置和未知项。规则基线见[平台发布规则](https://github.com/h-yu-u/write-taste/blob/main/platforms/README.md)，它会过期，以核查日期和官方原文为准。平台无法核验时不要假装通过；国家级规则不由这套平台文档提供。作者声音另留意见，不暗改分数。
3. 标准按公共基础 60、平台适配 25、单篇参考 15 分组；无参考满分 85，逐条标准见[评分标准](references/rubric.md)。语义逐项判断 `met`、`partial`、`missing`、`unknown`。`met` / `partial` 必须提供来自当前稿件的逐字引文与段落 ID；关键词命中只是找线索。

## 用仓库工具出可复算报告

有 WriteTaste 仓库时，以[创作与审稿手册](https://github.com/h-yu-u/write-taste/blob/main/docs/agents/writing-review-agent.md)为流程源，[评分说明](https://github.com/h-yu-u/write-taste/blob/main/docs/scoring.md)和[输入示例](https://github.com/h-yu-u/write-taste/blob/main/docs/examples/article-score.json)为数据契约。到仓库根目录运行：

```sh
node scripts/score-article.mjs prepare article-review.json
node scripts/score-article.mjs score article-review.json
```

先执行 `prepare` 得到段落编号，填回 `judgments`、`gateFindings`、`platformFindings` 后再执行 `score`。报告的 `evidenceWarnings` 不为空时，先补上更有力的引文再交分数。修改原稿后重跑 `prepare`，不要复用旧段落号。临时审稿文件放在用户指定的私有位置，不提交。只有 Skill、没有仓库或脚本不可用时，仍可给人工审稿意见和待核项，按[评分标准](references/rubric.md)逐条说明，但明确未执行程序，不冒报机器分或平台通过。

## 判定与结果

- `blocked`：列明失败证据和最小修法，不能用高分抵消。
- `needs_review` 或质量 `provisional`：列待核证据，不给正式通过。
- 平台检查已通过、质量分已定时，按任务合格线判断。没指定可采用 80% 的内部试行线（有参考 80/100，无参考 68/85），明确这不是脚本或平台门槛。未达标则给影响最大的修改；达到也只表示内部审稿通过。

交付顺序：稿件或审稿意见 → 得分与满分（若实跑，并注明逐项判定来自 Agent 还是人工） → 规则和引证 → 作者下一步。不自动发布、转载或推送私稿；平台审核与推荐不在保证范围。
