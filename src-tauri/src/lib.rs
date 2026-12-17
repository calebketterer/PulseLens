use serde::Serialize;
use std::{sync::{Mutex,Arc},time::Instant};
use sysinfo::{System, ProcessesToUpdate, Disks, Networks};
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct Process { pid:u32, name:String, cpu:f32, memory:u64, gpu:Option<f32>, start_time:u64, parent:Option<u32>, path:String, user:String }
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct Sample { cpu:f32, cores:Vec<f32>, frequency:u64, memory:u64, total_memory:u64, swap:u64, total_swap:u64, disk_used:u64, disk_total:u64, download:f64, upload:f64, gpu:Option<f32>, gpu_name:Option<String>, gpu_temp:Option<f32>, processes:Vec<Process>, elapsed:u64, os:String, cpu_name:String, threads:Option<u64>, self_pid:u32 }
type Counters = (std::collections::HashMap<u32,f32>,Option<u64>);
struct Monitor { counters:Arc<Mutex<Option<Counters>>>, system:System, disks:Disks, networks:Networks, start:Instant, last:Instant, gpu:Arc<Mutex<Option<(f32,String,f32)>>> }
fn gpu_read()->Option<(f32,String,f32)> {
 let mut cmd=std::process::Command::new("nvidia-smi");
 #[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
 let out=cmd.args(["--query-gpu=utilization.gpu,name,temperature.gpu","--format=csv,noheader,nounits"]).output().ok()?;
 if !out.status.success(){return None} let s=String::from_utf8_lossy(&out.stdout); let mut parts=s.lines().next()?.split(',').map(str::trim);
 Some((parts.next()?.parse().ok()?,parts.next()?.to_owned(),parts.next()?.parse().ok()?))
}
#[tauri::command]
async fn sample(state:tauri::State<'_,Mutex<Monitor>>)->Result<Sample,String>{
 let mut m=state.lock().map_err(|e|e.to_string())?;
 let dt=m.last.elapsed().as_secs_f64().max(0.001);m.last=Instant::now();
 m.system.refresh_cpu_all();m.system.refresh_memory();m.system.refresh_processes(ProcessesToUpdate::All,true);m.disks.refresh(true);m.networks.refresh(true);
 let gpu=m.gpu.lock().ok().and_then(|g|g.clone());
 let counters=m.counters.lock().ok().and_then(|c|c.clone());let s=&m.system;let disk_total=m.disks.list().iter().map(|d|d.total_space()).sum();let disk_used=m.disks.list().iter().map(|d|d.total_space().saturating_sub(d.available_space())).sum();
 let processes=s.processes().values().map(|p|Process{pid:p.pid().as_u32(),name:p.name().to_string_lossy().into_owned(),cpu:p.cpu_usage()/s.cpus().len().max(1) as f32,memory:p.memory(),gpu:counters.as_ref().map(|c|*c.0.get(&p.pid().as_u32()).unwrap_or(&0.0)),start_time:p.start_time(),parent:p.parent().map(|x|x.as_u32()),path:p.exe().map(|x|x.to_string_lossy().into_owned()).unwrap_or_default(),user:p.user_id().map(|x|format!("{:?}",x)).unwrap_or_default()}).collect();
 Ok(Sample{self_pid:std::process::id(),threads:counters.as_ref().and_then(|c|c.1),cpu:s.global_cpu_usage(),cores:s.cpus().iter().map(|c|c.cpu_usage()).collect(),frequency:s.cpus().first().map(|c|c.frequency()).unwrap_or(0),memory:s.used_memory(),total_memory:s.total_memory(),swap:s.used_swap(),total_swap:s.total_swap(),disk_used,disk_total,download:m.networks.list().values().map(|n|n.received() as f64/dt).sum(),upload:m.networks.list().values().map(|n|n.transmitted() as f64/dt).sum(),gpu:gpu.as_ref().map(|g|g.0),gpu_name:gpu.as_ref().map(|g|g.1.clone()),gpu_temp:gpu.as_ref().map(|g|g.2),processes,elapsed:m.start.elapsed().as_secs(),os:System::long_os_version().unwrap_or_default(),cpu_name:s.cpus().first().map(|c|c.brand().to_owned()).unwrap_or_default()})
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
async fn process_icon(state:tauri::State<'_,Mutex<Monitor>>,pid:u32,start_time:u64)->Result<Option<String>,String>{
 #[cfg(windows)] {
  let path={
   let m=state.lock().map_err(|e|e.to_string())?;
   let Some(process)=m.system.process(sysinfo::Pid::from_u32(pid)) else {return Ok(None)};
   if process.start_time()!=start_time{return Ok(None)}
   let Some(path)=process.exe() else {return Ok(None)};
   path.to_path_buf()
  };
  return tauri::async_runtime::spawn_blocking(move||executable_icon(path)).await.map_err(|e|e.to_string());
 }
 #[cfg(not(windows))] { let _=(state,pid,start_time); Ok(None) }
}
pub fn run(){let counters=Arc::new(Mutex::new(None));#[cfg(windows)] {let c=counters.clone();std::thread::spawn(move||counter_worker(c));}let gpu=Arc::new(Mutex::new(None));let worker=gpu.clone();std::thread::spawn(move || loop {let value=gpu_read();if let Ok(mut slot)=worker.lock(){*slot=value;}std::thread::sleep(std::time::Duration::from_secs(5));});tauri::Builder::default().manage(Mutex::new(Monitor{counters,system:System::new(),disks:Disks::new_with_refreshed_list(),networks:Networks::new_with_refreshed_list(),start:Instant::now(),last:Instant::now(),gpu})).invoke_handler(tauri::generate_handler![sample,open_repository,terminate_process,process_icon]).run(tauri::generate_context!()).expect("PulseLens failed to start");}
