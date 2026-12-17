/** Track this running application's descendants, not unrelated processes with
 * the same executable name (e.g. other applications using WebView2). */
export type ProcessIdentity={pid:number;parent:number|null;startTime:number};
export function ownedProcesses(rows:readonly ProcessIdentity[],root:number,previous:ReadonlyMap<number,number>=new Map()):Map<number,number>{
 const owned=new Map<number,number>();
 const children=new Map<number,ProcessIdentity[]>();
 const queue:ProcessIdentity[]=[];
 for(const p of rows){
  if(p.parent!==null){let list=children.get(p.parent);if(!list){list=[];children.set(p.parent,list)}list.push(p)}
  if(p.pid===root||(p.startTime>0&&previous.get(p.pid)===p.startTime)){owned.set(p.pid,p.startTime);queue.push(p)}
 }
 for(let i=0;i<queue.length;i++){
  const parent=queue[i];
  for(const p of children.get(parent.pid)??[]){
   if(owned.has(p.pid)||p.startTime<parent.startTime)continue;
   owned.set(p.pid,p.startTime);queue.push(p);
  }
 }
 return owned;
}
