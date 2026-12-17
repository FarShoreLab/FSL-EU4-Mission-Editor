'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const rules=fs.readFileSync(path.join(__dirname,'agent.mdc'),'utf8');
const norm=s=>s.replace(/\r\n/g,'\n');
const legacy=s=>[
  'f27b89de83aee5b62be54e4fc2878eb181e865ca665f777ce3f12ac89058e11c',
  'baaf40cf79ca79cae0b9017644f835d4fc72345727957d0a40d0613bdeca6a71',
  '568d632fe460d29c1eabc022179a39016b01411fe226865c8960cbbc1396c423'
].includes(crypto.createHash('sha256').update(norm(s)).digest('hex'));
const entry=`<!-- YKY Mission Editor -->
## EU4 任务编辑
仅处理 EU4 任务或收到 eu4mission://task/ 引用时，先读 .yky/README.md 和 .yky/current.json。
以链接中的项目、文件和任务 ID 定位，重新核对 revision。只向 .yky/submit.json 提交增量，核对 .yky/result.json 后用中文说明结果。
保留已有规则和未发送草稿，禁止覆盖整树。MCP 可选。
<!-- /YKY Mission Editor -->`;
const guide=norm(rules).replace(/^---\n[\s\S]*?\n---\n+/,'').trimEnd();

// Only replace the exact original release. Treat any user-edited rule as theirs.
function deployment(session,repair,atomic) {
  const checks=[];
  function inspect(title,fn,optional=false) {
    try { checks.push({title,ok:fn(),optional}); }
    catch(e){checks.push({title,ok:false,error:e.message,optional});}
  }
  const read=file=>fs.existsSync(file)?new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fs.readFileSync(file)):undefined;
  if(fs.existsSync(path.join(session.root,'.codebuddy')))inspect('CodeBuddy 兼容规则（可选）',()=>{
    let target;
    for(let i=0;i<100;i++) {
      const suffix=i===0?'':i===1?'-editor':'-editor-'+i;
      const file=session.file('.codebuddy/rules/yky-missions'+suffix+'.mdc');
      const old=read(file);
      if(old!==undefined&&norm(old)===norm(rules))return true;
      if(old===undefined||legacy(old)){target={file,old};break;}
    }
    if(!repair||!target)return false;
    atomic(target.file,rules,target.old);
    return read(target.file)===rules;
  },true);
  for(const [title,rel,body] of [['通用 Agent 入口','AGENTS.md',entry],['提交规范','.yky/README.md',guide]]) {
    inspect(title,()=>{
      const file=session.file(rel),old=read(file);
      if(old&&norm(old).includes(body))return true;
      if(!repair)return false;
      const keep=old&&!(rel!== 'AGENTS.md'&&legacy(old))?old:'';
      const eol=keep.includes('\r\n')?'\r\n':'\n';
      atomic(file,keep+(keep?eol+eol:'')+body.replace(/\n/g,eol)+eol,old);
      return norm(read(file)).includes(body);
    });
  }
  inspect('当前任务与版本',()=>{
    if(repair)session.publish();
    const file=session.file('.yky/current.json');
    return read(file)===session.contextText;
  });
  return {ok:checks.every(c=>c.ok||c.optional),checks};
}
module.exports=deployment;
