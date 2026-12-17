live = YKY.attach({
  tree, visible, mission, customIcons:()=>project.iconLibrary||[], toast, confirmDiscard, renderCanvas, selectOne, scrollToMission,
  persist, unsaved:()=>editorDirty||draftNew, saved:id=>project.trees.find(t=>t.id===id),
  title: m=>Vanilla.displayTitle(m),
  selected:()=>[...selected],
  busy:()=>editorDirty||draftNew||!!gesture||$('modal').open,
  receive(t,changed) {
    const old=project.trees.find(x=>x.id===t.id);
    if(changed && old) {
      // Rebase local undo snapshots too, so Ctrl+Z cannot replay a stale task tree.
      for(const stack of [history,future])for(let i=stack.length-1;i>=0;i--){
        const prior=stack[i].project.trees.find(x=>x.id===old.id);
        if(!prior)continue;
        const merged=YKYEdits.merge(t,YKYEdits.diff(old,prior),prior);
        if(merged.conflicts.length){stack.splice(0,i+1);break;}
        Object.assign(prior,merged.tree);
      }
      t.hiddenGroups=old.hiddenGroups;
      t.viewProfile=old.viewProfile;
      if(old.gridRows)t.gridRows=old.gridRows;
    } else {
      history=[];future=[];resetSelection();
    }
    if(old)project.trees[project.trees.indexOf(old)]=t;
    else project.trees.unshift(t);
    if(!changed)C.reopenTree(project,t.id);
    selected=new Set([...selected].filter(id=>mission(id)));
    render();persist();
  }
});
live.start();
