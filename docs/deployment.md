# 官网发布检查

Cloudflare Workers Builds 从 `main` 发布。构建根目录是仓库根目录；Worker 名称、兼容日期和静态资源目录写在根目录的 [`wrangler.jsonc`](../wrangler.jsonc)，不要在命令里重复。

| Cloudflare 设置 | 命令 | 作用 |
| --- | --- | --- |
| Deploy command | `npx wrangler deploy` | `main` 更新后发布到线上 |
| Preview command | `npx wrangler preview` | 其他分支生成预览，不影响线上 |

这两条命令在 Cloudflare 的 **Settings → Build** 里设置，不随仓库改变。Preview command 不要换成 `wrangler versions upload`：这个项目使用 [Worker Previews](https://developers.cloudflare.com/workers/previews/)，换掉后会报 Worker 名称不匹配。`wrangler.jsonc` 里的 `previews` 块可以为空，但不能删。

`public/_redirects` 中 Google 验证路径的 200 是内部改写，不是域名跳转。不要把仓库根目录或作者档案当作静态资源发布。

## 从域名安装 Skills

`npx skills add https://writetaste.com` 会读取 `/.well-known/agent-skills/index.json`，再下载其中列出的 zip，并用 SHA-256 核对。这些文件由 `skills/` 生成，不要手动修改：

```sh
node scripts/build-skill-packages.mjs          # 重新打包
node scripts/build-skill-packages.mjs --check  # 只检查是否同步
```

改了 Skill 却没有重新打包，仓库测试会失败。线上版本以 `main` 最近一次发布为准。

## 合并前检查

`Node regression` 在 PR 上运行 Node 20 和 24 的仓库测试。自动构建发生在合并后。若要强制在测试通过前禁止合并，需要仓库管理员在 GitHub 的 `main` ruleset 中要求这两个状态检查通过；只提交 workflow 不会自动启用合并门禁。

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
```

首个请求应返回 301，`Location` 保留 `/sitemap.xml?from=seo&v=1`。其余四项在主域名保持 200，且验证文件不能被重定向。检查实际响应的 robots 是否包含主域名 sitemap；仓库内容不能代替对 Cloudflare 输出的核验。
