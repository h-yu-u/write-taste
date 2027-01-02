import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(dir) {
  mkdirSync(dir,{mode:0o700,recursive:true});
  chmodSync(dir,0o700);
  const path=join(dir,'writetaste.sqlite');
  const db=new DatabaseSync(path);
  if(existsSync(path))chmodSync(path,0o600);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=2500;');
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(version>1){db.close();throw Error('unsupported-schema');}
  if(!version) db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1), ready INT NOT NULL DEFAULT 0, revision INT NOT NULL DEFAULT 0, sourceIds TEXT NOT NULL DEFAULT '[]', runner TEXT);
    INSERT INTO settings(id) VALUES(1);
    CREATE TABLE files(key TEXT PRIMARY KEY, source TEXT NOT NULL, fingerprint TEXT NOT NULL, session TEXT);
    CREATE TABLE events(file TEXT REFERENCES files(key) ON DELETE CASCADE, event TEXT, parent TEXT, at INTEGER, body TEXT, digest TEXT, PRIMARY KEY(file,event));
    CREATE INDEX event_at ON events(at);
    CREATE INDEX files_source_session ON files(source,session);
    CREATE TABLE notes(id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE jobs(id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0, error TEXT, started INTEGER NOT NULL, result TEXT, requestKey TEXT UNIQUE, revision INTEGER);
    CREATE TABLE analyses(session TEXT NOT NULL, revision TEXT NOT NULL, source TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(source,session));
    PRAGMA user_version=1;
    COMMIT;`);
  // 镜子里哪类观察哪天看过，不含会话内容。不改版本号，旧版本仍能打开同一份数据。
  db.exec('CREATE TABLE IF NOT EXISTS seen(key TEXT PRIMARY KEY, day TEXT NOT NULL)');
  // 连接的是哪个 Claude Code，和每次发出去了什么。refs 只存编号，原话仍只有一份；来源撤销后就对不上原话了。
  db.exec('CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY, path TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS sends(id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, tool TEXT NOT NULL, question TEXT NOT NULL, refs TEXT NOT NULL, chars INTEGER NOT NULL, status TEXT NOT NULL)');
  const q = (sql,...args)=>db.prepare(sql).all(...args);
  const row = (sql,...args)=>db.prepare(sql).get(...args);
  const run = (sql,...args)=>db.prepare(sql).run(...args);
  const tx = callback => {db.exec('BEGIN IMMEDIATE');try{const r=callback();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  const settings=()=>{const c=row('SELECT * FROM settings');return { ready:Boolean(c.ready),revision:c.revision,sourceIds:JSON.parse(c.sourceIds),runner:c.runner };};
  const safeJob=r=>r&&({id:r.id,kind:r.kind,status:r.status,progress:r.progress,total:r.total,bad:r.bad,error:r.error,result:r.result?JSON.parse(r.result):null});
  return {db,q,row,run,tx,settings,safeJob};
}
