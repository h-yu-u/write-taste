---
name: writetaste-start
description: 在用户自己的电脑上启动 WriteTaste（写作品味）本机应用并打开页面。用于“启动写作品味”“打开 WriteTaste”。只负责启动，不读取会话，也不代替用户选择来源或确认导入。
---

# 启动 WriteTaste

WriteTaste 在用户自己的电脑上运行，帮用户看看最近和 AI 聊了什么。请在用户要使用的那台电脑上执行；云端环境里的 127.0.0.1 不是用户的电脑，遇到这种情况请直接说明。

1. 运行 `node --version`。需要 Node.js 24 或更新版本；版本太低时，先看 nvm、fnm 等版本管理工具里有没有已装好的 24 或更新版本；有就只在这次命令里使用，例如 `nvm exec 24 npx …`，不改用户的默认版本。都没有时，告诉用户去 https://nodejs.org 安装，不要自行安装。
2. 启动并打开浏览器：

   ```sh
   npx --yes https://writetaste.com/releases/writetaste-2.0.0-preview.9.tgz start --open --json
   ```

3. 返回里有 `state`、`version` 和 `port`。状态正常时，告诉用户页面已经打开，由用户自己在页面里选择来源并确认导入。
4. 如果 `state` 是 `open-unavailable`，说明没能打开浏览器，请用户在自己的终端运行下面的命令，再把终端里的链接粘贴到同一台电脑的浏览器。链接只能用一次，不要让用户发到聊天里，也不要转述：

   ```sh
   npx --yes https://writetaste.com/releases/writetaste-2.0.0-preview.9.tgz start --foreground
   ```

停止时把命令里的 `start --open --json` 换成 `stop --json`。

不要打开、列举或转述用户的历史会话和 `~/.writetaste-v2` 里的内容。启动不代表用户同意导入，也不代表同意把内容发给任何工具。
