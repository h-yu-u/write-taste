import { lstat, readdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const defaultPath=home=>join(home,'.writetaste');
const legacyPath=home=>join(home,'.writetaste-v2');
const entry=async path=>{
  try{return await lstat(path);}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
};
const conflict=()=>Error('新旧数据目录同时存在，未覆盖或合并任何数据。请先备份并确认要使用的目录。');

export async function dataDirectory({home,override,command,online,stop,acquire}){
  if(override)return resolve(override);
  const dir=defaultPath(home),legacy=legacyPath(home);
  if(command==='status'||command==='stop'){
    return await online(dir)?dir:await online(legacy)?legacy:dir;
  }
  const old=await entry(legacy);
  if(!old)return dir;
  if(!old.isDirectory())throw Error('旧数据目录不是普通目录，未迁移。');
  if(await entry(dir)){
    const names=await readdir(legacy);
    if(names.some(name=>name!=='service.lock'&&name!=='service.json'))throw conflict();
    return dir;
  }
  const running=await online(legacy);
  if(running)await stop(running,legacy);
  // Use the legacy service lock so SQLite and its sidecars move only after shutdown.
  let claimed;
  try{claimed=await acquire(legacy);}
  catch(e){if(e.code==='ENOENT'&&await entry(dir)&&!await entry(legacy))return dir;throw e;}
  if(!claimed)throw Error('旧版服务正在启动，请稍后重试。');
  let moved=false;
  try{
    if(await entry(dir))throw conflict();
    await rename(legacy,dir);
    moved=true;
  }finally{
    await rm(join(moved?dir:legacy,'service.lock'),{force:true});
  }
  return dir;
}
