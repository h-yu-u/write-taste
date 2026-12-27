# 贡献指南

请从最新 `main` 建分支，通过 PR 说明改动和验证结果。提 Issue 或 PR 时，不要贴出真实的会话内容。

- 改了 `app/`：先改 `app/package.json` 的版本号，再按[发布说明](docs/deployment.md#更新应用)重新打包。
- 改了 `skills/`：运行 `node scripts/build-skill-packages.mjs`。
- 改了 `app/web/`、`app/server/` 或 `app/demo/`：运行 `node scripts/build-demo.mjs`，更新官网“看看里面”的示例窗口。示例数据必须是虚构的。
- 改了官网文字或示例窗口：运行 `python3 scripts/build-fonts.py`，否则新出现的字会用系统字体显示。
- 换了水彩插画：运行 `python3 scripts/build-night-art.py`，重新生成暗色模式用的夜景版。
- 提交前运行 `node --test tests/*.test.mjs`，改了应用再到 `app/` 里运行 `npm test`。
