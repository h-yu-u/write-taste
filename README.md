# WriteTaste

WriteTaste 帮作者发现、培养并保留自己的写作品味。项目包含静态品牌首页、可调用的 Agent Skills，以及审稿和文章热度处理工具。

```text
.
├── public/                         # 唯一的网站发布目录
│   ├── index.html                 # 首页
│   ├── favicon.ico                # 标签页图标（兼容格式）
│   ├── favicon.svg                # 标签页图标（矢量）
│   └── assets/
│       └── brand/
│           ├── writetaste-logo.svg # 导航栏横版 Logo
│           └── writetaste-mark.svg # 独立品牌符号
├── docs/                           # 产品与 Agent 手册
├── scripts/                        # 评分、观测归并与热榜工具
└── skills/                         # 可直接调用的 Agent Skills
```

- [网站首页](public/index.html)：直接在浏览器打开，不需要安装依赖或构建。
- [文档目录](docs/README.md)：产品方向、编辑原则、写作分类和素材拆分规范。
- [WriteTaste Skills](skills/README.md)：直接调用去 AI 味、创作审稿或文章采集。
- [贡献说明](贡献说明.md)：用 Agent 采集文章观测，验证后通过 PR 提交。
- 后续托管时只发布 `public/`，不要把仓库根目录作为发布目录。当前仓库未添加自动部署配置。
- 个人偏好、未公开草稿与原始素材不要放进公开仓库。
