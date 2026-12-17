import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PlaybackClock,trimHistory,visibleSegments,interpolate} from '../src/motion.ts';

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
test('playback scrolls continuously and never moves ahead of a sample or backwards on rate changes',()=>{
 const clock=new PlaybackClock();let previous=clock.advance(1500,1000,1200,0);assert.equal(previous,300);
 for(let now=1533;now<=5000;now+=33){const latest=Math.floor(now/1000)*1000;const current=clock.advance(now,latest,now<3000?1200:2300,0);assert.ok(current>=previous);assert.ok(current<=latest);previous=current}
});

test('buffered playback avoids waiting for regularly arriving samples',async()=>{
 const {playbackDelay}=await import('../src/motion.ts');const clock=new PlaybackClock();let previous=0;
 for(let now=5000;now<=12000;now+=10){const latest=Math.floor(now/1000)*1000;const cursor=clock.advance(now,latest,playbackDelay(1000,1000),0);assert.ok(cursor<latest);assert.ok(cursor>previous);previous=cursor;}
 assert.equal(playbackDelay(1000,1000),1230);
});
