// 查证的说法：从哪些规则库来、怎么数。候选说法和数法在看到语料结果之前写好，改过的地方在下面注明。
// 名单规则：13 个中文去 AI 味规则库里，至少 4 家明确表态的说法全部收进来，不挑好推翻的。
export const CHECKED = '2026-12-24';

// 立场登记自各家当时公开的规则文件；commit 是登记时的版本。
export const RULE_SETS = {
  HW: { repo: 'KKKKhazix/human-writing', commit: '288297b' },
  QA: { repo: 'LifelongLazyLearner/qu-ai-wei', commit: '7489e16' },
  SR: { repo: 'MrGeDiao/shuorenhua', commit: '74358ec' },
  DP: { repo: 'OUBIGFA/De-AI-Prompt-Enhancer-Writer-Booster-SKILL', commit: '962f9ae' },
  ST: { repo: 'Raymondhou0917/speak-human-tw', commit: 'b82bfc2' },
  AF: { repo: 'hylarucoder/ai-flavor-remover', commit: '9193867' },
  LF: { repo: 'larashero3-dotcom/lieflat-less-ai-tone', commit: 'fe77df0' },
  CH: { repo: 'non-convex/chinese-humanizer', commit: '8136d10' },
  CA: { repo: 'Wechat-ggGitHub/chinese-ai-humanizer', commit: '4a42f38' },
  HZ: { repo: 'op7418/Humanizer-zh', commit: 'f4518a8' },
  RW: { repo: 'orange2ai/renwei-writing', commit: 'c656688' },
  S1: { repo: 'pencil20388-eng/stop-slop-zh', commit: 'fb45e0c' },
  S2: { repo: 'wdkang123/stop-slop-zh', commit: '41f853d' },
};

// stance：fix 要删或少用；depends 看情况；keep 别改，或实测后不当规则。
// common 是几乎每篇都有的字和标点，不能因为题目里也有就跳过那篇。atLeast 是网页上“出现过”的起算次数。
// 看过结果后改了两处：“的”原先数全部，改成一句三个以上，更贴近规则原话；补上 common，否则含问号的题目会让整篇被跳过。
export const CLAIMS = [
  { id: 'notbut', label: '“不是……而是……”', pattern: /(?:不是|并非)[^。！？\n]{1,40}而是/g, stance: { fix: 'HW DP LF CH CA RW', depends: 'QA SR ST HZ' } },
  { id: 'notonly', label: '“不仅……更……”', pattern: /不仅[^。！？\n]{1,40}(?:更|还|也)/g, stance: { fix: 'HW SR DP ST HZ S2', depends: 'QA', keep: 'LF' } },
  { id: 'three', label: '一口气并列三项', pattern: /[\u4e00-\u9fff]{2,6}、[\u4e00-\u9fff]{2,6}(?:、|和|与|以及)[\u4e00-\u9fff]{2,6}/g, atLeast: 3, stance: { fix: 'HW SR DP ST LF CH CA RW S2', depends: 'QA HZ' } },
  { id: 'rhythm', label: '句子长短太齐', even: true, stance: { fix: 'HW QA DP AF CH S1', keep: 'LF HZ' } },
  { id: 'spoken', label: '句尾不用“吧、呢、啊”', pattern: /[吧呢啊嘛][。，！？\n~…]/g, less: true, common: true, stance: { depends: 'ST', keep: 'DP RW S1' } },
  { id: 'quote', label: '引号太多', pattern: /[“「『]|"[^"\n]{1,40}"/g, atLeast: 3, common: true, stance: { fix: 'CA S1', depends: 'QA SR DP LF' } },
  { id: 'colon', label: '冒号太多', pattern: /[：:](?!\/\/|\d)/g, atLeast: 3, common: true, stance: { fix: 'HW CH S1', depends: 'DP LF' } },
  { id: 'however', label: '“然而”', pattern: /然而/g, stance: { fix: 'HW DP ST LF', depends: 'QA' } },
  { id: 'sum', label: '“总之、综上所述”', pattern: /总之|综上|总的来说|总而言之/g, stance: { fix: 'HW ST CH S1', depends: 'DP HZ', keep: 'LF' } },
  { id: 'hope', label: '“希望对你有帮助”', pattern: /希望[^。！？\n]{0,14}(?:帮助|有用|帮到)/g, stance: { fix: 'DP ST CH HZ' } },
  { id: 'notable', label: '“值得注意的是”', pattern: /值得注意|值得一提|需要注意的是|需要指出/g, stance: { fix: 'HW SR ST AF CH RW S1', depends: 'QA DP', keep: 'LF' } },
  { id: 'loop', label: '“闭环、抓手、底层逻辑”', pattern: /闭环|抓手|底层逻辑/g, stance: { fix: 'HW DP ST CH S2', depends: 'QA SR HZ', keep: 'LF' } },
  { id: 'empower', label: '“赋能”', pattern: /赋能/g, stance: { fix: 'HW ST CH', depends: 'QA SR DP HZ', keep: 'LF' } },
  { id: 'expert', label: '“专家认为、研究表明”', pattern: /专家(?:认为|指出|表示)|研究(?:表明|显示|发现)|业内人士/g, stance: { fix: 'DP ST', depends: 'SR HZ' } },
  { id: 'goodq', label: '“好问题、当然可以”', pattern: /好问题|很好的问题|当然可以|当然！/g, stance: { fix: 'DP ST CH HZ' } },
  { id: 'actually', label: '“其实”', pattern: /其实/g, stance: { fix: 'CH S2', depends: 'HW ST', keep: 'DP' } },
  { id: 'de', label: '一句里好几个“的”', pattern: /的[^，。！？；：\n的]{1,12}的[^，。！？；：\n的]{1,12}的/g, common: true, stance: { fix: 'HW HZ', depends: 'QA LF' } },
  { id: 'besides', label: '“此外、另外”', pattern: /此外|另外/g, stance: { fix: 'HW DP ST LF', depends: 'QA' } },
  { id: 'dash', label: '破折号', pattern: /—+/g, common: true, stance: { fix: 'HW ST CH CA RW S1', depends: 'QA DP LF HZ' } },
  { id: 'passive', label: '“被”字句', pattern: /被/g, common: true, stance: { fix: 'AF', depends: 'QA DP HZ', keep: 'LF' } },
  { id: 'carry', label: '“进行”加动词', pattern: /进行(?:了|着)?[\u4e00-\u9fff]{2}/g, stance: { fix: 'HW DP', depends: 'QA HZ', keep: 'LF' } },
  { id: 'along', label: '“随着……的发展”', pattern: /随着[^。！？\n]{1,24}(?:发展|进步|普及|到来)/g, stance: { fix: 'CH S1', depends: 'QA DP HZ' } },
  { id: 'maybe', label: '“可能、或许”太多', pattern: /可能|或许|也许|一定程度上/g, common: true, stance: { fix: 'HW HZ', depends: 'DP', keep: 'LF' } },
  { id: 'first', label: '“首先、其次”', pattern: /首先|其次/g, stance: { fix: 'HW DP ST AF S1', depends: 'QA HZ', keep: 'LF' } },
  { id: 'question', label: '设问句', pattern: /[？?]/g, common: true, stance: { fix: 'ST CA', depends: 'QA SR', keep: 'DP AF LF' } },
  { id: 'metaphor', label: '“如同、仿佛、就像”', pattern: /如同|仿佛|宛如|犹如|就像|好比/g, stance: { fix: 'SR CA', depends: 'HW ST CH HZ', keep: 'QA LF' } },
  { id: 'person', label: '没有“我”', pattern: /我(?!们)/g, less: true, common: true, stance: { fix: 'DP ST', depends: 'HZ', keep: 'QA SR' } },
  { id: 'today', label: '“在当今……时代”', pattern: /在当今|当今(?:社会|时代|世界)|在这个[^。！？\n]{1,12}时代/g, stance: { fix: 'HW ST CH HZ S1' } },
  { id: 'essence', label: '“本质上、归根结底”', pattern: /本质上|本质是|归根结底|归根到底/g, stance: { fix: 'ST CH S1', depends: 'QA DP' } },
  { id: 'list', label: '列表和小标题太多', format: true, stance: { fix: 'ST AF', depends: 'QA SR DP CH', keep: 'LF' } },
  { id: 'bold', label: '加粗太多', format: true, stance: { fix: 'SR DP ST CH HZ', depends: 'QA' } },
];

// 误伤对照。流行说法是查完以后挑的六样，用来说明“见词就删”会怎样，不是某一家的规则。
export const POPULAR = [/—+/g, /其实/g, /此外|另外/g, /首先|其次/g, /被/g, /赋能|闭环|抓手|底层逻辑/g];
// 和 writetaste-edit 的对照表、粘贴检查一致。出现多少才动，用 check.mjs 的 HABIT_LINE。
export const HABITS = [/(?:不是|并非)[^。！？\n]{1,40}而是/g, /不仅[^。！？\n]{1,40}(?:更|还|也)/g, /核心/g, /维度/g];
