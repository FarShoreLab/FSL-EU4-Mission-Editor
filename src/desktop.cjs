'use strict';
const {ipcMain,dialog,clipboard,app,shell} = require('electron');
const fs = require('node:fs'), path = require('node:path');
const {ModSession,findMissions,atomic} = require('./mod-session.cjs');

module.exports = function install({window,trusted,dataDirectory}) {
  const config = path.join(dataDirectory,'mod.json');
  let active, watcher, timer, checkTimer, pending = false;
  function notify() {
    clearTimeout(timer);
    timer=setTimeout(()=>window()?.webContents.send('mod:changed'),300);
  }
  function watch() {
    watcher?.close();
    pending=fs.existsSync(active.file('.yky/submit.json'));
    if(pending)notify();
    watcher=fs.watch(active.root,{recursive:true},(_,file)=>{
      if (!file) return notify();
      const rel=String(file).replace(/\\/g,'/');
      if (/^(?:AGENTS\.md|\.codebuddy(?:\/rules(?:\/.*\.mdc)?)?|\.yky(?:\/(?:README\.md|current\.json))?)$/i.test(rel)) {
        clearTimeout(checkTimer);
        checkTimer=setTimeout(()=>window()?.webContents.send('mod:status',active.status()),250);
        return;
      }
      if (rel==='.yky/submit.json') pending=true;
      else if (rel!==active.mission && !/^(?:locali[sz]ation\/.*\.yml|events\/.*\.txt|common\/(?:event_modifiers|scripted_triggers|scripted_effects)\/.*\.txt|interface\/.*\.gfx|gfx\/.*\.(?:dds|tga|png))$/i.test(rel)) return;
      notify();
    });
    watcher.on('error',()=>window()?.webContents.send('mod:changed','目录监听中断，请重新连接 Mod'));
  }
  app.on('before-quit',()=>{clearTimeout(timer);clearTimeout(checkTimer);watcher?.close();});
  ipcMain.handle('mod:open',async(event,choose)=>{
    trusted(event);
    try {
      let root,mission;
      if (choose) {
        const pick = await dialog.showOpenDialog(window(),{title:'选择 Mod 根目录（包含 missions 文件夹）',properties:['openDirectory']});
        if (pick.canceled) return {cancel:true};
        root=pick.filePaths[0];
        if (path.basename(root).toLowerCase()==='missions') root=path.dirname(root);
        const files=findMissions(root);
        if (!files.length) throw Error('这个目录中没有可编辑的任务树。请选择含 missions 的 Mod 文件夹。');
        if (files.length===1) mission=files[0];
        else {
          const sel=await dialog.showOpenDialog(window(),{title:'选择要同步的任务树',defaultPath:path.join(root,'missions'),filters:[{name:'任务文件',extensions:['txt']}],properties:['openFile']});
          if (sel.canceled) return {cancel:true};
          mission=path.relative(root,sel.filePaths[0]).replace(/\\/g,'/');
        }
      } else {
        if (!fs.existsSync(config)) return {first:true};
        ({root,mission}=JSON.parse(fs.readFileSync(config,'utf8')));
      }
      const session = new ModSession(root,mission,dataDirectory);
      const view = session.describe();
      const deployment=session.setup();
      atomic(config,JSON.stringify({root,mission}));
      active=session;
      watch();
      return {view,deployment};
    } catch(e) { return {error:e.message}; }
  });
  ipcMain.on('mod:commit',(event,{revision,edits})=>{
    try {
      trusted(event);
      const rev=active.patch(edits,revision);
      event.returnValue={revision:rev,sourceHash:active.digest,tree:active.model.tree};
    } catch(e) {event.returnValue={error:e.message};}
  });
  ipcMain.handle('mod:select',(event,{ids,drafts,binding})=>{
    trusted(event);
    if(active?.model.tree.id===binding)active.publish(ids,drafts);
  });
  ipcMain.handle('mod:code',async event=>{
    trusted(event);
    const folder=require('node:url').pathToFileURL(active.root).pathname;
    await shell.openExternal('vscode://file'+folder+'/');
  });
  ipcMain.handle('mod:agent',(event,repair)=>{
    trusted(event);
    return repair?active.setup():active.status();
  });
  ipcMain.handle('mod:undo',(event,{key,revision})=>{
    trusted(event);
    try {
      active.undo(key,revision);
      active.publish();
      return {view:active.describe()};
    }catch(e){return {error:e.message};}
  });
  ipcMain.handle('mod:copy',(event,text)=>{
    trusted(event);
    if (typeof text!=='string'||!text.startsWith('eu4mission://task/')) throw Error('无效的任务引用');
    return clipboard.writeText(text);
  });
  ipcMain.handle('mod:refresh',(event,rev)=>{
    trusted(event);
    if (!active) return {};
    let report,proposal;
    try {
      const changed=active.refresh();
      const file=active.file('.yky/submit.json');
      if (pending && fs.existsSync(file)) {
        pending=false;
        const content = fs.readFileSync(file,'utf8');
        let request;
        try {
          request=JSON.parse(content.replace(/^\uFEFF/,''));
          const revision=active.submit(request);
          report={ok:true,revision};
        } catch(e) {report={ok:false,error:e.message};proposal=e.proposal;}
        report.id=request?.id;
        report.base=request?.revision;
        if(!report.ok){
          report.saved='.yky/rejected-'+require('node:crypto').randomUUID()+'.json';
          atomic(active.file(report.saved),content);
        }
        active.json('result',report);
        if (fs.existsSync(file) && fs.readFileSync(file,'utf8')===content)
          fs.renameSync(file,active.file('.yky/last-submit.json'));
      }
      if (changed || report || rev!==active.revision) active.publish();
      const view = rev!==active.revision ? active.describe() : undefined;
      return {view,report,proposal};
    } catch(e) {return {error:e.message,report};}
  });
};

