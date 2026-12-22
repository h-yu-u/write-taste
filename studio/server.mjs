import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadStudio } from './profile.mjs';

const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/app.mjs',['app.mjs','text/javascript; charset=utf-8']],
  ['/studio.css',['studio.css','text/css; charset=utf-8']],
  ['/brand.svg',['brand.svg','image/svg+xml']]
]);
const builtIn = fileURLToPath(new URL('./demo/',import.meta.url));
const headers = {
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
};

export function createStudio({profile=builtIn, demo=profile===builtIn, now=demo ? Date.parse('2026-12-22T19:40:00+08:00') : undefined} = {}) {
  return createServer(async (req,res)=>{
    const reply = (code,type,body)=>{res.writeHead(code,{...headers,'Content-Type':type});res.end(req.method==='HEAD'?null:body);};
    const plain = (code,message)=>reply(code,'text/plain; charset=utf-8',message);
    const host = req.headers.host ?? '';
    if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return plain(403,'本地工作台仅接受回环地址。');
    if(req.headers['sec-fetch-site']==='cross-site') return plain(403,'不接受跨站读取。');
    if(!['GET','HEAD'].includes(req.method)) return plain(405,'只读工作台。');
    const path = req.url?.split('?')[0];
    try{
      if(path==='/api/profile'){
        const data=await loadStudio(profile,now);
        return reply(200,'application/json; charset=utf-8',JSON.stringify(data));
      }
      const a=assets.get(path);
      if(!a)return plain(404,'未找到。');
      return reply(200,a[1],await readFile(new URL('./web/'+a[0],import.meta.url)));
    }catch(e){
      const message=e instanceof Error && !e.code ? e.message : '无法读取档案文件。';
      if(path==='/api/profile')return reply(422,'application/json; charset=utf-8',JSON.stringify({error:message}));
      return plain(500,'无法加载工作台。');
    }
  });
}

export async function main(args) {
  let profile=builtIn, port=process.env.PORT?Number(process.env.PORT):4177, demo=true;
  for(let i=0;i<args.length;i++){
    const key=args[i], value=args[i+1];
    if(key==='--strictPort')continue;
    if(key==='--host'){
      if(value!=='127.0.0.1')throw new Error('只能绑定 127.0.0.1。');
      i++;continue;
    }
    if(!value||value.startsWith('--')||!['--profile','--port'].includes(key))throw new Error('用法：node studio/server.mjs [--profile <私有目录>] [--port <端口>]');
    if(key==='--profile'){profile=resolve(value);demo=false;}else port=Number(value);
    i++;
  }
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('端口必须为 1–65535 之间的整数。');
  const folder=await stat(profile).catch(()=>null);
  if(!folder?.isDirectory())throw new Error('作者档案目录不存在。');
  const app=createStudio({profile,demo});
  app.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口已被占用，请用 --port 指定其他端口。':'本地服务未能启动。');process.exitCode=1;});
  app.listen(port,'127.0.0.1',()=>console.log('WriteTaste 作者工作台： http://127.0.0.1:'+port+'（'+(demo?'虚构示例':'本地档案')+'）'));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
