# X（推特）：采集方案

核对日期：**2026-12-22（北京时间）**。推荐做法：**有开发者权限时走官方 API 做观察，没有权限时只提交可分享的公开帖线索**。

- **发现与复抓**：用官方 [Recent Search](https://docs.x.com/x-api/posts/search-recent-posts) 按固定关键词和作者筛选最近 7 天的公开帖；同一批 Post ID 后续可走官方查询重查允许的 `public_metrics`。短帖、串文首帖和长文分开标记；不把串文内各帖的互动加到首帖。月、年榜依赖此前持续得到的可用快照；即使能搜历史帖子，也不代表能还原过去的互动量。见[搜索能力对照](https://docs.x.com/x-api/posts/search/introduction)。
- **登录与成本**：公开 API 查询用获准的开发者应用认证；不导入网页登录会话，不请求与采集无关的用户权限。调用前核对端点权限、费用和预算；无访问权限、遇限流或预算不足时停止自动拉取，保留手动分享方式。见[认证说明](https://docs.x.com/fundamentals/authentication/overview)与[API 计费](https://docs.x.com/x-api/getting-started/pricing)。
- **开源参考**：[X API v2 官方示例](https://github.com/xdevplatform/samples)。用 TypeScript 版 Recent Search、Post 查询与分页作为外部实现参考；有 SDK 也不代表获得权限、配额或可公开发布的数据许可。

仓库默认把允许分享的公开 Post ID 作为链接线索；不复制 API 返回的正文、账号资料或指标快照。只有明确具备相应再分发权限才提交真实快照；否则在许可范围内本地分析，不给公开仓库造出热榜。见[X Developer Policy 的 Content redistribution](https://docs.x.com/developer-terms/policy#content-redistribution)与[贡献说明](../../%E8%B4%A1%E7%8C%AE%E8%AF%B4%E6%98%8E.md)。
