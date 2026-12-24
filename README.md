<div align="center">

<a href="https://writetaste.com/"><img src="public/assets/brand/writetaste-mark.svg" width="82" alt=""></a>

# WriteTaste

### 如何去 AI 味？哪些该改，先查证再动手。

**拿真人和 AI 的回答逐条核对常见说法，再让你已有的 Agent 按结论改稿。**<br>
真人也常写「其实」「此外」，见词就删，删掉的可能是你自己的话。

**[官网](https://writetaste.com/)** · **[检查稿子](https://writetaste.com/ai-taste/check)** · **[说法查证](https://writetaste.com/ai-taste/claims)** · **[月报](https://writetaste.com/ai-taste/2026-12)** · **[安装 Skills](#安装-skills)** · **[文档](docs/README.md)** · **[参与贡献](CONTRIBUTING.md)**

<img src="docs/assets/writetaste-home.jpg" width="900" alt="WriteTaste 官网首屏。左侧是「如何去 AI 味？」和「哪些该改，先查证再动手」，下方是检查稿子的入口和安装命令；右侧的编辑手记先由作者补充一件真事，再用这个细节代替抽象评价。">

</div>

## 先查证，再改稿

中文去 AI 味的规则库各说各的：有的让删「其实」，有的让删破折号。我们把 13 个规则库里至少 4 家明确表态的 31 条说法收在一起，拿 ChatGPT 发布前的真人回答和 2025 年的 AI 回答逐条核对，分成值得改、别当 AI 味删、很少见、说不准和测不了。

- 结论在[说法查证页](https://writetaste.com/ai-taste/claims)，改稿 Skill 按[同一份结论](skills/writetaste-edit/references/ai-habits.md)动手。
- 不装也能用：把稿子贴进[粘贴检查](https://writetaste.com/ai-taste/check)，看先改哪里、哪些别删。它在浏览器里运行，稿子不上传，不打分，也不判断是不是 AI 写的。
- 数据来源、算法和复算命令在[这份说明](docs/ai-taste.md)里。登记错了或算错了，请提 Issue。
- 数字是一大批稿子的平均，不能用来判断某一篇是不是 AI 写的。2025 年之后的模型还没有测。

## WriteTaste 适合谁？

如果你只是想润色一段文字，用 `writetaste-edit` 改这段就够了。经常写作的人可以在改完后对 Agent 说「记住这次取舍」：留下的版本、删掉的句子和理由会存在本机，下一篇改稿时先读，不用重新解释「我想怎么写」。同一个观点，可以按不同平台的规则调整，不必改成同一种口吻。

| 要做的事 | 用哪个 Skill |
| --- | --- |
| 去套话、保留自己的口吻，不编细节；记住每次取舍 | [`writetaste-edit`](skills/writetaste-edit/SKILL.md) |
| 审稿、打分、核对发布条件；需要时只参考一篇 | [`writetaste-review`](skills/writetaste-review/SKILL.md) |
| 记录公开案例的链接和可复核的热度观测 | [`writetaste-collect`](skills/writetaste-collect/SKILL.md) |

平台规则和采集说明覆盖知乎、微信公众号、小红书、掘金和 X。仓库不提供各平台采集脚本。

## 快速开始

### 安装 Skills

在项目目录运行，按提示选择 Skill 和 Agent。使用 [Skills CLI](https://github.com/vercel-labs/skills) 需要 Node.js 22.20+；也可以按 [安装说明](skills/README.md) 手动加载。

```sh
npx skills add https://writetaste.com
```

装好后，在 Codex、Claude Code 等支持 Skills 的 Agent 里说：

> 用 writetaste-edit 改这段，保留我的口吻，别替我编细节。

改完如果有想留给下次的选择，接着说：

> 记住这次取舍。第二句保留原文，因为数字比形容词有用。

文字改稿和记录取舍不要求克隆仓库。跑程序评分或生成热榜时，需要完整仓库。

## 仓库结构

```text
.
├── public/          # 正式官网的静态资源，部署时只发布此目录
├── skills/          # 三项 Agent Skills
├── platforms/       # 各平台规则与采集方案
├── scripts/         # 评分、观测去重、热榜、AI 味月报和说法查证、Skills 打包
├── tests/           # 评分和热榜工具测试
├── docs/            # 产品、Agent 手册、示例与展示图
├── CONTRIBUTING.md  # 贡献流程
├── wrangler.jsonc   # 官网部署配置
└── LICENSE          # MIT 许可证
```

## 开发与贡献

```sh
node --test tests/*.test.mjs
```

欢迎通过 PR 修正文档、完善工具，或贡献能复核且允许公开的文章观测。请先读 [贡献指南](CONTRIBUTING.md)。取舍记录、未公开稿件和登录凭据不要提交到仓库。

## 许可证

代码和 Skills 采用 [MIT 许可证](LICENSE)。官网内容、WriteTaste 名称和标识不在许可范围内，保留相关权利。
