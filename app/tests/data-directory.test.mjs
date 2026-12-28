import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { dataDirectory, defaultPath } from '../bin/data-directory.mjs';

async function setup(t) {
  const home=await mkdtemp(join(tmpdir(),'wt-dirs-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  const legacy=join(home,'.writetaste-v2'),dir=defaultPath(home);
  const calls=[];
  const opts={home,command:'start',online:async p=>{calls.push(['online',p]);return null;},
    stop:async(s,p)=>calls.push(['stop',p]),
    acquire:async p=>{calls.push(['lock',p]);await writeFile(join(p,'service.lock'),'migration',{flag:'wx'});return true;}};
  return {dir,legacy,calls,opts};
}
test('首次使用默认 .writetaste；状态命令和显式目录不移动旧数据',async t=>{
  const {dir,legacy,calls,opts}=await setup(t);
  assert.equal(await dataDirectory(opts),dir);
  await mkdir(legacy);
  await writeFile(join(legacy,'writetaste.sqlite'),'legacy');
  const online=async p=>p===legacy?{port:4177}:null;
  assert.equal(await dataDirectory({...opts,online,command:'status'}),legacy);
  assert.equal(await dataDirectory({...opts,online,command:'stop'}),legacy);
  assert.equal(await dataDirectory({...opts,override:join(opts.home,'chosen')}),join(opts.home,'chosen'));
  assert.equal(await readFile(join(legacy,'writetaste.sqlite'),'utf8'),'legacy');
  assert.deepEqual(calls,[]);
  await assert.rejects(stat(dir),{code:'ENOENT'});
});
test('升级：停掉已验证的旧服务并取得锁后，数据库和附属文件整体迁移',async t=>{
  const {dir,legacy,calls,opts}=await setup(t);
  await mkdir(legacy);
  await writeFile(join(legacy,'writetaste.sqlite'),'data');
  await writeFile(join(legacy,'writetaste.sqlite-wal'),'pending');
  opts.online=async p=>{calls.push(['online',p]);return {port:4177};};
  assert.equal(await dataDirectory(opts),dir);
  assert.deepEqual(calls,[['online',legacy],['stop',legacy],['lock',legacy]]);
  assert.equal(await readFile(join(dir,'writetaste.sqlite'),'utf8'),'data');
  assert.equal(await readFile(join(dir,'writetaste.sqlite-wal'),'utf8'),'pending');
  await assert.rejects(stat(legacy),{code:'ENOENT'});
  await assert.rejects(stat(join(dir,'service.lock')),{code:'ENOENT'});
  assert.equal(await dataDirectory(opts),dir);
});
test('新旧目录各有数据或旧进程持锁时，保留原数据不覆盖',async t=>{
  const {dir,legacy,opts}=await setup(t);
  await mkdir(legacy);
  await writeFile(join(legacy,'writetaste.sqlite'),'old');
  await mkdir(dir);
  await writeFile(join(dir,'writetaste.sqlite'),'new');
  await assert.rejects(dataDirectory(opts),/未覆盖或合并/);
  assert.equal(await readFile(join(dir,'writetaste.sqlite'),'utf8'),'new');
  await rm(dir,{recursive:true});
  await assert.rejects(dataDirectory({...opts,acquire:async()=>false}),/旧版服务正在启动/);
  assert.equal(await readFile(join(legacy,'writetaste.sqlite'),'utf8'),'old');
  await assert.rejects(stat(dir),{code:'ENOENT'});
});
