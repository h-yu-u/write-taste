import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod,mkdir,mkdtemp,readFile,realpath,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { around,excerpt,recall,timeIn,wordsIn } from '../server/recall.mjs';
import { MARK,askInput,checkAnswer,checkWords,urgent } from '../server/ask.mjs';
import { call,claudeRunner,environment,findClaude,flags } from '../server/claude.mjs';
import { codexRunner,environment as cleanCodex,findCodex } from '../server/codex.mjs';
import { findOpenCode,openCodeRunner } from '../server/opencode.mjs';
import { openStore } from '../server/store.mjs';
import { past } from '../server/views.mjs';
import { parseFile } from '../server/sources.mjs';

const today='2027-01-02', format=at=>new Date(at).toISOString().slice(0,10), now=Date.parse(today+'T12:00:00Z');

test('认得出问题里说的时间',()=>{
  const cases={'昨天我说了什么':['2027-01-01','2027-01-01'],'上周我在忙什么':['2026-12-21','2026-12-27'],'上个月':['2026-12-01','2026-12-31'],'上上个月':['2026-11-01','2026-11-30'],
    '去年夏天去了哪里':['2026-06-01','2026-08-31'],'冬天的时候':['2026-12-01',today],'去年十月':['2026-10-01','2026-10-31'],'10月我聊了什么':['2026-10-01','2026-10-31'],
    '最近三天':['2026-12-30','2027-01-02'],'最近两周':['2026-12-19','2027-01-02'],'2025年3月':['2025-03-01','2025-03-31'],'12月20日那天':['2026-12-20','2026-12-20']};
  for(const [question,span] of Object.entries(cases)){const {from,to}=timeIn(question,today);assert.deepEqual([from,to],span,question);}
  for(const question of ['我最近总在想什么','那个月亮很圆','奶奶'])assert.equal(timeIn(question,today).from,null,question);
});

test('按词找原话：虚词不算，相同的话只列一次，问得很开就均匀地取',()=>{
  assert.deepEqual(wordsIn('我以前是怎么说奶奶的？'),['奶奶']);assert.deepEqual(wordsIn('我最近总在想什么？'),[]);assert.deepEqual(wordsIn('how did I feel about the deploy?'),['deploy']);
  const row=(ago,body,source='claude')=>({key:body+ago,at:now-ago*86400000,source,body});
  const rows=[row(1,'要不要加评论，我有点犹豫'),row(2,'决定不加评论，只留一个做过了'),row(3,'决定按人来排菜'),row(4,'决定不加评论，只留一个做过了'),row(200,'很久以前说过的一句普通的话'),row(5,'今天走路回家，风很舒服。','note'),row(6,'/clear'),row(7,'继续')];
  const found=recall('我是怎么决定不加评论的？',rows,{format,now});
  assert.equal(found.by,'words');assert.deepEqual(found.quotes.map(q=>q.text).slice(0,2),['要不要加评论，我有点犹豫','决定不加评论，只留一个做过了']);
  assert.equal(found.quotes.filter(q=>q.text.startsWith('决定不加')).length,1);
  const open=recall('我最近总在想什么？',rows,{format,now});
  assert.equal(open.by,'open');assert.ok(open.quotes.some(q=>q.source==='note'));assert.ok(open.quotes.every(q=>!['/clear','继续','很久以前说过的一句普通的话'].includes(q.text)));
  assert.equal(recall('薛定谔',rows,{format,now}).quotes.length,0);
  // 近义词按整个说法找，不拆开。
  const sleep=[row(1,'睡不着，想想明年'),row(2,'海边没有信号，反而睡得很好。')];
  assert.deepEqual(recall('失眠',sleep,{format,now,extra:['睡不着','睡得浅']}).quotes.map(q=>q.text),['睡不着，想想明年']);
  const long='开头'.repeat(300)+'关键的那一句'+'结尾'.repeat(300), cut=excerpt(long,['关键']);
  assert.ok(cut.includes('关键的那一句')&&[...cut].length<=312);
  const many=Array.from({length:60},(_,i)=>row(i,'奶奶说的第'+i+'句话'+'字'.repeat(290)));
  const capped=recall('奶奶',many,{format,now,limit:20,budget:3000});assert.ok(capped.chars<=3000&&capped.quotes.length<=10);
});

test('点开一句：同一段会话的前后两句、那天别的话，重复的和命令不算',()=>{
  const at=n=>Date.parse('2026-12-20T10:00:00Z')+n*60000, row=(n,body,talk,source='claude')=>({key:'k'+n,at:at(n),source,body,talk});
  const rows=[row(1,'先说第一件事情','a'),row(2,'再说第二件事情','a'),row(3,'然后是第三件事情','a'),row(4,'奶奶说少了一道菜','a'),row(5,'/clear','a'),row(6,'继续','a'),row(7,'那就补一页吧','a'),
    row(8,'另一段会话的第一句话','b'),row(9,'另一段会话的第二句话','b'),row(10,'奶奶说少了一道菜','c'),row(11,'今天走路回家，风很舒服。',undefined,'note'),row(60*24,'第二天说的另外一句话','d')];
  assert.deepEqual(around('k4',rows,{format}),{text:'奶奶说少了一道菜',before:['再说第二件事情','然后是第三件事情'],after:['那就补一页吧'],others:['另一段会话的第一句话','今天走路回家，风很舒服。']});
  assert.deepEqual(around('k11',rows,{format}).others,['先说第一件事情','另一段会话的第一句话','奶奶说少了一道菜']);
  assert.equal(around('没有',rows,{format}),null);
});

test('逐句核对：编号要真有，写出的日期要在依据里',()=>{
  const quotes=[{day:'2026-10-31',source:'claude',text:'决定不加评论'},{day:'2026-10-29',source:'note',text:'要不要加评论'}];
  const check=(text,refs=[1])=>checkAnswer({care:false,sentences:[{text,refs}]},quotes).sentences.length;
  assert.deepEqual([check('你决定不加评论。'),check('没有依据。',[]),check('编号不存在。',[3]),check('编号不是数。',['1'])],[1,0,0,0]);
  assert.deepEqual([check('10 月 31 日你决定了。'),check('10月29日你决定了。'),check('10月29日你还在犹豫。',[1,2]),check('11 月你决定了。'),check('2026-10-31 你决定了。'),check('2026-10-30 你决定了。'),check('2025 年 10 月你决定了。'),check('2026年10月31日你决定了。'),check('31 日你决定了。'),check('30 日你决定了。')],[1,0,1,0,1,0,0,1,1,0]);
  assert.equal(checkAnswer({care:false,sentences:[{text:'你决定不加评论（原话 1）',refs:[1,1]}]},quotes).sentences[0].text,'你决定不加评论');
  assert.deepEqual(checkAnswer({care:true,sentences:[{text:'别的话',refs:[1]}]},quotes),{care:true,sentences:[]});
  for(const bad of [null,{},{sentences:'x'},{sentences:[null,1]}])assert.deepEqual(checkAnswer(bad,quotes).sentences,[]);
  assert.deepEqual(checkWords({words:['失眠',' 熬夜 ',3,'','一'.repeat(20)]}),['失眠','熬夜']);
  assert.ok(urgent('我不想活了')&&urgent('I want to kill myself')&&!urgent('想死你了')&&!urgent('这个功能活下来了'));
  const input=askInput('上个月',quotes,{today:'2026-11-05',from:'2026-10-01',to:'2026-10-31'}).input;
  assert.match(input,/"今天": "2026-11-05"/);assert.match(input,/2026-10-01 到 2026-10-31/);assert.doesNotMatch(askInput('奶奶',quotes,{today}).input,/问的时间/);
});

test('「过去的我」只用一周前的手记和一个月前说自己的话，往年的今天排最前',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'wt-past-')), st=openStore(dir);t.after(async()=>{st.db.close();await rm(dir,{recursive:true,force:true});});
  const note=(id,at,body)=>st.run('INSERT INTO notes VALUES(?,?,?)',id,Date.parse(at),body);
  assert.equal(past(st,'UTC',0,now),null);
  note('new','2026-12-30T00:00:00Z','这是前几天写的。');assert.equal(past(st,'UTC',0,now),null);
  note('a','2026-11-11T00:00:00Z','「今天，哪一刻让你觉得自在？」\n走路回家的时候。');note('b','2026-01-02T08:00:00Z','去年今天写下的一句。');
  const first=past(st,'UTC',0,now), second=past(st,'UTC',1,now);
  assert.deepEqual([first.text,first.when,first.more],['去年今天写下的一句。','去年的今天',true]);
  assert.deepEqual([second.text,second.when],['走路回家的时候。','2026 年 11 月 11 日']);assert.equal(past(st,'UTC',2,now).id,first.id);
});

test('找 Claude Code：认出可用、太旧和没装完整的；别人能改的文件不用',async t=>{
  const home=await realpath(await mkdtemp(join(tmpdir(),'wt-find-')));t.after(()=>rm(home,{recursive:true,force:true}));
  const put=async(name,version,mode=0o755)=>{const path=join(home,name,'claude');await mkdir(join(home,name),{recursive:true});await writeFile(path,'#!/bin/sh\necho "'+version+'"\n');await chmod(path,mode);return path;};
  const find=(...names)=>findClaude({home,override:undefined,path:names.map(n=>join(home,n)).join(':')});
  const old=await put('old','2.1.100 (Claude Code)'), good=await put('good','2.1.300 (Claude Code)');await put('open','2.1.300',0o777);
  const hollow=await put('hollow','');await writeFile(hollow,'echo "Error: claude native binary not installed." >&2\nexit 1\n');
  const only=async(...names)=>{const r=await find(...names);return r?.path.startsWith(home)?r:null;};
  assert.deepEqual(await only('old','good'),{path:good,version:'2.1.300',ready:true});
  assert.deepEqual(await findClaude({override:old}),{path:old,version:'2.1.100',ready:false});
  assert.deepEqual(await findClaude({override:hollow}),{path:hollow,version:null,ready:false,broken:true});
  assert.equal(await findClaude({override:join(home,'open','claude')}),null);assert.equal(await findClaude({override:''}),null);assert.equal(await findClaude({override:join(home,'none')}),null);
});

test('调用 Claude Code：不带工具和个人设置，多出工具就停，错误说得清',async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),'wt-call-')));t.after(()=>rm(dir,{recursive:true,force:true}));
  const args=flags('说明',{type:'object'}), after=name=>args[args.indexOf(name)+1];
  assert.deepEqual([after('--tools'),after('--setting-sources'),after('--disallowedTools'),after('--system-prompt')],['','','mcp__*','说明']);
  for(const flag of ['--restricted','--strict-mcp-config','--no-session-persistence','--disable-slash-commands'])assert.ok(args.includes(flag),flag);
  const env=environment('/x/claude',{HOME:'/h',CLAUDECODE:'1',ANTHROPIC_BASE_URL:'http://session',CLAUDE_CODE_OAUTH_TOKEN:'t',SECRET:'s',HTTPS_PROXY:'p'});
  assert.deepEqual([env.HOME,env.HTTPS_PROXY,env.ANTHROPIC_BASE_URL,env.CLAUDE_CODE_OAUTH_TOKEN,env.SECRET,env.CLAUDECODE],['/h','p',undefined,undefined,undefined,undefined]);
  assert.equal(environment('/x/claude',{ANTHROPIC_BASE_URL:'http://mine'}).ANTHROPIC_BASE_URL,'http://mine');
  const script=async(name,lines)=>{const path=join(dir,name);await writeFile(path,'#!/bin/sh\nhead -c 1 >/dev/null\n'+lines.map(l=>typeof l==='string'?l:"cat <<'EOF'\n"+JSON.stringify(l)+'\nEOF').join('\n')+'\n');await chmod(path,0o755);return path;};
  const init=(tools=['StructuredOutput'],mcp_servers=[])=>({type:'system',subtype:'init',tools,mcp_servers}), result={type:'result',is_error:false,structured_output:{care:false,sentences:[]},usage:{input_tokens:5,output_tokens:2}};
  const run=async(name,lines,opts={})=>{try{return await call(await script(name,lines),[],{cwd:dir,input:'问题',...opts});}catch(e){return e.message;}};
  assert.deepEqual((await run('ok',[init(),result])).output,{care:false,sentences:[]});
  assert.equal(await run('tools',[init(['Bash','StructuredOutput']),result]),'runner-unsafe');assert.equal(await run('mcp',[init([],[{name:'x'}]),result]),'runner-unsafe');assert.equal(await run('silent',[result]),'runner-unsafe');
  assert.equal(await run('login',[init(),{type:'result',is_error:true,result:'Not logged in · Please run /login'}]),'runner-signed-out');
  assert.equal(await run('limit',[init(),{type:'result',is_error:true,result:"You've hit your limit · resets 3pm"}]),'runner-limit');
  assert.equal(await run('odd',[init(),'echo nonsense']),'runner-invalid-response');assert.equal(await run('empty',['exit 1']),'runner-failed');
  assert.equal(await run('slow',['sleep 5'],{timeout:150}),'runner-timeout');
  const stop=new AbortController();setTimeout(()=>stop.abort(),100);assert.equal(await run('stop',['sleep 5'],{signal:stop.signal}),'cancelled');
  await assert.rejects(claudeRunner({path:join(dir,'missing'),version:'1'}).run({system:'',input:'',schema:{}}),/runner-unavailable/);
});

test('调用 Codex：会动手的功能逐个关掉，用了工具就停，错误说得清',async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),'wt-codex-')));t.after(()=>rm(dir,{recursive:true,force:true}));
  // 假的 Codex：说得出版本和功能，运行时把收到的参数和说明存下来，再按 events 回答。
  const fake=async(name,events,{version='0.180.0',features='shell_tool stable true\nhooks stable true\n新功能 stable true',tail=''}={})=>{
    const path=join(dir,name);await writeFile(path,`#!/bin/sh
case "$1" in --version) echo "codex-cli ${version}";exit;; features) printf '%s\n' "${features}";exit;; esac
printf '%s\n' "$@" > "${path}.args"
for a in "$@"; do case "$a" in */schema.json) cat "$a" > "${path}.schema"; cat "$(dirname "$a")/rules.md" > "${path}.rules";; esac; done
cat > "${path}.input"
cat <<'EOF'
${events.map(e=>JSON.stringify(e)).join('\n')}
EOF
${tail}
`);
    await chmod(path,0o755);return path;
  };
  const say=text=>({type:'item.completed',item:{type:'agent_message',text}}), end={type:'turn.completed',usage:{input_tokens:5,output_tokens:2}}, good=say('{"care":false,"sentences":[]}');
  const run=async path=>{try{return await codexRunner({path,version:'0.180.0'}).run({system:'说明',input:'问题',schema:{type:'object'}});}catch(e){return e.message;}};
  const ok=await fake('ok',[{type:'thread.started'},{type:'item.completed',item:{type:'reasoning',text:'想'}},good,end]);
  const result=await run(ok);assert.deepEqual([result.output,result.tokens],[{care:false,sentences:[]},[5,2]]);
  const args=(await readFile(ok+'.args','utf8')).split('\n'), read=name=>readFile(ok+'.'+name,'utf8');
  assert.deepEqual([await read('input'),await read('rules'),await read('schema')],['问题','说明','{"type":"object"}']);
  for(const flag of ['--ephemeral','--ignore-user-config','--ignore-rules','--no-subagents','web_search="disabled"'])assert.ok(args.includes(flag),flag);
  assert.equal(args[args.indexOf('--sandbox')+1],'read-only');
  assert.deepEqual(args.filter((_,i)=>args[i-1]==='--disable'),['shell_tool','hooks'],'只关它认识的');
  for(const type of ['tool_call','command_execution','file_change','mcp_tool_call','web_search'])assert.equal(await run(await fake('tool',[{type:'item.started',item:{type}},good,end])),'runner-unsafe',type);
  assert.equal(await run(await fake('login',[],{tail:'echo "Error: Not logged in. Run codex login" >&2; exit 1'})),'runner-signed-out');
  assert.equal(await run(await fake('limit',[{type:'error',message:'Reconnecting... 1/5'},{type:'turn.failed',error:{message:"You've hit your usage limit."}}])),'runner-limit');
  assert.equal(await run(await fake('odd',[say('不知道'),end])),'runner-invalid-response');
  const find=async(name,more)=>(await findCodex({override:await fake(name,[],more)})).ready;
  assert.equal(await find('new'),true);assert.equal(await find('old',{version:'0.178.0'}),false);assert.equal(await find('changed',{features:'别的 stable true'}),false,'认不出关终端的开关，就不用');
  const env=cleanCodex('/x/codex',{HOME:'/h',CODEX_HOME:'/c',CODEX_THREAD_ID:'t',OPENAI_API_KEY:'k',SECRET:'s'});
  assert.deepEqual([env.HOME,env.CODEX_HOME,env.CODEX_THREAD_ID,env.OPENAI_API_KEY,env.SECRET],['/h','/c',undefined,undefined,undefined]);
});

test('调用 OpenCode：什么都不准用，MCP 关掉，会话不进它的历史',async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),'wt-open-')));t.after(()=>rm(dir,{recursive:true,force:true}));
  const fake=async(name,events,tail='')=>{
    const path=join(dir,name);await writeFile(path,`#!/bin/sh
case "$1" in --version) echo 1.19.6;exit;; debug) echo '{"provider":{"x":{"options":{"apiKey":"k"}}},"mcp":{"mail":{"enabled":true}}}';exit;; esac
printf '%s' "$OPENCODE_CONFIG_CONTENT" > "${path}.config"
printf '%s' "$OPENCODE_DB" > "${path}.db"
cat > "${path}.input"
cat <<'EOF'
${events.map(e=>JSON.stringify(e)).join('\n')}
EOF
${tail}
`);
    await chmod(path,0o755);return path;
  };
  const text=value=>({type:'text',part:{type:'text',text:value}}), end={type:'step_finish',part:{tokens:{input:7,output:3}}};
  const run=async path=>{try{return await openCodeRunner({path,version:'1.19.6'}).run({system:'说明',input:'问题',schema:{type:'object'}});}catch(e){return e.message;}};
  const ok=await fake('ok',[{type:'step_start',part:{}},text('好的：\n```json\n{"care":false,"sentences":[]}\n```'),end]), result=await run(ok);
  assert.deepEqual([result.output,result.tokens],[{care:false,sentences:[]},[7,3]]);assert.equal(await readFile(ok+'.input','utf8'),'问题');
  const config=JSON.parse(await readFile(ok+'.config','utf8'));
  assert.deepEqual([config.share,config.agent.writetaste.permission,config.mcp,config.provider],['disabled',{'*':'deny'},{mail:{enabled:false}},undefined]);
  assert.match(config.agent.writetaste.prompt,/^说明[^]*\{"type":"object"\}$/);assert.match(await readFile(ok+'.db','utf8'),/writetaste-run-/);
  assert.equal(await run(await fake('tool',[{type:'tool_use',part:{tool:'bash'}},text('{}'),end])),'runner-unsafe');
  assert.equal(await run(await fake('login',[{type:'error',error:{name:'APIError',data:{message:'Unauthorized',statusCode:401}}}])),'runner-signed-out');
  assert.equal(await run(await fake('odd',[text('不知道'),end])),'runner-invalid-response');
  assert.equal((await findOpenCode({override:ok})).ready,true);
  // 2.x：用单独的服务，整类关掉插件；答完、答错都把会话删掉。
  const two=async(name,events,version='2.5.1')=>{
    const path=join(dir,name);await writeFile(path,`#!/bin/sh\ncase "$1" in --version) echo "opencode v${version}";exit;; session) printf '%s ' "$@" >> "${path}.deleted";exit;; esac\nprintf '%s ' "$@" > "${path}.args"\nprintf '%s' "$OPENCODE_CONFIG_CONTENT" > "${path}.config"\nprintf '%s' "$OPENCODE_DB" > "${path}.db"\ncat >/dev/null\ncat <<'EOF'\n${events.map(e=>JSON.stringify(e)).join('\n')}\nEOF\n`);
    await chmod(path,0o755);return path;
  };
  const again=async path=>{try{return (await openCodeRunner({path,version:'2.5.1'}).run({system:'说明',input:'问题',schema:{type:'object'}})).output;}catch(e){return e.message;}};
  for(const [events,expected] of [[[text('{"care":false,"sentences":[]}'),end],{care:false,sentences:[]}],[[{type:'tool_use',part:{}}],'runner-unsafe']]){
    const path=await two('v2-'+events.length,events);assert.deepEqual(await again(path),expected);
    const args=await readFile(path+'.args','utf8'), id=args.match(/--session (ses_\w+)/)[1];
    assert.match(args,/^run --standalone .*--archived/);assert.equal(await readFile(path+'.deleted','utf8'),'session delete '+id+' --standalone ');assert.equal(await readFile(path+'.db','utf8'),'','登录在它的库里，不换库');
    const {plugins,agents}=JSON.parse(await readFile(path+'.config','utf8'));
    assert.deepEqual(agents.writetaste.permissions,[{action:'*',resource:'*',effect:'deny'}]);assert.equal(plugins[0],'-*');for(const off of ['-opencode.config.mcp','-opencode.tool.*'])assert.ok(plugins.includes(off));
  }
  assert.equal((await findOpenCode({override:await two('v2-old',[],'2.1.0')})).ready,false);assert.equal((await findOpenCode({override:await two('v2-new',[],'2.7.0')})).ready,true);
});

test('自己发给 AI 的内容就算被存下来，也不会当成你说的话再导入',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'wt-own-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'a.jsonl'), line=text=>JSON.stringify({type:'user',sessionId:'s',uuid:text.slice(0,9),timestamp:'2026-12-01T00:00:00Z',message:{role:'user',content:text}})+'\n';
  await writeFile(file,line(askInput('奶奶',[{day:today,source:'note',text:'奶奶说的话'}],{today}).input)+line('接着说的一句。'));
  assert.deepEqual((await parseFile(file,'claude')).events,[]);
  await writeFile(file,line('帮我看看 '+MARK+' 这个标记是什么'));assert.equal((await parseFile(file,'claude')).events.length,1);
});
