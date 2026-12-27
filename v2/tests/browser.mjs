import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { mkdtemp,realpath,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
  await page.getByRole('textbox',{name:'随手记'}).fill('测试手记：给自己留一点空白。');
  await page.getByRole('button',{name:'提交'}).click();
  await page.getByText('已保存在本机。',{exact:true}).waitFor();
  await page.reload();await page.getByText('测试手记：给自己留一点空白。',{exact:true}).waitFor();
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
  await page.getByRole('combobox',{name:'日期范围'}).selectOption('7');
  await page.getByText(/近 7 天记录了/).waitFor();
  for(const [tab,text] of [['品味','还没有足以确认的重复选择。'],['镜子','记录还不够多，先不给变化下结论。'],['足迹','这一年还没有可以确认的足迹。']]){
    await page.getByRole('link',{name:tab,exact:true}).click();await page.getByText(text,{exact:true}).waitFor();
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

test('官网双屏：手机可读、只有一个复制入口、剪贴板失败可手动复制',async t=>{
  const server=createServer(async(req,res)=>{
    const path=req.url==='/'?'index.html':req.url.slice(1);
    if(!['index.html','site.css','site.js','lake.svg','shore.svg','leaf.svg'].includes(path)){res.writeHead(404).end();return;}
    const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.svg')?'image/svg+xml':'text/html';
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(await readFile(resolve('website',path)));
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>server.close());
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:700}});
  await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(Error('disabled'))}});});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('heading',{level:1}).waitFor();
  assert.equal(await page.locator('.second button').count(),0);
  await page.getByRole('button',{name:/复制 Skill 指令/}).click();
  assert.match(await page.getByRole('textbox').inputValue(),/不要代我读取会话或提交导入/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});
