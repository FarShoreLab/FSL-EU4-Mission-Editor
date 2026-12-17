'use strict';
// Shared by the desktop and renderer. A draft stores only user-edited values and their bases.
(function(root) {
  const fields={
    missions:['name','description','requirements','rewards','icon','col','row','requires','groupId','extra','visibility','displayCondition','refreshOnComplete'],
    groups:['col','props']
  };
  const labels={name:'名称',description:'描述',requirements:'完成条件',rewards:'完成效果',icon:'图标',col:'所在栏',row:'所在行',
    requires:'前置任务',groupId:'所属任务组',extra:'附加设置',visibility:'可见性',displayCondition:'显示条件',refreshOnComplete:'完成后刷新',
    props:'任务组设置',localisation:'提示文字',scriptFiles:'分支事件',branchSets:'分支设置'};
  const defaults={visibility:'inherit',displayCondition:'',refreshOnComplete:false};
  const norm=v=>typeof v==='string'?v.replace(/\r\n/g,'\n'):v;
  const equal=(a,b)=>JSON.stringify(norm(a))===JSON.stringify(norm(b));
  const index=rows=>new Map(rows.map(m=>[m.id,m]));
  const value=(row,key)=>row?.[key]??defaults[key];
  const keys=(a,b)=>new Set([...Object.keys(a||{}),...Object.keys(b||{})]);
  const label=op=>labels[op.key]||labels[op.kind]||((op.to?'新增':'删除')+(op.kind==='groups'?'任务组':'任务'));
  function diff(before,next) {
    const changes=[];
    const add=(kind,id,key,from,to)=>{if(!equal(from,to))changes.push({kind,id,key,from,to});};
    for(const [kind,props] of Object.entries(fields)) {
      const old=index(before[kind]), now=index(next[kind]);
      for(const id of new Set([...old.keys(),...now.keys()])) {
        const a=old.get(id),b=now.get(id);
        if(!a||!b)add(kind,id,'',a,b);
        else for(const key of props)add(kind,id,key,value(a,key),value(b,key));
      }
    }
    for(const kind of ['localisation','scriptFiles']) {
      const dict=t=>kind==='localisation'?t.localisation?.[before.language]:t.scriptFiles;
      const a=dict(before), b=dict(next);
      for(const id of keys(a,b))add(kind,id,'',a?.[id],b?.[id]);
    }
    add('branchSets','','',before.branchSets,next.branchSets);
    return changes;
  }
  // Three-way merge. A conflicting value stays in the draft, never in the disk projection.
  function merge(base,changes,local) {
    const tree=structuredClone(base), conflicts=[], edits=[];
    const rows={missions:index(tree.missions),groups:index(tree.groups)};
    const removed=new Set();
    for(let op of changes) {
      const {kind,id,key}=op;
      let actual,write;
      if(Object.hasOwn(fields,kind)) {
        const map=rows[kind], item=map.get(id);
        if(key && !fields[kind].includes(key))throw Error('未知的任务字段');
        if(key&&!item) {
          if(!local)throw Error('目标已被删除，请重新核对任务');
          if(removed.has(kind+':'+id))continue;
          removed.add(kind+':'+id);
          op={kind,id,key:'',to:local[kind].find(m=>m.id===id),unbased:true};
        }
        actual=op.key?value(item,key):item;
        write=v=>{
          if(op.key){
            item[key]=v;
            if(key==='name'||key==='description')item[key+'s'][base.language]=v;
          }else if(v===undefined)map.delete(id);
          else {
            if(v.id!==id)throw Error('任务编号不一致');
            map.set(id,v);
          }
        };
      }else if(kind==='branchSets') {
        actual=tree.branchSets;write=v=>{tree.branchSets=v;};
      }else if(kind==='scriptFiles'||kind==='localisation') {
        const dict=kind==='scriptFiles'?(tree.scriptFiles??={}):((tree.localisation??={})[tree.language]??={});
        actual=Object.hasOwn(dict,id)?dict[id]:undefined;
        write=v=>{if(v===undefined)delete dict[id];else Object.defineProperty(dict,id,{value:v,writable:true,enumerable:true,configurable:true});};
      }else throw Error('未知的增量类型');
      if(equal(actual,op.to))continue;
      edits.push(op);
      if(op.incoming||op.unbased||!equal(actual,op.from))conflicts.push({op,actual});
      else write(structuredClone(op.to));
    }
    for(const kind of Object.keys(fields))tree[kind]=[...rows[kind].values()];
    return {tree,edits,conflicts};
  }
  const api={diff,merge,label,equal};
  if(typeof module==='object')module.exports=api;
  else root.YKYEdits=api;
})(globalThis);
