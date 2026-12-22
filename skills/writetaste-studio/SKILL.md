---
name: writetaste-studio
description: 用本地 WriteTaste Studio 管理作者画像、发布链接、热度与创作进度。用户想打开作者工作台、登记发布、导入审稿结果或整理写作证据时使用。
---

# WriteTaste Studio

Skill 整理档案，浏览器工作台只读展示。项目根目录需有 `studio/server.mjs` 和 `studio/README.md`。若只安装了本 Skill，定位用户解压的完整 Studio 包或含 Studio 的 WriteTaste 项目；找不到时说明缺少服务文件，不用云端服务代替。

## 打开工作台

1. 复用用户已指定的私有目录。没有档案时，可用虚构演示；用户要开始建档时，默认用仓库外的 `~/WriteTaste/profile`，不要复制示例或自动导入数据。
2. 在用户的本机环境、项目根目录执行以下命令。第二条在前台常驻，停止用 Ctrl+C。只有用户要求启动且执行环境正是用户本机时才代为启动；否则给用户命令，不把云端的回环地址当成他电脑上的服务。
   ```sh
   node studio/init-profile.mjs "$HOME/WriteTaste/profile"
   node studio/server.mjs --profile "$HOME/WriteTaste/profile"
   ```
3. 打开启动时打印的 `http://127.0.0.1:4177`。端口冲突使用 `--port 4178`，不停止别的服务。无档案只演示时，运行 `node studio/server.mjs`。验证页面或接口确实可访问后再报告已启动。

## 档案随写作走

先读项目的 `studio/README.md` 获取字段。只写用户明确要求登记的记录。

- **改稿**（`writetaste-edit`）：读作者允许使用的 `soul.md`。不要把改写建议反写为作者偏好，也不必为了改一篇稿先建档。用户说「记住这次取舍」时，把原句、改法、定稿和他说的理由追加到 `decisions.jsonl`，用 `node studio/decisions.mjs add <档案目录> <取舍.json>` 校验并写入。
- **审稿**（`writetaste-review`）：稿件用 `publication_id` 绑定平台版本（已有独立稿件 ID 时显式登记 `score_article_id`）。用户要求归档时，让评分 `article.id` 默认等于 `publication_id`，平台一致，并将评分用的完整正文原样存入 `article-evidence.jsonl`，把完整报告写入 `reviews.jsonl`，不要把审稿通过标成已发布。
- **登记发布**（`writetaste-studio`）：更新同一个平台版本的条目，不重复新建；同一作品跨平台使用共同的 `work_id`，每个平台分别建 `publication_id`。原文或摘录写入 `article-evidence.jsonl`；只给链接就只存链接，不猜文风。有来源和观察时间的互动量可另写 `metrics.jsonl`；访问失败不自动标成删除。
- **找参考**（`writetaste-collect`）：外部文章继续留在案例库，不进作者档案、不参与作者画像。

风格图按原创作品去重，显示有线索的篇数，不是质量分。只有用户主动要对照自述，才按 schema 补 `style-observations.jsonl`；先核对两段原文引证。写入后可刷新页面；完整性检查用实际 API 的 `warnings`，不要打印全部档案原文。

不登录代抓，不上传或推送档案，不发布文章，不做常驻采集。服务在本机不代表调用 Skill 的模型也在本机；原文不能离开设备时，由本地模型或人工维护私有档案。
