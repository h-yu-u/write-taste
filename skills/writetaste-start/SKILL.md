---
name: writetaste-start
description: 在用户指定的电脑上启动 WriteTaste V2 本机应用，打开设置或「此刻」。适用于“启动写作品味”“打开 WriteTaste V2”，不代替用户扫描会话、选择来源、确认导入或授权推理。
---

# 启动 WriteTaste V2

在用户要运行的电脑上执行，不把云端的 127.0.0.1 当作用户电脑。不要打开、读取、列举或转交任何历史会话或数据库内容。

- 优先用用户已安装且可确认版本的 CLI：`writetaste start --open --json`。只读返回的状态、版本和端口。
- 本仓库预览版可以在经用户确认的 Git checkout 或安装包中使用。在仓库的 `v2/` 目录，使用 Node.js 24 执行 `npm ci && npm run build`，再运行 `node bin/writetaste.mjs start --open --json`。
- 如果找不到已安装版本和可信 checkout，明确说当前预览版需要仓库源代码；不要猜测包名、下载地址或执行远端脚本文本。若环境不能打开浏览器，请让用户在目标电脑终端运行 `writetaste start --foreground`；不要在聊天里转发任何一次性链接。
- 告诉用户在本机页面自行选来源、推理工具与授权。只启动，不代表同意导入或外发。
