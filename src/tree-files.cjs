'use strict';
const C = require('./core.js');
const {encode} = require('./special.js');
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const lines = s => s.replace(/\r+\n/g, '\n');
const tokens = s => C.lex(s).map(t => t.value);
const byId = t => new Map(t.missions.map(m => [m.id,m]));

function replaceSpans(text, spans) {
  for (const [start,end,body] of spans.sort((a,b) => b[0]-a[0]))
    text = text.slice(0,start) + body + text.slice(end);
  return text;
}
function nodes(source, ids) {
  const result = new Map();
  for (const group of C.parse(source)) {
    if (!group.entries?.some(e => e.key === 'slot')) continue;
    for (const node of group.entries)
      if (node.entries && ids.has(node.key)) result.set(node.key,{node,group});
  }
  return result;
}
const structure = m => [m.groupId,m.visibility||'inherit',m.displayCondition||'',!!m.refreshOnComplete];
const groupKey = m => JSON.stringify([m.col,...structure(m).slice(0,3)]);
const fields = {row:'position',requires:'required_missions',icon:'icon',requirements:'trigger',rewards:'effect'};
const controlled = new Set(Object.values(fields));
const fieldEntries = list => C.parse(list.join('\n'));
const sameLines = (a,b) => same(a.map(lines),b.map(lines));

function byKey(entries) {
  const result = new Map();
  for (const entry of entries) {
    if (!result.has(entry.key)) result.set(entry.key,[]);
    result.get(entry.key).push(entry);
  }
  return result;
}

function editEntries(container, old, next, entries, eol, indent) {
  const before = byKey(old), after = byKey(next), actual = byKey(entries), spans = [], insert = [];
  for (const key of new Set([...before.keys(),...after.keys()])) {
    const previous = before.get(key) || [], desired = after.get(key) || [], found = actual.get(key) || [];
    const original = entries=>entries.map(e=>e.raw);
    if (sameLines(original(previous),original(desired))) continue;
    // A derived column can override a property of its logical task group.
    if (!same(previous.map(e=>tokens(e.raw)),found.map(e=>tokens(e.raw)))) continue;
    for (const [i,entry] of found.entries()) {
      const value = desired[i]?.raw;
      if (value === undefined || lines(value) !== lines(previous[i].raw))
        spans.push([entry.start,entry.end,value === undefined ? '' : lines(value).replace(/\n/g,eol)]);
    }
    insert.push(...desired.slice(found.length).map(e=>indent+lines(e.raw).replace(/\n/g,eol)));
  }
  if (insert.length) spans.push([container.end-1,container.end-1,eol+insert.join(eol)+eol]);
  return spans;
}

function editScript(source, before, next) {
  const old = byId(before), now = byId(next);
  const groupSignature = groups => groups.map(g=>[g.id,g.col,g.props.map(lines)]);
  const groupsChanged = !same(groupSignature(before.groups),groupSignature(next.groups)) ||
    !same(before.branchSets,next.branchSets) || !same(before.scriptFiles,next.scriptFiles);
  const different = (a,b,key) => typeof a[key] === 'string' && typeof b[key] === 'string'
    ? lines(a[key]) !== lines(b[key]) : !same(a[key],b[key]);
  const changed = next.missions.filter(m => {
    const a = old.get(m.id);
    return !a || !same(structure(a),structure(m)) ||
      !sameLines(a.extra,m.extra) || ['col',...Object.keys(fields)].some(key => different(a,m,key));
  });
  if (!groupsChanged && !changed.length && old.size === now.size) return source;
  if (!now.size) throw Error('已连接的任务树需要至少保留一个任务。');
  const nextGroups = new Map(next.groups.map(group=>[group.id,group]));
  if (before.groups.some(group=>!nextGroups.has(group.id) || group.col!==nextGroups.get(group.id).col))
    throw Error('现有任务组的整体移列或删除无法无损同步，请在独立工程中编辑。');
  const original = nodes(source,old), result = [], targets = new Map();
  for (const [id,{group}] of original) targets.set(groupKey(old.get(id)),group);
  const generated = C.exportScript(next), updated = nodes(generated,now);
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const generatedEol = value => lines(value).replace(/\n/g,eol);
  const sourceGroups = new Map(C.parse(source).map(group=>[group.key,group]));
  for (const previous of before.groups) {
    const desired = nextGroups.get(previous.id);
    if (sameLines(previous.props,desired.props)) continue;
    const physical = new Set([previous.id]);
    for (const [id,{group}] of original) if (old.get(id).groupId===previous.id) physical.add(group.key);
    for (const key of physical) {
      const group = sourceGroups.get(key);
      const props = group.entries.filter(entry=>entry.key!=='slot' && !old.has(entry.key));
      result.push(...editEntries(group,fieldEntries(previous.props),fieldEntries(desired.props),props,eol,'\t'));
    }
  }
  const newGroups = new Map(), metadata = new Map();
  for (const [id,{node}] of original) if (!now.has(id)) {
    result.push([node.start,node.end,'']);
    metadata.set(id,'');
  }
  for (const line of generated.split('\n')) if (line.startsWith('# @forge_meta ')) {
    const {id} = JSON.parse(line.slice(14));
    const a = old.get(id), b = now.get(id);
    if (!a || groupKey(a) !== groupKey(b) || (b.refreshOnComplete && different(a,b,'rewards')) ||
        !!a.refreshOnComplete !== !!b.refreshOnComplete)
      metadata.set(id,line);
  }
  for (const m of changed) {
    const a = old.get(m.id), {node,group} = original.get(m.id) || {};
    const compiled = updated.get(m.id);
    const spans = [];
    if (a && !sameLines(a.extra,m.extra)) {
      const entries = node.entries.filter(entry=>!controlled.has(entry.key));
      for (const [start,end,value] of editEntries(node,fieldEntries(a.extra),fieldEntries(m.extra),entries,eol,'\t\t'))
        spans.push([start-node.start,end-node.start,value]);
    }
    for (const [key,field] of Object.entries(fields)) {
      if (!a || (!different(a,m,key) && (key !== 'rewards' || !!a.refreshOnComplete === !!m.refreshOnComplete))) continue;
      const previous = node.entries.find(e => e.key === field);
      const value = generatedEol(compiled.node.entries.find(e => e.key === field).raw);
      if (previous) spans.push([previous.start-node.start,previous.end-node.start,value]);
      else spans.push([node.raw.length-1,node.raw.length-1,'\t'+value+eol+'\t']);
    }
    const body = node ? replaceSpans(node.raw,spans) : generatedEol(compiled.node.raw);
    const dest = a && groupKey(m) === groupKey(a) ? group : targets.get(groupKey(m));
    if (node) result.push([node.start,node.end,dest === group ? body : '']);
    if (dest && dest !== group) result.push([dest.end-1,dest.end-1,eol+'\t'+body+eol]);
    if (!dest) {
      const vacant = sourceGroups.get(compiled.group.key);
      if (compiled.group.key === m.groupId && vacant) {
        result.push([vacant.end-1,vacant.end-1,eol+'\t'+body+eol]);
        continue;
      }
      if (!newGroups.has(compiled.group)) newGroups.set(compiled.group,[]);
      newGroups.get(compiled.group).push(body);
    }
  }
  for (const {0:line,index} of source.matchAll(/^# @forge_meta [^\r\n]*/gm)) {
    let id;
    try { id = JSON.parse(line.slice(14)).id; } catch { continue; }
    if (metadata.has(id)) {
      result.push([index,index+line.length,metadata.get(id)]);
      metadata.delete(id);
    }
  }
  const append = [];
  const existingGroups = new Set(before.groups.map(group=>group.id));
  const occupiedGroups = new Set([...newGroups.keys()].map(group=>group.key));
  for (const group of C.parse(generated)) {
    if (existingGroups.has(group.key) || !nextGroups.has(group.key)) continue;
    if (sourceGroups.has(group.key)) throw Error('已有同名任务组 · '+group.key);
    if (!occupiedGroups.has(group.key)) append.push(generatedEol(group.raw));
  }
  for (const [group,bodies] of newGroups) {
    let key = group.key;
    while (sourceGroups.has(key)) key += '_';
    sourceGroups.set(key,group);
    const props = group.entries.filter(entry=>!now.has(entry.key)).map(entry=>generatedEol(entry.raw));
    append.push([...(nextGroups.has(key)?[]:['# @forge_group '+key]),key+' = {',...props.map(prop=>'\t'+prop),...bodies.map(body=>'\t'+body),'}'].join(eol));
  }
  if (!same(before.branchSets,next.branchSets) || !same(before.scriptFiles,next.scriptFiles)) {
    const previous = source.match(/^# @forge_project_meta [^\r\n]*/m);
    const updated = generated.match(/^# @forge_project_meta [^\r\n]*/m)?.[0];
    if (previous) result.push([previous.index,previous.index+previous[0].length,updated || '']);
    else if (updated) append.push(updated);
  }
  append.push(...[...metadata.values()].filter(Boolean));
  if (append.length) result.push([source.length,source.length,eol+append.join(eol+eol)+eol]);
  return replaceSpans(source,result);
}

// Compare parsed values after compiling, including extra fields, not just task counts.
function verifyTree(want, got) {
  const actual = byId(got);
  if (actual.size !== want.missions.length) throw Error('回读任务数量不一致');
  for (const m of want.missions) {
    const x = actual.get(m.id);
    const signature = v => [v.col,v.row,v.requires,v.icon,structure(v),tokens(v.requirements),
      tokens(v.rewards),[...byKey(fieldEntries(v.extra)).entries()].sort(([a],[b])=>a.localeCompare(b))
        .map(([key,entries])=>[key,entries.map(entry=>tokens(entry.raw))])];
    if (!x || !same(signature(x),signature(m))) throw Error('任务回读不一致 · '+m.name);
    if (x.name !== m.name || lines(x.description) !== lines(m.description))
      throw Error('中文文本回读不一致 · '+m.name);
  }
}

// Preserve the original owner, ordering, double-byte escaping, BOM and other languages.
function editLocale(files, before, next, texts = {}) {
  const diff = new Map(), old = byId(before), now = byId(next);
  const lang = next.language || 'l_english';
  const previous = before.localisation?.[lang] || {}, current = next.localisation?.[lang] || {};
  for (const k of new Set([...Object.keys(previous),...Object.keys(current)]))
    if (previous[k] !== current[k]) diff.set(k,current[k]);
  for (const [key,value] of Object.entries(texts)) {
    if (!/^[\w.-]+$/.test(key) || typeof value !== 'string') throw Error('提示文本条目无效');
    diff.set(key,value);
  }
  for (const [id,m] of now) {
    const a = old.get(id);
    if (!a || a.name !== m.name) diff.set(id+'_title',m.name);
    if (!a || lines(a.description) !== lines(m.description)) diff.set(id+'_desc',m.description);
  }
  for (const id of old.keys()) if (!now.has(id)) {
    diff.set(id+'_title',undefined); diff.set(id+'_desc',undefined);
  }
  if (!diff.size) return;
  const loc = [...files.keys()].filter(p => /\.yml$/i.test(p) && C.parseLocalization(files.get(p)).lang === lang);
  const owners = new Map(), rows = new Map();
  for (const p of loc) {
    const entries = files.get(p).split(/(?<=\n)/);
    rows.set(p,entries);
    entries.forEach((line,i) => {
      const k = line.match(/^\s*([^\s:#]+)\s*:\s*\d*\s*"/)?.[1];
      if (k) owners.set(k,{p,i});
    });
  }
  const main = owners.get(before.missions[0].id+'_title')?.p ||
    loc.find(p => p.endsWith('/zzz_forge_'+lang+'.yml')) || loc.at(-1) ||
    'localisation/replace/yky_missions_'+lang+'.yml';
  const hints = loc.find(p => p.endsWith('/zzz_cas_additions_'+lang+'.yml')) || main;
  for (const [key,value] of diff) {
    const owner = owners.get(key);
    if (value === undefined && !owner) continue;
    const p = owner?.p || (/_(title|desc)$/.test(key) ? main : hints);
    const original = files.get(p) || '';
    const eol = original.includes('\r\n') ? '\r\n' : '\n';
    if (!rows.has(p)) rows.set(p,['\uFEFF'+lang+':'+eol]);
    const entries = rows.get(p);
    if (value === undefined) { entries[owner.i]=''; continue; }
    const escaped = lines(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
    const quoted = lang === 'l_english' && (!original || /[\x10-\x13]/.test(original) || !/[\u3400-\u9fff]/.test(original))
      ? encode(escaped) : escaped;
    if (owner) {
      const row = entries[owner.i];
      const value = row.match(/^(\s*[^\s:#]+\s*:\s*\d*\s*")((?:\\.|[^"\\])*)"/);
      if (!value) throw Error('请先修复这条本地化文本 · '+key);
      entries[owner.i]=value[1]+quoted+row.slice(value[1].length+value[2].length);
    } else {
      if (!entries.at(-1).endsWith('\n')) entries.push(eol);
      entries.push(' '+key+':0 "'+quoted+'"'+eol);
    }
  }
  for (const [p,entries] of rows) {
    const updated = entries.join('');
    if (updated !== files.get(p)) files.set(p,updated);
  }
}
module.exports = {editScript, editLocale, verifyTree};

