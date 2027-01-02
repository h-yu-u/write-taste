// 官网展示用的示例数据：人物和内容都是虚构的。界面里的数字由应用自己的统计代码算出来，不手写。
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { taste, mirror, journey, past } from '../server/views.mjs';
import { recall } from '../server/recall.mjs';
import { checkAnswer } from '../server/ask.mjs';
import { answers } from './answers.mjs';
import { OPEN } from '../server/open.mjs';
import { topicAttention } from './topic-data.mjs';

const tz='Asia/Shanghai', time=(day,hour=10,minute=0)=>Date.parse(`2026-${day}T${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}:00+08:00`);
export const now=time('12-27',20);

// 这个人在业余时间做一个叫“小满”的家庭菜谱本。每行：日期、时刻、那天聊得最多的一段里说的第一句话。
const story=`
01-10 20 想做一个记录家里菜谱的小工具，从哪里开始
01-24 21 妈妈的菜谱都是“少许”“适量”，怎么记下来
02-07 15 过年回家拍了三十多张菜谱照片，先整理成文字
02-21 20 先不要做账号，简单一点，能存能找就行
03-07 14 给菜谱本起名字，想用一个节气
03-21 21 就叫小满吧，帮我想想首页放什么
04-11 16 菜谱页读起来像说明书，希望读起来更自然
04-25 20 食材用量按人数换算，帮我写一下
05-09 10 小满那天想把第一版发给家里人
05-20 21 第一版发到家庭群了，妈妈说字太小
05-30 15 字号调大以后，手机上的排版乱了
06-13 20 爸爸想按“今天冰箱里有什么”来找菜
06-27 16 搜索结果太多了，怎么排更清楚
07-11 21 这个月不加新功能，只修大家说不好用的地方
07-25 15 做饭的时候手是湿的，屏幕怎么才能不熄
08-08 10 去海边一周，出发前把备份做好
08-22 20 旅行时记了几道当地的菜，帮我整理成菜谱
09-05 15 有朋友也想用，要不要开放给别人
09-19 21 想清楚了，先只给认识的人用
10-01 10 假期第一天，把菜谱按季节分一下
10-03 15 秋天的菜单想要好看一点的封面
10-06 20 给朋友写一页使用说明，别写得像产品文档
10-09 21 朋友说找不到保存按钮，帮我看看
10-12 20 保存失败的时候应该怎么告诉大家
10-15 21 不要瞎编营养数据，没有来源就留空
10-18 15 周末试着把奶奶的腌萝卜写成步骤
10-20 20 步骤里的火候再写清楚一点
10-23 21 图片太大，打开要等很久
10-26 20 压缩以后照片发灰了，换一种办法
10-29 21 要不要加评论，我有点犹豫
10-31 14 决定不加评论，只留一个“做过了”
11-02 20 “做过了”点完以后应该有什么变化
11-04 21 冬天的菜单先列十道汤
11-06 20 帮我检查换算人数时的小数
11-08 15 周末做了萝卜牛腩，顺手改了三处步骤
11-10 21 首页的话有点多，介绍写得简洁一些
11-12 20 不确定的地方直接说不确定，不要瞎编
11-14 16 妈妈想语音说菜谱，这个难不难做
11-16 21 语音识别把“焯水”听成了“抄水”
11-18 20 方言里的菜名怎么处理
11-20 21 先做成说完可以自己改，别太复杂
11-22 15 妈妈自己录了第一道菜，步骤有点跳
11-24 20 把跳过的步骤标出来，让她来补
11-26 21 这段提示说人话，妈妈看得懂就行
11-28 15 想把今年做过的菜排成一本小册子
11-30 20 册子的目录按月份还是按人来排
12-01 21 决定按人来排，每个人最爱的三道菜
12-02 20 爸爸的三道菜都是红烧，怎么办
12-03 21 册子封面好看一点，不要太花
12-04 20 纸张和字号，适合老人看的是多大
12-06 15 周末给奶奶打电话，问清楚腌萝卜放多少盐
12-07 21 把奶奶的原话留在菜谱旁边
12-08 20 每道菜的介绍别写得像广告
12-09 21 目录说明再写清楚一点，奶奶也要能看懂
12-11 20 第一次试印，绿色偏得很厉害
12-13 15 改了颜色，再对一遍错别字
12-14 21 有没有更快的办法检查一百多页
12-15 20 目录的页码对不上，尽快帮我找原因
12-16 23 印刷前最后一遍，每一页都再看一次
12-17 21 文件交给打印店了，写一段给家人的话
12-18 20 这段话太客气了，希望读起来更自然
12-20 15 册子到了，第一本送给奶奶
12-21 21 奶奶说少了一道菜，怎么补一页
12-22 20 补的那一页写简单一点，留点空白给她写字
12-23 23 睡不着，想想明年还要不要继续做小满
12-24 20 明年想让每个人自己选首页放什么
12-26 15 整理今年收到的反馈，先不急着排计划
12-27 11 帮我把这一年的小满写成几句话
`.trim().split('\n').map(line=>line.match(/^(\S+) (\d+) (.+)$/).slice(1));
// 其余零碎的会话。太短的话不会出现在足迹里，只算次数。
const small=['继续','换个说法','看看这里','改好了吗','好的','快一点','试试看'], early=['第一页再简单一点','继续','步骤说清楚一点','看看这道菜的写法','开头再自然一点','刚才那一处改好了吗','配料表再简单一点','封面再好看一点','换个顺序试试看'];
// 同一天里聊的其他几件事，替换掉那天的短句。
const also={
  '11-01':['十一月先整理哪几道菜'],'11-03':['妈妈说的“小火”到底是多小'],'11-07':['把拍歪的照片摆正'],'11-09':['同一道菜有两个做法，留哪个','豆角要焖多久'],'11-11':['给爸爸打电话前列几个问题'],
  '11-13':['这张老照片是哪一年拍的'],'11-15':['周末想试做一次萝卜糕'],'11-17':['菜谱按季节排还是按人排','一页放几张照片合适'],'11-19':['调料的写法要不要统一','“一勺”换算成多少克'],'11-23':['妈妈发来的语音转成文字'],
  '11-25':['目录放在前面还是后面'],'11-27':['哪几道菜还缺照片','照片太暗了怎么调'],'11-29':['家里人的名字怎么排先后'],'12-05':['爸爸说的那道鱼叫什么名字','汤的那一页要不要放两张图'],'12-10':['给打印店发消息问纸张'],
  '12-12':['第二次试印前要检查什么','绿色偏黄还是偏蓝'],'12-19':['书脊上写不写年份'],'12-25':['想给妈妈也留一本'],
  '11-22':['录音太长了，能不能切成几段'],'11-28':['小册子用什么开本合适'],'12-01':['每个人三道菜，一共要排多少页'],'12-03':['封面照片选哪一张，帮我比一比'],
  '12-06':['把打电话记下来的话整理成步骤','腌萝卜的坛子多大合适'],'12-08':['给每道菜配一句话介绍'],'12-09':['页码放在左边还是右边'],'12-11':['换一种纸会不会好一点'],
  '12-13':['错别字有没有漏掉的'],'12-15':['页码是从哪一页开始错的','重新导出要多久'],'12-16':['出血线留多少毫米'],'12-18':['给奶奶的那一本写什么'],
  '12-21':['补页用贴的还是重新装订'],'12-22':['下次去看奶奶带什么'],'12-24':['新的一年先做哪一件'],'12-26':['回家路上可以走哪条小路']
};
// 同一段里接着说的话，在「聊一聊」里点开一句时能看到。
const after={
  '10-18':['坛子要提前一天晾干','盐的分量等问过再填'],'10-29':['怕大家看到别人写的，就不好意思留了','先问问爸爸会不会用'],
  '10-31':['做过的人点一下就好，不用写字','这样看得出哪道菜最常做'],'11-14':['她打字慢，说话倒是很快','先拿番茄炒蛋试一次'],
  '11-22':['她边炒边说，放糖那一步没提到','要不要打电话问她'],'11-24':['标成浅黄色，旁边写“这里少了一步”'],'11-26':['“同步失败”换成“还没存好，再点一次”'],
  '12-06':['她说看天气，天热多放一点','那就把她的话原样写上去'],'12-07':['放在标题下面，字小一号','有几句是方言，要不要加注'],'12-09':['页码用大一点的数字'],
  '12-18':['开头不用写“尊敬的”','就写一家人吃了很多年的菜'],'12-20':['她说要放在电视柜上','漏了一道菜，她没有马上说'],'12-21':['是过年才做的八宝饭','先把做法问清楚再排版'],
  '12-23':['今年已经做了很多','等过完年再想'],'12-27':['从想做到印出来，差不多一年','写到最后一页就停，不用总结']
};
const notes=[
  ['05-20',22,'妈妈在群里回了三个大拇指。'],
  ['08-12',21,'海边没有信号，反而睡得很好。'],
  ['10-31',22,'不是每个想法都要做出来。'],
  ['11-22',21,'听妈妈录音里炒菜的声音，像回到厨房。'],
  ['12-06',21,'奶奶说，盐要看天气放。'],
  ['12-13',22,'不用每件事都更快。'],
  ['12-20',20,'奶奶翻册子的时候，没有说话，翻了两遍。'],
  ['12-26',21,'今天走路回家，风很舒服。']
];

export function fill(st){
  let n=0;
  const say=(at,source,lines)=>{
    const id='s'+n++;
    st.run('INSERT INTO files VALUES(?,?,?,?)',id,source,'示例',id);
    lines.forEach((body,i)=>st.run('INSERT INTO events VALUES(?,?,?,?,?,?)',id,id+'-'+i,null,at+i*4*60_000,body,id+'-'+i));
  };
  story.forEach(([day,hour,line],i)=>say(time(day,Number(hour)),i%5===1||i%5===3?'codex':'claude',[line,...Array.from({length:3+i%4},(_,k)=>after[day]?.[k]??'继续')]));
  // 起伏固定：秋天慢慢变多，试印前后最密，册子交出去以后松下来。
  for(let d=0;d<361;d++){
    const at=time('01-01',12)+d*86400000;
    const pace=d<270?.45:d<318?1.7:d<348?2.9:d<353?3.4:1.3;
    const count=Math.round(Math.max(0,pace*(1+.75*Math.sin(d*.71)+.45*Math.sin(d*1.93+1))));
    const more=also[new Date(at).toISOString().slice(5,10)]??[];
    for(let k=0;k<count;k++)say(at+k*47*60_000,(d*3+k*5)%8<(d>325?4:2)?'codex':'claude',[more[k]??(d<270?early[(d*4+k)%early.length]:small[(d*5+k*3)%small.length])]);
  }
  notes.forEach(([day,hour,body],i)=>st.run('INSERT INTO notes VALUES(?,?,?)','n'+i,time(day,hour),body));
}
// 事先写好的回答要和现在找到的原话对得上。
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
function prepared(rows){
  return Object.fromEntries(Object.entries(answers).map(([question,list])=>{
    const {quotes}=recall(question,rows,{format:at=>day.format(at),now}), sentences=list.map(([text,refs])=>({text,refs}));
    if(checkAnswer({care:false,sentences},quotes).sentences.length!==list.length)throw Error('示例回答和原话对不上，请重新试跑：'+question);
    return [question,{care:false,sentences}];
  }));
}
// 键与应用请求的地址一一对应，界面拿到的就是本机服务会返回的内容。
export function demoData(){
  const dir=mkdtempSync(join(tmpdir(),'wt-demo-')), st=openStore(dir);
  try{
    fill(st);
    const rows=st.q("SELECT 'e:'||event AS key,at,source,body,file AS talk FROM events JOIN files ON file=key WHERE body<>'继续' UNION ALL SELECT 'n:'||id,at,'note',body,NULL FROM notes");
    const out={now:Array.from({length:8},(_,skip)=>past(st,tz,skip,now)),rows:rows.map(r=>[r.key,r.at,r.source,r.body,r.talk]),answers:OPEN.includes('claude')?prepared(rows):{},taste:taste(st,tz),mirror:mirror(st,tz,now)};
    for(const days of [7,30,90])out['attention?days='+days]=topicAttention(days);
    for(const unit of ['week','month','year']){
      let page=out['journey?unit='+unit]=journey(st,{unit,tz,now});
      out['journey?unit='+unit+'&key='+page.key]=page;
      while(page.prev)page=out['journey?unit='+unit+'&key='+page.prev]=journey(st,{unit,key:page.prev,tz,now});
    }
    return out;
  }finally{st.db.close();rmSync(dir,{recursive:true,force:true});}
}
