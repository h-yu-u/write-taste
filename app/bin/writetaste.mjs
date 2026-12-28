#!/usr/bin/env node
import { serve } from '@hono/node-server';
import { randomBytes } from 'node:crypto';
import { access, chmod, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/http.mjs';
import { makeSources } from '../server/sources.mjs';
import { claudeRunner } from '../server/reflection.mjs';
import { dataDirectory } from './data-directory.mjs';

if(Number(process.versions.node.split('.')[0])<24){console.error('WriteTaste 需要 Node.js 24 或更新版本。');process.exit(1);}
const root=dirname(dirname(fileURLToPath(import.meta.url))), dist=join(root,'dist');
const args=process.argv.slice(2), command=args[0]||'start', flags=new Set(args.slice(1)), json=flags.has('--json');
let dir;
const stateFile=directory=>join(directory,'service.json'), lockFile=directory=>join(directory,'service.lock');
const {version}=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const out=(state,port,running=version)=>console.log(json?JSON.stringify({state,version:running,port}):'WriteTaste '+running+' · '+state+(port?' · '+port:''));
const safePort=s=>Number.isSafeInteger(s?.port)&&s.port>=1024&&s.port<=65535&&/^[a-f0-9]{64}$/.test(s.instance??'');
async function readState(directory=dir){
  try {const s=JSON.parse(await readFile(stateFile(directory),'utf8'));return safePort(s)?s:null;}catch{return null;}
}
const address=s=>'http://127.0.0.1:'+s.port;
const request=(s,path,method='GET')=>fetch(address(s)+path,{method,headers:{'x-writetaste-instance':s.instance},signal:AbortSignal.timeout(1200)});
async function online(directory=dir){
  const s=await readState(directory);
  if(s)try {if((await request(s,'/health')).ok)return s;}catch{}
  return null;
}
async function stopService(s,directory=dir){
  if(!(await request(s,'/stop','POST')).ok)throw Error('本机服务未确认身份，未停止。');
  for(let i=0;i<50&&await online(directory);i++)await wait(100);
  if(await online(directory))throw Error('服务未确认停止。');
}
async function link(s){
  const r=await request(s,'/launch','POST');
  if(!r.ok)throw Error('无法打开本机页面，请重启 WriteTaste。');
  const {ticket}=await r.json();
  return address(s)+'/now#ticket='+ticket;
}
function browser(url){
  return new Promise(ok=>{
    if(!['linux','darwin'].includes(process.platform))return ok(false);
    const p=spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'});
    p.once('error',()=>ok(false));p.once('exit',code=>ok(code===0));
  });
}
async function show(s,state){
  if(flags.has('--open')){
    const url=await link(s);
    if(!(await browser(url))){
      if(json){out('open-unavailable',s.port,s.version);return;}
      console.log('将这个一次性地址粘贴到本机浏览器：\n'+url);return;
    }
  }else if(!json)console.log('在本机浏览器打开（链接 60 秒内有效）：\n'+await link(s));
  out(state,s.port,s.version);
}
async function acquire(directory=dir){
  const lockPath=lockFile(directory);
  for(let n=0;n<80;n++){
    try{await writeFile(lockPath,String(process.pid),{flag:'wx',mode:0o600});return true;}
    catch(e){if(e.code!=='EEXIST')throw e;}
    if(await online(directory))return false;
    try{
      const pid=Number(await readFile(lockPath,'utf8'));
      if(Number.isSafeInteger(pid)&&pid>1)try{process.kill(pid,0);}catch(e){
        if(e.code==='ESRCH'){
          // Do not signal stale PIDs; only clear the unchanged lock.
          if(await readFile(lockPath,'utf8')===String(pid))await rm(lockPath,{force:true});
        }
      }
    }catch{}
    await wait(100);
  }
  throw Error('本机服务正在启动，请稍后重试。');
}
function runners(){
  // Neither live credentials nor agent defaults are used in development or CI.
  // A release can opt in a tested CLI build explicitly; no PATH-based discovery for execution.
  const binary=process.env.WRITETASTE_VERIFIED_CLAUDE_BIN, version=process.env.WRITETASTE_VERIFIED_CLAUDE_VERSION;
  if(!binary?.startsWith('/')||!version||!['darwin','linux'].includes(process.platform))return [];
  try{
    const found=execFileSync(binary,['--version'],{timeout:2500,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split(/\s+/)[0];
    if(found===version)return [claudeRunner(binary,version)];
  }catch{}
  return [];
}
async function startService() {
  if(!await acquire())return;
  const statePath=stateFile(dir),lockPath=lockFile(dir);
  const instance=randomBytes(32).toString('hex');
  let service,server,timer;
  const close=async()=>{
    clearInterval(timer);
    server?.closeAllConnections?.();server?.close();
    await service?.close();
    if((await readState())?.instance===instance)await rm(statePath,{force:true});
    await rm(lockPath,{force:true});
  };
  try {
    service=createApp({dir,dist,sources:makeSources(process.env.WRITETASTE_SOURCE_HOME||homedir()),runners:runners(),instance});
    await new Promise((ok,fail)=>{server=serve({fetch:service.app.fetch,hostname:'127.0.0.1',port:0},ok);server.once('error',fail);});
    const {port}=server.address(), s={port,instance,version};
    let closing=false;const stop=()=>{if(closing)return;closing=true;void close();};
    service.bind(address(s),stop);
    const tmp=statePath+'.'+process.pid;
    await writeFile(tmp,JSON.stringify(s),{mode:0o600});
    await rename(tmp,statePath);
    service.js.sync();
    process.once('SIGTERM',stop);process.once('SIGINT',stop);
    timer=setInterval(()=>{if(service.idle())stop();},20_000);
    if(command!=='serve')await show(s,'started');
  }catch(e){await close();throw e;}
}
try{
  if(!['start','serve','status','stop'].includes(command))throw Error('用法：writetaste start [--open] [--json] [--foreground] | status | stop');
  if(command==='start'||command==='serve')await access(join(dist,'index.html')).catch(()=>{throw Error('缺少界面文件。从源码运行时，请先在 app 目录执行 npm ci && npm run build。');});
  dir=await dataDirectory({home:homedir(),override:process.env.WRITETASTE_DATA_DIR,command,online,stop:stopService,acquire});
  if(command==='status'||command==='stop'){
    const s=await online();
    if(!s)out('stopped');
    else if(command==='status')out('running',s.port,s.version);
    else {
      await stopService(s);
      out('stopped');
    }
  }else{
    await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);
    let existing=await online();
    // 升级后旧进程可能还在；只停止已验明身份的那个，再用新版本启动。
    if(existing&&existing.version!==version&&command!=='serve'){
      await request(existing,'/stop','POST').catch(()=>{});
      for(let i=0;i<50&&existing;i++){await wait(100);existing=await online();}
    }
    if(existing&&command!=='serve')await show(existing,'running');
    else if(command==='serve'||flags.has('--foreground'))await startService();
    else {
      const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'serve'],{detached:true,stdio:'ignore'});
      child.once('error',()=>{});child.unref();
      let s=null;for(let i=0;i<80&&!s;i++){await wait(100);s=await online();}
      if(!s)throw Error('没有启动成功；可用 start --foreground 查看诊断。');
      await show(s,'started');
    }
  }
}catch(e){const message=typeof e.message==='string'&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'WriteTaste 本机服务出错。';console.error(json?JSON.stringify({state:'error',version,message}):message);process.exitCode=1;}
