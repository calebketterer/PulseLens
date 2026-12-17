use serde::Serialize;
use std::{sync::{Mutex,Arc},time::Instant};
use sysinfo::{System, ProcessesToUpdate, Disks, Networks};
#[derive(Serialize, Clone)]
#[serde(rename_all="camelCase")]
struct Process { pid:u32, name:String, cpu:f32, memory:u64, gpu:Option<f32>, start_time:u64, parent:Option<u32>, path:String, user:String }
#[derive(Serialize, Clone)]
#[serde(rename_all="camelCase")]
struct Sample { timestamp:u64, cpu:f32, cores:Vec<f32>, frequency:u64, memory:u64, total_memory:u64, swap:u64, total_swap:u64, disk_used:u64, disk_total:u64, download:f64, upload:f64, gpu:Option<f32>, gpu_name:Option<String>, gpu_temp:Option<f32>, gpu_cores:Option<u64>, model:Option<String>, processes:Vec<Process>, elapsed:u64, os:String, cpu_name:String, threads:Option<u64>, self_pid:u32 }
type Counters = (std::collections::HashMap<u32,f32>,Option<u64>);
struct Monitor { counters:Arc<Mutex<Option<Counters>>>, system:System, disks:Disks, networks:Networks, start:Instant, last:Instant, gpu:Arc<Mutex<Option<(f32,String,f32)>>> }
#[cfg(not(target_os="macos"))]
fn gpu_read()->Option<(f32,String,f32)> {
 let mut cmd=std::process::Command::new("nvidia-smi");
 #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
 let out=cmd.args(["--query-gpu=utilization.gpu,name,temperature.gpu","--format=csv,noheader,nounits"]).output().ok()?;
 if !out.status.success(){return None} let s=String::from_utf8_lossy(&out.stdout); let mut parts=s.lines().next()?.split(',').map(str::trim);
 Some((parts.next()?.parse().ok()?,parts.next()?.to_owned(),parts.next()?.parse().ok()?))
}
fn collect(m:&mut Monitor)->Result<Sample,String>{
 let dt=m.last.elapsed().as_secs_f64().max(0.001);m.last=Instant::now();
 m.system.refresh_cpu_all();m.system.refresh_memory();m.system.refresh_processes(ProcessesToUpdate::All,true);m.disks.refresh(true);m.networks.refresh(true);
 let gpu=m.gpu.lock().ok().and_then(|g|g.clone());
 let counters=m.counters.lock().ok().and_then(|c|c.clone());let s=&m.system;let disks=m.disks.list().iter().filter(|d| !cfg!(target_os="macos") || d.mount_point()==std::path::Path::new("/System/Volumes/Data"));let disk_total=disks.clone().map(|d|d.total_space()).sum();let disk_used=disks.map(|d|d.total_space().saturating_sub(d.available_space())).sum();
 let swap=mac_swap();let processes=s.processes().values().map(|p|Process{pid:p.pid().as_u32(),name:p.name().to_string_lossy().into_owned(),cpu:p.cpu_usage()/s.cpus().len().max(1) as f32,memory:p.memory(),gpu:counters.as_ref().map(|c|*c.0.get(&p.pid().as_u32()).unwrap_or(&0.0)),start_time:p.start_time(),parent:p.parent().map(|x|x.as_u32()),path:p.exe().map(|x|x.to_string_lossy().into_owned()).unwrap_or_default(),user:p.user_id().map(|x|format!("{:?}",x)).unwrap_or_default()}).collect();
 Ok(Sample{timestamp:std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64,self_pid:std::process::id(),threads:counters.as_ref().and_then(|c|c.1).or_else(mac_threads),cpu:s.global_cpu_usage(),cores:s.cpus().iter().map(|c|c.cpu_usage()).collect(),frequency:s.cpus().first().map(|c|c.frequency()).unwrap_or(0),memory:s.used_memory(),total_memory:s.total_memory(),swap:swap.map(|v|v.0).unwrap_or_else(||s.used_swap()),total_swap:swap.map(|v|v.1).unwrap_or_else(||s.total_swap()),disk_used,disk_total,download:m.networks.list().values().map(|n|n.received() as f64/dt).sum(),upload:m.networks.list().values().map(|n|n.transmitted() as f64/dt).sum(),gpu:gpu.as_ref().map(|g|g.0).filter(|v|v.is_finite()),gpu_name:gpu.as_ref().map(|g|g.1.clone()).or_else(||mac_info().0.clone()),gpu_temp:gpu.as_ref().map(|g|g.2).filter(|v|v.is_finite()),gpu_cores:mac_info().1,model:mac_info().2.clone(),processes,elapsed:m.start.elapsed().as_secs(),os:System::long_os_version().unwrap_or_default(),cpu_name:s.cpus().first().map(|c|c.brand().to_owned()).unwrap_or_default()})
}
#[tauri::command]
fn open_repository(releases:Option<bool>)->Result<(),String>{
 let url=if releases.unwrap_or(false){"https://github.com/calebketterer/PulseLens/releases"}else{"https://github.com/calebketterer/PulseLens"};
 #[cfg(target_os="macos")] let result=std::process::Command::new("open").arg(url).spawn();
 #[cfg(target_os="windows")] let result=std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler",url]).spawn();
 #[cfg(target_os="linux")] let result=std::process::Command::new("xdg-open").arg(url).spawn();
 result.map(|_|()).map_err(|e|e.to_string())
}
#[cfg(windows)]
fn counter_worker(slot:Arc<Mutex<Option<Counters>>>) {
 use std::io::{BufRead,BufReader}; use std::os::windows::process::CommandExt;
 loop {
 let child=std::process::Command::new("powershell.exe").creation_flags(0x08000000).args(["-NoProfile","-NonInteractive","-Command",&r#"$ErrorActionPreference='Stop'; while ($true) { if (-not (Get-Process -Id PARENT_ID -ErrorAction SilentlyContinue)) { break }; try { $g=(Get-Counter '\GPU Engine(*)\Utilization Percentage').CounterSamples; $t=(Get-Process | ForEach-Object {$_.Threads.Count} | Measure-Object -Sum).Sum; $g | ForEach-Object { if ($_.InstanceName -match 'pid_(\d+)_') { [Console]::WriteLine(('G {0} {1}' -f $Matches[1],$_.CookedValue.ToString([Globalization.CultureInfo]::InvariantCulture))) } }; [Console]::WriteLine(('T {0}' -f $t)); [Console]::WriteLine('END') } catch { [Console]::WriteLine('FAIL') }; Start-Sleep -Milliseconds 1000 }"#.replace("PARENT_ID",&std::process::id().to_string())]).stdout(std::process::Stdio::piped()).spawn();
 if let Ok(mut child)=child { if let Some(out)=child.stdout.take(){let mut map=std::collections::HashMap::<u32,f32>::new();let mut threads=None;for line in BufReader::new(out).lines().map_while(Result::ok){let a:Vec<_>=line.split_whitespace().collect();match a.as_slice(){["G",pid,val]=>{if let (Ok(p),Ok(v))=(pid.parse::<u32>(),val.parse::<f32>()){let e=map.entry(p).or_default();*e=(*e).max(v.clamp(0.,100.));}},["T",v]=>threads=v.parse().ok(),["END"]=>{if let Ok(mut s)=slot.lock(){*s=Some((std::mem::take(&mut map),threads));}},["FAIL"]=>{map.clear();if let Ok(mut s)=slot.lock(){*s=None;}},_=>{}}}}let _=child.kill();let _=child.wait();}if let Ok(mut s)=slot.lock(){*s=None;}std::thread::sleep(std::time::Duration::from_secs(5)); }
}
#[tauri::command]
fn terminate_process(pid:u32,start_time:u64)->Result<(),String>{if pid<=4||pid==std::process::id(){return Err("Protected process".into())}let mut s=System::new();let id=sysinfo::Pid::from_u32(pid);s.refresh_processes(ProcessesToUpdate::Some(&[id]),true);let p=s.process(id).ok_or("Process no longer exists")?;if p.start_time()!=start_time{return Err("Process identity changed".into())}let name=p.name().to_string_lossy().to_lowercase();if ["csrss.exe","wininit.exe","winlogon.exe","lsass.exe","services.exe","smss.exe","svchost.exe","system","registry"].contains(&name.as_str()){return Err("Protected system process".into())}let path=p.exe().ok_or("Executable identity unavailable")?.to_string_lossy().to_lowercase().replace('\\',"/");if path.contains(":/windows/")||path.starts_with("/system/")||path.starts_with("/usr/lib/"){return Err("OS component protected".into())}if p.kill(){Ok(())}else{Err("Termination denied or unavailable".into())}}
// Read the selected process's executable icon on demand, off the UI and sampling threads.
#[cfg(windows)]
fn executable_icon(path:std::path::PathBuf)->Option<String>{
 use std::os::windows::process::CommandExt;
 // Do not resolve arbitrary paths, UNC paths or remote drives. The caller
 // supplies an identity checked against the current native process snapshot.
 let text=path.to_str()?;
 let b=text.as_bytes();
 if b.len()<3||!b[0].is_ascii_alphabetic()||b[1]!=b':'||(b[2]!=b'\\'&&b[2]!=b'/'){return None}
 let script=r#"
 $ErrorActionPreference='Stop'
 $path=$env:PULSELENS_ICON_PATH
 $root=[IO.Path]::GetPathRoot($path)
 if ([IO.DriveInfo]::new($root).DriveType -eq [IO.DriveType]::Network) { exit 1 }
 Add-Type -AssemblyName System.Drawing
 $icon=[System.Drawing.Icon]::ExtractAssociatedIcon($path)
 if ($null -eq $icon) { exit 1 }
 try {
   $bitmap=$icon.ToBitmap()
   try {
     $stream=[IO.MemoryStream]::new()
     try {
       $bitmap.Save($stream,[System.Drawing.Imaging.ImageFormat]::Png)
       [Console]::Write([Convert]::ToBase64String($stream.ToArray()))
     } finally { $stream.Dispose() }
   } finally { $bitmap.Dispose() }
 } finally { $icon.Dispose() }
 "#;
 let output=std::process::Command::new("powershell.exe").creation_flags(0x08000000)
  .args(["-NoLogo","-NoProfile","-NonInteractive","-Command",script])
  .env("PULSELENS_ICON_PATH",&path).output().ok()?;
 if !output.status.success()||output.stdout.len()>131072{return None}
 let encoded=String::from_utf8(output.stdout).ok()?;
 let encoded=encoded.trim();
 if encoded.is_empty(){None}else{Some(encoded.to_owned())}
}
#[tauri::command]
async fn process_icon(state:tauri::State<'_,Arc<Mutex<Monitor>>>,pid:u32,start_time:u64)->Result<Option<String>,String>{
 #[cfg(any(windows,target_os="macos"))] {
  let path={
   let m=state.lock().map_err(|e|e.to_string())?;
   let Some(process)=m.system.process(sysinfo::Pid::from_u32(pid)) else {return Ok(None)};
   if process.start_time()!=start_time{return Ok(None)}
   let Some(path)=process.exe() else {return Ok(None)};
   path.to_path_buf()
  };
  return tauri::async_runtime::spawn_blocking(move||executable_icon(path)).await.map_err(|e|e.to_string());
 }
 #[cfg(not(any(windows,target_os="macos")))] { let _=(state,pid,start_time); Ok(None) }
}
pub fn run(){let counters=Arc::new(Mutex::new(None));#[cfg(windows)] {let c=counters.clone();std::thread::spawn(move||counter_worker(c));}let gpu=Arc::new(Mutex::new(None));let worker=gpu.clone();std::thread::spawn(move || loop {let value=gpu_read();if let Ok(mut slot)=worker.lock(){*slot=value;}std::thread::sleep(std::time::Duration::from_secs(if cfg!(target_os="macos"){1}else{5}));});let monitor=Arc::new(Mutex::new(Monitor{counters,system:System::new(),disks:Disks::new_with_refreshed_list(),networks:Networks::new_with_refreshed_list(),start:Instant::now(),last:Instant::now(),gpu}));let queue=Arc::new(Mutex::new(std::collections::VecDeque::<(u64,Sample)>::new()));let settings=Arc::new(Mutex::new((1000u64,true,true)));let (m,q,c)=(monitor.clone(),queue.clone(),settings.clone());std::thread::spawn(move||{let mut seq=0;loop{let (rate,persistent,focused)=*c.lock().unwrap();let start=Instant::now();if persistent||focused{if let Ok(mut m)=m.lock(){if let Ok(sample)=collect(&mut m){seq+=1;let mut q=q.lock().unwrap();q.push_back((seq,sample));while q.len()> (65000/rate).max(2) as usize {q.pop_front();}}}}std::thread::sleep(std::time::Duration::from_millis(rate).saturating_sub(start.elapsed()).max(std::time::Duration::from_millis(25)));}});tauri::Builder::default().manage(monitor).manage(queue).manage(settings).invoke_handler(tauri::generate_handler![samples,configure,open_repository,terminate_process,process_icon]).run(tauri::generate_context!()).expect("PulseLens failed to start");}

#[tauri::command]
fn configure(state:tauri::State<'_,Arc<Mutex<(u64,bool,bool)>>>,rate:u64,persistent:bool,focused:bool){if let Ok(mut c)=state.lock(){*c=(rate.clamp(250,2000),persistent,focused);}}
#[tauri::command]
fn samples(state:tauri::State<'_,Arc<Mutex<std::collections::VecDeque<(u64,Sample)>>>>,after:u64)->Vec<(u64,Sample)>{state.lock().map(|q|q.iter().filter(|(id,_)|*id>after).cloned().collect()).unwrap_or_default()}
fn mac_info()-> &'static (Option<String>,Option<u64>,Option<String>){static INFO:std::sync::OnceLock<(Option<String>,Option<u64>,Option<String>)>=std::sync::OnceLock::new();INFO.get_or_init(||{
#[cfg(target_os="macos")] {let out=std::process::Command::new("/usr/sbin/system_profiler").args(["SPDisplaysDataType","SPHardwareDataType","-json"]).output().ok();if let Some(v)=out.and_then(|o|serde_json::from_slice::<serde_json::Value>(&o.stdout).ok()){let g=&v["SPDisplaysDataType"][0];let h=&v["SPHardwareDataType"][0];return (g["sppci_model"].as_str().map(str::to_owned),g["sppci_cores"].as_u64().or_else(||g["sppci_cores"].as_str().and_then(|x|x.parse().ok())),h["machine_name"].as_str().map(str::to_owned));}}
(None,None,None)})}
fn mac_threads()->Option<u64>{None}
#[cfg(target_os="macos")]
fn gpu_read()->Option<(f32,String,f32)>{let out=std::process::Command::new("/usr/sbin/ioreg").args(["-r","-c","IOAccelerator","-d","1","-w","0"]).output().ok()?;let text=String::from_utf8_lossy(&out.stdout);let usage=["Device Utilization %","GPU Activity(%)"].iter().find_map(|key|{let tail=text.split_once(&format!("\"{}\"",key))?.1;tail.trim_start().strip_prefix('=')?.trim_start().split(|c:char|!c.is_ascii_digit()&&c!='.').next()?.parse::<f32>().ok()});Some((usage.unwrap_or(f32::NAN).clamp(0.,100.),mac_info().0.clone().unwrap_or_else(||"Apple GPU".into()),mac_gpu_temperature().unwrap_or(f32::NAN)))}
#[cfg(target_os="macos")]
fn executable_icon(path:std::path::PathBuf)->Option<String>{
 let bundles:Vec<_>=path.ancestors().filter(|p|p.extension().and_then(|x|x.to_str())==Some("app")).collect();
 for bundle in bundles.into_iter().rev(){
  let resources=bundle.join("Contents/Resources");
  let mut candidates=Vec::new();
  for key in ["CFBundleIconFile","CFBundleIconName"]{
   if let Ok(out)=std::process::Command::new("/usr/libexec/PlistBuddy").args(["-c",&format!("Print :{key}")]).arg(bundle.join("Contents/Info.plist")).output(){
    let name=String::from_utf8_lossy(&out.stdout);let name=name.trim();
    if out.status.success()&&!name.is_empty()&&!name.contains('/')&&!name.contains(".."){let mut icon=resources.join(name);if icon.extension().is_none(){icon.set_extension("icns");}candidates.push(icon);}
   }
  }
  if let Ok(entries)=std::fs::read_dir(&resources){let mut icons:Vec<_>=entries.flatten().map(|e|e.path()).filter(|p|p.extension().and_then(|x|x.to_str())==Some("icns")).collect();icons.sort_by_key(|p|{let n=p.file_stem().unwrap_or_default().to_string_lossy().to_lowercase();(!["appicon","icon","steam","spotify","discord","application"].contains(&n.as_str()),n)});candidates.extend(icons);}
  for icon in candidates.into_iter().filter(|p|p.is_file()){
   let temp=std::env::temp_dir().join(format!("pulselens-icon-{}-{}.png",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos()));
   let result=std::process::Command::new("/usr/bin/sips").args(["-s","format","png","-z","32","32"]).arg(icon).arg("--out").arg(&temp).output().ok().filter(|o|o.status.success()).and_then(|_|std::process::Command::new("/usr/bin/base64").arg("-i").arg(&temp).output().ok()).filter(|o|o.status.success()).and_then(|o|String::from_utf8(o.stdout).ok()).map(|s|s.split_whitespace().collect());let _=std::fs::remove_file(temp);if result.is_some(){return result;}
  }
 }
 None
}
#[cfg(not(target_os="macos"))]
fn mac_swap()->Option<(u64,u64)>{None}
#[cfg(target_os="macos")]
fn mac_swap()->Option<(u64,u64)>{
 let out=std::process::Command::new("/usr/sbin/sysctl").args(["-n","vm.swapusage"]).output().ok()?;
 if !out.status.success(){return None}let text=String::from_utf8_lossy(&out.stdout);
 fn value(text:&str,key:&str)->Option<u64>{let token=text.split_once(key)?.1.trim_start().strip_prefix('=')?.trim_start().split_whitespace().next()?;let split=token.find(|c:char|!c.is_ascii_digit()&&c!='.')?;let n=token[..split].parse::<f64>().ok()?;let scale=match &token[split..]{"K"=>1024.,"M"=>1048576.,"G"=>1073741824.,"B"=>1.,_=>return None};Some((n*scale) as u64)}
 Some((value(&text,"used")?,value(&text,"total")?))
}
#[cfg(target_os="macos")]
fn mac_gpu_temperature()->Option<f32>{
 let out=std::process::Command::new("/usr/sbin/ioreg").args(["-r","-c","IOHWSensor","-w","0"]).output().ok()?;
 let text=String::from_utf8_lossy(&out.stdout);for block in text.split("+-o "){let lower=block.to_lowercase();if !lower.contains("gpu")||!lower.contains("temperature"){continue}if let Some(v)=block.split_once("\"current-value\"").and_then(|(_,v)|v.trim_start().strip_prefix('=')).and_then(|v|v.trim_start().split_whitespace().next()).and_then(|v|v.parse::<f32>().ok()){let c=v/65536.;if (5.0..=125.0).contains(&c){return Some(c)}}}None
}
