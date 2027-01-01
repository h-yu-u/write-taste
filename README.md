<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/assets/brand/writetaste-logo-night.svg">
  <img src="public/assets/brand/writetaste-logo.svg" width="260" alt="WriteTaste 写作品味">
</picture>

**把注意力，还给自己。**

[官网](https://writetaste.com/) · [使用说明](https://writetaste.com/start) · [隐私说明](https://writetaste.com/privacy) · [参与贡献](CONTRIBUTING.md)

<a href="https://writetaste.com/"><img src="docs/images/writetaste-home.webp" width="880" alt="WriteTaste 官网首屏，纸色背景、湖边日出和复制 Skill 指令入口"></a>

</div>

写作品味在你自己的电脑上运行。它把你和 Claude Code、Codex 聊过的会话整理成每天的记录，让你看到注意力的流向，也给此刻留个地方写随手记。默认只在本机统计，内容不上传。

## 开始使用

需要 Node.js 24 或更新版本。

安装启动 Skill，再对能在你电脑上运行命令的 AI 助手说“启动写作品味”：

```sh
npx skills add https://writetaste.com -g
```

或者直接在终端启动：

```sh
npx --yes https://writetaste.com/releases/writetaste-2.0.0-preview.12.tgz start --open
```

默认数据保存在本机的 `~/.writetaste/`。详细步骤见[使用说明](https://writetaste.com/start)。

## 看看界面

以下是官网的可操作示例，用的是**虚构数据**。本机版的注意力目前按会话来源分色；下图的四主题河流是官网演示，不代表本机已经开放主题分析。

| [注意力](https://writetaste.com/attention) | [足迹](https://writetaste.com/journey) |
| --- | --- |
| <img src="docs/images/writetaste-attention.webp" width="440" alt="官网注意力示例，研发效率、产品探索、阅读和生活四条河流色带"> | <img src="docs/images/writetaste-journey.webp" width="440" alt="官网足迹示例，细木纹的年轮、记录圆点和选中那天的详情"> |

- **此刻**：写随手记，只存在本机，也可以删除。
- **注意力**：看近 7、30 或 90 天每天聊了多少段，不把会话数当成时长。
- **品味**：看自己明确提过的要求，附原话和日期。
- **镜子**：打开只见最近一个月的一条观察，再用随手记回答一个问题。
- **足迹**：按周、月或年回看曾经聊过、写过什么。

## 仓库里有什么

| 目录 | 内容 |
| --- | --- |
| [`app/`](app/README.md) | 在本机运行的应用 |
| `public/` | 官网，由 Cloudflare 发布 |
| `public/releases/` | 本机应用安装包 |
| `skills/` | 启动应用的 Skill |
| `scripts/` | 打包安装包、Skill 和官网字体 |
| [`docs/deployment.md`](docs/deployment.md) | 官网发布说明 |

## 许可

代码使用 [MIT](LICENSE)，思源宋体使用 [SIL OFL 1.1](public/fonts/OFL.txt)。
