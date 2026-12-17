'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const C = require('./core.js');
const {editScript, editLocale, verifyTree} = require('./tree-files.cjs');
const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0,20);
const locDir = /^(?:localisation|localization)\//i;
const scripts = /^(?:events|common\/(?:event_modifiers|scripted_effects|scripted_triggers))\/[\w.-]+\.txt$/i;
const E = require('./edits.js');
const changes = require('./changes.cjs');
const deployment = require('./agent-rules.cjs');
const unquote = x => (x||'').replace(/^"|"$/g,'');
const prop = (node,key) => unquote(node.entries?.find(e=>e.key===key)?.value);

// All writes stay inside the folder explicitly selected in the native directory picker.
function inside(root, rel) {
  const full = path.resolve(root,rel);
  if (!full.startsWith(root+path.sep)) throw Error('路径超出 Mod 目录');
  let part = root;
  for (const item of path.relative(root,full).split(path.sep)) {
    part = path.join(part,item);
    if (fs.lstatSync(part,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('请直接选择实际目录，不能通过链接写入');
  }
  return full;
}
function atomic(filename,data,expected) {
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  const temp = filename+'.'+crypto.randomUUID()+'.tmp';
  try {
    fs.writeFileSync(temp,data,{flag:'wx'});
    if(arguments.length===3 && (fs.existsSync(filename)?read(filename):undefined)!==expected)
      throw Error('写入前文件再次变化，已停止同步');
    fs.renameSync(temp,filename);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function read(file) { return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fs.readFileSync(file)); }
function list(root,dir,pattern) {
  const folder = inside(root,dir);
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder,{withFileTypes:true}).filter(e=>e.isFile()&&pattern.test(e.name))
    .map(e=>dir+'/'+e.name).sort();
}
function findMissions(root) {
  return list(root,'missions',/\.txt$/i).filter(rel => {
    const text = read(inside(root,rel)).replace(/#.*/g,'');
    return /\bslot\s*=/.test(text) && /\b(?:required_missions|position|icon|trigger|effect)\s*=/.test(text);
  });
}
function readFiles(root,mission) {
  const rels = [mission];
  for (const dir of ['localisation','localization','localisation/replace','localization/replace'])
    rels.push(...list(root,dir,/\.yml$/i));
  for (const dir of ['events','common/event_modifiers','common/scripted_effects','common/scripted_triggers'])
    rels.push(...list(root,dir,/\.txt$/i));
  return new Map(rels.map(p => [p,read(inside(root,p))]));
}
function digest(files) {
  const h = crypto.createHash('sha256');
  for (const key of [...files.keys()].sort()) h.update(key+'\0').update(files.get(key)).update('\0');
  return h.digest('hex').slice(0,20);
}
function decode(files,mission,binding) {
  const locales = {}, events = {}, modifiers = {};
  for (const [p,text] of files) {
    if (locDir.test(p)) {
      const {lang,values} = C.parseLocalization(text);
      if (lang) Object.assign(locales[lang] ||= Object.create(null),values);
    } else if (p.startsWith('events/')) {
      for (const block of C.parse(text)) {
        if (!/^(?:country|province)_event$/.test(block.key)) continue;
        const id = prop(block,'id');
        if (!id) continue;
        const buffs = [];
        function walk(nodes,scope,choice) {
          for (const e of nodes||[]) {
            if (!e.entries) continue;
            if (/^add_(country|province)_modifier$/.test(e.key)) {
              buffs.push({key:prop(e,'name'),duration:prop(e,'duration'),scope,choice});
              continue;
            }
            walk(e.entries,/^([A-Z]{3}|\d+|emperor|every_province|every_subject_country)$/.test(e.key) ? e.key : scope,
              e.key==='option' ? prop(e,'name') : choice);
          }
        }
        walk(block.entries,'','');
        events[id] = {title:prop(block,'title'),file:p,buffs,options:block.entries.filter(e=>e.key==='option').length};
      }
    } else if (p.startsWith('common/event_modifiers/')) {
      for (const item of C.parse(text)) if (item.entries)
        modifiers[item.key] = item.entries.filter(e=>e.value).map(e=>[e.key,e.value]);
    } else if (p !== mission) C.parse(text);
  }
  const tree = C.importScript(files.get(mission),path.basename(mission),locales);
  tree.id = 'live_'+binding;
  tree.source = '实时同步';
  C.normalizeProject({format:C.FORMAT,version:C.VERSION,currentTreeId:tree.id,trees:[tree]});
  const bad = C.issues(tree).find(i=>i.level==='error');
  if (bad) throw Error(bad.text);
  const dict = {...locales.l_english,...locales[tree.language]};
  return {tree,events,modifiers,dict};
}
function iconSources(root,tree) {
  const wanted = new Set(tree.missions.map(m=>m.icon)), images = {};
  for (const rel of list(root,'interface',/\.gfx$/i)) {
    const text = read(inside(root,rel));
    for (const block of text.matchAll(/spriteType\s*=\s*\{([^{}]+)\}/gi)) {
      const id = block[1].match(/\bname\s*=\s*"([^"]+)"/i)?.[1];
      if (!wanted.has(id)) continue;
      const tex = block[1].match(/\btexturefile\s*=\s*"([^"]+)"/i)?.[1]?.replace(/\\/g,'/');
      if (!tex || !/^gfx\/[\w./ -]+\.(dds|tga|png)$/i.test(tex)) continue;
      const file = inside(root,tex);
      images[id] = {tex};
      if (fs.existsSync(file) && fs.statSync(file).size<=8*1024*1024)
        images[id].bytes = fs.readFileSync(file);
    }
  }
  return images;
}

class ModSession {
  constructor(root, mission, data) {
    this.root = fs.realpathSync(root);
    if (!findMissions(this.root).includes(mission)) throw Error('请选择包含有效 missions 任务的 Mod 文件夹');
    this.mission = mission;
    this.binding = hash(this.root+'\0'+mission);
    this.backup = path.join(data,'last-good',this.binding);
    this.selected = [];
    this.drafts = [];
    this.recent = [];
    this.journal = path.join(this.backup,'agent-changes.json');
    this.history = fs.existsSync(this.journal)?JSON.parse(read(this.journal)):[];
    this.refresh();
  }
  file(rel) { return inside(this.root,rel); }
  json(name,obj) { atomic(this.file('.yky/'+name+'.json'),JSON.stringify(obj,null,2)+'\n'); }
  monitored(p) { return p===this.mission||scripts.test(p)||/^locali[sz]ation\/(?:replace\/)?[^/]+\.yml$/i.test(p); }
  advance(files,model,kind,target) {
    if(this.model){
      const ops=E.diff(this.model.tree,model.tree);
      if(kind!=='editor'){
        const history=kind==='undo'?this.history.slice(1):
          [changes.record(this.model.tree,model.tree,this.files,files,target),...this.history.slice(0,7)];
        atomic(this.journal,JSON.stringify(history));
        this.history=history;
      }
      this.recent.push({base:this.revision,ops,local:kind==='editor'});
      if(this.recent.length>25)this.recent.shift();
    }
    this.files=files;
    this.digest=digest(files);
    this.revision=hash(this.binding+this.digest+crypto.randomUUID());
    this.model=model;
  }
  refresh() {
    const files = readFiles(this.root,this.mission), revision = digest(files);
    if (revision === this.digest) return false;
    const model = decode(files,this.mission,this.binding);
    this.advance(files,model,'external');
    return true;
  }
  describe() {
    const bg = this.file('gfx/interface/country_mission_view_bg_large.dds');
    const backdrop = fs.existsSync(bg) && fs.statSync(bg).size<8*1024*1024 ? fs.readFileSync(bg) : null;
    return {...this.model,backdrop,rootName:path.basename(this.root),revision:this.revision,sourceHash:this.digest,
      change:this.history[0]?.info,
      icons:iconSources(this.root,this.model.tree)};
  }
  setup() { return deployment(this,true,atomic); }
  status() { return deployment(this,false,atomic); }
  publish(ids=this.selected,drafts=this.drafts) {
    const {tree,events} = this.model;
    this.drafts=drafts;
    this.selected = ids;
    const selection = tree.missions.filter(m=>ids.includes(m.id)).map(m=>({
      id:m.id,name:m.name,row:m.row,col:m.col,requires:m.requires,
      events:[...m.rewards.matchAll(/\bid\s*=\s*([\w.]+)/g)].filter(x=>events[x[1]])
        .map(x=>({id:x[1],file:events[x[1]].file}))
    }));
    const current={project:path.basename(this.root),missionFile:this.mission,
      revision:this.revision,selection,drafts,guide:'.yky/README.md'};
    const file=this.file('.yky/current.json'),text=JSON.stringify(current,null,2)+'\n';
    this.contextText=text;
    const old=fs.existsSync(file)?read(file):undefined;
    if(old!==text){
      if(old&&!old.includes('".yky/README.md"'))atomic(this.file('.yky/current.previous-'+hash(old)+'.json'),old);
      atomic(file,text,old);
    }
  }
  patch(edits,revision) {
    if(revision!==this.revision)throw Error('文件已更新，正在合并草稿');
    const merged=E.merge(this.model.tree,edits);
    if(merged.conflicts.length)throw Error('同一字段已变化，保留双方修改');
    return this.save(merged.tree,revision);
  }
  undo(key,revision) {
    const entry=this.history[0];
    if(revision!==this.revision||!entry||entry.info.key!==key)throw Error('已有更新，请核对最新改动再回退');
    const files=changes.reverse(this,entry);
    const model=decode(files,this.mission,this.binding);
    return this.write(files,model,'undo');
  }
  save(next,base,texts={},blocks=[],target) {
    if (base!==this.revision || next.id!==this.model.tree.id) throw Error('任务已更新，请读取最新版本后重试');
    C.normalizeProject({format:C.FORMAT,version:C.VERSION,currentTreeId:next.id,trees:[next]});
    const before=this.model.tree, files=new Map(this.files);
    files.set(this.mission,editScript(this.files.get(this.mission),before,next));
    editLocale(files,before,next,texts);
    for (const [p,content] of Object.entries(next.scriptFiles||{})) {
      if (before.scriptFiles?.[p] === content) continue;
      if (files.has(p) && files.get(p)!==before.scriptFiles?.[p]) throw Error('已有同名分支事件，未覆盖');
      files.set(p,content);
    }
    for (const {file,find,replace} of blocks) {
      if (!scripts.test(file)||typeof replace!=='string'||!replace.trim()||typeof find!=='string')
        throw Error('附带脚本的文件或内容无效');
      const text = files.get(file)||'';
      if (find && text.split(find).length!==2) throw Error('脚本片段必须唯一匹配 · '+file);
      const patched = find ? text.replace(find,()=>replace) : text+'\n'+replace+'\n';
      C.validateBody(patched,'附带脚本');
      files.set(file,patched);
    }
    const model = decode(files,this.mission,this.binding);
    verifyTree(next,model.tree);
    return this.write(files,model,target?'agent':'editor',target);
  }
  write(files,model,kind,target) {
    const touched=[...new Set([...files.keys(),...this.files.keys()])].filter(k=>files.get(k)!==this.files.get(k));
    if (digest(readFiles(this.root,this.mission)) !== this.digest) throw Error('Mod 刚刚有改动，已保留草稿，正在重新核对');
    if (!touched.length)return this.revision;
    const written = [];
    try {
      for (const rel of touched) {
        const previous = this.files.get(rel);
        if (previous!==undefined) atomic(inside(this.backup,rel),previous);
        const file = this.file(rel);
        if ((fs.existsSync(file)?read(file):undefined)!==previous) throw Error('文件已被其他程序更改 · '+rel);
        if(files.has(rel))atomic(file,files.get(rel),previous);
        else fs.unlinkSync(file);
        written.push(rel);
      }
      if(digest(readFiles(this.root,this.mission))!==digest(files))throw Error('写入过程中发生其他修改，已取消同步');
      this.advance(files,model,kind,target);
    } catch (e) {
      for (const rel of written.reverse()) {
        const file=this.file(rel);
        if ((fs.existsSync(file)?read(file):undefined)===files.get(rel)) {
          if (this.files.has(rel)) atomic(file,this.files.get(rel),files.get(rel)); else fs.unlinkSync(file);
        }
      }
      throw e;
    }
    return this.revision;
  }
  submit(request) {
    const {id,revision,changes={},texts={},blocks=[]} = request;
    const next=C.clone(this.model.tree), m=next.missions.find(x=>x.id===id);
    if(!m||!revision)throw Error('任务编号或版本有误，请重读 current.json');
    let since=[];
    if(revision!==this.revision){
      const i=this.recent.findIndex(r=>r.base===revision);
      since=this.recent.slice(i).flatMap(r=>r.ops);
      if(i<0||blocks.length||Object.keys(texts).length||this.recent.slice(i).some(r=>!r.local)||
         since.some(o=>o.kind!=='missions'||(o.id===id&&!o.key)))
        throw Error('版本已变化，已保留原提交，请核对最新任务后重试');
    }
    for (const [key,value] of Object.entries(changes)) {
      if (!['name','description','requirements','rewards','icon'].includes(key) || typeof value!=='string')
        throw Error('只可提交任务名称、描述、要求、奖励或图标');
      if (key==='icon' && !/^[\w.-]+$/.test(value)) throw Error('无效图标');
      if (key==='name' && !value.trim()) throw Error('名称不能为空');
      if (key==='requirements' || key==='rewards') C.validateBody(value,key);
      m[key]=value;
    }
    if (!Object.keys(changes).length && !Object.keys(texts).length && !blocks.length) throw Error('未提供改动');
    for (const k of Object.keys(texts)) if (/_(title|desc)$/.test(k) && next.missions.some(x=>k===x.id+'_title'||k===x.id+'_desc'))
      throw Error('请通过任务名称或描述字段提交');
    const overlapsDraft=this.drafts.some(d=>d.kind==='missions'&&d.id===id&&
      (d.field==='删除任务'||(Object.hasOwn(changes,d.field)&&changes[d.field]!==d.value)));
    if(overlapsDraft||since.some(o=>o.id===id&&Object.hasOwn(changes,o.key))){
      if(blocks.length||Object.keys(texts).length)throw Error('草稿与提交有冲突，已保留整份提交，请先核对草稿');
      const error=Error('同一字段有两份修改，请在编辑器中核对');
      error.proposal=E.diff(this.model.tree,next).map(op=>{
        const first=since.find(o=>o.id===op.id&&o.key===op.key);
        return {...op,from:first?first.from:op.from,incoming:true};
      });
      if(error.proposal.length)throw error;
    }
    return this.save(next,this.revision,texts,blocks,id);
  }
}
module.exports={ModSession,findMissions,atomic,digest,readFiles};
