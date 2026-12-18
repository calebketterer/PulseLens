import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PlaybackClock,playbackDelay,scrollAnchor,scrollOffset,trimHistory,visibleSegments,interpolate} from '../src/motion.ts';

test('retains one sample before the graph retention boundary',()=>{
 const samples=[0,1000,2000,3000,4000].map(t=>({t,value:t/100}));
 trimHistory(samples,2500);
 assert.deepEqual(samples.map(p=>p.t),[2000,3000,4000]);
});
test('visible path keeps both boundary anchors while the viewport moves',()=>{
 const samples=[0,1000,2000,3000,4000].map(t=>({t,value:t/100}));
 const get=p=>p.value;
 assert.deepEqual(visibleSegments(samples,1200,2800,2500,get)[0].map(p=>p.t),[1000,2000,3000]);
 assert.deepEqual(visibleSegments(samples,1500,2900,2500,get)[0].map(p=>p.t),[1000,2000,3000]);
});
test('null measurements and pauses break the line',()=>{
 const points=[{t:0,v:4},{t:1000,v:10},{t:2000,v:null},{t:3000,v:20},{t:4000,v:30,breakBefore:true},{t:10000,v:40}];
 assert.deepEqual(visibleSegments(points,0,10000,2500,p=>p.v).map(a=>a.map(p=>p.t)),[[0,1000],[3000],[4000],[10000]]);
});
test('interpolation stays between measured values, does not invent missing readings or extrapolate',()=>{
 const data=[{t:0,v:5},{t:1000,v:9},{t:2000,v:20},{t:3000,v:null},{t:4000,v:40}];
 assert.equal(interpolate(data,500,p=>p.v,2500),7);
 assert.equal(interpolate(data,1500,p=>p.v,2500),14.5);
 assert.equal(interpolate(data,3500,p=>p.v,2500),null);
 assert.equal(interpolate(data,6000,p=>p.v,2500),40);
 assert.equal(interpolate(data,-1,p=>p.v,2500),null);
 assert.equal(interpolate([{t:0,v:2},{t:4000,v:90}],2000,p=>p.v,2500),2);
});
test('viewport advances continuously at 1s delay, even when samples arrive late',()=>{
 const clock=new PlaybackClock();let previous=clock.advance(5000,playbackDelay(1000));
 assert.equal(previous,4000);
 for(let now=5010;now<=12000;now+=10){
  const cursor=clock.advance(now,playbackDelay(1000));
  assert.equal(cursor-previous,10);assert.equal(now-cursor,1000);previous=cursor;
 }
 assert.equal(playbackDelay(250),750);assert.equal(playbackDelay(500),1000);assert.equal(playbackDelay(2000),1000);
});
test('late data does not invent a graph segment beyond the last measurement',()=>{
 const points=[{t:1000,v:5},{t:2000,v:9},{t:3000,v:20}];
 const clock=new PlaybackClock();const end=clock.advance(4600,1000);
 assert.equal(end,3600);
 const segments=visibleSegments(points,0,end,2500,p=>p.v);
 assert.equal(segments.at(-1).at(-1).t,3000);
});

test('500ms sampling has headroom for IPC jitter while maintaining a fixed scrolling clock',()=>{
 const clock=new PlaybackClock();const delay=playbackDelay(500);
 for(let now=5000;now<6500;now+=10){
  const cursor=clock.advance(now,delay);
  assert.equal(now-cursor,1000);
  // Samples arrive up to 200ms late; the plotted edge remains within observed data.
  const latest=Math.floor((now-200)/500)*500;
  assert.ok(cursor<=latest);
 }
});
test('raster reanchoring preserves the exact on-screen x coordinate, including fractional pixels',()=>{
 for(const dpr of [1,1.25,1.5,2])for(const rate of [250,500,1000,2000])for(const range of [30,60,300]){
  const width=487.5,scale=width/(range*1000),pad=32;
  const sample=9000,delay=playbackDelay(rate);
  const a=scrollAnchor(10000-delay,scale,dpr);
  for(let now=10000;now<22000;now+=16.6667){
   const end=now-delay,b=scrollAnchor(end,scale,dpr);
   const pixel=anchor=>pad+(sample-(anchor-range*1000))*scale+scrollOffset(end,anchor,scale,pad);
   assert.ok(Math.abs(pixel(a)-pixel(b))<1e-9);
   assert.ok(Math.abs(pixel(b)-(width+(sample-end)*scale))<1e-9);
  }
 }
});
