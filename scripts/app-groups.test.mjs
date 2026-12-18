import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveApps,makeGroups,sumUsage} from '../src/app-groups.ts';
const p=(pid,path,parent=null,startTime=10,name=path.split(/[\\/]/).at(-1)||'unknown')=>({pid,path,parent,startTime,name});
test('ordinary and nested helper bundles group without name rules',()=>{
 const rows=[p(1,'/Applications/Example.app/Contents/MacOS/main'),p(2,'/Applications/Example.app/Contents/Frameworks/Helper.app/Contents/MacOS/helper',1),p(3,'/Applications/Other.app/Contents/MacOS/main',1)];
 const groups=makeGroups(rows,resolveApps(rows,[],'mac'));
 assert.deepEqual(groups.map(g=>g.members.map(p=>p.pid)),[[1,2],[3]]);
});
test('extensionless vendor bundle and native application name',()=>{
 const root='/Users/me/Library/Application Support/Vendor/AppBundle/Client';
 const rows=[p(10,root+'/Contents/MacOS/client'),p(11,root+'/Contents/Frameworks/Helper.app/Contents/MacOS/helper',10),p(12,'/Applications/Separate.app/Contents/MacOS/game',10)];
 const native=[{pid:10,path:root,executable:rows[0].path,name:'Client',started:10}];
 const groups=makeGroups(rows,resolveApps(rows,native,'mac'));
 assert.equal(groups[0].identity.name,'Client');assert.deepEqual(groups[0].members.map(x=>x.pid),[10,11]);assert.equal(groups.length,2);
});
test('PID reuse does not create a stale app; equal standalone names group for display',()=>{
 const rows=[p(10,'/opt/one/tool',null,100),p(11,'/opt/two/tool',10,101),p(12,'',null,101)];
 const native=[{pid:10,path:'/Applications/Old.app',executable:'/opt/one/tool',name:'Old',started:10}];
 assert.equal(makeGroups(rows,resolveApps(rows,native,'mac')).length,2);
});
test('Windows same installation helpers, equal standalone names, and OS processes',()=>{
 const rows=[p(10,'C:\\Program Files\\Example\\bin\\main.exe'),p(11,'C:\\Program Files\\Example\\bin\\helper.exe',10),p(12,'D:\\Other\\bin\\main.exe',10),p(13,'C:\\Windows\\System32\\cmd.exe',10)];
 const groups=makeGroups(rows,resolveApps(rows,[],'windows'));assert.deepEqual(groups.map(g=>g.members.map(x=>x.pid)),[[10,11,12],[13]]);
});
test('unknown reads stay unknown, sums drive sorting',()=>{
 assert.equal(sumUsage([{gpu:null},{gpu:null}],'gpu',(p,k)=>p[k]),null);
 assert.equal(sumUsage([{gpu:null},{gpu:3},{gpu:7}],'gpu',(p,k)=>p[k]),10);
});
test('registered app can launch from an extensionless payload outside its launcher bundle',()=>{
 const physical='/Users/me/Library/Application Support/Example/Payload';
 const rows=[p(10,physical+'/Contents/MacOS/client'),p(11,physical+'/Contents/Frameworks/Helper.app/Contents/MacOS/helper',10)];
 const native=[{pid:10,path:'/Applications/Example.app',executable:rows[0].path,name:'Example',started:10}];
 const groups=makeGroups(rows,resolveApps(rows,native,'mac'));
 assert.equal(groups.length,1);assert.equal(groups[0].identity.name,'Example');
});

test('restricted Windows copies with empty paths group with accessible copies by executable name',()=>{
 const rows=[p(20,'',null,10,'svchost.exe'),p(21,'C:\\Windows\\System32\\svchost.exe',null,11,'SVCHOST.EXE'),p(22,'',null,12,'svchost.exe'),p(23,'',null,13,'csrss.exe'),p(24,'',null,14,'csrss.exe')];
 const ids=resolveApps(rows,[],'windows');const groups=makeGroups(rows,ids);
 assert.deepEqual(groups.map(g=>g.members.map(x=>x.pid)),[[20,21,22],[23,24]]);
 assert.equal(groups[0].identity.representative,21);
 assert.equal(ids.get(20).key,ids.get(21).key);
});
test('known Mac bundles remain separate even with matching helper names',()=>{
 const rows=[p(1,'/Applications/One.app/Contents/MacOS/helper'),p(2,'/Applications/Two.app/Contents/MacOS/helper')];
 assert.equal(makeGroups(rows,resolveApps(rows,[],'mac')).length,2);
});
