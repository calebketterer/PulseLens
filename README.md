<p align="center">
  <img src="src-tauri/icons/icon.png" alt="PulseLens" width="128">
</p>

<h1 align="center">PulseLens</h1>

<p align="center">
  A lightweight, cross-platform system monitoring and process management utility.
</p>

<p align="center">
  <a href="https://github.com/calebketterer/PulseLens/releases">
    <img src="https://img.shields.io/github/v/release/calebketterer/PulseLens?include_prereleases&style=flat-square&label=Release" alt="Release">
  </a>
  <a href="https://github.com/calebketterer/PulseLens/releases">
    <img src="https://img.shields.io/github/downloads/calebketterer/PulseLens/total?style=flat-square&label=Downloads" alt="Downloads">
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-blue?style=flat-square" alt="Platforms">
  <img src="https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri-orange?style=flat-square" alt="Technology">
</p>

<p align="center">
  <a href="https://github.com/calebketterer/PulseLens/releases">Download</a> •
  <a href="#features">Features</a> •
  <a href="#development">Development</a> •
  <a href="https://github.com/calebketterer/PulseLens/issues">Feedback</a>
</p>

---

## Overview

**PulseLens** provides real-time insight into system performance through interactive resource visualizations, application and process monitoring, and hardware statistics.

Built with Rust and Tauri, PulseLens prioritizes performance, visual clarity, and privacy. It is designed as a companion to [SpaceLens](https://github.com/calebketterer/SpaceLens), sharing its glass-inspired interface and lightweight architecture.

<!--
<p align="center">
  <img src="docs/screenshots/overview.png" alt="PulseLens Overview" width="49%">
  <img src="docs/screenshots/processes.png" alt="PulseLens Processes" width="49%">
</p>
-->

## Features

### System Monitoring

- Real-time CPU, GPU, RAM, and disk utilization.
- Interactive radial visualizers and smoothly scrolling resource graphs.
- Adjustable graph history and sampling intervals.
- Graph playback controls and simultaneous process resource overlays.

### Process Management

- Automatic application grouping with aggregated resource usage and expandable process lists.
- Sortable live and average CPU, GPU, and memory statistics.
- Individual application and resource selection for graph visualization.
- Native application icons and process ownership identification.
- Process termination, sorting freeze, and system process filtering.
- Live application, process, and thread counts.

### Hardware Information

- Processor and graphics hardware specifications.
- Physical memory, swap, and storage statistics.
- Hardware temperatures and platform-specific system metrics, where supported.

### Customization

- Glass-inspired interface with smooth animations and fading scrollbars.
- Ten built-in color themes: Abyss, Amethyst, Emerald, Glacier, Graphite, Green Goblin, Midnight, Rose Quartz, Solar Flare, and SpaceLens.
- Persistent application preferences.

### Performance & Privacy

- Native Rust backend with independent resource collection and graph rendering.
- Lightweight desktop architecture using Tauri.
- Entirely local processing with no telemetry, tracking, accounts, or cloud dependencies.

## Download & Installation

Download the latest version from [GitHub Releases](https://github.com/calebketterer/PulseLens/releases).

| Platform | Architecture | Installer |
|---|---|---|
| Windows | x64 | `.exe` |
| macOS | Apple Silicon | `.dmg` |
| macOS | Intel | `.dmg` |
| Linux | Planned | — |

### Windows

Download and run the `.exe` installer.

If Windows SmartScreen displays an unrecognized application warning, select **More info → Run anyway** if you trust the downloaded release.

### macOS

Download the appropriate `.dmg`, open it, and drag PulseLens into your Applications folder.

Because PulseLens is not currently notarized by Apple, macOS may display the following warning:

> Apple could not verify “PulseLens” is free of malware that may harm your Mac or compromise your privacy.

If you downloaded PulseLens from the official repository and trust the application:

1. Dismiss the warning.
2. Open **System Settings → Privacy & Security**.
3. Scroll down to the **Security** section.
4. Locate PulseLens and select **Open Anyway**.
5. Authenticate if prompted and confirm.

This grants PulseLens an individual security exception without disabling Gatekeeper. The procedure may need to be repeated after installing a new version.

These instructions apply to developer verification warnings, not confirmed malware detections. See [Apple's official documentation](https://support.apple.com/en-us/102445) for more information.

## Development

### Prerequisites

- Node.js and npm
- Rust and Cargo
- [Platform-specific Tauri dependencies](https://v2.tauri.app/start/prerequisites/)

### Getting Started

```bash
git clone https://github.com/calebketterer/PulseLens.git
cd PulseLens
npm install
npm run app
```

### Commands

| Command | Description |
|---|---|
| `npm run app` | Launch development application |
| `npm run restore` | Restore dependencies |
| `npm run build` | Build production frontend |
| `npm run test` | Run regression tests |
| `npm run package` | Generate native installers |
| `npm run deploy` | Trigger automated release builds |
| `npm run version:check` | Validate version consistency |
| `npm run version:sync -- <version>` | Synchronize version metadata |

## Known Limitations

PulseLens is under active development. GPU utilization, hardware temperatures, thread counts, and process information may vary depending on hardware, operating system, and permissions. Installers are currently unsigned.

## Related Projects

[**SpaceLens**](https://github.com/calebketterer/SpaceLens) — A lightweight, cross-platform disk space analyzer featuring interactive storage visualizations, storage history, and file management.

## Feedback

Bug reports, feature requests, and contributions are welcome through [GitHub Issues](https://github.com/calebketterer/PulseLens/issues).

---

<p align="center">
  Designed and developed by <a href="https://github.com/calebketterer">Caleb Ketterer</a>.
  <br>
  <a href="https://calebketterer.github.io/">Website</a> •
  <a href="https://github.com/calebketterer">GitHub</a>
</p>
