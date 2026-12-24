# 中文 AI 味月报

用公开数据统计真人和 AI 各爱用什么词，每月出一期。网页在 `public/ai-taste/`，[第 1 期](https://writetaste.com/ai-taste/2026-12)是 2026 年 12 月。

## 出一期

```sh
node scripts/build-ai-taste.mjs collect          # 下载公开数据到 .ai-taste/，已下载的跳过
node scripts/build-ai-taste.mjs report 2026-12   # 统计，写出 json 和网页
node scripts/build-ai-taste.mjs page 2026-12     # 只改文案时用，不重新统计
```

新一期先在 `scripts/ai-taste/page.mjs` 的 `COPY` 登记期号，再改标题和正文、首页入口和 `public/sitemap.xml`。数据源在 `sources.mjs`，候选表达在 `issue.mjs`。

`collect` 遇到限流会等一会儿再试，三次不行就跳过并报出来，再运行一次可以补。不要换账号或代理绕过限制。原文只留在本机的 `.ai-taste/`，**不提交、不上网页**，对外只公布统计数字。

## 什么能写进月报

| 部分 | 门槛 |
| --- | --- |
| 少说了什么 | 同题的 2023 年对照和换了题目的 2025 年对照都成立，且知乎真人至少是 AI 的 2 倍 |
| 多说了什么 | 2025 年的 AI 同时高于两份真人数据，且至少是知乎真人的 2 倍 |
| 各家口头禅 | 两个模型回答同一题；一半题目挑词，另一半验证；至少出现在 7% 的回答里 |

- “多”和“少”都要求两边的 95% 误差范围不重叠。误差按篇算，一篇里连说十次不当成十个证据。
- 题目里已经有的词，不算进那篇回答，否则数到的是题目。
- 口头禅还要做一次误报检查：随机互换两篇的身份再挑一遍，这时挑出来的都是误报。第 1 期八家都是 0。单个模型样本太小，会误报一两个，所以只报到“家”。

## 查证一条说法

[说法查证页](https://writetaste.com/ai-taste/claims)逐条检查中文去 AI 味规则库里的常见说法。

```sh
node scripts/build-ai-taste.mjs claims        # 重新统计，写出 claims.json、查证页和粘贴检查页，约 5 秒
node scripts/build-ai-taste.mjs page claims   # 只改文案时用
```

1. **先登记，再看数据。** 在 `scripts/ai-taste/claims.mjs` 写下说法、数法，以及哪几家要改、看情况、别改。立场只认规则库现在使用的规则文件，备份和示例文章不算。
2. **够 4 家才收。** 至少 4 家明确表态的全部收进来，不挑好推翻的。看过结果后再改数法，要在 `claims.mjs` 里注明。
3. **跑三遍。** 全文、只看正文、只比 200 到 600 字的回答。规则在 `verdict.mjs`：后两遍都成立才算“成立”，三遍都不支持才写“反了”或“过时了”，对不上就写“不稳”。只数全文会出错：“总之”一篇通常只说一次，回答越长，每万字的次数越低，看起来就像过时了。
4. **写建议。** 在 `claims-page.mjs` 的 `ADVICE` 里写一句怎么改，数字从 json 取。

和月报数的范围不同，两边的次数对不上是正常的。

## 粘贴检查

[粘贴检查](https://writetaste.com/ai-taste/check)在浏览器里运行，规则和纯函数在 `public/ai-taste/check.mjs`，界面在 `check-page.js`，页面文案在 `scripts/ai-taste/check-page.mjs`。

```sh
node scripts/build-ai-taste.mjs page check    # 只改文案时用
```

- **只标位置。** 不打分，不判断是不是 AI 写的，稿子不联网、不保存。
- **写法只用查证过的。** 数法要和 `claims.mjs` 一致，由测试核对。
- **门槛跟着长度走。** 几条规则如果都只看次数，稿子越长越容易被标，1500 字以上的真人稿会有一半以上中招。所以同时要求平均多少字有一次。
- **改稿 Skill 用同一条线。** 改门槛时，`skills/writetaste-edit/references/ai-habits.md` 里的表和比例也要改，再重新打包，由测试核对。冒号只写在 Skill 里：网页没有查它，真人稿堆冒号的也不少。
- **改门槛后重跑 `claims`。** 误伤率由 `check.mjs` 自己跑出来，写进 `claims.json` 的 `check`，按长度分四档。任何一档的真人稿超过 10%，测试就不过。门槛是对着同一批稿子定的，换一批会有出入。

## 已知的不足

- 2025 年没有同题的真人回答，和知乎比会混进场合的差别。
- 2026 年目前大多是让 Agent 干活的会话，题材不同，不能和前两年比高低。补上同题数据之前，只写“苗头”。
- 数字是一大批文章的平均，**不能用来判断某一篇是不是 AI 写的**。
