import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
test('version sync and mismatch rejection',()=>{const dir=mkdtempSync(join(tmpdir(),'pulselens-'));try{mkdirSync(join(dir,'src-tauri'));for(const p of ['package.json','package-lock.json','src-tauri/Cargo.toml','src-tauri/Cargo.lock','src-tauri/tauri.conf.json'])cpSync(p,join(dir,p));const run=(...args)=>spawnSync(process.execPath,[resolve('scripts/version.mjs'),...args],{cwd:dir});assert.equal(run('0.99.1').status,0);assert.equal(run().status,0);const p=join(dir,'src-tauri/tauri.conf.json');const data=JSON.parse(readFileSync(p,'utf8'));data.version='0.99.2';writeFileSync(p,JSON.stringify(data));assert.notEqual(run().status,0);}finally{rmSync(dir,{recursive:true,force:true});}});
