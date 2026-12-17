'use strict';
window.YKY = {attach(api) {
  const $=id=>document.getElementById(id), esc=YKYTip.escape, desktop=globalThis.Desktop;
  const iconButton='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 1 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 1 0 7 7l2-2"/></svg>';
  const copyButton=m=>'<button type="button" class="yky-copy" data-copy="'+esc(m.id)+'" aria-label="复制任务引用 · '+esc(m.name)+'" title="复制任务引用，粘贴给 Agent">'+iconButton+'</button>';
  const pref='yky.minimal';
  const E=window.YKYEdits;
  let auto=localStorage.getItem('yky.auto')==='on',draft=[],conflicts=[],deployment,highlight=new Set();
  let minimal=localStorage.getItem(pref)!=='off', model=null, revision='', lastSelection='', taskIcons=new Map();
  let retry, hovering, hoverTimer, done=new Set(), serial=0, blocked=false;
  const isLive=t=>!!model && t?.id===model.tree.id;
  const info=t=>isLive(t)?model:{};
  const taking=()=>api.busy()||$('yky-welcome').open;
  const sprite=key=>PreviewAssets[key];
  const builtins=new Map(BuiltinIcons.map(i=>[i.id,i]));
  const bg=s=>'url("'+s+'")';
  document.documentElement.style.setProperty('--eu-map',bg(sprite('background')));
  const header=document.querySelector('.app-header'),brand=header.querySelector('.brand');
  brand.setAttribute('data-i18n-skip','');
  brand.innerHTML='<span class="brand-symbol">IV</span><strong>'+esc(document.title)+'</strong>';
  header.insertAdjacentHTML('afterend',
    '<div id="yky-strip" data-i18n-skip>'+brand.outerHTML+
    '<button id="yky-pick" title="连接或更换同步目录">连接 Mod</button><span id="yky-state" role="status"></span>'+
    '<button id="yky-agent" hidden>Agent 就绪</button><button id="yky-review" hidden>查看改动</button>'+
    '<button id="yky-send">发送同步</button><label class="sync-choice"><input id="yky-auto" type="checkbox">自动同步</label>'+
    '<div class="yky-actions"><button id="yky-mode"></button><button id="yky-test">▶　交互试玩</button></div></div>');
  document.body.insertAdjacentHTML('beforeend',
    '<dialog class="yky-window" id="yky-welcome" data-i18n-skip><div class="yky-seal">IV</div><h2>连接你的任务树</h2>'+
    '<p>选择含 <b>missions</b> 的 Mod 文件夹，实时同步外部修改。<br>编辑器会记住这个目录。</p>'+
    '<button id="yky-choose">选择 Mod 文件夹</button><button id="yky-skip">先使用离线工坊</button>'+
    '<small>默认手动发送草稿。连接后会添加通用 Agent 规则和任务引用。</small><div id="yky-open-error" role="alert"></div></dialog>'+
    '<dialog class="yky-window" id="yky-changes" data-i18n-skip></dialog>'+
    '<dialog class="yky-window" id="yky-trial" data-i18n-skip><div class="test-top"><strong id="trial-name"></strong><span id="test-count"></span><button id="test-reset">重新试玩</button><button id="test-back">返回编辑</button></div>'+
    '<div class="test-scroll"><div id="test-tree"></div></div><div id="test-help"></div></dialog>'+
    '<div id="yky-tip" class="eu-tip" role="tooltip" data-i18n-skip hidden></div>');
  const tip=$('yky-tip'), trial=$('yky-trial'), welcome=$('yky-welcome');
  $('add-task').insertAdjacentHTML('beforebegin','<button id="yky-edit" disabled>编辑所选</button>');
  $('yky-edit').onclick=()=>{$('inspector').classList.add('open');};
  const msg=(s,state='')=>{const el=$('yky-state');el.textContent=s;el.title=s;el.className=state;};
  function report(s) {msg(s,'problem');api.toast(s,true);}
  function status() {
    const t=api.tree();
    $('yky-edit').disabled=api.selected().length!==1;
    $('yky-test').disabled=!t||!t.missions.length;
    $('yky-pick').textContent=model?model.rootName+'  ▾':'连接 Mod';
    $('yky-mode').textContent=minimal?'完整界面':'极简界面';
    if(!isLive(t))msg('离线编辑 · '+(t?.name||'未打开任务树'));
    else if(conflicts.length)msg('双方修改已保留 · 暂停发送','problem');
    else if(!blocked)msg(draft.length?'草稿待发送':('实时同步 · '+t.missions.length+' 个任务'),draft.length?'pending':'live');
    $('yky-send').disabled=!isLive(t)||(auto&&!draft.length);
    $('yky-auto').disabled=!isLive(t);
    $('yky-auto').checked=auto;
    $('yky-review').hidden=!isLive(t)||(!model.change&&!conflicts.length);
    $('yky-review').classList.toggle('conflict',!!conflicts.length);
    $('yky-review').textContent=conflicts.length?'处理冲突 '+conflicts.length:'查看改动'+(highlight.size?' · '+highlight.size:'');
    const ids=isLive(t)?api.selected():[];
    const drafts=draft.map(o=>({kind:o.kind,id:o.id,field:o.key||E.label(o),value:o.mine??o.to??null,conflict:conflicts.some(c=>c.op===o)}));
    const sig=JSON.stringify([revision,ids,drafts]);
    if(model && lastSelection!==sig) {
      lastSelection=sig;
      desktop.selectMod({ids,drafts,binding:model.tree.id}).catch(e=>{lastSelection='';report('通知 Agent 失败 · '+e.message);});
    }
  }
  function remember(t,edits){
    draft=edits;
    if(edits.length)t.ykyDraft=edits;
    else delete t.ykyDraft;
  }
  function send(tree) {
    if(!draft.length)return true;
    const result=desktop.commitMod({edits:draft,revision});
    if(result.error){
      blocked=true;report(result.error);clearTimeout(retry);retry=setTimeout(refresh,200);
      return false;
    }
    blocked=false;revision=result.revision;model.sourceHash=result.sourceHash;
    result.tree.name=model.rootName;
    model.tree=result.tree;
    // Keep the exact parsed values as the new base, including script indentation.
    const {viewProfile,hiddenGroups,gridRows}=tree;
    Object.assign(tree,structuredClone(result.tree),{viewProfile,hiddenGroups,gridRows});
    remember(tree,[]);
    return true;
  }
  function commit(project) {
    if(!model)return;
    const tree=project.trees.find(isLive);
    if(!tree)return;
    if(conflicts.length)throw Error('请先在「处理冲突」中核对两份修改');
    remember(tree,E.diff(model.tree,tree));
    if(auto)send(tree);
  }
  function sendDraft() {
    if(conflicts.length){review();return false;}
    const form=$('mission-form');
    if(api.unsaved()&&form&&!form.saveCurrent())return false;
    const ok=send(api.tree());
    api.persist();status();
    if(ok)api.toast('已发送同步');
    return ok;
  }
  function restore(p){try{commit(p);return true;}catch(e){report(e.message);return false;}}
  function applyDraft(ops,previous,external) {
    const merged=E.merge(model.tree,ops,previous);
    conflicts=merged.conflicts;
    remember(merged.tree,merged.edits);
    if(auto&&external&&draft.length&&!conflicts.length)send(merged.tree);
    api.receive(merged.tree,external);
    if(trial.open)drawTest();
    if($('yky-changes').open)review();
  }
  async function accept(view,external) {
    const start=revision,token=serial;
    const icons=new Map();
    for(const [id,item] of Object.entries(view.icons)) {
      const alias=BuiltinIcons.find(i=>i.path?.toLowerCase()===item.tex.toLowerCase());
      if(alias)icons.set(id,alias.preview);
      if(item.bytes)try{
        const preview=await Icons.imageFromFile(new File([item.bytes],item.tex));
        icons.set(id,preview.preview);
      }catch{ /* use the supplied icon when available */ }
    }
    document.documentElement.style.removeProperty('--eu-test');
    if(view.backdrop)try{
      const data=Icons.decodeDDS(view.backdrop.buffer);
      const canvas=document.createElement('canvas');canvas.width=data.width;canvas.height=data.height;
      canvas.getContext('2d').putImageData(new ImageData(data.data,data.width,data.height),0,0);
      document.documentElement.style.setProperty('--eu-test',bg(canvas.toDataURL()));
    }catch{}
    if(token!==serial)return;
    if(external&&(start!==revision||taking())){clearTimeout(retry);retry=setTimeout(refresh,400);return;}
    taskIcons=icons;
    const prior=model?.change?.key;
    model=view;
    revision=view.revision;
    blocked=false;
    view.tree.name=view.rootName;
    const previous=api.saved(view.tree.id), saved=previous?.ykyDraft;
    const ops=Array.isArray(saved)?saved:saved?E.diff(view.tree,previous).map(o=>({...o,unbased:saved!==view.sourceHash})):[];
    highlight=new Set(view.change?.rows.map(r=>r.id));
    applyDraft(ops,previous,external);
    const change=view.change;
    if(conflicts.length)api.toast('双方修改都已保留，点「处理冲突」核对',true);
    else if(external&&change&&prior!==change.key){
      const first=change.rows[0];
      api.toast(change.source+'更新 · '+(first?'「'+first.name+'」'+first.fields.join('、')+(change.rows.length>1?' 等 '+change.rows.length+' 个任务':''):'配套文件'));
    }
  }
  async function open(choose) {
    if(!desktop?.chooseMod){welcome.close();return;}
    const n=++serial;
    const result=await desktop.chooseMod(choose);
    if(n!==serial||result.cancel)return;
    if(result.first||result.error){
      if(model){report(result.error);return;}
      $('yky-open-error').textContent=result.error||'';
      if(!welcome.open)welcome.showModal();
      return;
    }
    if(welcome.open)welcome.close();
    showDeployment(result.deployment);
    await accept(result.view,false);
  }
  async function refresh(error) {
    if(error){blocked=true;report(error);return;}
    if(!model)return;
    clearTimeout(retry);
    const n=serial,base=revision;
    const result=await desktop.refreshMod(base);
    if(n!==serial||base!==revision)return;
    if(result.error){blocked=true;report('保留上次可读版本 · '+result.error);return;}
    if(result.view) {
      if(taking()){msg('已收到改动 · 完成当前编辑后合并');retry=setTimeout(refresh,550);return;}
      await accept(result.view,true);
    }
    blocked=false;
    status();
    if(result.proposal&&!conflicts.length&&!taking()){
      const ops=[...draft];
      for(const op of result.proposal){
        const i=ops.findIndex(o=>o.id===op.id&&o.key===op.key);
        if(i>=0)op.mine=ops.splice(i,1)[0].to;
        ops.push(op);
      }
      applyDraft(ops,api.saved(model.tree.id),true);
      api.toast('同一字段有两份修改，请点「处理冲突」',true);
    }else if(result.report&&!result.report.ok)report('未应用 Agent 修改 · '+result.report.error);
  }
  function showDeployment(state) {
    deployment=state;
    const button=$('yky-agent');
    button.hidden=false;
    button.textContent=state.ok?'Agent 就绪':'一键修复 Agent';
    button.classList.toggle('conflict',!state.ok);
    button.title=(state.ok?'点击用 VS Code 打开。也可在其他 Agent 中打开同一目录。\n':'')+state.checks.map(c=>(c.ok?'✓ ':'× ')+c.title+(c.error?' · '+c.error:'')).join('\n');
  }
  // Use the same game-style translation as the task tooltip. Never show raw scripts.
  function describeValue(op,value) {
    const m=model.tree.missions.find(m=>m.id===op.id), field=op.key;
    if(value==null)return '已移除';
    if(field==='requires')return value.map(id=>api.mission(id)?.name||'外部任务').join('、')||'无前置';
    if(field==='name'||field==='description'||field==='row'||field==='col')return String(value)||'空白';
    if(!field)return value.name||'已设置';
    if(field==='visibility')return ({inherit:'跟随任务组',never:'始终隐藏',conditional:'按条件显示'})[value];
    if(field==='refreshOnComplete')return value?'开启':'关闭';
    if(field==='groupId')return '第 '+(model.tree.groups.find(g=>g.id===value)?.col||'？')+' 栏任务组';
    if(m&&(field==='rewards'||field==='requirements')){
      const box=document.createElement('div');
      box.innerHTML=YKYTip.card({...m,requires:[],[field]:value},model.tree,model);
      const parts=[];
      for(let n=box.querySelectorAll('.eu-sub')[field==='rewards'?1:0]?.nextElementSibling;n&&!n.matches('.eu-sub');n=n.nextElementSibling)
        parts.push(n.textContent);
      return parts.join('，')||'未设置';
    }
    return '已设置';
  }
  function review() {
    const dlg=$('yky-changes'), change=model.change;
    const heading=conflicts.length?'同一处有两份修改':(change?.source||'外部')+'修改摘要';
    let body='<div class="review-top"><strong>'+heading+'</strong><button data-close>关闭</button></div>';
    if(conflicts.length){
      body+='<p>两份内容都已保留。逐项选择要使用的内容，关闭窗口可稍后处理。</p>';
      for(const [i,{op,actual}] of conflicts.entries()){
        const m=model.tree.missions.find(m=>m.id===op.id);
        const preview=v=>op.key==='icon'?'<img width="48" height="48" alt="任务图标" src="'+esc(imageFor({icon:v}))+'">':esc(describeValue(op,v));
        const choice=(v,name,side)=>'<button aria-pressed="false" data-choice="'+i+'" data-side="'+side+'"><b>'+name+'</b><span>'+preview(v)+'</span></button>';
        body+='<section><strong>'+esc(m?.name||op.to?.name||'任务树')+' · '+E.label(op)+'</strong>'+
          (op.unbased?'':'<p class="review-base">修改前　'+preview(op.from)+'</p>')+
          '<div class="review-choices">'+choice(op.incoming?op.mine??actual:op.to,op.incoming&&op.mine===undefined?'我的修改':'我的草稿','mine')+
          choice(op.incoming?op.to:actual,'外部修改','theirs')+'</div></section>';
      }
      body+='<footer><span id="resolve-count">还有 '+conflicts.length+' 项待选择</span><button id="resolve-apply" disabled>确认合并</button></footer>';
    }
    if(change&&!conflicts.length) {
      if(!change.rows.length)body+='<p>配套文件已更新，没有识别到直接关联的任务。</p>';
      for(const row of change.rows) {
        body+='<section>'+(api.mission(row.id)?'<button class="review-find" data-locate="'+esc(row.id)+'">定位</button>':'')+
          '<strong>'+esc(row.name)+'</strong>';
        const remaining=new Set(row.fields);
        for(const op of change.details.filter(o=>o.id===row.id)){
          const a=describeValue(op,op.from), b=describeValue(op,op.to);
          if(a!==b){
            body+='<p>'+E.label(op)+'　'+esc(a)+' → <em>'+esc(b)+'</em></p>';
            remaining.delete(E.label(op));
          }
        }
        if(remaining.size)body+='<div>'+esc([...remaining].join('、'))+'</div>';
        body+='</section>';
      }
      body+='<footer><span>仅撤回这一次修改，保留后来无关的编辑。</span><button id="yky-undo-agent">回退这次修改</button></footer>';
    }
    dlg.innerHTML=body;
    if(!dlg.open)dlg.showModal();
    dlg.onclick=async e=>{
      const btn=e.target.closest('button');if(!btn)return;
      if(btn.hasAttribute('data-close'))dlg.close();
      if(btn.dataset.locate){dlg.close();api.selectOne(btn.dataset.locate);api.scrollToMission(btn.dataset.locate);}
      if(btn.dataset.choice!==undefined){
        for(const b of btn.parentElement.children)b.setAttribute('aria-pressed',String(b===btn));
        const left=conflicts.length-dlg.querySelectorAll('[aria-pressed="true"]').length;
        $('resolve-count').textContent=left?'还有 '+left+' 项待选择':(auto?'确认后自动发送':'确认后保留为本机草稿');
        $('resolve-apply').disabled=!!left;
      }
      if(btn.id==='resolve-apply'){
        const edits=draft.filter(o=>!conflicts.some(c=>c.op===o));
        for(const choice of dlg.querySelectorAll('[aria-pressed="true"]')){
          const {op,actual}=conflicts[Number(choice.dataset.choice)];
          const mine=choice.dataset.side==='mine';
          const to=op.incoming?(mine?op.mine??actual:op.to):(mine?op.to:actual);
          if(!E.equal(to,actual))edits.push({kind:op.kind,id:op.id,key:op.key,from:actual,to});
        }
        dlg.close();
        applyDraft(edits,api.tree(),true);
        if(!conflicts.length)api.toast(draft.length?'已合并 · 草稿待发送':'冲突已处理');
      }
      if(btn.id==='yky-undo-agent'){
        btn.disabled=true;
        const result=await desktop.undoMod({key:change.key,revision});
        dlg.close();
        if(result.error){report(result.error);refresh();return;}
        await accept(result.view,true);
        api.toast('已回退本次修改');
      }
    };
  }
  function imageFor(m) {
    return (isLive(api.tree())&&taskIcons.get(m.icon))||api.iconsCache?.get(m.icon)||
      builtins.get(m.icon)?.preview||'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#263744"/><path d="M32 7 53 16V33Q50 46 32 56Q14 46 11 33V16Z" fill="#693527" stroke="#c5a766" stroke-width="2"/><text x="32" y="40" font-size="24" font-family="serif" fill="#f0db96" text-anchor="middle">IV</text></svg>');
  }
  function portrait(m,state) {
    const frame=state==='locked'?'locked':state==='done'?'frame':'complete';
    return '<span class="eu-portrait"><img class="eu-art" alt="" draggable="false" src="'+imageFor(m)+'">'+
      '<img class="eu-frame" alt="" draggable="false" src="'+sprite(frame)+'"><span class="eu-caption">'+esc(api.title(m))+'</span></span>';
  }
  function cards(list) {
    hide();
    api.iconsCache=new Map(api.customIcons().map(x=>[x.id,x.preview]));
    const map=new Map(list.map(m=>[m.id,m]));
    for(const el of $('cards').children) {
      const m=map.get(el.dataset.id);
      if(!m||m.ghost)continue;
      if(!builtins.has(m.icon)&&!taskIcons.has(m.icon)&&!api.iconsCache.has(m.icon))el.dataset.fallback='1';
      el.removeAttribute('title');
      if(minimal) el.innerHTML=portrait(m,m.rewards?.trim()?'ready':'draft');
      el.insertAdjacentHTML('beforeend',copyButton(m));
      el.dataset.task=m.id;
      if(isLive(api.tree())){
        el.classList.toggle('yky-updated',highlight.has(m.id));
        el.classList.toggle('yky-conflict',conflicts.some(c=>c.op.id===m.id));
      }
    }
  }
  function inspecting(isNew) {
    if(isNew)$('inspector').classList.add('open');
    if(!isNew&&api.selected().length===0)$('inspector').classList.remove('open');
  }
  function inspector(form,m,isNew,design) {
    if(!isNew) {
      form.insertAdjacentHTML('beforebegin','<div class="eu-tip eu-sheet" data-i18n-skip>'+YKYTip.card(m,api.tree(),info(api.tree()))+'</div>'+
        '<button type="button" class="sheet-copy" data-copy="'+esc(m.id)+'">'+iconButton+' 复制给 Agent</button>');
      if(!design&&isLive(api.tree())&&taskIcons.has(m.icon)){
        $('mission-icon-image').src=taskIcons.get(m.icon);
        $('mission-icon-image').hidden=false;
        $('mission-icon-empty').hidden=true;
      }
    }
    for(const field of form.children) {
      if(!field.classList.contains('form-actions')&&!field.querySelector('[name="name"],[name="description"],[name="col"],#pick-icon')&&field.id!=='mission-icon-preview')field.classList.add('yky-expert');
    }
  }
  function hide(){clearTimeout(hoverTimer);hovering=null;tip.hidden=true;}
  function reveal(el) {
    hide();
    hovering=el;
    hoverTimer=setTimeout(()=>{
      if(!el.isConnected||hovering!==el)return;
      const m=api.mission(el.dataset.task);
      if(!m)return;
      (trial.open?trial:document.body).append(tip);
      tip.innerHTML=YKYTip.card(m,api.tree(),info(api.tree()),trial.open?done:null);
      tip.hidden=false;tip.scrollTop=0;
      const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
      const right=r.right+w+16<innerWidth;
      tip.style.left=Math.max(8,right?r.right+6:r.left-w-6)+'px';
      tip.style.top=Math.max(8,Math.min(innerHeight-h-10,r.top-12))+'px';
    },140);
  }
  async function copy(btn) {
    const m=api.mission(btn.dataset.copy),t=api.tree();
    if(!m)return;
    const label=isLive(t)?model.rootName:'offline';
    const text='eu4mission://task/'+encodeURIComponent(label)+'/'+encodeURIComponent(t.filename)+'#'+encodeURIComponent(m.id)+
      '\n任务「'+m.name+'」 · missions/'+t.filename+' · '+m.id+
      (isLive(t)?'\n请按 .yky/README.md 和 .yky/current.json 读取该任务最新定义，按编号定位。':'\n离线草稿，请核对对应工程。');
    try {
      if(desktop?.copyMission)await desktop.copyMission(text);
      else await navigator.clipboard.writeText(text);
    } catch(e){
      const error='复制失败 · '+e.message;
      if(trial.open)$('test-help').textContent=error;
      else api.toast(error,true);
      return;
    }
    if(!btn.classList.contains('copied')){
      btn.classList.add('copied');
      const prev=btn.innerHTML;
      btn.textContent='✓';
      setTimeout(()=>{btn.innerHTML=prev;btn.classList.remove('copied');},1200);
    }
    const message='已复制「'+m.name+'」 · 粘贴给 Agent';
    if(trial.open)$('test-help').textContent=message;
    else api.toast(message);
  }
  function drawTest() {
    hide();
    const t=api.tree(), liveTree={...t,missions:api.visible()};
    const layout=GamePreview.layout(liveTree,1,1000,true);
    const {parts,routes}=GamePreview.arrowLayout(liveTree,layout);
    const canvas=$('test-tree');
    canvas.style.width=layout.width+'px';
    canvas.style.height=layout.height+'px';
    const spriteAt=(key,x,y,w,h)=>'<img class="trial-arrow" alt="" src="'+PreviewAssets.arrows[key].src+'" style="left:'+x+'px;top:'+y+'px;'+(w?'width:'+w+'px;height:'+h+'px;':'')+'">';
    let arrows=parts.map(p=>spriteAt(p.key,p.x,p.y)).join('');
    for(const route of routes)for(let i=1;i<route.points.length;i++){
      const a=route.points[i-1], b=route.points[i];
      if(a.x===b.x)arrows+=spriteAt('arrow_half_top',a.x-5.5,Math.min(a.y,b.y),11,Math.abs(b.y-a.y));
      else arrows+=spriteAt('skip_slot',Math.min(a.x,b.x),a.y-5.5,Math.abs(b.x-a.x),11);
    }
    canvas.innerHTML='<div class="test-banner">'+esc(t.name)+'</div>'+arrows+layout.nodes.map(({mission:m,x,y})=>{
      const state=done.has(m.id)?'done':m.requires.every(r=>done.has(r))?'ready':'locked';
      return '<div class="test-cell '+state+(isLive(t)&&highlight.has(m.id)?' yky-updated':'')+'" data-task="'+esc(m.id)+'" style="left:'+x+'px;top:'+y+'px">'+
        '<button class="trial-node" data-play="'+esc(m.id)+'" aria-label="'+esc(m.name)+'" aria-pressed="'+done.has(m.id)+'">'+portrait(m,state)+
        (state==='done'?'<b>✓</b>':'')+'</button>'+copyButton(m)+'</div>';
    }).join('');
    $('trial-name').textContent='任务树试玩';
    $('test-count').textContent='已完成 '+done.size+' / '+layout.nodes.length;
    $('test-help').textContent='点击模拟完成或撤回，悬停查看效果。仅模拟前置关系，假定其他条件已满足，不写入 Mod。';
  }
  function play(btn) {
    const id=btn.dataset.play,m=api.mission(id);
    const missing=m.requires.filter(r=>!done.has(r));
    if(missing.length){
      $('test-help').textContent='请先完成「'+missing.map(r=>api.mission(r)?.name||'其他树的前置任务').join('」「')+'」';
      return;
    }
    if(done.has(id)){
      done.delete(id);
      let n;
      do {
        n=done.size;
        for(const r of done)if(!api.mission(r)?.requires.every(p=>done.has(p)))done.delete(r);
      }while(n!==done.size);
    }else done.add(id);
    drawTest();
  }
  function mode() {
    document.body.classList.toggle('yky-simple',minimal);
    $('inspector').classList.remove('open');
    status();api.renderCanvas();
  }
  function start() {
    $('yky-send').onclick=sendDraft;
    $('yky-auto').onchange=e=>{
      const enabled=e.target.checked;
      if(enabled&&(draft.length||api.unsaved())&&!sendDraft()){e.target.checked=false;return;}
      auto=enabled;localStorage.setItem('yky.auto',auto?'on':'off');status();
    };
    $('yky-review').onclick=()=>api.confirmDiscard(review);
    $('yky-agent').onclick=async()=>{
      if(!deployment?.ok){
        showDeployment(await desktop.agentStatus(true));
        api.toast(deployment.ok?'已修复 Agent 配置':'请检查项目目录是否可写 · '+$('yky-agent').title,!deployment.ok);
        return;
      }
      try{await desktop.openModInCode();}
      catch{report('未能启动 VS Code，请确认本机已安装 VS Code');}
    };
    desktop?.onAgentStatus(showDeployment);
    new ResizeObserver(()=>{
      api.renderCanvas();
      if(minimal&&$('inspector').classList.contains('open'))document.querySelector('#cards .selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
    }).observe($('canvas-scroll'));
    $('yky-mode').onclick=()=>{minimal=!minimal;localStorage.setItem(pref,minimal?'on':'off');mode();};
    $('yky-pick').onclick=()=>api.confirmDiscard(()=>{if(draft.length)api.toast('请先发送同步或撤销草稿',true);else open(true);});
    $('yky-choose').onclick=()=>open(true);
    $('yky-skip').onclick=()=>welcome.close();
    $('yky-test').onclick=()=>api.confirmDiscard(()=>{
      done.clear();trial.showModal();drawTest();trial.querySelector('.test-scroll').scrollTo(0,0);
    });
    $('test-reset').onclick=()=>{done.clear();drawTest();};
    $('test-back').onclick=()=>trial.close();
    trial.onclose=()=>{hide();document.body.append(tip);$('test-tree').replaceChildren();};
    document.addEventListener('click',e=>{
      const btn=e.target.closest('[data-copy]'), playBtn=e.target.closest('[data-play]');
      if(btn){e.stopPropagation();copy(btn);}
      else if(playBtn)play(playBtn);
    },true);
    for(const name of ['dblclick','keydown','contextmenu']) document.addEventListener(name,e=>{
      if(e.target.closest('[data-copy]'))e.stopPropagation();
    },true);
    document.addEventListener('pointerover',e=>{
      const node=e.target.closest('[data-task]');
      if(e.buttons||e.target.closest('[data-copy]')){hide();return;}
      if(node&&node!==hovering)reveal(node);
    });
    document.addEventListener('pointerout',e=>{
      if(hovering&&hovering.contains(e.target)&&!hovering.contains(e.relatedTarget)&&!tip.contains(e.relatedTarget)){
        clearTimeout(hoverTimer);
        hoverTimer=setTimeout(()=>{if(!tip.matches(':hover'))hide();},100);
      }
    });
    tip.addEventListener('pointerleave',hide);
    document.addEventListener('pointerdown',e=>{if(!tip.contains(e.target))hide();},true);
    document.addEventListener('scroll',e=>{if(e.target!==tip)hide();},true);
    window.addEventListener('blur',hide);
    window.addEventListener('focus',()=>{if(model){desktop.agentStatus(false).then(showDeployment);refresh();}});
    window.addEventListener('resize',hide);
    mode();
    desktop?.onModChanged(refresh);
    open(false).catch(e=>report(e.message));
  }
  return {start,status,cards,inspector,inspecting,commit,restore};
}};
