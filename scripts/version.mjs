import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
const files=['package.json','package-lock.json','src-tauri/tauri.conf.json','src-tauri/Cargo.toml','src-tauri/Cargo.lock'];
const [pkg,lock,tauri]=files.slice(0,3).map(p=>JSON.parse(read(p)));
const cargo=read(files[3]), cargoLock=read(files[4]);
const manifest=/^version\s*=\s*"([^"]+)"/m, locked=/\[\[package\]\]\s*name = "pulselens"\s*version = "([^"]+)"/;
const v=process.argv[2];
if(v){if(!/^\d+\.\d+\.\d+$/.test(v)||!manifest.test(cargo)||!locked.test(cargoLock))throw Error('Invalid version or Cargo metadata');pkg.version=lock.version=tauri.version=v;lock.packages[''].version=v;for(const [i,obj] of [pkg,lock,tauri].entries())fs.writeFileSync(files[i],JSON.stringify(obj,null,2)+'\n');fs.writeFileSync(files[3],cargo.replace(manifest,`version = "${v}"`));fs.writeFileSync(files[4],cargoLock.replace(locked,(_,old)=>_.replace(`"${old}"`,`"${v}"`)));}
else {const versions=[pkg.version,lock.version,lock.packages[''].version,tauri.version,cargo.match(manifest)?.[1],cargoLock.match(locked)?.[1]];if(versions.some(x=>x!==pkg.version||!x))throw Error(`Version mismatch: ${versions.join(', ')}`);console.log(`PulseLens ${pkg.version}: version metadata synchronized`);}
