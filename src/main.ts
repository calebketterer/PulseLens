import {invoke} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {version} from '../package.json';
import './style.css';
import {PlaybackClock,playbackDelay,visibleSegments,trimHistory,interpolate,clampPercent,type Timed,type Point} from './motion.ts';
import {ownedProcesses} from './ownership.ts';
const ownIcon=new URL('./assets/icon.png',import.meta.url).href;
type Proc={pid:number;name:string;cpu:number;memory:number;gpu:number|null;startTime:number;parent:number|null;path:string;user:string};
type Sample={gpuCores:number|null;model:string|null;timestamp:number;cpu:number;cores:number[];frequency:number;memory:number;totalMemory:number;swap:number;totalSwap:number;diskUsed:number;diskTotal:number;download:number;upload:number;gpu:number|null;gpuName:string|null;gpuTemp:number|null;processes:Proc[];elapsed:number;os:string;cpuName:string;threads:number|null;selfPid:number};
type Metric='cpu'|'gpu'|'ram'|'disk';type Sort='name'|'cpu'|'gpu'|'memory'|'pid';
const $=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const bytes=(n:number)=>n>=1073741824?`${(n/1073741824).toFixed(1)} GB`:n>=1048576?`${(n/1048576).toFixed(1)} MB`:`${(n/1024).toFixed(1)} KB`;
const pct=(a:number,b:number)=>b?100*a/b:0;
const labels={cpu:'CPU',gpu:'GPU',ram:'RAM',disk:'DISK'};const metrics=Object.keys(labels) as Metric[];
let data:Sample|undefined,tab='Overview',sort:Sort='cpu',descending=true,frozen=false,order:number[]=[],query='',selected=new Set<number>(),paused=false,interval=Number(localStorage.getItem("interval"))||1000,historySeconds=Number(localStorage.getItem("range"))||60,theme=localStorage.getItem('theme')||'graphite';
let smooth=localStorage.getItem('smooth')!=='false';let continuous=localStorage.getItem('continuousMotion')!=='false';const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');const buffered=()=>smooth&&continuous&&!reducedMotion.matches;const animated=()=>smooth&&!reducedMotion.matches;let defaultInterval=interval;const rates=`<option value="250">4 samples/s</option><option value="500">2 samples/s</option><option value="1000">1 sample/s</option><option value="2000">0.5 samples/s</option>`;const traces=new Map<number,{name:string;startTime:number;points:(Timed&{cpu:number;gpu:number|null;ram:number})[]}>();
type TraceMetric='cpu'|'gpu'|'ram';
const picks=new Map<number,Set<TraceMetric>>();const palette=['#ff8bc7','#91caff','#e7a5ff','#f6e7a0','#ff9876','#80e8dc'];const colors=new Map<number,string>();let colorIndex=0;let average=localStorage.getItem('usageMode')==='average';let hidePL=localStorage.getItem('hidePL')==='true',hideWindows=localStorage.getItem('hideWindows')==='true';let inspected:number|null=null;let owned=new Map<number,number>();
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
let history:HistoryPoint[]=[];const visualSamples:VisualSample[]=[];
const motionClock=new PlaybackClock();let lastSample=0,lastGraphSample=0,observedInterval=interval,displayTime=0,pausedTime=0,breakHistory=false;
const retention=315000;
const gapLimit=()=>Math.max(2500,interval*3,observedInterval*3);
function displayDelay(){return playbackDelay(interval,observedInterval)}
function updateMotionClasses(){document.documentElement.classList.toggle('raw',!animated());document.documentElement.classList.toggle('continuous',buffered());}
function motionTime(now=performance.now()){if(!visualSamples.length)return now;const latest=visualSamples.at(-1)!.t;return buffered()?motionClock.advance(now,latest,displayDelay(),visualSamples[0].t):latest}
function shownPercent(k:Metric,time:number){return buffered()?interpolate(visualSamples,time,p=>p[k],gapLimit()):values()[k]}
function updateUsageButtons(){document.querySelectorAll<HTMLButtonElement>('[data-usage]').forEach(b=>{const active=(b.dataset.usage==='average')===average;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))})}

const mac=/Mac/i.test(navigator.platform);let persistent=localStorage.getItem("persistentCollection")!=="false";let sequence=0;const configure=()=>invoke("configure",{rate:interval,persistent,focused:document.hasFocus()&&!document.hidden}).catch(console.error);window.addEventListener("focus",configure);window.addEventListener("blur",configure);document.addEventListener("visibilitychange",()=>{void configure();if(!document.hidden)void tick()});
let timer:number|undefined;let busy=false;const hidden=new Set<Metric>(['disk']);
const win=getCurrentWindow();
$('#app').innerHTML=`<header><div class="window-controls"><button data-win="close" aria-label="Close"></button><button data-win="min" aria-label="Minimize"></button><button data-win="max" aria-label="Maximize"></button></div><div class="brand"><span class="logo">${'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14"/><path d="M3 16h7l3-7 4 14 4-11 3 4h5"/></svg>'}</span> PulseLens</div><nav>${['Overview','Processes','Hardware','Settings'].map(t=>`<button data-tab="${t}" ${t==='Settings'?'aria-label="Settings" title="Settings"':''}>${t==='Settings'?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2h4l1 3 3 1 3 3-1 3 1 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 1-3-1-3 3-3 3-1z"/><circle cx="12" cy="12" r="3"/></svg>':t}</button>`).join('')}</nav></header><main id="view"></main><footer><span id="status">Initializing local monitoring…</span><div class="footer-links"><button id="releases">Release Versions</button><button id="github">PulseLens GitHub ↗</button><span> PULSE LENS / ${version}</span></div></footer>`;
document.documentElement.dataset.theme=theme;
document.querySelectorAll<HTMLButtonElement>('[data-win]').forEach(b=>b.onclick=()=>void (b.dataset.win==='close'?win.close():b.dataset.win==='min'?win.minimize():win.toggleMaximize()).catch(console.error));
$('header').addEventListener('mousedown',e=>{if(e.button===0&&e.target instanceof Element&&!e.target.closest('button')){e.preventDefault();void win.startDragging().catch(console.error)}});
$('#github').onclick=()=>void invoke('open_repository').catch(console.error);$('#releases').onclick=()=>void invoke('open_repository',{releases:true}).catch(console.error);
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab!;mount()});
function processPanel(){return `<section class="process-panel"><div class="panel-heading"><h2>Active processes <span id="count"></span></h2><div class="process-tools">${tab==='Processes'?`<div class="filter-switch" role="group" aria-label="Process filters"><button id="hidePL" aria-pressed="${hidePL}">Hide PulseLens</button><button id="hideWindows" aria-pressed="${hideWindows}">Hide ${mac?"macOS":"Windows"}</button></div>`:''}<div class="usage-switch" role="group" aria-label="Process usage readings"><button data-usage="live" title="Latest measured usage">Live usage</button><button data-usage="average" title="Rolling 60-second usage average">Average usage</button></div><button id="freeze" title="Keep row positions fixed" aria-pressed="${frozen}">Freeze order</button></div></div><input id="search" placeholder="Search processes…" aria-label="Search processes"><div class="table-scroll"><table><thead><tr>${([['name','Name'],['cpu','CPU'],['gpu','GPU'],['memory','RAM'],...(tab==='Processes'?[['pid','PID']]:[])] as [Sort,string][]).map(([k,l])=>`<th><button data-sort="${k}">${l}<span></span></button></th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div><div id="selection" class="muted"></div></section>`}
function mount(){document.querySelectorAll<HTMLElement>('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));const v=$('#view');v.className=tab.toLowerCase();void v.offsetWidth;v.classList.add('enter');
 if(tab==='Overview')v.innerHTML=`<section class="visual"><div class="gauges">${metrics.map(k=>`<button class="gauge ${k}" data-metric="${k}"><span>${labels[k]}</span><svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="39"/><circle class="arc" cx="50" cy="50" r="39" pathLength="100"/><text x="50" y="56">—</text></svg><small></small></button>`).join('')}</div><section class="graph"><div class="panel-heading"><h2>Resource activity</h2><div><select id="rate" aria-label="Sampling rate">${rates}</select> <select id="range" aria-label="History duration"><option value="30">30 sec</option><option value="60">60 sec</option><option value="300">5 min</option></select> <button id="pause">${paused?'Resume':'Pause'}</button></div></div><canvas id="chart" aria-label="Resource utilization history"></canvas><div class="legend">${metrics.map(k=>`<button data-legend="${k}" class="${k}">● ${labels[k]}</button>`).join('')}</div></section></section>${processPanel()}`;
 else if(tab==='Processes')v.innerHTML=`<div class="diagnostics"><section class="graph"><h2>Process inspector</h2><div id="diagnostics"></div><p class="muted">Identity is based on executable location and parent PID, not signature verification. Unknown does not mean malicious.</p><button id="terminate">End selected process…</button><div id="actionStatus" class="muted"></div></section>${processPanel()}</div>`;else if(tab==='Hardware')v.innerHTML='<section class="hardware"><h2>Hardware <small>Live system information</small></h2><div id="hardware"></div><section class="core-panel"><h2>Logical processor utilization</h2><div id="cores"></div></section><section id="capacity" class="capacity"></section></section>';else v.innerHTML=`<section class="settings"><h2>PulseLens Settings <small>v${version}</small></h2><label>Theme <select id="theme"><option value="emerald">Emerald</option><option value="glacier">Glacier</option><option value="graphite">Graphite</option><option value="electric">Green Goblin</option><option value="midnight">Midnight</option><option value="solar">Solar Flare</option><option value="spacelens">SpaceLens</option></select></label><label>Default sampling interval <select id="interval">${rates}</select></label><label>Smooth graphs and graphics <input type="checkbox" id="smooth"></label><label>Continuous motion <input type="checkbox" id="continuous"></label><label>Persistent background collection <input type="checkbox" id="persistent"></label><p id="motionHint" class="muted motion-hint">Interpolates gauges, hardware bars and the graph timeline between real samples. Buffers roughly one sampling interval plus a small margin to avoid stuttering. The graph displays its actual approximate age. Process readings remain current.</p><p class="muted">All monitoring stays on this device. GitHub opens only when requested.</p></section>`;
 if(tab==='Overview'||tab==='Processes'){const input=$<HTMLInputElement>('#search');input.value=query;input.oninput=()=>{query=input.value;renderRows()};$('#freeze').onclick=()=>{if(!frozen){order=sorted().map(p=>p.pid)}frozen=!frozen;$('#freeze').setAttribute('aria-pressed',String(frozen));renderRows()};document.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(b=>b.onclick=()=>{const k=b.dataset.sort as Sort;descending=sort===k?!descending:k!=='name';sort=k;if(frozen)order=sorted(false).map(p=>p.pid);renderRows()});$('#rows').onclick=e=>{const cell=(e.target as Element).closest<HTMLTableCellElement>('td');const row=cell?.closest<HTMLTableRowElement>('tr[data-pid]');if(!row||!cell)return;const pid=Number(row.dataset.pid);const p=data?.processes.find(p=>p.pid===pid);if(!p)return;if(tab==='Processes'){inspected=pid;renderRows();renderInspector();return}const all:TraceMetric[]=['cpu','gpu','ram'];const k=all[cell.cellIndex-1];const set=picks.get(pid)??new Set<TraceMetric>();if(k){set.has(k)?set.delete(k):set.add(k)}else if(set.size===3)set.clear();else all.forEach(x=>set.add(x));if(set.size){picks.set(pid,set);selected.add(pid);if(!traces.has(pid)){traces.set(pid,{name:p.name,startTime:p.startTime,points:[]});colors.set(pid,palette[colorIndex++%palette.length])}}else{picks.delete(pid);selected.delete(pid);traces.delete(pid);colors.delete(pid)}renderRows();draw()};updateUsageButtons();document.querySelectorAll<HTMLButtonElement>('[data-usage]').forEach(b=>b.onclick=()=>{average=b.dataset.usage==='average';localStorage.setItem('usageMode',average?'average':'live');updateUsageButtons();renderRows()});}
 if(tab==='Overview'){$<HTMLSelectElement>('#rate').value=String(interval);$('#rate').onchange=()=>{interval=Number($<HTMLSelectElement>('#rate').value);void configure()};$<HTMLSelectElement>('#range').value=String(historySeconds);$('#range').onchange=()=>{historySeconds=Number($<HTMLSelectElement>('#range').value);localStorage.setItem('range',String(historySeconds));draw()};$('#pause').onclick=()=>{if(!paused){pausedTime=graphEnd();paused=true}else{paused=false;breakHistory=true}$('#pause').textContent=paused?'Resume':'Pause';draw()};document.querySelectorAll<HTMLButtonElement>('[data-metric],[data-legend]').forEach(b=>b.onclick=()=>{const k=(b.dataset.metric||b.dataset.legend) as Metric;hidden.has(k)?hidden.delete(k):hidden.add(k);draw()});}
 if(tab==='Processes'){for(const key of ['hidePL','hideWindows'] as const){const control=$<HTMLButtonElement>('#'+key);control.onclick=()=>{const active=key==='hidePL'?!hidePL:!hideWindows;if(key==='hidePL')hidePL=active;else hideWindows=active;control.setAttribute('aria-pressed',String(active));localStorage.setItem(key,String(active));renderRows();renderInspector()}}}if(tab==='Processes')$('#terminate').onclick=async()=>{const p=data?.processes.find(p=>p.pid===inspected);if(!p){$('#actionStatus').textContent='Select exactly one process.';return}if(!confirm(`Force quit ${p.name} (PID ${p.pid})? Unsaved work may be lost.`))return;try{await invoke('terminate_process',{pid:p.pid,startTime:p.startTime});$('#actionStatus').textContent='Termination requested.'}catch(e){$('#actionStatus').textContent=String(e)}};if(tab==='Settings'){$<HTMLInputElement>('#persistent').checked=persistent;$('#persistent').onchange=()=>{persistent=$<HTMLInputElement>('#persistent').checked;localStorage.setItem('persistentCollection',String(persistent));void configure()};$<HTMLInputElement>('#smooth').checked=smooth;$('#smooth').onchange=()=>{smooth=$<HTMLInputElement>('#smooth').checked;localStorage.setItem('smooth',String(smooth));updateMotionClasses();motionClock.reset();$('#continuous').toggleAttribute('disabled',!smooth)};$<HTMLInputElement>('#continuous').checked=continuous;$('#continuous').toggleAttribute('disabled',!smooth);$('#continuous').onchange=()=>{continuous=$<HTMLInputElement>('#continuous').checked;localStorage.setItem('continuousMotion',String(continuous));updateMotionClasses();motionClock.reset()};$<HTMLSelectElement>('#theme').value=theme;$('#theme').onchange=()=>{theme=$<HTMLSelectElement>('#theme').value;document.documentElement.dataset.theme=theme;localStorage.setItem('theme',theme)};$<HTMLSelectElement>('#interval').value=String(defaultInterval);$('#interval').onchange=()=>{defaultInterval=interval=Number($<HTMLSelectElement>('#interval').value);localStorage.setItem('interval',String(interval));void configure()}}render();}
function sorted(useFreeze=true){const rows=[...(data?.processes||[])];if(frozen&&useFreeze){const rank=new Map(order.map((p,i)=>[p,i]));return rows.sort((a,b)=>(rank.get(a.pid)??Infinity)-(rank.get(b.pid)??Infinity)||a.pid-b.pid)}return rows.sort((a,b)=>{const x=sort==='cpu'||sort==='gpu'||sort==='memory'?reading(a,sort):a[sort],y=sort==='cpu'||sort==='gpu'||sort==='memory'?reading(b,sort):b[sort];if(x===null||y===null)return x===y?a.pid-b.pid:x===null?1:-1;return (typeof x==='string'?x.localeCompare(String(y)):Number(x)-Number(y))*(descending?-1:1)||a.pid-b.pid})}
function processVisible(p:Proc){return tab!=='Processes'||(!(hidePL&&owned.has(p.pid))&&!(hideWindows&&['System core',mac?'OS component':'Windows component'].includes(classification(p))))}
function renderRows(){if(!$('#rows'))return;const rows=sorted();if(frozen)order=rows.map(p=>p.pid);$('#count').textContent=`(${rows.filter(processVisible).length})`;document.querySelectorAll<HTMLElement>('[data-sort]').forEach(b=>b.querySelector('span')!.textContent=b.dataset.sort===sort?(descending?' ▾':' ▴'):'');const fmt=(v:number|null)=>v===null?'—':v.toFixed(1)+'%';$('#rows').innerHTML=rows.filter(processVisible).filter(p=>p.name.toLowerCase().includes(query.toLowerCase())||String(p.pid).includes(query)||(owned.has(p.pid)&&'pulselens'.includes(query.toLowerCase()))).map(p=>{const set=picks.get(p.pid);const color=colors.get(p.pid)||'transparent';const mark=(k:TraceMetric)=>tab==='Overview'&&set?.has(k)?` class="picked trace-${k}"`:'';return `<tr data-pid="${p.pid}" style="--trace:${color}" class="${tab==='Processes'&&inspected===p.pid?'selected':''}"><td ${tab==='Overview'&&set?.size===3?'class="picked"':''} title="${esc(p.name)} · PID ${p.pid}${owned.has(p.pid)?' · PulseLens process':''}">${rowIcon(p)}${owned.has(p.pid)?'<span class="own-mark" title="PulseLens process" aria-label="PulseLens process">PL</span>':''}${esc(p.name)}</td><td${mark('cpu')}>${fmt(reading(p,'cpu'))}</td><td${mark('gpu')}>${fmt(reading(p,'gpu'))}</td><td${mark('ram')}>${bytes(reading(p,'memory')??0)}</td>${tab==='Processes'?`<td>${p.pid}</td>`:''}</tr>`}).join('');$('#selection').textContent=tab==='Overview'?`${picks.size} tracked processes · Click name for all, or individual resource cells`: 'Select a process to inspect its origin and identity'}
function iconKey(p:Proc){if(mac){const match=p.path.match(/^.*?\.app(?=\/|$)/i);if(match)return match[0];}return p.path;}
const iconCache=new Map<string,string|null>();let iconPending=false;
function rowIcon(p:Proc){const icon=p.pid===data?.selfPid?ownIcon:iconCache.get(iconKey(p));return icon?`<img class="row-icon" src="${esc(icon)}" alt="">`:'<span class="row-icon row-icon-placeholder" aria-hidden="true">▦</span>'}
function loadVisibleIcons(){if(iconPending||document.hidden||!data||(!mac&&!data.os.toLowerCase().includes('windows'))||!['Overview','Processes'].includes(tab))return;const scroll=document.querySelector('.table-scroll');if(!scroll)return;const bounds=scroll.getBoundingClientRect();for(const row of scroll.querySelectorAll<HTMLTableRowElement>('tr[data-pid]')){const r=row.getBoundingClientRect();if(r.bottom<bounds.top||r.top>bounds.bottom)continue;const p=data.processes.find(p=>p.pid===Number(row.dataset.pid));if(p?.path&&p.pid!==data.selfPid&&!iconCache.has(iconKey(p))){inspectorIcon(p);break}}}
window.setInterval(loadVisibleIcons,350);
function inspectorIcon(p:Proc):string{
 if(p.pid===data?.selfPid)return ownIcon;
 const key=iconKey(p);
 if(!key)return '';
 if(!iconCache.has(key)&&!iconPending){
  iconPending=true;
  void invoke<string|null>('process_icon',{pid:p.pid,startTime:p.startTime}).then(value=>{
   iconCache.set(key,value&&/^[A-Za-z0-9+/=]+$/.test(value)?'data:image/png;base64,'+value:null);
  }).catch(()=>{iconCache.set(key,null)}).finally(()=>{
   iconPending=false;
   if(iconCache.size>512){const oldest=iconCache.keys().next().value;if(oldest!==undefined)iconCache.delete(oldest)}
   if(tab==='Processes')renderInspector();
   if(tab==='Overview'||tab==='Processes')renderRows();
  });
 }
 return iconCache.get(key)||'';
}
function renderInspector(){const el=$('#diagnostics');if(!el||!data)return;const p=data.processes.find(p=>p.pid===inspected&&processVisible(p));const button=$<HTMLButtonElement>('#terminate');if(!p){el.innerHTML='<p class="muted">Select a process on the right to inspect its executable, owner and parent.</p>';button.disabled=true;return}const parent=data.processes.find(x=>x.pid===p.parent);const kind=classification(p);button.disabled=kind!=='Application / other';const icon=inspectorIcon(p);const html=`<div class="inspector-name">${icon?`<img src="${esc(icon)}" alt="">`:'<span class="generic-app-icon" aria-hidden="true">▦</span>'}<h3>${esc(p.name)}</h3></div><div class="identity-tag">${kind}${owned.has(p.pid)?' · PulseLens process':''}</div><dl>${Object.entries({'PID':String(p.pid),'Parent':parent?`${parent.name} (${parent.pid})`:String(p.parent??'Unavailable'),'Owner ID':p.user||'Unavailable','Executable':p.path||'Unavailable','Started':p.startTime?new Date(p.startTime*1000).toLocaleString():'Unavailable','Termination':button.disabled?'Restricted by PulseLens':'May be allowed by OS'}).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><h3>Child processes</h3><div class="children">${data.processes.filter(x=>x.parent===p.pid).map(x=>`<div>${esc(x.name)} · ${x.pid}</div>`).join('')||'None observed'}</div>`;if(el.innerHTML!==html)el.innerHTML=html}
function values(){return {cpu:data?.cpu??null,gpu:data?.gpu??null,ram:data?pct(data.memory,data.totalMemory):null,disk:data?pct(data.diskUsed,data.diskTotal):null}}
const plotLayer=document.createElement('canvas');
function graphEnd(){if(paused)return pausedTime;const latest=history.at(-1)?.t??performance.now();return buffered()?Math.min(latest,displayTime||latest):animated()?performance.now():latest}
function draw(){
 const canvas=$<HTMLCanvasElement>('#chart');if(!canvas)return;
 const w=canvas.clientWidth,h=canvas.clientHeight;if(w<65||h<60)return;
 const dpr=Math.min(devicePixelRatio,2),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
 if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
 if(plotLayer.width!==pw||plotLayer.height!==ph){plotLayer.width=pw;plotLayer.height=ph}
 const c=canvas.getContext('2d')!,p=plotLayer.getContext('2d')!;
 c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
 p.setTransform(dpr,0,0,dpr,0,0);p.clearRect(0,0,w,h);
 const x0=38,y0=12,ww=w-50,hh=h-40,x1=x0+ww,y1=y0+hh;
 const css=getComputedStyle(document.documentElement);
 const end=graphEnd(),start=end-historySeconds*1000;
 c.font='11px system-ui';c.fillStyle=css.getPropertyValue('--muted');c.strokeStyle=css.getPropertyValue('--border');
 for(let i=0;i<=4;i++){const y=y0+hh*i/4;c.fillText(`${100-i*25}%`,0,y+4);c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke()}
 const lag=Math.max(0,(performance.now()-end)/1000);
 const leftLabel=buffered()&&history.length&&!paused?`~${Math.round(historySeconds+lag)}s ago`:`${historySeconds}s${paused?' before pause':' ago'}`;
 c.fillText(leftLabel,x0,h-5);
 const rightLabel=paused?'Paused':buffered()&&history.length?`~${lag>=2?lag.toFixed(1):Math.max(1,Math.round(lag))}s ago`:'Now';
 c.fillText(rightLabel,x1-c.measureText(rightLabel).width,h-5);
 const x=(t:number)=>x0+ww*(t-start)/(end-start);
 const y=(v:number)=>y0+hh*(1-clampPercent(v)/100);
 function path(points:Point[]){
  points.forEach((pt,i)=>{const px=x(pt.t),py=y(pt.value);if(!i)p.moveTo(px,py);else if(animated()){const prev=points[i-1],ax=x(prev.t),ay=y(prev.value);const mid=(ax+px)/2;p.bezierCurveTo(mid,ay,mid,py,px,py)}else p.lineTo(px,py)});
 }
 function series<T extends Timed>(items:readonly T[],get:(v:T)=>number|null|undefined,color:string,fill:boolean,dash:number[]=[]){
  const groups=visibleSegments(items,start,end,gapLimit(),get);
  for(const points of groups){
   if(points.length<2)continue;
   p.beginPath();path(points);
   if(fill){p.lineTo(x(points.at(-1)!.t),y1);p.lineTo(x(points[0].t),y1);p.closePath();const g=p.createLinearGradient(0,y0,0,y1);g.addColorStop(0,color+'45');g.addColorStop(1,color+'05');p.fillStyle=g;p.fill();p.beginPath();path(points)}
   p.strokeStyle=color;p.lineWidth=fill?1.7:1.2;p.lineJoin='round';p.lineCap='round';p.setLineDash(dash);p.shadowColor=color;p.shadowBlur=fill?6:0;p.stroke();p.shadowBlur=0;p.setLineDash([]);
  }
 }
 p.save();p.beginPath();p.rect(x0,y0,ww,hh);p.clip();
 for(const k of metrics){
  document.querySelector(`[data-legend="${k}"]`)?.classList.toggle('off',hidden.has(k));
  if(!hidden.has(k))series(history,v=>v[k],css.getPropertyValue('--'+k).trim(),true);
 }
 for(const [pid,tr] of traces){
  const color=colors.get(pid)||palette[0];
  for(const [j,k] of (['cpu','gpu','ram'] as const).entries())if(picks.get(pid)?.has(k))series(tr.points,v=>v[k],color,false,j===0?[]:j===1?[5,3]:[2,3]);
 }
 p.restore();
 // Fade only the curves and translucent areas, not the chart grid or labels.
 // The clip and extra bounding samples prevent old segments from vanishing in chunks.
 if(animated()){
  const fade=Math.min(ww*.16,Math.max(16,ww*Math.max(interval,observedInterval)*1.7/(historySeconds*1000)));
  const mask=p.createLinearGradient(x0,0,x1,0);mask.addColorStop(0,'rgba(0,0,0,0)');mask.addColorStop(fade/ww,'rgba(0,0,0,1)');mask.addColorStop(1-fade/ww,'rgba(0,0,0,1)');mask.addColorStop(1,'rgba(0,0,0,0)');
  p.globalCompositeOperation='destination-in';p.fillStyle=mask;p.fillRect(x0,0,ww,h);p.globalCompositeOperation='source-over';
 }
 c.drawImage(plotLayer,0,0,w,h);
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
 $('#status').textContent=`${d.processes.length} processes${d.threads===null?'':` · ${d.threads} threads`} · Monitoring ${Math.floor(d.elapsed/60)}m ${d.elapsed%60}s`;
 if(tab==='Overview'){
  const details={cpu:`${(d.frequency/1000).toFixed(2)} GHz`,gpu:d.gpuTemp===null?(d.gpuCores?`${d.gpuCores} GPU cores`:d.gpuName||'Temperature unavailable'):`${d.gpuTemp.toFixed(1)}°C`,ram:`${bytes(d.memory)} / ${bytes(d.totalMemory)}`,disk:`${bytes(d.diskUsed)} used`};
  for(const k of metrics)setText($(`[data-metric="${k}"]`).querySelector('small'),details[k]);
  draw();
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
 if(busy)return;busy=true;const started=performance.now();
 try{
  if(!document.hidden){
   const batch=await invoke<[number,Sample][]>('samples',{after:sequence});for(const [id,d] of batch){sequence=id;data=d;const now=performance.now()-(Date.now()-d.timestamp);owned=ownedProcesses(d.processes,d.selfPid,owned);
   const elapsed=lastSample?now-lastSample:interval;
   const gap=!!lastSample&&elapsed>Math.max(2500,interval*3,observedInterval*3);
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
    history.push({...point,breakBefore:discontinuity});trimHistory(history,now-retention);lastGraphSample=now;breakHistory=false;
   }
   }if(batch.length)render();
  }
 }catch(e){$('#status').textContent=`Monitoring error: ${String(e)}`}
 finally{busy=false;timer=window.setTimeout(tick,document.hidden?3000:Math.max(25,interval-(performance.now()-started)))}
}
updateMotionClasses();reducedMotion.addEventListener('change',()=>{updateMotionClasses();motionClock.reset();render()});
let lastFrame=0;function frame(t:number){
 if(animated()&&!document.hidden&&t-lastFrame>=33&&(tab==='Overview'||tab==='Hardware')){
  lastFrame=t;displayTime=motionTime(t);if(buffered())renderMotion(displayTime);if(tab==='Overview'&&!paused)draw();
 }
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.addEventListener('scroll',e=>{const el=e.target;if(el instanceof HTMLElement){el.classList.add('scrolling');clearTimeout(Number(el.dataset.scrollTimer));el.dataset.scrollTimer=String(window.setTimeout(()=>el.classList.remove('scrolling'),700))}},true);window.addEventListener('resize',()=>{draw();renderMotion(displayTime)});window.addEventListener('beforeunload',()=>clearTimeout(timer));mount();void configure();void tick();
