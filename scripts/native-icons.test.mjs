// Behavioral checks of the JXA logic with mocked AppKit. Native API availability
// and actual desktop icons must still be verified on macOS.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const iconScript=readFileSync(new URL('../src-tauri/src/mac-icon.js',import.meta.url),'utf8');
const appsScript=readFileSync(new URL('../src-tauri/src/mac-apps.js',import.meta.url),'utf8');
const nil={isNil:()=>true};
const object=x=>({isNil:()=>false,...x});
const url=path=>object({path,URLByResolvingSymlinksInPath:{path}});
const bridge={import(){},unwrap:x=>x};
function readIcon({app=nil,bundle=nil,resource=nil,workspace=nil}={}){
 const writes=[];
 const icon=label=>object({TIFFRepresentation:object({writeToFileAtomically:output=>{writes.push([label,output]);return true}})});
 const context=createContext({ObjC:bridge,$:{
  NSRunningApplication:{runningApplicationWithProcessIdentifier:()=>app===nil?nil:object({...app,icon:app.icon===nil?nil:icon('live')})},
  NSURL:{fileURLWithPath:url},NSWorkspace:{sharedWorkspace:{iconForFile:path=>workspace===nil?nil:icon(path)}},
  NSBundle:{bundleWithPath:()=>bundle},NSImage:{alloc:{initWithContentsOfFile:()=>resource===nil?nil:icon('declared')}}}});
 runInContext(iconScript,context);
 context.args=['12','/opt/client/Contents/MacOS/worker','/opt/client','/tmp/icon.tiff'];
 runInContext('run(args)',context);return writes;
}
test('native running app icon is preferred, not a name or extension rule',()=>{
 const app={executableURL:url('/opt/client/Contents/MacOS/worker'),bundleURL:url('/Applications/Client.app'),icon:{}};
 assert.deepEqual(readIcon({app}),[['live','/tmp/icon.tiff']]);
});
test('fallback uses declared local bundle icon then system file icon',()=>{
 const bundle=object({objectForInfoDictionaryKey:()=> 'custom.png',pathForResourceOfType:(name,type)=>{assert.equal(name,'custom');assert.equal(type,'png');return object({})}});
 assert.deepEqual(readIcon({bundle,resource:{}}),[['declared','/tmp/icon.tiff']]);
 assert.deepEqual(readIcon({workspace:{}}),[['/opt/client','/tmp/icon.tiff']]);
});
test('application registry uses local AppKit PID, path and launch date',()=>{
 const app={processIdentifier:12,bundleURL:url('/Applications/Client.app'),executableURL:url('/opt/client/Contents/MacOS/worker'),localizedName:'Client',launchDate:{timeIntervalSince1970:123}};
 const context=createContext({ObjC:bridge,$:{NSWorkspace:{sharedWorkspace:{runningApplications:{count:1,objectAtIndex:()=>app}}}}});
 runInContext(appsScript,context);
 assert.deepEqual(JSON.parse(runInContext('run()',context)),[{pid:12,path:'/Applications/Client.app',executable:'/opt/client/Contents/MacOS/worker',name:'Client',started:123}]);
});
