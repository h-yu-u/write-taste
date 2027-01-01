// 按用户自己话里的常见词，把一段会话归到一个主题。只在本机运行，不调用 AI。
// 归不出来就留空，不硬猜。每类的前一组词能单独说明主题，后一组只作旁证。
const rules=[
  ['开发',
    '代码|编程|报错|接口|函数|脚本|数据库|服务器|前端|后端|部署|重构|编译|调试|单测|单元测试|回归测试|跑测试|测试用例|仓库|分支|合并请求|提交代码|依赖包|命令行|终端|缓存|线程|进程|并发|异步|正则|爬虫|算法|架构|组件|框架|变量|数组|字段|类型错误|空指针|内存泄漏|日志|端口|域名|小程序|开发环境|打包|C ?语言|线上环境|抓包|'+
    '(?<![a-z])(?:bugs?|debug|code|coding|api|sdk|cli|npm|npx|pnpm|git|github|gitlab|commit|merge|rebase|pull request|prs?|ci|docker|k8s|linux|ubuntu|nginx|sql|mysql|redis|sqlite|json|yaml|html|css|javascript|typescript|js|ts|jsx|tsx|node|react|vue|vite|webpack|python|java|golang|rust|c\\+\\+|c#|php|swift|kotlin|flutter|qt|opencv|pandas|numpy|torch|spark|lua|regex|deploy|refactor|lint|backend|frontend|endpoint|database|schema|migration|worker|cloudflare|localhost|stack ?trace|exception|function|unit tests?|tests? (?:fail|pass)\\w*|failing tests?|worktree|repo(?:sitory)?|codebase)(?![a-z])|'+
    '\\.(?:m?js|tsx?|jsx|vue|py|go|rs|java|cs|cpp|sh|sql|json|ya?ml|toml|css|html)(?![a-z])|\\w\\(\\)|=>|(?:^|\\n)\\s*(?:import|from|const|let|def|class|function) \\w',
    '程序|软件|系统|配置|安装|升级|修复|实现|版本|文件|运行|启动|测试|脚手架|插件|模块|(?<![a-z])(?:fix|build|install|run|implement|error|config|file|script)(?![a-z])'],
  ['设计',
    '排版|配色|字体|字号|布局|视觉|界面|交互|原型|设计稿|设计图|图标|插画|海报|封面|动效|留白|圆角|深色模式|首页|官网|落地页|按钮|间距|对齐|用户体验|产品设计|需求文档|产品需求|用户需求|'+
    '(?<![a-z])(?:logo|ui|ux|figma|banner|layout|typography|wireframe|mockup|prototype|landing page|dark mode|redesign|whitespace|nicer)(?![a-z])',
    '设计|好看|美观|页面|产品|颜色|样式|风格|图片|(?<![a-z])(?:design|style|page|color|icon)(?![a-z])'],
  ['写作',
    '文案|文章|作文|润色|改写|扩写|缩写|续写|措辞|错别字|换个(?:表述|表达|说法|例子)|公众号文章|推文|朋友圈|小说|剧本|话剧|诗|散文|故事|演讲稿|发言稿|稿子|初稿|翻译|译成|读后感|观后感|心得体会|学习心得|检讨|申请书|邀请函|感谢信|[这那]封邮件|[写回]邮件|[这那]段话|改短|翻成|写(?:一?[篇封段首]|[0-9一二两三四五六七八九十]+篇)|'+
    '(?<![a-z])(?:essay|blog post|article|copywriting|proofread|translate|translation|rewrite (?:this|the) (?:text|paragraph|sentence)|newsletter|poem|story)(?![a-z])',
    '标题|段落|语句|语气|表达|表述|啰嗦|字数|文字|开头|结尾|(?<![a-z])(?:draft|wording|paragraph|tone|readme)(?![a-z])'],
  ['生活',
    '旅游|旅行|机票|酒店|景点|周边游|做饭|菜谱|晚饭|早餐|好吃|减肥|健身|跑步|马拉松|睡眠|睡不[好着]|失眠|养生|头疼|熬夜|感冒|医院|看病|治疗|体检|孩子|宝宝|爸妈|父母|妈妈|爸爸|老婆|老公|男朋友|女朋友|男友|女友|朋友聚会|结婚|吵架|分手|恋爱|礼物|生日|租房|买房|房贷|搬家|装修|猫|狗|电影|追剧|游戏推荐|周末|假期|签证|焦虑|难过|孤独|压力大|迷茫|(?:好|太|很|有点|真)累|不想上班|心情|适合去|去哪玩|人生|八字|星座|好玩的|天气|'+
    '(?<![a-z])(?:recipe|travel|trip|vacation|workout|sleep|my (?:kids?|wife|husband|mom|dad|parents|girlfriend|boyfriend)|birthday|gift|anxious|lonely)(?![a-z])',
    '喜欢|吃|喝|家里|回家|朋友|生活|手机|衣服|头发|买'],
  ['学习',
    '原理|概念|定义|入门|教程|课程|论文|文献|考试|复习|备考|题目|作业|知识点|学习|背单词|语法|读书|书单|[这那]本书|历史上|哲学|理论|'+
    '(?<![a-z])(?:tutorial|learn|explain|concept|paper|homework|exam)(?![a-z])',
    '是什么|什么是|什么意思|为什么|为啥|怎么理解|解释|区别|介绍|关系|(?<![a-z])(?:what is|why does|how does|difference between)(?![a-z])'],
  ['工作',
    '周报|日报|月报|年终|总结报告|工作总结|汇报|会议|客户|合同|报价|招标|投标|预算|绩效|面试|简历|招聘|应聘|求职|同事|老板|领导|出差|排期|项目管理|市场分析|竞品|销售|供应商|采购|财务|审计|合规|商业计划|融资|公文|通报|调研|定价|'+
    '(?<![a-z])(?:resume|interview|meeting|stakeholders?|roadmap|okrs?|kpis?|invoice|client|sales|marketing|ppt)(?![a-z])',
    '工作|公司|企业|项目|计划|方案|报告|公告|业务|行业|运营']
].map(([label,strong,weak])=>({label,strong:new RegExp(strong,'gi'),weak:new RegExp(weak,'i')}));

export const topicNames=rules.map(r=>r.label);
const order=['写作','设计','生活','工作','开发','学习'];

// messages 按时间先后排列。第一句通常交代要做什么，算两份；每句只看开头，贴进来的长材料不左右结果。
export function topicOf(messages){
  const score=new Map();
  messages.forEach((body,i)=>{
    const text=body.slice(0,300), times=i?1:2;
    for(const {label,strong,weak} of rules){
      const hits=Math.min(3,new Set((text.match(strong)??[]).map(x=>x.toLowerCase())).size)*3+(weak.test(text)?1:0);
      if(hits)score.set(label,(score.get(label)??0)+hits*times);
    }
  });
  // 分数一样时，先认要做的事（写、设计），最后才认“学习”这种问法。
  const first=[...score].sort((a,b)=>b[1]-a[1]||order.indexOf(a[0])-order.indexOf(b[0]))[0];
  return first?.[1]>=2?first[0]:null;
}
