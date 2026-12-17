'use strict';
const C=require('./core.js'), E=require('./edits.js');
const {editScript}=require('./tree-files.cjs');
const crypto=require('node:crypto');
const checksum=s=>s===undefined?null:crypto.createHash('sha256').update(s).digest('hex');
const union=(a,b)=>new Set([...a.keys(),...b.keys()]);
const words=s=>s.match(/[a-zA-Z0-9_.-]+/g)||[];

// Resolve changed event, modifier and localisation keys back to the tasks using them.
function dependencies(files) {
  const defs=new Map();
  for(const [p,s] of files) {
    if(p.startsWith('missions/'))continue;
    if(p.endsWith('.yml')){
      for(const [k,v] of Object.entries(C.parseLocalization(s).values||{}))defs.set(k,{value:v,label:'提示文字'});
      continue;
    }
    const event=p.startsWith('events/');
    for(const n of C.parse(s)) {
      const id=event?n.entries?.find(x=>x.key==='id')?.value?.replace(/^"|"$/g,''):n.key;
      if(id)defs.set(id,{value:n.raw,label:event?'相关事件':p.includes('event_modifiers/')?'修正效果':'关联脚本'});
    }
  }
  return defs;
}
function summary(previous,next,files,updated,ops,target) {
  const result=new Map(), tasks=new Map([...previous.missions,...next.missions].map(m=>[m.id,m]));
  function mark(id,label) {
    if(!tasks.has(id))return;
    if(!result.has(id))result.set(id,{id,name:tasks.get(id).name,fields:[]});
    const fields=result.get(id).fields;
    if(!fields.includes(label))fields.push(label);
  }
  for(const op of ops) {
    if(op.kind==='missions')mark(op.id,E.label(op));
    if(op.kind==='groups')for(const m of tasks.values())if(m.groupId===op.id)mark(m.id,'任务组设置');
  }
  if([...union(files,updated)].some(p=>!p.startsWith('missions/')&&files.get(p)!==updated.get(p))) {
    const a=dependencies(files),b=dependencies(updated),changed=new Map();
    for(const k of union(a,b))if(a.get(k)?.value!==b.get(k)?.value)changed.set(k,(b.get(k)||a.get(k)).label);
    for(const defs of [a,b]) {
      const referenced=new Map();
      for(const [k,d] of defs)for(const word of words(d.value)){
        if(!defs.has(word)||word===k)continue;
        if(!referenced.has(word))referenced.set(word,new Set());
        referenced.get(word).add(k);
      }
      for(const [k,label] of changed)for(const parent of referenced.get(k)||[])if(!changed.has(parent))changed.set(parent,label);
    }
    for(const m of tasks.values())for(const k of words([m.name,m.description,m.requirements,m.rewards,...m.extra].join(' ')))
      if(changed.has(k))mark(m.id,changed.get(k));
  }
  if(target&&!result.has(target))mark(target,'配套内容');
  return [...result.values()];
}

// Keep the inverse text span for exact recovery. If the task file has since moved
// on, only apply inverse fields whose post-edit values still match.
function record(before,after,files,updated,target) {
  const ops=E.diff(before,after), spans=[];
  for(const p of union(files,updated)) {
    const a=files.get(p),b=updated.get(p);
    if(a===b)continue;
    const left=a??'',right=b??'';
    let start=0,end=0;
    while(start<left.length&&left[start]===right[start])start++;
    while(end<Math.min(left.length,right.length)-start&&left[left.length-1-end]===right[right.length-1-end])end++;
    spans.push({p,start,until:right.length-end,old:a===undefined?null:left.slice(start,left.length-end),expected:checksum(b)});
  }
  const rows=summary(before,after,files,updated,ops,target);
  const info={key:crypto.randomUUID(),source:target?'Agent':'外部',rows,at:Date.now(),
    details:ops.filter(o=>o.kind==='missions'&&o.key&&['name','description','row','col','rewards','requirements','requires'].includes(o.key))};
  return {info,spans,inverse:E.diff(after,before).filter(o=>o.kind!=='localisation'&&!['name','description'].includes(o.key))};
}
function reverse(session,entry) {
  const files=new Map(session.files);
  for(const {p,start,until,old,expected} of entry.spans){
    const s=files.get(p);
    if(!session.monitored(p))throw Error('回退目标不属于当前项目');
    if(checksum(s)===expected) {
      if(old===null)files.delete(p);
      else files.set(p,(s||'').slice(0,start)+old+(s||'').slice(until));
    }else{
      if(p!==session.mission||!entry.inverse.length)throw Error('相关文件后来又有改动，已保留双方内容，未回退');
      const next=E.merge(session.model.tree,entry.inverse);
      if(next.conflicts.length)throw Error('相同字段后来又有改动，已保留双方内容，未回退');
      files.set(p,editScript(s,session.model.tree,next.tree));
    }
  }
  return files;
}
module.exports={record,reverse};
