# WriteTaste Skills

四项 Agent Skills，按你要做的事调用。**只想去 AI 味，从 `writetaste-edit` 开始**；不需要先准备案例、账号或 API。

| Skill | 什么时候用 | 一句示例 |
| --- | --- | --- |
| [writetaste-edit](writetaste-edit/SKILL.md) | 找出 AI 味、保留语气改稿 | “用 `writetaste-edit` 改下这段，保留口吻，不替我编细节。” |
| ↳ 记住取舍 | 改完后留下选择和理由，下次改稿先读 | “记住这次取舍：第二句我保留原文，因为数字比形容词有用。” |
| [writetaste-review](writetaste-review/SKILL.md) | 按平台写作、打分、判断能不能发 | “用 `writetaste-review` 审这篇掘金文章，先核事实和规则，再出分数。” |
| [writetaste-collect](writetaste-collect/SKILL.md) | 发现候选、复查热度、准备文章数据贡献 | “用 `writetaste-collect` 整理本周我提供的公开文章，先给候选和 PR 草稿，不推送。” |
| [writetaste-studio](writetaste-studio/SKILL.md) | 打开本地工作台、登记自己的发布、归档审稿报告 | “用 `writetaste-studio` 登记我的掘金链接，不抓正文。” |

## 怎么调用

在项目目录运行下面的命令，按提示选择 Skill 和客户端。安装器需要 Node.js 22.20+；不想使用安装器时，可按下文手动加载。

```sh
npx skills add https://writetaste.com
```

- **不安装也能用**：把对应 `SKILL.md` 的文件或链接交给 Agent，连同稿件、目标平台或允许采集的来源一起发，请它按该文件工作。
- **已有 Skills 功能**：把对应目录按客户端支持的方式安装或挂载，再在对话中按名称调用。文件夹名与 `name` 一致；客户端是否支持自动发现、快捷输入或目录安装，以该客户端说明为准。
- **要程序打分或生成榜单**：让 Agent 打开完整 [WriteTaste 仓库](https://github.com/h-yu-u/write-taste) 并在根目录执行脚本；单独安装 Skill 不包括代码、实时榜单、API、账号或定时任务。文字去 AI 味和记录取舍不需要仓库；没有仓库时，审稿按 Skill 自带的评分标准给人工意见，不出程序分。

## 在本机 Agent 中安装

先把完整 WriteTaste 仓库下载到本机并用客户端打开该目录；需要本地终端和文件读写权限。以 [Codex 的项目级 Skills](https://developers.openai.com/api/reference/cli) 为例，在仓库根目录运行：

```sh
mkdir -p .agents/skills
cp -R skills/writetaste-* .agents/skills/
```

这是 macOS/Linux 命令。也可以用文件管理器把需要的完整目录复制到 `.agents/skills/`。其他客户端按自己的安装规则复制同样的 Skill 目录。用新会话在此仓库里发：「用 `$writetaste-studio` 在本机打开作者工作台，先看演示。」更新仓库后重复制你已安装的 Skill。

**只安装 Skill 不会启动服务。** Studio 需要完整的 `studio/` 目录和本机 Node.js 20+；云端 Agent 的终端不能直接在你的电脑上起服务。也可以完全不装 Skill，按 [本地启动指南](../studio/README.md)运行。实际档案建议放在仓库外，已安装的 Skill 副本也不必提交。

创作与审稿的细节见 [Agent 手册](../docs/agents/README.md)。稿件和登录信息不应贴到公开仓库；Skills 不会因为被调用就自动发文或提交贡献。
