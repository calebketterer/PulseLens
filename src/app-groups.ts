/** Application ownership plus name-based display grouping for standalone executables. Not signature verification. */
export type AppProcess={pid:number;parent:number|null;startTime:number;path:string;name:string};
export type NativeApp={pid:number;path:string;executable:string;name:string;started:number};
export type AppIdentity={key:string;name:string;root:string;representative:number;registered?:boolean};
export type AppGroup<P extends AppProcess=AppProcess>={identity:AppIdentity;members:P[]};
export type Platform='mac'|'windows'|'linux';
const normalize=(p:string,platform:Platform)=>{const s=p.replace(/\\/g,'/').replace(/\/+$/,'');return platform==='windows'?s.toLowerCase():s};
const basename=(p:string)=>p.split('/').at(-1)||p;
const dirname=(p:string)=>p.slice(0,p.lastIndexOf('/'));
const under=(p:string,root:string)=>!!root&&(p===root||p.startsWith(root+'/'));
const display=(p:string)=>basename(p).replace(/\.(app|exe)$/i,'');
const protectedPath=(path:string)=>/^([a-z]:\/windows(?:\/|$)|\/system(?:\/|$)|\/usr\/(?:lib|bin|sbin)(?:\/|$)|\/(?:bin|sbin)(?:\/|$))/i.test(path);
function enclosingBundle(path:string){
 const parts=path.split('/');
 for(let i=0;i<parts.length-1;i++){
  if(/\.app$/i.test(parts[i]))return parts.slice(0,i+1).join('/');
  // Some vendors use a bundle with no .app suffix. Contents/MacOS and
  // Contents/Frameworks are standard macOS bundle layouts.
  if(parts[i]==='Contents'&&['MacOS','Frameworks','Helpers','Library','Resources','XPCServices'].includes(parts[i+1]))return parts.slice(0,i).join('/');
 }
 return '';
}
export function resolveApps<P extends AppProcess>(processes:readonly P[],native:readonly NativeApp[],platform:Platform):Map<number,AppIdentity>{
 const byPid=new Map(processes.map(p=>[p.pid,p]));
 const registered=new Map<number,NativeApp>();
 const roots=new Map<string,NativeApp>();
 const aliases=new Map<string,string>();
 for(const app of native){
  const p=byPid.get(app.pid);if(!p||!app.path||!app.executable)continue;
  const executable=normalize(app.executable,platform),actual=normalize(p.path,platform);
  // Reject stale process metadata, including PID reuse. Some restricted
  // processes have no executable path; a matching launch time is required.
  const launchMatches=app.started>0&&p.startTime>0&&Math.abs(app.started-p.startTime)<=1;
  if(actual&&executable!==actual&&!launchMatches)continue;
  if(app.started>0&&p.startTime>0&&Math.abs(app.started-p.startTime)>3)continue;
  if(!actual&&!(app.started>0&&p.startTime>0))continue;
  registered.set(app.pid,app);const root=normalize(app.path,platform);
  if(!roots.has(root)||app.executable.includes('/Contents/MacOS/'))roots.set(root,app);
  const physical=platform==='mac'?enclosingBundle(actual||executable):'';
  if(physical&&physical!==root&&!under(root,physical))aliases.set(physical,root);
 }
 const result=new Map<number,AppIdentity>();
 const visiting=new Set<number>();
 const resolve=(p:P):AppIdentity=>{
  const prior=result.get(p.pid);if(prior)return prior;
  const path=normalize(p.path,platform);
  const bundle=platform==='mac'?enclosingBundle(path):'';
  const app=registered.get(p.pid);
  const nativeRoot=app?normalize(app.path,platform):'';
  const directRoot=[...roots.keys()].filter(r=>under(path,r)).sort((a,b)=>a.length-b.length)[0]||'';
  const physicalRoot=bundle||nativeRoot||directRoot;
  const alias=[...aliases.keys()].filter(r=>under(path,r)||under(physicalRoot,r)).sort((a,b)=>a.length-b.length)[0];
  const root=(alias?aliases.get(alias):undefined)||physicalRoot;
  // A protected process may not expose an executable path. Its displayed
  // name must still map to the same group as accessible copies.
  const name=(p.name||basename(path)).trim();
  const key=name?'exe-name:'+name.toLowerCase():path?'exe:'+path:'pid:'+p.pid+':'+p.startTime;
  const fallback:AppIdentity={key,name:name||'Unknown process',root:path,representative:p.pid};
  if(visiting.has(p.pid))return fallback;
  visiting.add(p.pid);
  let id=fallback;
  if(root){
   // Prefer the outer confirmed application rather than its nested helper
   // bundle. A running application's registration supplies its display name.
   const outer=[...roots.keys()].filter(r=>under(root,r)).sort((a,b)=>a.length-b.length)[0]||root;
   const owner=roots.get(outer);
   id={key:'app:'+outer,name:owner?.name||display(outer),root:outer,representative:owner?.pid??p.pid,registered:!!owner};
  }else if(path&&!protectedPath(path)){
   const parent=p.parent===null?undefined:byPid.get(p.parent);
   if(parent&&parent.startTime<=p.startTime&&parent.pid!==p.pid&&parent.path){
    const parentPath=normalize(parent.path,platform),parentId=resolve(parent);
    const base=parentId.key.startsWith('app:')?parentId.root:dirname(parentPath);
    // Only inherit within a private installation directory, never from a
    // shell/system process or a common directory containing unrelated apps.
    const privateDir=base.split('/').filter(Boolean).length>=3&&!protectedPath(base)&&
      !/\/(?:applications|program files(?: \(x86\))?|appdata|desktop|downloads|users|home)$/i.test(base);
    if(path===parentPath||(privateDir&&under(path,base)&&!protectedPath(parentPath)))id=parentId;
   }
  }
  visiting.delete(p.pid);result.set(p.pid,id);return id;
 };
 for(const p of processes)resolve(p);
 return result;
}
export function makeGroups<P extends AppProcess>(processes:readonly P[],identities:ReadonlyMap<number,AppIdentity>):AppGroup<P>[]{
 const groups=new Map<string,AppGroup<P>>();
 for(const p of processes){
  const identity=identities.get(p.pid)??{key:'pid:'+p.pid+':'+p.startTime,name:p.name,root:p.path,representative:p.pid};
  let group=groups.get(identity.key);
  if(!group){group={identity,members:[]};groups.set(identity.key,group)}
  group.members.push(p);
 }
 for(const g of groups.values()){
  // Prefer the registered main process, then the oldest member. Independent
  // processes with an identical executable still form a single application.
  const rep=(g.identity.registered?g.members.find(p=>p.pid===g.identity.representative):undefined)??[...g.members].sort((a,b)=>Number(!!b.path)-Number(!!a.path)||a.startTime-b.startTime||a.pid-b.pid)[0];
  g.identity={...g.identity,root:g.identity.key.startsWith('exe-name:')?rep.path:g.identity.root,representative:rep.pid};
 }
 return [...groups.values()];
}
export type UsageKey='cpu'|'gpu'|'memory';
export function sumUsage<P>(members:readonly P[],key:UsageKey,read:(p:P,k:UsageKey)=>number|null):number|null{
 let sum=0,known=false;
 for(const p of members){const value=read(p,key);if(value!==null&&Number.isFinite(value)){known=true;sum+=value}}
 return known?sum:null;
}
