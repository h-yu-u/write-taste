// 月报和查证页共用的页头、页脚和横条。品牌、主题切换取自首页，首页改了这里跟着变。
export const SITE = 'https://writetaste.com';
export const escape = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

function part(html, start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error('首页结构变了，找不到 ' + start);
  return html.slice(from, to + end.length);
}

// 一根横条。数字直接写在旁边，名称留给读屏，不靠颜色分辨。
export const bar = (kind, name, share, text) => `<span class="bar ${kind}"><span class="sr">${name} </span><i style="width:${(share * 100).toFixed(1)}%"></i><b>${text}</b></span>`;

export function shell({ home, url, title, fullTitle, description, published, note, credit, main }) {
  const jsonLd = { '@context': 'https://schema.org', '@type': 'Article', headline: title, description, url, inLanguage: 'zh-CN', datePublished: published, author: { '@type': 'Organization', name: 'WriteTaste', url: SITE + '/' }, image: SITE + '/assets/brand/writetaste-share.png' };
  return `<!doctype html>
<html lang="zh-CN">
<!-- 由 scripts/build-ai-taste.mjs 生成，${note} -->
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${home.match(/<meta name="color-scheme"[^>]+>/)[0]}
  ${home.match(/<meta name="theme-color"[^>]+>/g).join('\n  ')}
  <title>${fullTitle} | WriteTaste</title>
  <meta name="description" content="${description}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${fullTitle}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${url}">
  <meta property="og:site_name" content="WriteTaste">
  <meta property="og:locale" content="zh_CN">
  <meta property="og:image" content="${SITE}/assets/brand/writetaste-share.png">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <link rel="canonical" href="${url}">
  <link rel="icon" href="../favicon.ico" sizes="any">
  <link rel="icon" href="../assets/brand/writetaste-mark.svg" type="image/svg+xml">
  ${part(home, '<script>try{var t=localStorage', '</script>')}
  <link rel="stylesheet" href="../home.css">
  <link rel="stylesheet" href="./report.css">
  <noscript><style>.appearance,.theme-cycle{display:none}</style></noscript>
  <script type="module" src="../theme.js"></script>
</head>
<body id="top">
  <a class="skip" href="#content">跳到正文</a>
  <header class="masthead shell">
    ${part(home, '<a class="identity" href="./"', '</a>').replace('href="./"', 'href="../"')}
    ${part(home, '<details class="appearance">', '</details>')}
    ${part(home, '<button type="button" class="theme-cycle"', '</button>')}
  </header>

  <main id="content" class="report shell">
${main}
  </main>
  <footer class="footer shell"><span>© 2026 WriteTaste · ${credit}</span><div><a href="../">首页</a><a href="https://github.com/h-yu-u/write-taste">GitHub</a><a href="#top">回到顶部</a></div></footer>
</body>
</html>
`;
}
