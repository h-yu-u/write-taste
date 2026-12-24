# 创作 Agent：写作、验证、打分与通过

**目标**：交一篇适合目标平台、事实可复核、仍然像作者自己的稿件。先过事实、权益和平台核查，再看质量分。分高不能覆盖任何发布阻断。

## 1. 明确任务和参考

- 固定目标平台、文体、读者、写作目的、核心结论和可用素材。从[平台规则](../../platforms/README.md)选本次账号、文体与发布入口真正适用的规则，保存来源 URL 与核查日期。未查到的项标待复核，不把编辑建议当硬规则。
- 有作者自己的 `soul.md` 就按它写，有 `decisions.jsonl` 就参考[以前的取舍](../../skills/writetaste-edit/references/decisions.md)；没有就用本次明确的偏好，不从别人的文章反推作者风格。使用作者认可的亲历或原始材料，不代写不存在的经历。
- **最多一篇参考**。从作者提供或认可的文章里，选一篇和本次目标贴近的，不因为它热门就选。固定 1–3 个可迁移的写法，写清每项要学的动作和参考篇的 `sourceEvidence:{paragraphId,quote}`；借结构和判断方式，不照抄句子。没有合适案例就用 `reference: null`，不因无参考扣分。

## 2. 写完先做验证

1. **事实**：把关键数字、因果判断、引用、产品能力和作者亲历逐一对照证据。不能核实就标 `unknown` 或改为有证据的表达；已发现的虚构、误导或关键证据冲突标 `fail`。不要把原文引句当成事实已验证。
2. **权益**：核对图片、截图、代码、数据和引文的授权、署名、隐私。确认超范围使用或暴露信息，先修稿再核查；无法确认不能填 `pass`。
3. **平台**：按[适用规则](../../platforms/README.md)核对长度、内容、标识、原创声明、导流等本次实际涉及项。官方来源未核验、账号或编辑器不可见，保留 `unknown`；只有明确不适用才用 `not_applicable` 并写出理由。脚本的 Unicode 码点计数不能替代平台自身计算方式。
4. **作者声音**：单独找 1–3 处违背 `soul.md` 的表述，注明段落、冲突原因和改法。声线不改评分或平台状态；作者如要保留例外，注明决定。

## 3. 按同一份稿件评分

```sh
node scripts/score-article.mjs prepare article-review.json > review-task.json
# 逐项评审，填回 article-review.json 后再运行：
node scripts/score-article.mjs score article-review.json > review-report.json
```

看[评分输入示例](../examples/article-score.json)和[字段说明](../scoring.md)。`prepare` 的关键词提示只是候选段落，不能因出现同义词就加分。按该稿当前版本的段落逐项填写 `judgments`：`met` 满足、`partial` 部分满足、`missing` 未体现、`unknown` 证据不足；每项写理由，`met` / `partial` 必须附可在正文定位的逐字引文。报告里的 `evidenceWarnings` 不为空，说明引文太短或反复用同一句，先补引文再交分数。另填 `gateFindings.fact_integrity`、`gateFindings.rights`、`platformFindings`；有作者风格核查时用 `styleReview`。

分数由脚本计算：公共基础 **60**、平台适配 **25**、一篇参考的写法覆盖 **15**。无参考满分 **85**，未知项不缩减分母。稿件一旦修改，重新跑 `prepare`、更新受影响的引文和判定，再以新稿重跑 `score`，不能复用旧段落号或旧通过状态。

## 4. 怎样才算通过

| 判断顺序 | 条件 | Agent 动作 |
| --- | --- | --- |
| 发布阻断 | `publication = blocked` | 停止发布判断，列失败项、证据和最小修法，再复核。分数再高也不能放行 |
| 等待核验 | `publication = needs_review` 或 `quality.status = provisional` | 列缺失证据或待核规则，不报通过，也不以暂定分凑及格线 |
| 质量未达标 | 已核规则通过、分数已定，但低于任务指定合格线 | 优先改实质问题，参考 `needsWork`，再对同一稿件重评 |
| 内部审稿通过 | `publication = passes_checked_rules`、`quality.status = scored`，且达到任务指定合格线 | 交付可供作者确认的最终稿、分数、入围/未覆盖参考特征和仍需在实际编辑器确认的事项；不自动发布 |

任务没设合格线时，手册建议用 **80% 作为试行的内部编辑线**（有参考 80/100，无参考 68/85）。这是编辑流程建议，不是脚本新增门槛、平台规则或经过盲评校准的标准。严重的作者风格冲突单独交作者裁决，不暗改分数。`passes_checked_rules` 只表示本轮已核对的规则通过，不保证平台审核、推荐或流量。

最终交付顺序：**稿件 → 得分/满分与状态 → 核查结论与依据 → 仍需作者确认的事**。只保留本次必要材料；未经同意不把真人的私稿、个人 `soul.md` 或未公开数据提交到仓库。
