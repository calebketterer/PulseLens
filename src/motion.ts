/** Timestamped display interpolation. All values originate in observed samples. */
export type Timed = {t:number; breakBefore?:boolean};
export type Point = {t:number; value:number};
const valid=(x:number|null|undefined): x is number=>typeof x==='number'&&Number.isFinite(x);
export const clampPercent=(x:number)=>Math.min(100,Math.max(0,x));

/** Keep a sample on either side of the viewport, including the oldest boundary. */
export function trimHistory<T extends Timed>(items:T[],cutoff:number):void {
  let i=0;
  while(i+1<items.length&&items[i+1].t<cutoff)i++;
  if(i)items.splice(0,i);
}

/** Split missing readings and collection gaps rather than drawing invented bridges.
 * Include the bounding points just outside the visible range so clipping is continuous.
 */
export function visibleSegments<T extends Timed>(items:readonly T[],start:number,end:number,maxGap:number,get:(p:T)=>number|null|undefined):Point[][] {
  const out:Point[][]=[];let segment:Point[]=[];let previous:T|undefined;
  const flush=()=>{if(segment.length)out.push(segment);segment=[]};
  for(let i=0;i<items.length;i++){
    const p=items[i];
    if(p.t<start&&i+1<items.length&&items[i+1].t<start){previous=p;continue}
    const v=get(p);
    if(p.breakBefore||(previous&&p.t-previous.t>maxGap)||!valid(v))flush();
    if(valid(v))segment.push({t:p.t,value:clampPercent(v)});
    previous=p;
    if(p.t>end)break;
  }
  flush();
  return out.filter(s=>s[0].t<=end&&s[s.length-1].t>=start);
}

/** Linear, bounded interpolation through actual samples. No extrapolation. */
export function interpolate<T extends Timed>(items:readonly T[],time:number,get:(p:T)=>number|null|undefined,maxGap:number):number|null {
  if(!items.length||time<items[0].t)return null;
  let i=items.length-1;
  while(i>0&&items[i].t>time)i--;
  const a=items[i],b=items[i+1],v=get(a);
  if(!valid(v))return null;
  if(!b||time<=a.t)return v;
  const w=get(b);
  if(!valid(w)||b.breakBefore||b.t-a.t>maxGap)return v;
  return v+(w-v)*Math.max(0,Math.min(1,(time-a.t)/(b.t-a.t)));
}

/** Keep a small safety margin beyond one collection interval. When a sample
 * arrives late the clock waits for it rather than inventing data. */
export function playbackDelay(interval:number,observed:number):number {
 return Math.max(interval,observed)*1.15+80;
}

/** Smoothly advance a delayed display clock, without moving backwards if
 * sampling cadence changes. The clock cannot move beyond measured data.
 */
export class PlaybackClock {
  private cursor:number|null=null;
  private last:number|null=null;
  reset(){this.cursor=null;this.last=null}
  advance(now:number,latest:number,delay:number,earliest:number):number {
    const target=Math.min(latest,Math.max(earliest,now-delay));
    if(this.cursor===null||this.last===null||now-this.last>5000){
      this.cursor=target;this.last=now;return target;
    }
    const dt=Math.max(0,now-this.last);
    this.last=now;
    // Correct buffer drift gradually (0.5–1.5x real time); never rewind.
    const speed=Math.min(1.5,Math.max(0.5,1+(target-this.cursor-dt)/1000));
    this.cursor=Math.max(this.cursor,Math.min(latest,this.cursor+dt*speed));
    return this.cursor;
  }
}
