import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ownedProcesses} from '../src/ownership.ts';
const p=(pid,parent,startTime)=>({pid,parent,startTime});
test('only own process and descendants are marked',()=>{
 const rows=[p(1,null,1),p(10,1,10),p(11,10,11),p(12,11,12),p(20,1,20),p(21,20,21)];
 assert.deepEqual([...ownedProcesses(rows,10).keys()],[10,11,12]);
});
test('remember observed descendants across reparenting, not PID reuse',()=>{
 const previous=ownedProcesses([p(10,1,10),p(11,10,11),p(12,11,12)],10);
 const now=ownedProcesses([p(10,1,10),p(12,1,12),p(11,1,50),p(13,10,9)],10,previous);
 assert.deepEqual([...now.keys()],[10,12]);
});
