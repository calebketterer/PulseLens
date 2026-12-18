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

/** At 1 sample/s the viewport is exactly one second behind real time.
 * The clock never waits on missing data. Unobserved regions stay blank.
 */
export function playbackDelay(interval:number):number {
 return Math.min(1000,Math.max(0,interval)+500);
}
/** Align a cached graph raster to physical pixels without moving its world-space
 * coordinates. The compositor translates at a continuous fractional-pixel rate. */
export function scrollAnchor(time:number,scale:number,dpr:number):number {
 return Math.floor(time*scale*dpr)/(scale*dpr);
}
export function scrollOffset(time:number,anchor:number,scale:number,pad:number):number {
 return -pad-(time-anchor)*scale;
}
export class PlaybackClock {
 private cursor:number|null=null;
 reset(){this.cursor=null}
 advance(now:number,delay:number):number {
  const target=now-delay;
  this.cursor=this.cursor===null?target:Math.max(this.cursor,target);
  return this.cursor;
 }
}
