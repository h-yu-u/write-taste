<div align="center">

# WriteTaste 写作品味

**把注意力，还给自己。**

[官网](https://writetaste.com/) · [使用说明](https://writetaste.com/start) · [隐私说明](https://writetaste.com/privacy) · [参与贡献](CONTRIBUTING.md)

<img src="public/assets/app-attention.webp" width="800" alt="写作品味的“注意力”页面，图里是虚构的示例数据">

</div>

写作品味在你自己的电脑上运行。它读取你和 Claude Code、Codex 聊过的会话，按来源显示每天各聊了多少段，也可以写随手记。当前版本不会把内容发送到任何地方。上图是虚构的示例数据。

## 开始使用

目前只在 macOS 上验证过，需要 Node.js 24 或更新版本。

安装启动 Skill，然后对能在你电脑上运行命令的 AI 助手说“启动写作品味”：

```sh
npx skills add https://writetaste.com -g
```

也可以直接在终端启动：

```sh
npx --yes https://writetaste.com/releases/writetaste-2.0.0-preview.10.tgz start --open
```

默认数据保存在本机的 `~/.writetaste/`。

## 现在能用什么

- 导入本机的 Claude Code 和 Codex 会话，不改动原始文件。
- 查看近 7、30 或 90 天每天的会话数量。
- 在品味里看自己明确提过的要求，附原话和日期。
- 在镜子里看最近两周的变化，再用随手记回答自己。
- 按周、月或年回看足迹：哪些日子聊过、写过什么。
- 写随手记和删除随手记。

按主题归类、提炼偏好和经历，以及聊一聊需要 AI 分析，还没有开放。

## 仓库里有什么

| 目录 | 内容 |
| --- | --- |
| [`app/`](app/README.md) | 在本机运行的应用 |
| `public/` | 官网，由 Cloudflare 直接发布 |
| `public/releases/` | 从 `app/` 打出来的安装包 |
| `skills/` | 启动应用的 Skill |
| `scripts/` | 打包安装包、Skill 和官网字体 |
| [`docs/deployment.md`](docs/deployment.md) | 官网怎样发布 |

以前的“去 AI 味”查证页面和改稿 Skills 已经下线，最后一版在 [`a360871`](https://github.com/h-yu-u/write-taste/tree/a360871)。

## 许可

代码使用 [MIT](LICENSE)，思源宋体使用 [SIL OFL 1.1](public/fonts/OFL.txt)。
