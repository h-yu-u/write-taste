const prompt='请使用 writetaste-start 在本机启动 WriteTaste。若未安装，请先运行 npx skills add https://writetaste.com -g -y 安装该 Skill。打开本机页面，由我在页面中选择数据源。不要代我读取会话或提交导入。';
const button=document.querySelector('#copy'), text=button.querySelector('span'), fallback=document.querySelector('#fallback'), field=document.querySelector('#instruction');
let timer;
field.value=prompt;
button.addEventListener('click',async()=>{
  clearTimeout(timer);
  try{await navigator.clipboard.writeText(prompt);fallback.hidden=true;text.textContent='已复制';timer=setTimeout(()=>text.textContent='复制 Skill 指令',1700);}
  catch{fallback.hidden=false;field.focus();field.select();}
});

// 以前的展示在首页里，旧链接转到现在的页面。
const old={'#inside':'attention','#see-now':'now','#see-attention':'attention','#see-taste':'taste','#see-mirror':'mirror','#see-journey':'journey'}[location.hash];
if(old)location.replace('/'+old);
