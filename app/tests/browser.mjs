import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { mkdtemp,realpath,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OPEN } from '../server/open.mjs';
import { seed } from './fixtures.mjs';
const exec=promisify(execFile);

test('通过实际 CLI 检查首次导入、页面刷新、手记和移动端',async t=>{
  const temp=await realpath(await mkdtemp(join(tmpdir(),'wt-browser-')));
  const home=join(temp,'home'), dir=join(temp,'db');
  await seed(home,3,2);
  const env={...process.env,WRITETASTE_SOURCE_HOME:home,WRITETASTE_DATA_DIR:dir,WRITETASTE_CLAUDE_BIN:'',WRITETASTE_CODEX_BIN:'',WRITETASTE_OPENCODE_BIN:''};
  const call=(...args)=>exec(process.execPath,['bin/writetaste.mjs',...args],{env,timeout:14_000,maxBuffer:4096});
  t.after(async()=>{await call('stop','--json').catch(()=>{});await rm(temp,{recursive:true,force:true});});
  const {stdout}=await call('start');const url=stdout.match(/http:\/\/127\.0\.0\.1:\d+\/now#ticket=[a-f0-9]+/)?.[0];assert.ok(url);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.getByRole('heading',{name:'导入会话'}).waitFor();
  await page.getByText('本机发现 2 个可读取的 Harness').waitFor();
  assert.equal(await page.getByRole('checkbox',{name:'Claude Code'}).isChecked(),true);
  // 还没导入也能切换标签；刷新后仍先回到设置。
  for(const [tab,heading] of [['此刻','最近，你有好好关注自己吗？'],['注意力','注意力的流向'],['品味','我的品味'],['镜子','镜子'],['足迹','我的足迹']]){
    await page.getByRole('link',{name:tab,exact:true}).click();
    await page.getByRole('heading',{name:heading,exact:true}).waitFor({timeout:3000});
  }
  await page.goBack();await page.getByRole('heading',{name:'镜子',exact:true}).waitFor({timeout:3000});
  // 连着点几个标签，最后停在最后点的那一页，只留一页。
  for(const tab of ['注意力','品味','足迹'])await page.getByRole('link',{name:tab,exact:true}).click();
  await page.getByRole('heading',{name:'我的足迹',exact:true}).waitFor({timeout:3000});
  await page.waitForTimeout(700);assert.deepEqual(await page.locator('main').evaluateAll(all=>all.map(m=>m.className)),['screen journey']);
  // 数据来得慢时，先换过去，不让人干等。
  await page.route('**/api/v1/attention*',async route=>{await new Promise(r=>setTimeout(r,1200));await route.continue();});
  await page.getByRole('link',{name:'注意力',exact:true}).click();
  await page.getByText('正在整理会话数量……').waitFor({timeout:900});await page.getByText('这段时间还没有可统计的会话。').waitFor({timeout:3000});
  await page.unroute('**/api/v1/attention*');
  await page.reload();await page.getByRole('heading',{name:'导入会话'}).waitFor();
  await page.getByRole('button',{name:'导入所选'}).click();
  await page.getByRole('heading',{name:'最近，你有好好关注自己吗？'}).waitFor();
  await page.getByText('新导入 5 段会话，可以到注意力看看。').waitFor();
  await page.getByRole('textbox',{name:'随手记'}).fill('测试手记：给自己留一点空白。');
  await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('已保存在本机。',{exact:true}).waitFor();
  // 刚写的可以撤回，文字回到输入框里。
  await page.getByRole('button',{name:'撤回'}).click();await page.getByText('已撤回。').waitFor();
  assert.equal(await page.getByRole('textbox',{name:'随手记'}).inputValue(),'测试手记：给自己留一点空白。');
  await page.getByRole('button',{name:'提交'}).click();await page.getByText('已保存在本机。',{exact:true}).waitFor();
  // 聊一聊：在本机找原话，点一句在原地展开，不跳页；手记可以在这里删。没有 Claude Code 时不出现发送按钮。
  await page.reload();await page.getByRole('button',{name:'聊一聊'}).click();
  await page.getByRole('button',{name:'我最近总在想什么？'}).click();await page.getByText(/^最近三个月，你说过的 \d+ 句话$/).waitFor();
  await page.getByRole('textbox',{name:'聊一聊'}).fill('空白');await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('找到你说过的 1 句话').waitFor();await page.locator('.quotes').getByText('测试手记：给自己留一点空白。').waitFor();
  assert.equal(await page.getByRole('button',{name:'让 Claude Code 说说看'}).count(),0);
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await page.setViewportSize({width:390,height:844});
  const line=page.locator('.quotes .line');await line.click();await page.locator('.around').getByText('那天还说过').waitFor();
  assert.equal(await line.getAttribute('aria-expanded'),'true');assert.equal(new URL(page.url()).pathname,'/now');
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await line.click();assert.equal(await page.locator('.around').count(),0);await line.click();
  // 想看那一天再自己去；回来时还是刚才展开的样子。
  await page.getByRole('button',{name:'去足迹看这一天'}).click();await page.getByRole('heading',{name:'我的足迹',exact:true}).waitFor();
  await page.getByRole('link',{name:'此刻',exact:true}).click();await page.getByText('找到你说过的 1 句话').waitFor();
  await page.getByRole('button',{name:'删除这条'}).click();await page.getByRole('button',{name:'确认删除，不能恢复'}).click();
  await page.getByText('没有找到相关的话。').waitFor();assert.equal(await page.getByText('测试手记：给自己留一点空白。').count(),0);
  await page.getByRole('link',{name:'注意力',exact:true}).click();
  await page.getByText(/记录了 5 段会话/).waitFor();
  const chart=page.getByRole('slider',{name:'按日期展示会话数量'});
  await chart.focus();await page.keyboard.press('End');await page.locator('.chart-tip').getByText(/\d 段/).first().waitFor();
  assert.equal(await chart.locator('canvas:not(.former)').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return d.some((v,i)=>i%4===3&&v>0);}),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('.chart-tip').count(),0);
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const range=page.getByRole('combobox',{name:'日期范围'});
  await range.press('ArrowDown');await page.getByRole('option',{name:'近 30 天',selected:true}).waitFor();
  await range.press('Home');await range.press('Escape');await page.getByRole('listbox').waitFor({state:'detached'});
  assert.equal((await range.textContent()).trim(),'近 30 天');
  await range.click();await page.getByRole('option',{name:'近 90 天'}).click();await page.locator('.lead').getByText(/^近 90 天，.*已归类 \d+ \/ 5 段/).waitFor();
  await range.press('Enter');await range.press('Home');await range.press('Enter');
  await page.locator('.lead').getByText(/^近 7 天，/).waitFor();
  await page.getByRole('link',{name:'品味',exact:true}).click();await page.getByRole('heading',{name:'灵活',exact:true}).waitFor();
  await page.locator('blockquote').getByText('关于产品设计，我希望让用户自己选择推理工具').waitFor();
  await page.getByRole('link',{name:'镜子',exact:true}).click();
  await page.locator('.mirror-body .mirror-question').waitFor();assert.equal(await page.locator('.mirror-body h1').count(),1);
  const seen=await page.locator('.mirror-body h1').textContent();
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>{const h=document.querySelector('.mirror-body h1');return h.offsetHeight<parseFloat(getComputedStyle(h).lineHeight)*1.5;}),true,'标题在一行内');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.getByRole('link',{name:'足迹',exact:true}).click();await page.getByRole('link',{name:'镜子',exact:true}).click();
  await page.locator('.mirror-body .mirror-question').waitFor();assert.equal(await page.locator('.mirror-body h1').textContent(),seen,'同一天再打开还是同一条');
  const question=await page.locator('.mirror-body .mirror-question').textContent();
  await page.locator('.mirror-body .mirror-question').click();await page.locator('.asked').getByText(question).waitFor();
  await page.getByRole('textbox',{name:'随手记'}).fill('想把日子过得更简单。');await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('已保存在本机。').waitFor();assert.equal(await page.locator('.asked').count(),0);
  await page.getByRole('link',{name:'品味',exact:true}).click();await page.getByRole('button',{name:'简单',exact:true}).click();
  await page.getByRole('heading',{name:'简单',exact:true}).waitFor();
  await page.locator('blockquote').getByText('想把日子过得更简单',{exact:false}).waitFor();
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    // 换一类，文字块的宽窄高低和下面的说明都不动。
    const spots=[];
    for(const name of ['灵活','简单']){
      await page.getByRole('button',{name,exact:true}).click();await page.getByRole('heading',{name,exact:true}).waitFor();
      spots.push(await page.evaluate(()=>['.step','.screen.taste>.chart-caption'].map(q=>{const b=document.querySelector(q).getBoundingClientRect();return [b.left,b.top+scrollY,b.width,b.height].map(Math.round);})));
    }
    assert.deepEqual(spots[0],spots[1]);
  }
  await page.getByRole('link',{name:'足迹',exact:true}).click();
  for(const range of ['周','年','月']){
    await page.getByRole('button',{name:range,exact:true}).click();
    await page.locator('.journey .period').getByText({周:'最近一周',月:'最近一个月',年:'最近一年'}[range]).waitFor();
    await page.locator('.journey .step .when').getByText(/段会话/).waitFor();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:820});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.deepEqual(await page.locator('.journey .step :is(p,h2)').evaluateAll(all=>all.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)),[],'长句完整换行，不截掉');
    }
  }
  // 鼠标停在哪块石头上，旁边就换成那天；快速划过不换，离开以后留在那一天；走到头就停住。
  const dot=page.locator('.stones [aria-pressed=true]'), other=page.locator('.stones [aria-pressed=false]').first(), label=await dot.getAttribute('aria-label'), to=await other.getAttribute('aria-label');
  const middle=async el=>{const b=await el.boundingBox();return [b.x+b.width/2,b.y+b.height/2];}, when=text=>page.locator('.journey .step .when').getByText(text.split('，')[0]).waitFor({timeout:3000});
  const [from,there]=[await middle(dot),await middle(other)];
  await page.mouse.move(...there);await when(to);
  assert.deepEqual(await middle(page.locator(`.stones [aria-label="${to}"]`)),there);
  await page.mouse.move(5,5);await page.waitForTimeout(200);await when(to);
  await page.mouse.move(...from);await page.mouse.move(5,5);await page.waitForTimeout(200);await when(to);
  await page.mouse.move(...from);await when(label);
  await page.getByRole('button',{name:'下一个足迹'}).and(page.locator(':disabled')).waitFor();
  await page.getByRole('link',{name:'设置',exact:true}).click();
  await page.getByRole('checkbox',{name:'Claude Code'}).uncheck();
  await page.getByText('清除取消选择的来源及其关联分析。').check();
  await page.getByRole('button',{name:'导入所选'}).click();
  await page.getByRole('heading',{name:/最近，你有好好关注自己吗/}).waitFor();
  await page.getByRole('link',{name:'注意力',exact:true}).click();
  await page.getByText(/记录了 2 段会话/).waitFor();
  // 让 AI 回答还没开放：加过 --with-ai 才在设置里出现，服务不用重启。
  await page.getByRole('link',{name:'设置',exact:true}).click();await page.getByRole('heading',{name:'导入会话'}).waitFor();
  if(!OPEN.length)assert.equal(await page.getByRole('heading',{name:'聊一聊'}).count(),0);
  await call('start','--with-ai','--json');await page.reload();
  await page.getByText('没有找到 Claude Code、Codex、OpenCode。安装并登录其中一个以后，再回到这里。').waitFor();
  assert.deepEqual(errors,[]);
  const status=JSON.parse((await call('status','--json')).stdout);
  assert.deepEqual(Object.keys(status).sort(),['port','state','version']);
  assert.equal(status.state,'running');
});
