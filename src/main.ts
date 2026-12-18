import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {version} from '../package.json';
import './style.css';
import {PlaybackClock,playbackDelay,scrollAnchor,scrollOffset,visibleSegments,trimHistory,interpolate,clampPercent,type Timed,type Point} from './motion.ts';
import {ownedProcesses} from './ownership.ts';
import {resolveApps,makeGroups,sumUsage,type AppIdentity,type AppGroup,type NativeApp,type Platform} from './app-groups.ts';
const ownIcon=new URL('./assets/icon.png',import.meta.url).href;
type Proc={pid:number;name:string;cpu:number;memory:number;gpu:number|null;startTime:number;parent:number|null;path:string;user:string};
type Sample={applications:NativeApp[];gpuCores:number|null;model:string|null;timestamp:number;cpu:number;cores:number[];frequency:number;memory:number;totalMemory:number;swap:number;totalSwap:number;diskUsed:number;diskTotal:number;download:number;upload:number;gpu:number|null;gpuName:string|null;gpuTemp:number|null;processes:Proc[];elapsed:number;os:string;cpuName:string;threads:number|null;selfPid:number};
type Metric='cpu'|'gpu'|'ram'|'disk';type Sort='name'|'cpu'|'gpu'|'memory'|'pid';
const $=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const bytes=(n:number)=>n>=1073741824?`${(n/1073741824).toFixed(1)} GB`:n>=1048576?`${(n/1048576).toFixed(1)} MB`:`${(n/1024).toFixed(1)} KB`;
const pct=(a:number,b:number)=>b?100*a/b:0;
const labels={cpu:'CPU',gpu:'GPU',ram:'RAM',disk:'DISK'};const metrics=Object.keys(labels) as Metric[];
let data:Sample|undefined,tab='Overview',sort:Sort='cpu',descending=true,frozen=false,order:string[]=[],query='',selected=new Set<number>(),paused=false,interval=Number(localStorage.getItem("interval"))||1000,historySeconds=Number(localStorage.getItem("range"))||60,theme=localStorage.getItem('theme')||'graphite';
let smooth=localStorage.getItem('smooth')!=='false';let continuous=localStorage.getItem('continuousMotion')!=='false';const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');const buffered=()=>smooth&&continuous&&!reducedMotion.matches;const animated=()=>smooth&&!reducedMotion.matches;let defaultInterval=interval;const rates=`<option value="250">4 samples/s</option><option value="500">2 samples/s</option><option value="1000">1 sample/s</option><option value="2000">0.5 samples/s</option>`;const traces=new Map<number,{name:string;startTime:number;points:(Timed&{cpu:number;gpu:number|null;ram:number})[]}>();
type TraceMetric='cpu'|'gpu'|'ram';
const picks=new Map<number,Set<TraceMetric>>();const palette=['#ff8bc7','#91caff','#e7a5ff','#f6e7a0','#ff9876','#80e8dc'];const colors=new Map<number,string>();let colorIndex=0;let average=localStorage.getItem('usageMode')==='average';let hidePL=localStorage.getItem('hidePL')==='true',hideWindows=localStorage.getItem('hideWindows')==='true';let inspected:number|null=null;let inspectedStart=0,inspectedGroup:string|null=null;
const expanded=new Set<string>();let childOrder=new Map<string,string[]>();
let appIdentities=new Map<number,AppIdentity>();
let currentGroups:AppGroup<Proc>[]=[];
const groupPicks=new Map<string,Set<TraceMetric>>();
const groupTraces=new Map<string,{points:(Timed&{cpu:number|null;gpu:number|null;ram:number|null})[];color:string}>();
let owned=new Map<number,number>();
const averages=new Map<number,{start:number;last:number;points:{t:number;dt:number;cpu:number;gpu:number|null;memory:number}[];mean:{cpu:number|null;gpu:number|null;memory:number|null}}>();
function collectAverages(d:Sample,now=performance.now()){
 const cut=now-60000,live=new Set(d.processes.map(p=>p.pid));
 for(const id of averages.keys())if(!live.has(id))averages.delete(id);
 for(const p of d.processes){
  let a=averages.get(p.pid);
  if(!a||a.start!==p.startTime){a={start:p.startTime,last:now,points:[],mean:{cpu:p.cpu,gpu:p.gpu,memory:p.memory}};averages.set(p.pid,a)}
  a.points.push({t:now,dt:Math.max(1,Math.min(5000,now-a.last)),cpu:p.cpu,gpu:p.gpu,memory:p.memory});a.last=now;
  while(a.points.length&&a.points[0].t<=cut)a.points.shift();
  let cpu=0,gpu=0,ram=0,total=0,gpuTotal=0;
  for(const v of a.points){const dt=Math.min(v.dt,v.t-cut);total+=dt;cpu+=v.cpu*dt;ram+=v.memory*dt;if(v.gpu!==null){gpu+=v.gpu*dt;gpuTotal+=dt}}
  a.mean={cpu:total?cpu/total:null,gpu:gpuTotal?gpu/gpuTotal:null,memory:total?ram/total:null};
 }
}
function reading(p:Proc,k:'cpu'|'gpu'|'memory'){if(!average)return p[k];const a=averages.get(p.pid);return a?a.mean[k]:p[k]}
function classification(p:Proc){const path=p.path.toLowerCase().replace(/\\/g,'/');return p.pid<=4||['system','registry','idle'].includes(p.name.toLowerCase())?'System core':!path?'Unknown / restricted':/^[a-z]:\/windows\//.test(path)?'Windows component':path.startsWith('/system/')||path.startsWith('/usr/lib/')?'OS component':'Application / other'}
type HistoryPoint=Timed&{cpu:number;gpu:number|null;ram:number;disk:number};
type VisualSample=HistoryPoint&{cores:number[];memory:number;totalMemory:number;swap:number;totalSwap:number;diskUsed:number;diskTotal:number};
const timeOrigin=performance.timeOrigin;
let history:HistoryPoint[]=[];const visualSamples:VisualSample[]=[];
const motionClock=new PlaybackClock();let lastSample=0,lastGraphSample=0,observedInterval=interval,displayTime=0,pausedTime=0,breakHistory=false;
const retention=315000;
const gapLimit=()=>Math.max(2500,interval*3,observedInterval*3);
function displayDelay(){return playbackDelay(interval)}
function updateMotionClasses(){document.documentElement.classList.toggle('raw',!animated());document.documentElement.classList.toggle('continuous',buffered());}
function motionTime(now=performance.now()){if(!visualSamples.length)return now;const latest=visualSamples.at(-1)!.t;return buffered()?motionClock.advance(now,displayDelay()):latest}
function shownPercent(k:Metric,time:number){return buffered()?interpolate(visualSamples,time,p=>p[k],gapLimit()):values()[k]}
function updateUsageButtons(){document.querySelectorAll<HTMLButtonElement>('[data-usage]').forEach(b=>{const active=(b.dataset.usage==='average')===average;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))})}

const mac=/Mac/i.test(navigator.platform);const platform:Platform=mac?'mac':/Win/i.test(navigator.platform)?'windows':'linux';
let sequence=0;
const foreground=()=>document.hasFocus()&&!document.hidden;
const configure=()=>invoke("configure",{rate:interval,persistent:true,focused:foreground()}).catch(console.error);
function focusChanged(){void configure();if(foreground()){void tick();render();startFrames()}else{cancelAnimationFrame(frameId);frameId=0;scrollAnimation?.cancel();scrollAnimation=undefined;tailAnimation?.cancel();tailAnimation=undefined;scrollKey=''}}
window.addEventListener("focus",focusChanged);window.addEventListener("blur",focusChanged);
document.addEventListener("visibilitychange",focusChanged);
let timer:number|undefined;let busy=false;let pendingSample=false;const hidden=new Set<Metric>(['disk']);
const win=getCurrentWindow();
$('#app').innerHTML=`<header><div class="window-controls"><button data-win="close" aria-label="Close"></button><button data-win="min" aria-label="Minimize"></button><button data-win="max" aria-label="Maximize"></button></div><div class="brand"><span class="logo">${'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14"/><path d="M3 16h7l3-7 4 14 4-11 3 4h5"/></svg>'}</span> PulseLens</div><nav>${['Overview','Processes','Hardware','Settings'].map(t=>`<button data-tab="${t}" ${t==='Settings'?'aria-label="Settings" title="Settings"':''}>${t==='Settings'?'⚙':t}</button>`).join('')}</nav></header><main id="view"></main><footer><span id="status">Initializing local monitoring…</span><div class="footer-links"><button id="releases">Release Versions</button><button id="github">PulseLens GitHub ↗</button><span> PULSE LENS / ${version}</span></div></footer>`;
if(theme==='ember'){theme='graphite';localStorage.setItem('theme',theme)}
document.documentElement.dataset.theme=theme;
document.querySelectorAll<HTMLButtonElement>('[data-win]').forEach(b=>b.onclick=()=>void (b.dataset.win==='close'?win.close():b.dataset.win==='min'?win.minimize():win.toggleMaximize()).catch(console.error));
$('header').addEventListener('mousedown',e=>{if(e.button===0&&e.target instanceof Element&&!e.target.closest('button')){e.preventDefault();void win.startDragging().catch(console.error)}});
$('#github').onclick=()=>void invoke('open_repository').catch(console.error);$('#releases').onclick=()=>void invoke('open_repository',{releases:true}).catch(console.error);
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab!;mount()});
function processPanel(){return `<section class="process-panel"><div class="panel-heading"><h2>Active processes</h2><div class="process-tools">${tab==='Processes'?`<div class="filter-switch" role="group" aria-label="Process filters"><button id="hidePL" aria-pressed="${hidePL}">Hide PulseLens</button><button id="hideWindows" aria-pressed="${hideWindows}">Hide ${mac?"macOS":"Windows"}</button></div>`:''}<div class="usage-switch" role="group" aria-label="Process usage readings"><button data-usage="live" title="Latest measured usage">Live usage</button><button data-usage="average" title="Rolling 60-second usage average">Average usage</button></div><button id="freeze" title="Keep row positions fixed" aria-pressed="${frozen}">Freeze order</button></div></div><input id="search" placeholder="Search processes…" aria-label="Search processes"><div class="table-scroll"><table><thead><tr>${([['name','Name'],['cpu','CPU'],['gpu','GPU'],['memory','RAM'],...(tab==='Processes'?[['pid','PID']]:[])] as [Sort,string][]).map(([k,l])=>`<th><button data-sort="${k}">${l}<span></span></button></th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div><div id="selection" class="muted"></div></section>`}
function mount(){scrollAnimation?.cancel();scrollAnimation=undefined;tailAnimation?.cancel();tailAnimation=undefined;curveKey='';gridKey='';geometryKey='';maskKey='';previousRows='';document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));const v=$('#view');v.className=tab.toLowerCase();void v.offsetWidth;v.classList.add('enter');
 if(tab==='Overview')v.innerHTML=`<section class="visual"><div class="gauges">${metrics.map(k=>`<button class="gauge ${k}" data-metric="${k}"><span>${labels[k]}</span><svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="39"/><circle class="arc" cx="50" cy="50" r="39" pathLength="100"/><text x="50" y="56">—</text></svg><small></small></button>`).join('')}</div><section class="graph"><div class="panel-heading"><h2>Resource activity</h2><div><select id="rate" aria-label="Sampling rate">${rates}</select> <select id="range" aria-label="History duration"><option value="30">30 sec</option><option value="60">60 sec</option><option value="300">5 min</option></select> <button id="pause">${paused?'Resume':'Pause'}</button></div></div><div class="chart-stage" id="chartStage" role="img" aria-label="Resource utilization history"><canvas id="chart" aria-hidden="true"></canvas><div class="chart-viewport" id="chartViewport" aria-hidden="true"><div class="chart-strip" id="chartStrip"><canvas id="chartCurves"></canvas><canvas id="chartTail"></canvas></div></div></div><div class="legend">${metrics.map(k=>`<button data-legend="${k}" class="${k}">● ${labels[k]}</button>`).join('')}</div></section></section>${processPanel()}`;
 else if(tab==='Processes')v.innerHTML=`<div class="diagnostics"><section class="graph"><h2>Process inspector</h2><div id="diagnostics"></div><p class="muted">Identity is based on executable location and parent PID, not signature verification. Unknown does not mean malicious.</p><button id="terminate">End selected process…</button><div id="actionStatus" class="muted"></div></section>${processPanel()}</div>`;else if(tab==='Hardware')v.innerHTML='<section class="hardware"><h2>Hardware <small>Live system information</small></h2><div id="hardware"></div><section class="core-panel"><h2>Logical processor utilization</h2><div id="cores"></div></section><section id="capacity" class="capacity"></section></section>';else v.innerHTML=`<section class="settings"><h2>PulseLens Settings <small>v${version}</small></h2><label>Theme <select id="theme"><option value="abyss">Abyss</option><option value="amethyst">Amethyst</option><option value="emerald">Emerald</option><option value="glacier">Glacier</option><option value="graphite">Graphite</option><option value="electric">Green Goblin</option><option value="midnight">Midnight</option><option value="rose">Rose Quartz</option><option value="solar">Solar Flare</option><option value="spacelens">SpaceLens</option></select></label><label>Default sampling interval <select id="interval">${rates}</select></label><label>Smooth graphs and graphics <input type="checkbox" id="smooth"></label><label>Continuous motion <input type="checkbox" id="continuous"></label><p id="motionHint" class="muted motion-hint">Interpolates gauges, hardware bars and the graph timeline between real samples. Scrolls continuously with up to one second of display delay. Late measurements leave an unmeasured edge rather than stopping the graph. Process readings remain current.</p><p class="muted">All monitoring stays on this device. GitHub opens only when requested.</p></section>`;
 if(tab==='Overview'||tab==='Processes'){const input=$<HTMLInputElement>('#search');input.value=query;input.oninput=()=>{query=input.value;renderRows()};$('#freeze').onclick=()=>{if(!frozen){order=displayRows(false).map(r=>r.key);childOrder.clear()}frozen=!frozen;$('#freeze').setAttribute('aria-pressed',String(frozen));renderRows()};document.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(b=>b.onclick=()=>{const k=b.dataset.sort as Sort;descending=sort===k?!descending:k!=='name';sort=k;if(frozen){order=displayRows(false).map(r=>r.key);childOrder.clear()}renderRows()});$('#rows').onclick=e=>{const cell=(e.target as Element).closest<HTMLTableCellElement>('td');const row=cell?.closest<HTMLTableRowElement>('tr[data-pid],tr[data-group]');if(!row||!cell)return;
 if(row.dataset.group){const group=currentGroups.find(g=>g.identity.key===row.dataset.group);if(!group)return;
  if(tab==='Processes'||(e.target as Element).closest('.group-chevron')){
   if(group.members.length>1&&(tab==='Overview'||cell.cellIndex===0))expanded.has(group.identity.key)?expanded.delete(group.identity.key):expanded.add(group.identity.key);
   if(tab==='Processes'){inspected=null;inspectedGroup=group.identity.key;renderInspector()}
   renderRows();return
  }
  toggleGroupTrace(group,cell.cellIndex);renderRows();draw();return
 }
 const pid=Number(row.dataset.pid);const p=data?.processes.find(p=>p.pid===pid);if(!p)return;if(tab==='Processes'){inspected=pid;inspectedStart=p.startTime;inspectedGroup=null;renderRows();renderInspector();return}const all:TraceMetric[]=['cpu','gpu','ram'];const k=all[cell.cellIndex-1];const set=picks.get(pid)??new Set<TraceMetric>();if(k){set.has(k)?set.delete(k):set.add(k)}else if(set.size===3)set.clear();else all.forEach(x=>set.add(x));if(set.size){picks.set(pid,set);selected.add(pid);if(!traces.has(pid)){traces.set(pid,{name:p.name,startTime:p.startTime,points:[]});colors.set(pid,palette[colorIndex++%palette.length])}}else{picks.delete(pid);selected.delete(pid);traces.delete(pid);colors.delete(pid)}renderRows();draw()};updateUsageButtons();document.querySelectorAll<HTMLButtonElement>('[data-usage]').forEach(b=>b.onclick=()=>{average=b.dataset.usage==='average';localStorage.setItem('usageMode',average?'average':'live');updateUsageButtons();renderRows()});}
 if(tab==='Overview'){$<HTMLSelectElement>('#rate').value=String(interval);$('#rate').onchange=()=>{interval=Number($<HTMLSelectElement>('#rate').value);motionClock.reset();void configure()};$<HTMLSelectElement>('#range').value=String(historySeconds);$('#range').onchange=()=>{historySeconds=Number($<HTMLSelectElement>('#range').value);localStorage.setItem('range',String(historySeconds));draw()};$('#pause').onclick=()=>{if(!paused){pausedTime=graphEnd();paused=true}else{paused=false;breakHistory=true}$('#pause').textContent=paused?'Resume':'Pause';draw()};document.querySelectorAll<HTMLButtonElement>('[data-metric],[data-legend]').forEach(b=>b.onclick=()=>{const k=(b.dataset.metric||b.dataset.legend) as Metric;hidden.has(k)?hidden.delete(k):hidden.add(k);draw()});}
 if(tab==='Processes'){for(const key of ['hidePL','hideWindows'] as const){const control=$<HTMLButtonElement>('#'+key);control.onclick=()=>{const active=key==='hidePL'?!hidePL:!hideWindows;if(key==='hidePL')hidePL=active;else hideWindows=active;control.setAttribute('aria-pressed',String(active));localStorage.setItem(key,String(active));renderRows();renderInspector()}}}if(tab==='Processes')$('#terminate').onclick=async()=>{const p=data?.processes.find(p=>p.pid===inspected&&p.startTime===inspectedStart&&processVisible(p));if(!p||inspectedGroup){$('#actionStatus').textContent='Select exactly one process.';return}if(!confirm(`Force quit ${p.name} (PID ${p.pid})? Unsaved work may be lost.`))return;try{await invoke('terminate_process',{pid:p.pid,startTime:p.startTime});$('#actionStatus').textContent='Termination requested.'}catch(e){$('#actionStatus').textContent=String(e)}};if(tab==='Settings'){$<HTMLInputElement>('#smooth').checked=smooth;$('#smooth').onchange=()=>{smooth=$<HTMLInputElement>('#smooth').checked;localStorage.setItem('smooth',String(smooth));updateMotionClasses();motionClock.reset();$('#continuous').toggleAttribute('disabled',!smooth)};$<HTMLInputElement>('#continuous').checked=continuous;$('#continuous').toggleAttribute('disabled',!smooth);$('#continuous').onchange=()=>{continuous=$<HTMLInputElement>('#continuous').checked;localStorage.setItem('continuousMotion',String(continuous));updateMotionClasses();motionClock.reset()};$<HTMLSelectElement>('#theme').value=theme;$('#theme').onchange=()=>{theme=$<HTMLSelectElement>('#theme').value;document.documentElement.dataset.theme=theme;localStorage.setItem('theme',theme)};$<HTMLSelectElement>('#interval').value=String(defaultInterval);$('#interval').onchange=()=>{defaultInterval=interval=Number($<HTMLSelectElement>('#interval').value);localStorage.setItem('interval',String(interval));motionClock.reset();void configure()}}render();if(tab==='Overview')draw();}
function processVisible(p:Proc){return tab!=='Processes'||(!(hidePL&&owned.has(p.pid))&&!(hideWindows&&['System core',mac?'OS component':'Windows component'].includes(classification(p))))}
type DisplayRow={key:string;p?:Proc;group?:AppGroup<Proc>;name:string;pid:number;cpu:number|null;gpu:number|null;memory:number|null};
function procRow(p:Proc):DisplayRow{return {key:'process:'+p.pid+':'+p.startTime,p,name:p.name,pid:p.pid,cpu:reading(p,'cpu'),gpu:reading(p,'gpu'),memory:reading(p,'memory')}}
function groupRow(g:AppGroup<Proc>):DisplayRow{return {key:'group:'+g.identity.key,group:g,name:g.identity.name,pid:g.members.reduce((n,p)=>Math.min(n,p.pid),Infinity),cpu:sumUsage(g.members,'cpu',reading),gpu:sumUsage(g.members,'gpu',reading),memory:sumUsage(g.members,'memory',reading)}}
function compareRows(a:DisplayRow,b:DisplayRow){const x=a[sort],y=b[sort];if(x===null||y===null)return x===y?a.pid-b.pid:x===null?1:-1;return (typeof x==='string'?x.localeCompare(String(y)):Number(x)-Number(y))*(descending?-1:1)||a.pid-b.pid}
function sortRows(rows:DisplayRow[],frozenOrder:string[]|undefined){if(!frozenOrder?.length)return rows.sort(compareRows);const rank=new Map(frozenOrder.map((key,i)=>[key,i]));return rows.sort((a,b)=>(rank.get(a.key)??Infinity)-(rank.get(b.key)??Infinity)||compareRows(a,b))}
function visibleGroups(){return tab==='Processes'&&(hidePL||hideWindows)?makeGroups((data?.processes??[]).filter(processVisible),appIdentities):currentGroups}
function displayRows(useFreeze=true):DisplayRow[]{
 const rows=visibleGroups().map(groupRow);
 // A single-member app uses the same group identity in both views so sorting
 // and selection survive the appearance or exit of a helper.
 return sortRows(rows,useFreeze&&frozen?order:undefined);
}
function toggleGroupTrace(g:AppGroup<Proc>,index:number){
 const key=g.identity.key;const all:TraceMetric[]=['cpu','gpu','ram'];const metric=all[index-1];
 const set=groupPicks.get(key)??new Set<TraceMetric>();
 if(metric)set.has(metric)?set.delete(metric):set.add(metric);else if(set.size===3)set.clear();else all.forEach(k=>set.add(k));
 if(set.size){groupPicks.set(key,set);if(!groupTraces.has(key))groupTraces.set(key,{points:[],color:palette[colorIndex++%palette.length]})}
 else{groupPicks.delete(key);groupTraces.delete(key)}
}
const fmt=(v:number|null)=>v===null?'—':v.toFixed(1)+'%';
function matchesProcess(p:Proc,q:string){return p.name.toLowerCase().includes(q)||p.path.toLowerCase().includes(q)||String(p.pid).includes(q)||(owned.has(p.pid)&&'pulselens'.includes(q))}
function individualRow(p:Proc,child=false){
 const set=picks.get(p.pid),color=colors.get(p.pid)||'transparent';
 const mark=(k:TraceMetric)=>tab==='Overview'&&set?.has(k)?' class="picked trace-'+k+'"':'';
 return `<tr data-pid="${p.pid}" style="--trace:${color}" class="${child?'app-child ':''}${tab==='Processes'&&inspected===p.pid&&inspectedStart===p.startTime?'selected':''}"><td ${tab==='Overview'&&set?.size===3?'class="picked"':''} title="${esc(p.name)} · PID ${p.pid}"><div class="name-cell">${rowIcon(p)}<span class="process-name">${esc(p.name)}</span>${owned.has(p.pid)?'<span class="own-mark" title="PulseLens process" aria-label="PulseLens process">PL</span>':''}${child&&tab==='Overview'?'<small class="group-count">'+p.pid+'</small>':''}</div></td><td${mark('cpu')}>${fmt(reading(p,'cpu'))}</td><td${mark('gpu')}>${fmt(reading(p,'gpu'))}</td><td${mark('ram')}>${bytes(reading(p,'memory')??0)}</td>${tab==='Processes'?'<td>'+p.pid+'</td>':''}</tr>`;
}
let previousRows='';
function updateTable(html:string){
 const body=$<HTMLTableSectionElement>('#rows');if(previousRows===html)return;
 previousRows=html;
 const template=document.createElement('template');template.innerHTML='<table><tbody>'+html+'</tbody></table>';
 const next=[...template.content.querySelectorAll<HTMLTableRowElement>('tr')];
 const key=(r:HTMLTableRowElement)=>r.dataset.group?'g:'+r.dataset.group:'p:'+r.dataset.pid;
 const existing=new Map([...body.rows].map(r=>[key(r),r]));
 let cursor=body.firstElementChild;
 for(const fresh of next){
  let row=existing.get(key(fresh));
  if(row){
   existing.delete(key(fresh));
   // Retain DOM nodes (especially icons and the expandable button) when
   // only measurements change, instead of recreating hundreds of rows.
   for(const attr of [...row.attributes])if(!fresh.hasAttribute(attr.name))row.removeAttribute(attr.name);
   for(const attr of [...fresh.attributes])if(row.getAttribute(attr.name)!==attr.value)row.setAttribute(attr.name,attr.value);
   for(let i=0;i<fresh.cells.length;i++){
    const old=row.cells[i],cell=fresh.cells[i];
    if(!old.isEqualNode(cell))old.replaceWith(cell.cloneNode(true));
   }
  }else row=fresh;
  if(row!==cursor)body.insertBefore(row,cursor);
  cursor=row.nextElementSibling;
 }
 for(const row of existing.values())row.remove();
}
function renderRows(){
 if(!$('#rows')||!data)return;
 const rows=displayRows();if(frozen)order=rows.map(r=>r.key);
 
 document.querySelectorAll<HTMLElement>('[data-sort]').forEach(b=>b.querySelector('span')!.textContent=b.dataset.sort===sort?(descending?' ▾':' ▴'):'');
 const q=query.trim().toLowerCase();
 const html=rows.map(r=>{
  if(r.p)return matchesProcess(r.p,q)?individualRow(r.p):'';
  const g=r.group!,key=g.identity.key,rep=g.members.find(p=>p.pid===g.identity.representative)??g.members[0];
  const appMatch=g.identity.name.toLowerCase().includes(q)||g.identity.root.toLowerCase().includes(q);
  const matching=g.members.filter(p=>matchesProcess(p,q));if(!appMatch&&!matching.length)return '';
  if(tab==='Processes'&&g.members.length===1)return individualRow(g.members[0]);
  const expandable=g.members.length>1;
  const isOpen=expandable&&(expanded.has(key)||!!q&&!appMatch);
  const set=groupPicks.get(key);const color=groupTraces.get(key)?.color??'transparent';
  const mark=(k:TraceMetric)=>tab==='Overview'&&set?.has(k)?' class="picked trace-'+k+'"':'';
  const row=`<tr data-group="${esc(key)}" data-icon-pid="${rep.pid}" style="--trace:${color}" class="app-group ${isOpen?'expanded ':''}${inspectedGroup===key&&tab==='Processes'?'selected':''}" ${expandable?'aria-expanded="'+isOpen+'"':''}><td ${tab==='Overview'&&set?.size===3?'class="picked"':''} title="${esc(g.identity.name)} · ${g.members.length} process(es)"><div class="name-cell">${expandable?'<button class="group-chevron" aria-label="'+(isOpen?'Collapse':'Expand')+' '+esc(g.identity.name)+'" aria-expanded="'+isOpen+'">'+(isOpen?'▾':'▸')+'</button>':'<span class="group-chevron-spacer"></span>'}${rowIcon(rep)}<span class="process-name">${esc(g.identity.name)}</span>${g.members.some(p=>owned.has(p.pid))?'<span class="own-mark" title="Contains PulseLens processes">PL</span>':''}${expandable?'<small class="group-count">'+g.members.length+'</small>':''}</div></td><td${mark('cpu')}>${fmt(r.cpu)}</td><td${mark('gpu')} title="Sum of available per-process readings">${fmt(r.gpu)}</td><td${mark('ram')} title="Summed process memory; shared memory can be counted more than once">${r.memory===null?'—':bytes(r.memory)}</td>${tab==='Processes'?'<td title="Expand for individual PIDs">'+(g.members.length===1?g.members[0].pid:'—')+'</td>':''}</tr>`;
  if(!isOpen)return row;
  const children=sortRows(g.members.map(procRow),frozen?childOrder.get(key):undefined);
  if(frozen)childOrder.set(key,children.map(c=>c.key));
  return row+children.filter(c=>appMatch||matchesProcess(c.p!,q)).map(c=>individualRow(c.p!,true)).join('');
 }).join('');
 updateTable(html)
 $('#selection').textContent=tab==='Overview'?`${picks.size+groupPicks.size} tracked items · Click name or values to track · Arrow to expand`:'Expand a group to inspect individual processes';
}
function representative(p:Proc){const id=appIdentities.get(p.pid);const g=currentGroups.find(g=>g.identity.key===id?.key);return g?.members.find(x=>x.pid===g.identity.representative)??p}
function iconKey(p:Proc){const id=appIdentities.get(p.pid);return id?.key??p.path;}
const iconCache=new Map<string,{icon:string;retryAt:number;registered:boolean}>();let iconPending=false;
function rowIcon(p:Proc){const icon=owned.has(p.pid)?ownIcon:iconCache.get(iconKey(p))?.icon;return icon?`<img class="row-icon" src="${esc(icon)}" alt="">`:'<span class="row-icon row-icon-placeholder" aria-hidden="true">▦</span>'}
function loadVisibleIcons(){
 if(iconPending||!foreground()||!data||platform==='linux'||!['Overview','Processes'].includes(tab))return;
 const scroll=document.querySelector('.table-scroll');if(!scroll)return;const bounds=scroll.getBoundingClientRect();
 const byPid=new Map(data.processes.map(p=>[p.pid,p]));
 for(const row of scroll.querySelectorAll<HTMLTableRowElement>('tr[data-pid],tr[data-icon-pid]')){
  const r=row.getBoundingClientRect();if(r.bottom<bounds.top||r.top>bounds.bottom)continue;
  const p=byPid.get(Number(row.dataset.pid??row.dataset.iconPid));if(!p||owned.has(p.pid))continue;
  const entry=iconCache.get(iconKey(p));if(!entry||(!entry.icon&&entry.retryAt<=Date.now())||(!entry.registered&&appIdentities.get(p.pid)?.registered)){inspectorIcon(p);if(iconPending)break}
 }
}
window.setInterval(loadVisibleIcons,350);
function inspectorIcon(p:Proc):string{
 if(owned.has(p.pid))return ownIcon;
 const key=iconKey(p);if(!key)return '';
 const entry=iconCache.get(key);const registered=!!appIdentities.get(p.pid)?.registered;
 if(platform!=='linux'&&foreground()&&(!entry||!entry.icon&&entry.retryAt<=Date.now()||registered&&!entry.registered)&&!iconPending){
  iconPending=true;
  const candidate=representative(p);
  const request=(proc:Proc)=>invoke<string|null>('process_icon',{pid:proc.pid,startTime:proc.startTime}).catch(()=>null);
  void request(candidate).then(value=>value|| (candidate.pid!==p.pid?request(p):null)).then(value=>{
   const icon=value&&/^[A-Za-z0-9+/=]+$/.test(value)?'data:image/png;base64,'+value:'';
   iconCache.set(key,{icon,retryAt:Date.now()+30000,registered});
  }).finally(()=>{
   iconPending=false;
   if(iconCache.size>512){const oldest=iconCache.keys().next().value;if(oldest!==undefined)iconCache.delete(oldest)}
   if(foreground()){if(tab==='Processes')renderInspector();if(tab==='Overview'||tab==='Processes')renderRows()}
  });
 }
 return entry?.icon||'';
}
function renderInspector(){const el=$('#diagnostics');if(!el||!data)return;const p=data.processes.find(p=>p.pid===inspected&&p.startTime===inspectedStart&&processVisible(p));const button=$<HTMLButtonElement>('#terminate');
 if(inspectedGroup){
  const g=visibleGroups().find(g=>g.identity.key===inspectedGroup);
  if(g){const rep=g.members.find(p=>p.pid===g.identity.representative)??g.members[0];const icon=inspectorIcon(rep);const usage=groupRow(g);button.disabled=true;
   const html=`<div class="inspector-name">${icon?'<img src="'+esc(icon)+'" alt="">':'<span class="generic-app-icon" aria-hidden="true">▦</span>'}<h3>${esc(g.identity.name)}</h3></div><div class="identity-tag">Process group · ${g.members.length} process(es)</div><dl><dt>CPU</dt><dd>${fmt(usage.cpu)}</dd><dt>GPU</dt><dd>${fmt(usage.gpu)}</dd><dt>RAM</dt><dd>${usage.memory===null?'—':bytes(usage.memory)}</dd><dt>Representative location</dt><dd>${esc(g.identity.root||'Unavailable')}</dd></dl><p class="muted">Expand the app and select an individual process to inspect or end it. Summed memory may include shared allocations.</p>`;
   if(el.innerHTML!==html)el.innerHTML=html;return
  }
  inspectedGroup=null;
 }
if(!p){el.innerHTML='<p class="muted">Select a process on the right to inspect its executable, owner and parent.</p>';button.disabled=true;return}const parent=data.processes.find(x=>x.pid===p.parent);const kind=classification(p);button.disabled=kind!=='Application / other';const icon=inspectorIcon(p);const html=`<div class="inspector-name">${icon?`<img src="${esc(icon)}" alt="">`:'<span class="generic-app-icon" aria-hidden="true">▦</span>'}<h3>${esc(p.name)}</h3></div><div class="identity-tag">${kind}${owned.has(p.pid)?' · PulseLens process':''}</div><dl>${Object.entries({'PID':String(p.pid),'Parent':parent?`${parent.name} (${parent.pid})`:String(p.parent??'Unavailable'),'Owner ID':p.user||'Unavailable','Executable':p.path||'Unavailable','Started':p.startTime?new Date(p.startTime*1000).toLocaleString():'Unavailable','Termination':button.disabled?'Restricted by PulseLens':'May be allowed by OS'}).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><h3>Child processes</h3><div class="children">${data.processes.filter(x=>x.parent===p.pid).map(x=>`<div>${esc(x.name)} · ${x.pid}</div>`).join('')||'None observed'}</div>`;if(el.innerHTML!==html)el.innerHTML=html}
function values(){return {cpu:data?.cpu??null,gpu:data?.gpu??null,ram:data?pct(data.memory,data.totalMemory):null,disk:data?pct(data.diskUsed,data.diskTotal):null}}
// The background grid is static. A cached bitmap of the measured curves
// scrolls independently via a transform animation on its own compositor layer.
const curveLayer=document.createElement('canvas');
let curveKey='',gridKey='',geometryKey='',maskKey='',curveEnd=0,curveSample=0;
let scrollAnimation:Animation|undefined,tailAnimation:Animation|undefined;
let scrollTarget:HTMLElement|undefined,scrollKey='';
function graphEnd(){if(paused)return pausedTime;const latest=history.at(-1)?.t??performance.now();return animated()?performance.now()-(buffered()?displayDelay():0):latest}
function translateGraph(strip:HTMLElement,end:number,anchor:number,scale:number,pad:number,playing:boolean){
 const x=scrollOffset(end,anchor,scale,pad);
 const transform=(v:number)=>`translate3d(${v}px,0,0)`;
 const key=`${anchor}:${scale}:${pad}:${buffered()?displayDelay():0}`;
 if(playing&&typeof strip.animate==='function'&&document.timeline?.currentTime!=null){
  if(scrollTarget!==strip||scrollKey!==key||!scrollAnimation){
   scrollAnimation?.cancel();
   const duration=60000;
   scrollAnimation=strip.animate([{transform:transform(-pad)},{transform:transform(-pad-duration*scale)}],{duration,easing:'linear',fill:'both'});
   // Phase is determined by the same monotonic timestamp as the samples,
   // not the moment data arrives. Rebuilding the bitmap cannot shift the plot.
   scrollAnimation.startTime=anchor+(buffered()?displayDelay():0);
   scrollTarget=strip;scrollKey=key;
  }
 }else{
  scrollAnimation?.cancel();scrollAnimation=undefined;scrollKey='';
  strip.style.transform=transform(x);
 }
}
function draw(){
 const stage=$<HTMLElement>('#chartStage');if(!stage)return;
 const w=stage.clientWidth,h=stage.clientHeight;if(w<65||h<60)return;
 const dpr=Math.min(devicePixelRatio,2),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
 const canvas=$<HTMLCanvasElement>('#chart'),viewport=$('#chartViewport'),strip=$('#chartStrip');
 const base=$<HTMLCanvasElement>('#chartCurves'),tail=$<HTMLCanvasElement>('#chartTail');
 const x0=38,y0=12,ww=w-50,hh=h-40,x1=x0+ww;
 const end=graphEnd(),lag=displayDelay()/1000;
 const axisKey=JSON.stringify([w,h,dpr,theme,historySeconds,buffered(),paused,lag,!!history.length]);
 if(gridKey!==axisKey){
  gridKey=axisKey;canvas.width=pw;canvas.height=ph;
  const c=canvas.getContext('2d')!,css=getComputedStyle(document.documentElement);
  c.setTransform(dpr,0,0,dpr,0,0);c.font='11px system-ui';c.fillStyle=css.getPropertyValue('--muted');c.strokeStyle=css.getPropertyValue('--border');
  for(let i=0;i<=4;i++){const y=y0+hh*i/4;c.fillText(`${100-i*25}%`,0,y+4);c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke()}
  c.fillText(buffered()&&history.length&&!paused?`~${Math.round(historySeconds+lag)}s ago`:`${historySeconds}s${paused?' before pause':' ago'}`,x0,h-5);
  const label=paused?'Paused':buffered()&&history.length?`~${Math.round(lag*10)/10}s ago`:'Now';
  c.fillText(label,x1-c.measureText(label).width,h-5);
 }
 const scale=ww/(historySeconds*1000),pad=Math.ceil(Math.max(24,scale*5000));
 const fade=Math.min(ww*.18,Math.max(16,scale*Math.max(interval*2.6,1800)));
 const mask=animated()?`linear-gradient(to right,transparent 0px,#000 ${fade}px,#000 calc(100% - ${fade}px),transparent 100%)`:'none';
 if(maskKey!==mask){maskKey=mask;viewport.style.maskImage=mask;viewport.style.setProperty('-webkit-mask-image',mask)}
 const key=JSON.stringify([w,h,dpr,historySeconds,animated(),theme,lastGraphSample,[...hidden],[...picks].map(([id,set])=>[id,...set]),[...groupPicks].map(([id,set])=>[id,...set])]);
 const playing=animated()&&!paused&&foreground();
 const geometry=JSON.stringify([w,h,dpr,historySeconds]);
 const reanchor=geometryKey!==geometry||Math.abs(end-curveEnd)*scale>pad*.75;
 if(curveKey!==key||reanchor){
  const previousSample=curveSample;
  const allowReveal=curveKey!==''&&playing&&lastGraphSample>previousSample&&previousSample<end&&previousSample>0;
  curveKey=key;curveSample=lastGraphSample;
  if(reanchor){geometryKey=geometry;curveEnd=scrollAnchor(end,scale,dpr);scrollKey=''}
  for(const k of metrics)document.querySelector(`[data-legend="${k}"]`)?.classList.toggle('off',hidden.has(k));
  const width=ww+pad*2,height=hh,bw=Math.round(width*dpr),bh=Math.round(height*dpr);
  if(curveLayer.width!==bw||curveLayer.height!==bh){curveLayer.width=bw;curveLayer.height=bh}
  const p=curveLayer.getContext('2d')!,css=getComputedStyle(document.documentElement);
  p.setTransform(dpr,0,0,dpr,0,0);p.clearRect(0,0,width,height);
  const start=curveEnd-historySeconds*1000,cacheLeft=start-pad/scale,cacheRight=curveEnd+pad/scale;
  const x=(t:number)=>pad+(t-start)*scale,y=(v:number)=>hh*(1-clampPercent(v)/100);
  function path(points:Point[]){
   points.forEach((pt,i)=>{const px=x(pt.t),py=y(pt.value);if(!i)p.moveTo(px,py);else if(animated()){const prev=points[i-1],ax=x(prev.t),ay=y(prev.value),mid=(ax+px)/2;p.bezierCurveTo(mid,ay,mid,py,px,py)}else p.lineTo(px,py)});
  }
  function series<T extends Timed>(items:readonly T[],get:(v:T)=>number|null|undefined,color:string,fill:boolean,dash:number[]=[]){
   for(const points of visibleSegments(items,cacheLeft,cacheRight,gapLimit(),get)){
    if(points.length<2)continue;
    p.beginPath();path(points);
    if(fill){p.lineTo(x(points.at(-1)!.t),hh);p.lineTo(x(points[0].t),hh);p.closePath();const g=p.createLinearGradient(0,0,0,hh);g.addColorStop(0,color+'45');g.addColorStop(1,color+'05');p.fillStyle=g;p.fill();p.beginPath();path(points)}
    p.strokeStyle=color;p.lineJoin='round';p.lineCap='round';p.setLineDash(dash);if(fill){p.globalAlpha=.10;p.lineWidth=6;p.stroke();p.globalAlpha=.20;p.lineWidth=3.5;p.stroke();p.globalAlpha=1}p.lineWidth=fill?1.7:1.2;p.stroke();p.setLineDash([]);
   }
  }
  for(const k of metrics)if(!hidden.has(k))series(history,v=>v[k],css.getPropertyValue('--'+k).trim(),true);
  for(const [pid,tr] of traces)for(const [j,k] of (['cpu','gpu','ram'] as const).entries())if(picks.get(pid)?.has(k))series(tr.points,v=>v[k],colors.get(pid)||palette[0],false,j===0?[]:j===1?[5,3]:[2,3]);
  for(const [key,tr] of groupTraces)for(const [j,k] of (['cpu','gpu','ram'] as const).entries())if(groupPicks.get(key)?.has(k))series(tr.points,v=>v[k],tr.color,false,j===0?[]:j===1?[5,3]:[2,3]);
  // Only a genuinely late segment fades in. The already visible history is
  // untouched; normal samples are rasterized before reaching the viewport.
  strip.style.width=width+'px';strip.style.height=height+'px';
  for(const layer of [base,tail]){if(layer.width!==bw||layer.height!==bh){layer.width=bw;layer.height=bh}layer.style.width=width+'px';layer.style.height=height+'px'}
  const ctx=base.getContext('2d')!,tc=tail.getContext('2d')!;ctx.clearRect(0,0,bw,bh);tc.clearRect(0,0,bw,bh);
  tailAnimation?.cancel();tailAnimation=undefined;
  const split=allowReveal?Math.max(0,Math.min(bw,Math.round(x(previousSample)*dpr))):bw;
  if(split>0)ctx.drawImage(curveLayer,0,0,split,bh,0,0,split,bh);
  if(split<bw){
   tc.drawImage(curveLayer,split,0,bw-split,bh,split,0,bw-split,bh);
   if(typeof tail.animate==='function')tailAnimation=tail.animate([{opacity:0},{opacity:1}],{duration:180,easing:'ease-out',fill:'forwards'});
  }
  // Bitmap updates within the same anchor leave the running transform alone.
 }
 translateGraph(strip,graphEnd(),curveEnd,scale,pad,playing);
}
function setText(el:Element|null,text:string){if(el&&el.textContent!==text)el.textContent=text}
function setWidth(el:HTMLElement|null,v:number){if(!el)return;const width=`${clampPercent(v).toFixed(2)}%`;if(el.style.width!==width)el.style.width=width}
function renderMotion(time:number){
 if(!data)return;
 if(tab==='Overview'){
  const d=data;const mem=buffered()?interpolate(visualSamples,time,p=>p.memory,gapLimit())??d.memory:d.memory;const storage=buffered()?interpolate(visualSamples,time,p=>p.diskUsed,gapLimit())??d.diskUsed:d.diskUsed;
  setText($('[data-metric="ram"] small'),`${bytes(mem)} / ${bytes(d.totalMemory)}`);setText($('[data-metric="disk"] small'),`${bytes(storage)} used`);
  for(const k of metrics){const b=$(`[data-metric="${k}"]`);if(!b)continue;const v=shownPercent(k,time);setText(b.querySelector('text'),v===null?'—':`${Math.round(v)}%`);const arc=b.querySelector('.arc')!;const dash=`${v===null?0:clampPercent(v).toFixed(2)} 100`;if(arc.getAttribute('stroke-dasharray')!==dash)arc.setAttribute('stroke-dasharray',dash)}
 }else if(tab==='Hardware'){
  const d=data;const visual=(get:(v:VisualSample)=>number|null,raw:number)=>buffered()?interpolate(visualSamples,time,get,gapLimit())??raw:raw;
  Array.from($('#cores').children).forEach((el,i)=>{const v=visual(s=>s.cores[i]??null,d.cores[i]);setWidth(el.querySelector('i'),v);setText(el.lastElementChild,`${v.toFixed(0)}%`)});
  for(const [k,used,total,get] of [['RAM',d.memory,d.totalMemory,(s:VisualSample)=>s.memory],['Swap',d.swap,d.totalSwap,(s:VisualSample)=>s.swap],['Storage',d.diskUsed,d.diskTotal,(s:VisualSample)=>s.diskUsed]] as const){
   const value=visual(get,used),el=$(`[data-capacity="${k}"]`);if(el){setWidth(el.querySelector('i'),pct(value,total));setText(el.querySelector('strong'),`${bytes(value)} / ${bytes(total)}`)}
  }
 }
}
function render(){
 if(!data)return;const d=data;displayTime=motionTime();
 $('#status').textContent=`${currentGroups.length} groups · ${d.processes.length} processes${d.threads===null?'':` · ${d.threads} threads`} · Monitoring ${Math.floor(d.elapsed/60)}m ${d.elapsed%60}s`;
 if(tab==='Overview'){
  const details={cpu:`${(d.frequency/1000).toFixed(2)} GHz`,gpu:d.gpuTemp===null?(d.gpuCores?`${d.gpuCores} GPU cores`:d.gpuName||'Temperature unavailable'):`${d.gpuTemp.toFixed(1)}°C`,ram:`${bytes(d.memory)} / ${bytes(d.totalMemory)}`,disk:`${bytes(d.diskUsed)} used`};
  for(const k of metrics)setText($(`[data-metric="${k}"]`).querySelector('small'),details[k]);
  if(!animated()||paused)draw();
 }
 if(tab==='Overview'||tab==='Processes')renderRows();
 if(tab==='Processes')renderInspector();
 if(tab==='Hardware'){
  $('#hardware').innerHTML=Object.entries({OS:d.os,...(d.model?{Model:d.model}:{}),CPU:d.cpuName,...(d.gpuCores?{"GPU cores":String(d.gpuCores)}:{}),GPU:d.gpuName||'Unavailable',Memory:bytes(d.totalMemory),Swap:`${bytes(d.swap)} / ${bytes(d.totalSwap)}`,Storage:bytes(d.diskTotal),Download:bytes(d.download)+'/s',Upload:bytes(d.upload)+'/s'}).map(([k,v])=>`<div><span>${k}</span><strong>${esc(v)}</strong></div>`).join('');
  if(!$('#capacity').querySelector('[data-capacity]'))$('#capacity').innerHTML=`<h2>Resource capacity</h2>${['RAM','Swap','Storage'].map(name=>`<div class="capacity-row" data-capacity="${name}"><span>${name}</span><strong></strong><div class="bar"><i></i></div></div>`).join('')}<div class="hardware-detail"><span>GPU temperature</span><strong id="gpuTemp"></strong></div><div class="hardware-detail"><span>CPU frequency</span><strong id="cpuFreq"></strong></div><div class="hardware-detail"><span>Logical processors</span><strong id="logical"></strong></div>`;
  setText($('#gpuTemp'),d.gpuTemp===null?'Unavailable':d.gpuTemp+' °C');setText($('#cpuFreq'),(d.frequency/1000).toFixed(2)+' GHz');setText($('#logical'),String(d.cores.length));
  if($('#cores').children.length!==d.cores.length)$('#cores').innerHTML=d.cores.map((_,i)=>`<div><span>CPU ${i}</span><div class="bar"><i></i></div><span>—</span></div>`).join('');
 }
 renderMotion(displayTime);
}
async function tick(){
 if(busy){pendingSample=true;return}clearTimeout(timer);busy=true;
 try{
  if(foreground()){
   const batch=await invoke<[number,Sample][]>('samples',{after:sequence});for(const [id,d] of batch){sequence=id;data=d;const now=Math.max(lastSample?lastSample+.001:-Infinity,Math.min(performance.now(),d.timestamp-timeOrigin));owned=ownedProcesses(d.processes,d.selfPid,owned);appIdentities=resolveApps(d.processes,d.applications??[],platform);currentGroups=makeGroups(d.processes,appIdentities);
   const elapsed=lastSample?now-lastSample:interval;
   const gap=!!lastSample&&elapsed>Math.max(2500,interval*3,observedInterval*3);
   if(gap)averages.clear();
   if(!gap&&lastSample)observedInterval=observedInterval*.7+elapsed*.3;else if(gap){observedInterval=interval;motionClock.reset();breakHistory=true}
   lastSample=now;collectAverages(d,now);
   const v=values();
   const point={t:now,cpu:v.cpu!,gpu:v.gpu,ram:v.ram!,disk:v.disk!};
   visualSamples.push({...point,breakBefore:gap,cores:d.cores,memory:d.memory,totalMemory:d.totalMemory,swap:d.swap,totalSwap:d.totalSwap,diskUsed:d.diskUsed,diskTotal:d.diskTotal});
   trimHistory(visualSamples,now-12000);
   for(const [pid,tr] of traces){if(!d.processes.some(p=>p.pid===pid&&p.startTime===tr.startTime)){selected.delete(pid);traces.delete(pid);picks.delete(pid);colors.delete(pid)}}
   if(!paused){
    const discontinuity=breakHistory||!!lastGraphSample&&now-lastGraphSample>gapLimit();
    for(const [pid,tr] of traces){const proc=d.processes.find(p=>p.pid===pid&&p.startTime===tr.startTime);if(proc)tr.points.push({t:now,breakBefore:discontinuity,cpu:proc.cpu,gpu:proc.gpu,ram:pct(proc.memory,d.totalMemory)});trimHistory(tr.points,now-retention)}
    const groupsByKey=new Map(currentGroups.map(g=>[g.identity.key,g]));
    for(const [key,tr] of groupTraces){
     const g=groupsByKey.get(key);
     if(!g){groupTraces.delete(key);groupPicks.delete(key);continue}
     const members=g.members;const read=(p:Proc,k:'cpu'|'gpu'|'memory')=>p[k];
     const memory=sumUsage(members,'memory',read);
     tr.points.push({t:now,breakBefore:discontinuity,cpu:sumUsage(members,'cpu',read),gpu:sumUsage(members,'gpu',read),ram:memory===null?null:pct(memory,d.totalMemory)});
     trimHistory(tr.points,now-retention);
    }
    history.push({...point,breakBefore:discontinuity});trimHistory(history,now-retention);lastGraphSample=now;breakHistory=false;
   }
   }if(batch.length&&foreground())render();
  }
 }catch(e){$('#status').textContent=`Monitoring error: ${String(e)}`}
 finally{busy=false;if(pendingSample){pendingSample=false;timer=window.setTimeout(tick,0)}else timer=window.setTimeout(tick,!foreground()?3000:Math.max(250,interval))}
}
updateMotionClasses();reducedMotion.addEventListener('change',()=>{updateMotionClasses();motionClock.reset();render()});
let lastFrame=-Infinity,frameId=0;function startFrames(){if(!frameId&&foreground())frameId=requestAnimationFrame(frame)}
function frame(t:number){
 frameId=0;
 if(animated()&&foreground()&&t-lastFrame>=15&&(tab==='Overview'||tab==='Hardware')){
  lastFrame=t;displayTime=motionTime(t);if(buffered())renderMotion(displayTime);if(tab==='Overview'&&!paused)draw();
 }
 startFrames();
}
startFrames();
void listen<number>('sample-ready',()=>{if(foreground())void tick()}).then(()=>void tick()).catch(console.error);
document.addEventListener('scroll',e=>{const el=e.target;if(el instanceof HTMLElement){el.classList.add('scrolling');clearTimeout(Number(el.dataset.scrollTimer));el.dataset.scrollTimer=String(window.setTimeout(()=>el.classList.remove('scrolling'),700))}},true);window.addEventListener('resize',()=>{draw();renderMotion(displayTime)});window.addEventListener('beforeunload',()=>clearTimeout(timer));mount();void configure();void tick();
