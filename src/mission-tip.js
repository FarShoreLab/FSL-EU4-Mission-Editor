'use strict';
window.YKYTip = (() => {
  const escape = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const country = {POR:'葡萄牙',ARA:'阿拉贡',SPA:'西班牙',CAS:'卡斯蒂利亚',GRA:'格拉纳达',PAP:'教宗国',NAP:'那不勒斯',KNI:'医院骑士团',ROOT:'我国',emperor:'神圣罗马皇帝',every_province:'符合要求的省份',every_subject_country:'符合要求的属国'};
  const flat = {
    missionaries:'传教士',colonists:'殖民者',merchants:'商人',diplomatic_upkeep:'外交关系',diplomatic_reputation:'外交声誉',
    global_colonial_growth:'全局移民增长',legitimacy:'年度正统性',prestige:'年度威望',global_unrest:'全国叛乱度',local_unrest:'本地叛乱度',
    fort_level:'要塞等级',local_defender_dice_roll_bonus:'防御方骰子点数',liberty_desire:'独立倾向',reduced_liberty_desire:'降低独立倾向',
    papal_influence:'年度教廷影响力',tolerance_own:'正统信仰容忍度',interest:'年利息',inflation_reduction:'年度通胀降低',governing_capacity:'行政容量',
    army_tradition:'年度陆军传统',global_autonomy:'月度自治度',cavalry_shock:'骑兵冲击'
  };
  const ratio = {
    global_tax_modifier:'国家税收',local_tax_modifier:'本地税收',global_manpower_modifier:'全国人力',manpower_recovery_speed:'人力恢复速度',
    improve_relation_modifier:'改善关系速度',land_morale:'陆军士气',discipline:'训练度',naval_morale:'海军士气',galley_power:'桨帆船战斗力',
    global_missionary_strength:'传教强度',infantry_power:'步兵战斗力',cavalry_power:'骑兵战斗力',heavy_ship_power:'重型船只战斗力',
    naval_forcelimit_modifier:'海军上限',land_forcelimit_modifier:'陆军上限',global_sailors_modifier:'全国水手',sailors_recovery_speed:'水手恢复速度',
    global_ship_cost:'造船花费',global_ship_recruit_speed:'造船时间',naval_maintenance_modifier:'海军维护费',land_maintenance_modifier:'陆军维护费',
    local_fort_maintenance_modifier:'本地要塞维护费',local_garrison_size:'本地驻军规模',garrison_growth:'驻军增长',local_manpower_modifier:'本地人力',
    local_state_maintenance_modifier:'本地直属州维护费',local_development_cost:'本地发展成本',province_trade_power_modifier:'本地贸易竞争力',
    local_production_efficiency:'本地生产效率',liberty_desire_from_subject_development:'属国发展度带来的独立倾向',range:'殖民范围',
    colony_cost_modifier:'殖民地花费',colonist_placement_chance:'殖民成功率',native_assimilation:'原住民同化',local_sailors_modifier:'本地水手',
    local_ship_cost:'本地造船花费',local_religious_conversion_resistance:'本地抵抗改教',missionary_maintenance_cost:'传教士维护费',
    land_attrition:'陆军损耗',reinforce_speed:'增援速度',movement_speed:'移动速度',own_coast_naval_combat_bonus:'本国沿海海战加成',
    warscore_cost_vs_other_religion:'对其他宗教的战争分数花费',trade_efficiency:'贸易效率',global_trade_power:'全局贸易竞争力',
    production_efficiency:'生产效率',reform_progress_growth:'改革进度增长',global_trade_goods_size_modifier:'商品产出',development_cost:'发展成本',
    cav_to_inf_ratio:'骑步比例',cavalry_cost:'骑兵花费',cavalry_flanking:'骑兵侧翼能力',nobles_influence_modifier:'贵族影响力'
  };
  const gains={add_adm_power:'行政点数',add_dip_power:'外交点数',add_mil_power:'军事点数',add_prestige:'威望',add_treasury:'金币',add_stability:'稳定度',add_legitimacy:'正统性',add_manpower:'人力（千）',add_papal_influence:'教廷影响力',add_splendor:'辉煌点数',add_army_tradition:'陆军传统',add_navy_tradition:'海军传统',add_corruption:'腐败度',add_inflation:'通货膨胀',add_devotion:'奉献度',add_absolutism:'专制度',add_republican_tradition:'共和传统'};
  const penalties=/cost|unrest|attrition|maintenance|recruit_speed|liberty_desire_from|^liberty_desire$|^interest$|corruption|^add_inflation$|^global_autonomy$/;
  const gold=s=>'§Y'+s+'§!';
  function number(key,value,pct=false) {
    const n=Number((Number(value)*(pct?100:1)).toFixed(3));
    if (!Number.isFinite(n)) return gold('动态数值');
    return (n===0?'§W':(n>0)!==penalties.test(key)?'§G':'§R')+(n>0?'+':'')+n+(pct?'%':'')+'§!';
  }
  function rich(value,dict) {
    let color='', out='';
    const str=String(value||'').replace(/\$([\w.-]+)(?:\|[^$]+)?\$/g,(s,k)=>dict[k]||s);
    for(const s of str.split(/(§[a-zA-Z!])/g)) {
      if(/^§[a-zA-Z!]$/.test(s)) {color=s[1]==='!'?'':s[1];continue;}
      const token=escape(s).replace(/\n/g,'<br>');
      out+=color?'<span class="eu-'+color+'">'+token+'</span>':token;
    }
    return out;
  }
  function card(m,t,context={},done=null) {
    const dict={...context.dict,...t.localisation?.[t.language]},events=context.events||{},mods=context.modifiers||{};
    const province=id=>globalThis.ProvinceData?.provinces?.[id]?.name||'省份 '+id;
    const scope=id=>country[id]||(/^\d+$/.test(id)?province(id):id);
    const property=(e,k)=>e.entries?.find(x=>x.key===k)?.value?.replace(/^"|"$/g,'')||'';
    const safe=s=>rich(s,dict);
    const conditions=entries=>window.YKYConditions(entries,dict,province);
    const requirements=t.designSet?[m.designCondition].filter(Boolean):conditions(EU4.parse(m.requirements||''));
    const reward=[],effects=[],tips=new Set(),seen=new Set();
    function buff(key,duration,who='',choice='') {
      const tag=[key,duration,who,choice].join('/');
      if(seen.has(tag))return;
      seen.add(tag);
      const d=Number(duration);
      const span=d===-1?'永久':d>0?(d%365===0?d/365+' 年':d+' 天'):'';
      const details=(mods[key]||[]).map(([k,v])=>{
        if(k==='can_not_declare_war')return '§R不能宣战§!';
        const name=flat[k]||ratio[k]||dict[k];
        return name?name+' '+number(k,v,!!ratio[k]):'';
      }).filter(Boolean);
      const label=dict[key]||'特殊修正';
      effects.push('<div class="eu-mod">'+safe((choice?choice+' · ':'')+(who?scope(who)+' · ':'')+gold(label)+(span?'（'+span+'）':''))+
        details.map(d=>'<div>'+safe(d)+'</div>').join('')+'</div>');
    }
    function collect(entries,who='') {
      const prefix=who?gold(scope(who))+' · ':'';
      for(const e of entries) {
        const k=e.key,v=e.value?.replace(/^"|"$/g,'');
        if(k==='custom_tooltip'||k==='tooltip') {if(dict[v])tips.add(dict[v]);continue;}
        if(gains[k])reward.push(prefix+gains[k]+' '+number(k,v));
        else if(/^(country|province)_event$/.test(k)) {
          const id=property(e,'id')||v,evt=events[id];
          const title=dict[evt?.title]||dict[id+'.t']||(id==='flavor_spa.8'?'格拉纳达王国的命运':'');
          reward.push(prefix+(title?'触发事件「'+gold(title)+'」':'触发后续事件'));
          for(const b of evt?.buffs||[]) buff(b.key,b.duration,b.scope||who,evt.options>1&&b.choice?'选项 · '+(dict[b.choice]||'依事件选择'):'');
        } else if(/^add_(country|province)_modifier$/.test(k))buff(property(e,'name'),property(e,'duration'),who);
        else if(k==='add_great_project_tier')reward.push(prefix+gold(property(e,'type')==='malta_forts'?'马耳他堡垒':'伟大工程')+' 等级 '+number(k,property(e,'tier')));
        else if(k==='add_permanent_claim')reward.push('获得对'+gold(scope(who||v))+'的永久宣称');
        else if(k==='swap_non_generic_missions')reward.push('刷新国家任务');
        else if(k==='if'||k==='else_if'||k==='else'){
          const limit=e.entries.find(c=>c.key==='limit');
          reward.push(limit?'若'+conditions(limit.entries).join('，')+'：':'否则：');
          collect(e.entries,who);
        } else if(k==='hidden_effect'||k==='limit'||k==='set_country_flag')continue;
        else if(e.entries&&(/^([A-Z]{3}|\d+)$/.test(k)||country[k]))collect(e.entries,k);
        else if(dict[k])reward.push(prefix+dict[k]);
        else reward.push('另有特殊效果，需在游戏内确认');
      }
    }
    if(t.designSet) {if(m.designReward)reward.push(m.designReward);}
    else collect(EU4.parse(m.rewards||''));
    const previous=m.requires.map(id=>{
      const name=t.missions.find(x=>x.id===id)?.name||'其他任务树的前置任务';
      return (done?(done.has(id)?'§G✓§! ':'§R×§! '):'')+'完成「'+gold(name)+'」';
    });
    const rows=arr=>arr.map(s=>'<div class="eu-line">'+safe(s)+'</div>').join('');
    const state=done?(done.has(m.id)?'§G已完成§!':m.requires.every(id=>done.has(id))?'§G可模拟完成§!':'§R前置未完成§!'):'';
    const empty=m.rewards?.trim()?'特殊效果需在游戏内确认':'尚未设置奖励';
    return '<div class="eu-title">'+safe(m.name)+'<small>'+safe(state)+'</small></div>'+
      (m.description?'<div class="eu-desc">'+safe(m.description)+'</div>':'')+
      '<div class="eu-sub">完成条件</div>'+rows([...previous,...requirements])+
      (!previous.length&&!requirements.length?'<div class="eu-muted">无额外条件</div>':'')+
      '<div class="eu-sub">完成效果</div>'+rows(reward)+
      [...tips].map(s=>'<div class="eu-hint">'+safe(s)+'</div>').join('')+effects.join('')+
      (!reward.length&&!tips.size&&!effects.length?'<div class="eu-muted">'+empty+'</div>':'');
  }
  return {card,escape};
})();
