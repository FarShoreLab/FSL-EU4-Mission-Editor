"""Apply the FSL editor to a local EU4 Mission Forge 1.1.8 installation."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import zipfile

src = Path(__file__).resolve().parent
root = src.parent
title = 'FSL EU4任务树编辑器'
parser = argparse.ArgumentParser(description=title)
parser.add_argument('origin', nargs='?', type=Path, help='原版 EU4MissionForge.exe 所在文件夹')
parser.add_argument('--zip', action='store_true', help='另存本机自用的便携包')
args = parser.parse_args()
origin = args.origin or root / 'work' / 'original' / 'EU4任务树编译器_便携版'
if args.origin is None and not origin.is_dir():
    from tkinter.filedialog import askdirectory
    folder = askdirectory(title='选择原版 EU4MissionForge.exe 所在文件夹', mustexist=True)
    if not folder:
        raise SystemExit(0)
    origin = Path(folder)
out = root / 'FSL-EU4'
app = out / 'engine' / 'resources' / 'app'
base = origin / 'engine' / 'resources' / 'app'
if origin.resolve() == out.resolve() or not (base / 'package.json').is_file():
    raise SystemExit('请选择独立的原版目录，目录中应包含 EU4MissionForge.exe 和 engine。')
pkg = json.loads((base / 'package.json').read_text(encoding='utf-8'))
if (pkg.get('name'), pkg.get('version')) != ('eu4-mission-forge', '1.1.8'):
    raise SystemExit('此版本仅支持原版 EU4 Mission Forge 1.1.8。')
for name, expected in {
    'index.html': '11274d3596478a77d4bc480f4a392c6f059da719c925c6e72e58bfb504f42d83',
    'main.cjs': '6328020718212d24a3761028efd62baa687c00740efe219d3c91bd54f136022c',
    'preload.cjs': 'ebeb67c3bad00d48e88d21a98a37939b39e226c55966d6b16d86fd0e55d78a50',
}.items():
    if hashlib.sha256((base / name).read_bytes()).hexdigest() != expected:
        raise SystemExit(f'{name} 与原版 1.1.8 不一致，已停止安装。')

manuals = ['使用说明.html', 'English quick start.html', '第三方声明.txt']
for name in ['engine', '教程图片']:
    shutil.copytree(origin / name, out / name, dirs_exist_ok=True, ignore=shutil.ignore_patterns('debug.log'))
for name in manuals:
    shutil.copy2(origin / name, out / name)

def edit(name, replacements):
    data = (base / name).read_text(encoding='utf-8')
    for match, new in replacements:
        if data.count(match) != 1:
            raise RuntimeError(f'{name} needs exactly one match for {match[:66]}')
        data = data.replace(match, new)
    (app / name).write_text(data, encoding='utf-8', newline='\n')

for f in src.iterdir():
    if f.suffix in {'.mdc','.css','.cjs','.js'}:
        shutil.copy2(f, app / f.name)

edit('main.cjs',[
    ("function writeWorkspace(json)", "require('./desktop.cjs')({window:()=>mainWindow,trusted,dataDirectory});\nfunction writeWorkspace(json)"),
    ("label('EU4 任务树编译器','EU4 Mission Forge')+' 1.1.8'", repr(title)),
    ("title:'EU4 任务树编译器 1.1.8'", f"title:'{title}'"),
    ("showErrorBox('EU4 Mission Forge',", f"showErrorBox('{title}',"),
])
edit('preload.cjs',[("  loadWorkspace:", """  chooseMod:choose=>ipcRenderer.invoke('mod:open',choose),
  commitMod:data=>ipcRenderer.sendSync('mod:commit',data),
  refreshMod:rev=>ipcRenderer.invoke('mod:refresh',rev),
  selectMod:data=>ipcRenderer.invoke('mod:select',data),
  openModInCode:()=>ipcRenderer.invoke('mod:code'),
  agentStatus:repair=>ipcRenderer.invoke('mod:agent',repair),
  onAgentStatus:callback=>ipcRenderer.on('mod:status',(_,status)=>callback(status)),
  undoMod:data=>ipcRenderer.invoke('mod:undo',data),
  copyMission:text=>ipcRenderer.invoke('mod:copy',text),
  onModChanged:callback=>ipcRenderer.on('mod:changed',(_,error)=>callback(error)),
  loadWorkspace:""")])
attach = (src / 'attach.inc').read_text(encoding='utf-8')
edit('index.html',[
    ('<title>EU4 任务工坊</title>', f'<title>{title}</title>'),
    ("document.title=language==='en'?'EU4 Mission Forge':'EU4 任务工坊';", ''),
    ('Math.max(compact?780:650,', "Math.max(compact?(document.body.classList.contains('yky-simple')?1120:780):650,"),
    ('</style></head>', '</style><link rel="stylesheet" href="yky.css"></head>'),
    ('</script><script>(() => {\n\'use strict\';\nconst C=EU4,D=Design', '''</script><script src="conditions.js"></script><script src="mission-tip.js"></script><script src="edits.js"></script><script src="yky.js"></script>
<script>(() => {
'use strict';
let live;
const C=EU4,D=Design'''),
    ('history.push({project:before,label});','live?.commit(project);history.push({project:before,label});'),
    ("const h=history.pop();", "if(!live?.restore(history.at(-1).project))return;const h=history.pop();"),
    ("const h=future.pop();", "if(!live?.restore(future.at(-1).project))return;const h=future.pop();"),
    ("function renderCanvas(){if(!tree())return;", "function renderCanvas(){live?.status();if(!tree())return;"),
    ("$('selection-status').textContent=selected.size?", "live?.cards(list);$('selection-status').textContent=selected.size?"),
    ("function renderInspector(){if(editorDirty)return;", "function renderInspector(){if(editorDirty)return;live?.inspecting(draftNew);"),
    ("form.oninput=()=>{editorDirty=true;};", "live?.inspector(form,m,draftNew,design);form.oninput=()=>{editorDirty=true;};"),
    ("if(!C.idOK(v.icon||''))", "if(v.icon!==old.icon&&!C.idOK(v.icon||''))"),
    ("if(e.key==='Escape'){linkSource=null;", "if(document.querySelector('.yky-window[open]'))return;if(e.key==='Escape'){linkSource=null;"),
    ("Vanilla.prepareProject(project).then(()=>{render();persist();})", attach + "\nVanilla.prepareProject(project).then(()=>{render();persist();})"),
])
pkg.update(name='fsl-eu4-mission-editor',productName=title,version='1.1.1')
(app / 'package.json').write_text(json.dumps(pkg,ensure_ascii=False),encoding='utf-8')
exe = out / (title+'.exe')
if not exe.exists() or exe.stat().st_mtime < (src / 'Launcher.cs').stat().st_mtime:
    csc = Path(os.environ['WINDIR']) / 'Microsoft.NET' / 'Framework64' / 'v4.0.30319' / 'csc.exe'
    subprocess.run([str(csc), '/nologo','/target:winexe','/codepage:65001','/optimize+','/out:'+str(exe),str(src / 'Launcher.cs')],check=True)
shutil.copy2(src/'使用指南.md',out/'使用指南.md')
for name in ['LICENSE', 'NOTICE.md']:
    shutil.copy2(root/name,out/name)
if args.zip:
    engine = out / 'engine'
    manifest = [f'{hashlib.sha256(p.read_bytes()).hexdigest()} *{p.relative_to(engine).as_posix()}' for p in sorted(engine.rglob('*')) if p.is_file() and p.name!='debug.log']
    (out/'engine-manifest.txt').write_text('\n'.join(manifest)+'\n',encoding='utf-8')
    package = root / 'FSL-EU4-portable.zip'
    included = {'engine','教程图片',*manuals,exe.name,'使用指南.md','engine-manifest.txt','LICENSE','NOTICE.md'}
    with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as zipout:
        for p in sorted(out.rglob('*')):
            if p.is_file() and p.relative_to(out).parts[0] in included and p.name!='debug.log':
                zipout.write(p,p.relative_to(root).as_posix())
    with zipfile.ZipFile(package) as z:
        assert z.testzip() is None
    print(package,package.stat().st_size)
print(exe)
