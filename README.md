# PulseLens v0.1.0

A local system monitor derived from the SpaceLens v0.19.9 desktop shell and release tooling. The initial dashboard opens directly at 1100 × 720 logical pixels. No account or automatic network requests are required.

## Setup

Install Node.js 22+, stable Rust (rustup), and Tauri 2 platform prerequisites. On Windows install Visual Studio Build Tools with Desktop development with C++ and WebView2. On macOS install Xcode command line tools. Linux requires the Tauri WebKitGTK 4.1 development dependencies for your distribution.

```sh
npm install
cargo generate-lockfile --manifest-path src-tauri/Cargo.toml
npm run app
```

The included Cargo.lock is a bootstrap copy of SpaceLens's lock with renamed root metadata; regenerate it before the first build because the monitoring dependencies differ. Commit the resulting lockfile. The first Rust build downloads and compiles dependencies.

## Commands

- `npm run app` or `npm run run`: desktop development mode
- `npm run build`: TypeScript and frontend production build
- `npm test`: version metadata tests
- `npm run package`: build native installer for current platform
- `npm run release:check`: frontend and version checks
- `npm run version:sync -- 0.1.1`: update version metadata
- `npm run restore`: restore missing tracked files from HEAD
- `npm run deploy`: validate and push current stable numeric version tag from clean main to origin

## Current behavior

CPU utilization is normalized to total logical CPU capacity for processes. RAM uses OS-reported used memory; process memory is OS-reported resident memory and may include shared pages. Disk gauge is capacity used across enumerated volumes, not I/O utilization. Network throughput is aggregate interface traffic. GPU utilization and temperature are optional NVIDIA readings via `nvidia-smi` on PATH (first GPU only), sampled on a separate worker every five seconds. Per-process GPU utilization and thread counts are not implemented; missing readings are shown as a dash, not zero. CPU first sample may be zero until a second reading. History is in-memory, up to five minutes; pause stops history collection while gauges and process values continue updating. Freeze locks current PID ordering; new processes append, exited processes disappear. Theme selection persists locally. No process termination or priority changes in this version.

## Repository

Create an empty GitHub repository named PulseLens before pushing. Footer links and deployment message assume `calebketterer/PulseLens`; change them if needed. The inherited workflow builds Windows NSIS and macOS Intel/ARM installers, and creates a draft prerelease. Linux packaging is local only for now.

## Validation status

Version tests passed and TypeScript checked against temporary API declarations. Full npm build and Rust compilation were not available in the generation environment; native runtime and GPU support require local verification. This is an initial development build, not a verified release.
