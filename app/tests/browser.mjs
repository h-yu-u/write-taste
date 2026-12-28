import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { mkdtemp,realpath,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { seed } from './fixtures.mjs';
const exec=promisify(execFile);

test('通过实际 CLI 检查首次导入、页面刷新、手记和移动端',async t=>{
  const temp=await realpath(await mkdtemp(join(tmpdir(),'wt-browser-')));
  const home=join(temp,'home'), dir=join(temp,'db');
  await seed(home,3,2);
  const env={...process.env,WRITETASTE_SOURCE_HOME:home,WRITETASTE_DATA_DIR:dir,WRITETASTE_VERIFIED_CLAUDE_BIN:''};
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
  await page.reload();await page.getByRole('heading',{name:'导入会话'}).waitFor();
  await page.getByRole('button',{name:'导入所选'}).click();
  await page.getByRole('heading',{name:'最近，你有好好关注自己吗？'}).waitFor();
  await page.getByText('新导入 5 段会话，可以到注意力看看。').waitFor();
  await page.getByRole('textbox',{name:'随手记'}).fill('测试手记：给自己留一点空白。');
  await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('已保存在本机。',{exact:true}).waitFor();
  await page.reload();await page.getByText('测试手记：给自己留一点空白。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'删除这条'}).click();await page.getByRole('button',{name:'确认删除，不能恢复'}).click();
  await page.getByText('已删除这条手记。').waitFor();assert.equal(await page.getByText('测试手记：给自己留一点空白。').count(),0);
  await page.getByRole('link',{name:'注意力',exact:true}).click();
  await page.getByText(/记录了 5 段会话/).waitFor();
  const chart=page.getByRole('slider',{name:'按日期展示会话数量'});
  await chart.focus();await page.keyboard.press('End');await page.locator('.chart-tip').getByText(/\d 段/).first().waitFor();
  assert.equal(await chart.locator('canvas').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return d.some((v,i)=>i%4===3&&v>0);}),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('.chart-tip').count(),0);
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const range=page.getByRole('combobox',{name:'日期范围'});
  await range.press('ArrowDown');await page.getByRole('option',{name:'近 30 天',selected:true}).waitFor();
  await range.press('Home');await range.press('Escape');await page.getByRole('listbox').waitFor({state:'detached'});
  assert.equal((await range.textContent()).trim(),'近 30 天');
  await range.click();await page.getByRole('option',{name:'近 90 天'}).click();await page.getByText(/近 90 天记录了/).waitFor();
  await range.press('Enter');await range.press('Home');await range.press('Enter');
  await page.getByText(/近 7 天记录了/).waitFor();
  await page.getByRole('link',{name:'品味',exact:true}).click();await page.getByRole('heading',{name:'灵活',exact:true}).waitFor();
  await page.locator('blockquote').getByText('关于产品设计，我希望让用户自己选择推理工具').waitFor();
  await page.getByRole('link',{name:'镜子',exact:true}).click();
  await page.locator('.mirror-question.on').waitFor();const seen=await page.locator('.mirror-body h1.on').textContent();
  await page.getByRole('button',{name:'下一条观察'}).click();assert.notEqual(await page.locator('.mirror-body h1.on').textContent(),seen);
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    // 标题都在一行内，切换观察时按钮、圆点和画面不动。
    const places=new Set();
    for(let i=await page.locator('.dot').count();i--;){
      await page.locator('.dot').nth(i).click();
      places.add(await page.evaluate(()=>['.mirror-question.on','.dots','.lake'].map(x=>document.querySelector(x).getBoundingClientRect().top).join()));
    }
    assert.equal(places.size,1);
    assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.stack h1')].every(h=>h.offsetHeight<parseFloat(getComputedStyle(h).lineHeight)*1.5)),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const question=await page.locator('.mirror-question.on').textContent();
  await page.locator('.mirror-question.on').click();await page.locator('.asked').getByText(question).waitFor();
  await page.getByRole('textbox',{name:'随手记'}).fill('想把日子过得更简单。');await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('已保存在本机。').waitFor();assert.equal(await page.locator('.note span').textContent(),'「'+question+'」\n想把日子过得更简单。');
  await page.getByRole('link',{name:'品味',exact:true}).click();await page.getByRole('button',{name:'简单',exact:true}).click();
  await page.getByRole('heading',{name:'简单',exact:true}).waitFor();
  await page.locator('blockquote').getByText('想把日子过得更简单',{exact:false}).waitFor();
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:820});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.getByRole('link',{name:'足迹',exact:true}).click();
  for(const range of ['周','年','月']){
    await page.getByRole('button',{name:range,exact:true}).click();
    await page.locator('.step h2').getByText(/段会话/).waitFor();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:820});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
  }
  await page.getByRole('link',{name:'设置',exact:true}).click();
  await page.getByRole('checkbox',{name:'Claude Code'}).uncheck();
  await page.getByText('清除取消选择的来源及其关联分析。').check();
  await page.getByRole('button',{name:'导入所选'}).click();
  await page.getByRole('heading',{name:/最近，你有好好关注自己吗/}).waitFor();
  await page.getByRole('link',{name:'注意力',exact:true}).click();
  await page.getByText(/记录了 2 段会话/).waitFor();
  assert.deepEqual(errors,[]);
  const status=JSON.parse((await call('status','--json')).stdout);
  assert.deepEqual(Object.keys(status).sort(),['port','state','version']);
  assert.equal(status.state,'running');
});
