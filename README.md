<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/assets/brand/writetaste-logo-night.svg">
  <img src="public/assets/brand/writetaste-logo.svg" width="280" alt="WriteTaste 写作品味">
</picture>

### 把注意力，还给自己。

写作品味整理你和 Claude Code、Codex 聊过的话，让你看见自己最近把注意力给了什么。<br>
开源免费，在你自己的电脑上运行，默认不上传。

[官网](https://writetaste.com/) · [初心](https://writetaste.com/why) · [使用说明](https://writetaste.com/start) · [隐私说明](https://writetaste.com/privacy) · [参与贡献](CONTRIBUTING.md)

[![测试状态](https://github.com/h-yu-u/write-taste/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/h-yu-u/write-taste/actions/workflows/ci.yml)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/writetaste-mirror-night.webp">
  <img src="docs/images/writetaste-mirror.webp" width="840" alt="镜子页：你有 2 晚聊到了深夜。今晚，你想把时间留给谁？下面是一片落在湖面的秋叶。">
</picture>

</div>

## 为什么叫写作品味

你写给 AI 的话，是**写作**。<br>
话里一次次的取舍，是**品味**。<br>
看清自己在意什么，才知道**注意力**该留给谁。

它没有打卡、提醒和红点，也不需要你每天打开。[读读做它的初心](https://writetaste.com/why)。

## 快速开始

需要 [Node.js](https://nodejs.org/) 24 或更新版本。在终端运行：

```sh
npx --yes https://writetaste.com/releases/writetaste-1.4.0.tgz start --open
```

浏览器会打开本机页面。选好要读取的来源，点“导入所选”。不想导入，也可以直接写随手记。

<details>
<summary><b>让 AI 助手帮你启动</b></summary>

<br>

先安装启动 Skill：

```sh
npx skills add https://writetaste.com -g
```

再对 Claude Code 或 Codex 说“启动写作品味”。Skill 只负责启动，不读取你的会话，也不替你确认导入。

</details>

<details>
<summary><b>停止和卸载</b></summary>

<br>

页面闲置 15 分钟后，服务会自己停止。也可以手动停止：

```sh
npx --yes https://writetaste.com/releases/writetaste-1.4.0.tgz stop
```

停止后删除 `~/.writetaste/`，导入的副本和随手记就都清除了。原始会话不受影响。

</details>

## 五个页面

**镜子**就是上面那张图：从最近一个月的记录里数出一件事，写明依据，再问你一个问题。另外四页是：

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/writetaste-attention-night.webp">
        <img src="docs/images/writetaste-attention.webp" alt="注意力页：近 30 天的会话画成一条河，按开发、设计、写作、生活、学习和工作分色">
      </picture>
      <p><b>注意力</b><br>近 7、30 或 90 天，每天聊了几段、聊的是什么。</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/writetaste-taste-night.webp">
        <img src="docs/images/writetaste-taste.webp" alt="品味页：简单、自然、清楚、好看、真实五个水彩色块，旁边是原话和日期">
      </picture>
      <p><b>品味</b><br>你明确提过的要求，附上原话和日期。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/writetaste-journey-night.webp">
        <img src="docs/images/writetaste-journey.webp" alt="足迹页：最近一个月画成一片沙庭，一行是一周，每块石头是有记录的一天，旁边是选中那天说过的话">
      </picture>
      <p><b>足迹</b><br>按周、月或年，回看聊过和写过什么。</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/writetaste-now-night.webp">
        <img src="docs/images/writetaste-now.webp" alt="此刻页：最近，你有好好关注自己吗？下面是写随手记的输入框">
      </picture>
      <p><b>此刻</b><br>写一条随手记，或者问问过去的自己。</p>
    </td>
  </tr>
</table>

<sub>截图来自本机应用，里面的会话和手记都是虚构的。</sub>

## 隐私

这些记录里可能有你最真实的样子，所以先说清楚它怎么处理：

- **读取**：只读你选中的来源，也就是 Claude Code 或 Codex 在本机的会话记录，不改动原始文件。
- **保留**：只留你发出的消息，不留 AI 的回答。保存前会尽量去掉密钥、邮箱和手机号，但不能保证全部识别。
- **存放**：放在本机的 `~/.writetaste/`，只有你的系统账户可以读取。数据库没有加密，建议打开系统的磁盘加密。
- **联网**：页面只在 `127.0.0.1` 提供，默认不发送任何会话和随手记。连接自己的 Claude Code 后，每次点“让 Claude Code 说说看”，才会发出页面上写明的那几句。
- **删除**：在设置里取消某个来源，对应的副本就会清除。

完整内容见[隐私说明](https://writetaste.com/privacy)。

## 目前的边界

有些事它现在做不到，或者做得还不够好：

- **主题只分六类**：开发、设计、写作、生活、学习、工作。按你话里的常见词在本机归类，难免有错，看不出来的算“未分类”。一段会话只算一个主题。
- **会话数不是时长**，一段会话无论长短都算一次。
- **品味只认常见的中文说法**，比如“简单一点”“别太啰嗦”，会有遗漏。
- **聊一聊按字找原话**，换个说法可能找不到。连接 Claude Code 让它回答还在试用，暂时不能用 Codex 或其他 AI。
- **还不会提炼偏好和经历**，这需要 AI 分析，没有开放。

遇到问题或有想法，欢迎[提 Issue](https://github.com/h-yu-u/write-taste/issues)。请不要贴出自己的会话内容。

## 开发

```sh
git clone https://github.com/h-yu-u/write-taste.git
cd write-taste/app
npm ci
npm run build
node bin/writetaste.mjs start --open
```

界面用 Vue 3 和 Vite，本机服务用 Hono 和 Node.js 自带的 SQLite。

| 目录 | 内容 |
| --- | --- |
| [`app/`](app/README.md) | 本机应用：命令行、服务和界面 |
| [`public/`](public) | 官网和应用安装包，由 Cloudflare 发布 |
| [`skills/`](skills) | 启动应用的 Skill |
| [`scripts/`](scripts) | 打包安装包、Skill、示例窗口和官网字体 |
| [`docs/`](docs/deployment.md) | 官网发布说明 |

提交改动前，请先看[贡献指南](CONTRIBUTING.md)。

## 许可

[MIT](LICENSE)
