# 官网发布检查

Cloudflare Workers Builds 从 `main` 发布。构建根目录是仓库根目录；Worker 名称、兼容日期和静态资源目录写在根目录的 [`wrangler.jsonc`](../wrangler.jsonc)，不要在命令里重复。

| Cloudflare 设置 | 命令 | 作用 |
| --- | --- | --- |
| Deploy command | `npx wrangler deploy` | `main` 更新后发布到线上 |
| Preview command | `npx wrangler preview` | 其他分支生成预览，不影响线上 |

这两条命令在 Cloudflare 的 **Settings → Build** 里设置，不随仓库改变。Preview command 不要换成 `wrangler versions upload`：这个项目使用 [Worker Previews](https://developers.cloudflare.com/workers/previews/)，换掉后会报 Worker 名称不匹配。`wrangler.jsonc` 里的 `previews` 块可以为空，但不能删。

`public/_redirects` 中 Google 验证路径的 200 是内部改写，不是域名跳转。不要把仓库根目录或个人稿件当作静态资源发布。

## 更新应用

应用不发布到 npm。安装包放在 `public/releases/`，用户用 `npx` 直接从官网运行。仓库里保存的是打好的包，因为 Cloudflare 只上传文件，不执行构建。

1. 改 `app/package.json` 的版本号，并在 `app/` 里运行 `npm install --package-lock-only`。
2. 用 Node.js 24 运行：

   ```sh
   (cd app && npm ci)
   node scripts/build-release.mjs          # 构建并打包
   node scripts/build-release.mjs --check  # 只检查安装包和 app/ 是否一致
   ```

3. 把 `README.md`、`skills/writetaste-start/SKILL.md`、`public/start.html`、`public/llms.txt` 和首页结构化数据里的版本号改成新的。漏改时仓库测试会失败。
4. 重新打包 Skill。

`npx` 按网址缓存，已经上线的安装包不能改内容，也不要删除：旧 Skill 还会用旧网址。

## 从域名安装 Skill

`npx skills add https://writetaste.com` 会读取 `/.well-known/agent-skills/index.json`，再下载其中列出的 zip，并用 SHA-256 核对。这些文件由 `skills/` 生成，不要手动修改：

```sh
node scripts/build-skill-packages.mjs          # 重新打包
node scripts/build-skill-packages.mjs --check  # 只检查是否同步
```

## 搜索引擎和 AI 搜索

- 可收录的页面只有 `/`、五个展示页（`/now`、`/attention`、`/taste`、`/mirror`、`/journey`）、`/why`（初心）、`/start`、`/chat-history`（回看聊天记录）和 `/privacy`，都写在 `sitemap.xml` 里，并各有 canonical。
- 旧的 `/ai-taste/*` 没有对应的新内容，直接返回 404，不跳转到首页。Google 会把这类跳转当成软 404。
- `robots.txt` 允许所有抓取。`llms.txt` 用文字说明应用是什么、现在能用什么。改了功能范围，要同时改 `/start`、`llms.txt` 和 `README.md`。

## 合并前检查

PR 会运行仓库测试（Node 20 和 24）以及应用的构建、测试和安装包检查。自动发布发生在合并后。若要强制在测试通过前禁止合并，需要仓库管理员在 GitHub 的 `main` ruleset 中要求这些检查通过。

## Cloudflare 的 www 跳转

在 [Cloudflare Single Redirects](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/create-dashboard/) 为 `writetaste.com` 区域创建规则，保留现有的代理 DNS 和 Worker 域名绑定。

- 条件：`http.host eq "www.writetaste.com"`
- 动态目标：`concat("https://writetaste.com", http.request.uri.path)`
- 开启 Preserve query string。先用 302 验证，再改成 301。

部署和切换后验证：

```sh
curl -sS -D - -o /dev/null 'https://www.writetaste.com/sitemap.xml?from=seo&v=1'
curl -fsS 'https://writetaste.com/robots.txt'
curl -fsS 'https://writetaste.com/sitemap.xml'
curl -sS -D - -o /dev/null 'https://writetaste.com/googlef90681070b0dcecd.html'
curl -fsS 'https://writetaste.com/.well-known/agent-skills/index.json'
curl -sS -o /dev/null -w '%{http_code}\n' 'https://writetaste.com/ai-taste/check'
```

首个请求应返回 301，`Location` 保留 `/sitemap.xml?from=seo&v=1`。最后一个旧网址应返回 404。其余几项在主域名保持 200，且验证文件不能被重定向。检查实际响应的 robots 是否包含主域名 sitemap；仓库内容不能代替对 Cloudflare 输出的核验。
