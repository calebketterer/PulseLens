<p align="center">
  <img src="src-tauri/icons/icon.png" alt="PulseLens Logo" width="128" height="128">
</p>

<h1 align="center">PulseLens</h1>

<p align="center">
  A lightweight, cross-platform system monitor and process management utility.
</p>

<p align="center">
  <a href="https://github.com/calebketterer/PulseLens/releases"><img src="https://img.shields.io/github/v/release/calebketterer/PulseLens?include_prereleases&style=flat-square&label=Release" alt="Latest Release"></a>
  <a href="https://github.com/calebketterer/PulseLens/releases"><img src="https://img.shields.io/github/downloads/calebketterer/PulseLens/total?style=flat-square&label=Downloads" alt="Downloads"></a>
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

**PulseLens** is a desktop system monitoring utility that provides real-time insight into system resource utilization, running applications, individual processes, and hardware.

Built with Rust and Tauri, PulseLens emphasizes responsiveness, efficiency, and visual clarity. Its continuously animated resource graphs and interactive process lists make it easy to identify resource-intensive applications, observe performance trends, and understand how system resources are being distributed.

PulseLens is designed as a companion to [SpaceLens](https://github.com/calebketterer/SpaceLens), sharing its glass-inspired visual identity, lightweight architecture, and privacy-conscious approach to desktop utilities.

## Preview

<p align="center">
  <img src="docs/screenshots/overview.png" alt="PulseLens Overview" width="49%">
  <img src="docs/screenshots/processes.png" alt="PulseLens Process Management" width="49%">
</p>

<p align="center">
  <i>Real-Time Resource Monitoring &nbsp; • &nbsp; Application and Process Management</i>
</p>

## Download

Download the latest version from the [GitHub Releases](https://github.com/calebketterer/PulseLens/releases) page.

| Platform | Architecture | Installer | Availability |
|---|---|---|---|
| Windows | x64 | `.exe` | Available |
| macOS | Apple Silicon (ARM64) | `.dmg` | Available |
| macOS | Intel (x64) | `.dmg` | Available |
| Linux | — | — | Planned |

### Windows Installation

1. Download the Windows `.exe` installer from the Releases page.
2. Run the installer and follow the installation instructions.
3. Launch PulseLens from the Start menu.

Windows SmartScreen may display a warning because the installer is currently unsigned. If you trust the downloaded release, select **More info → Run anyway**.

### macOS Installation

1. Download the `.dmg` corresponding to your Mac's architecture.
2. Open the disk image.
3. Drag PulseLens into your Applications folder.
4. Launch PulseLens from Applications.

If macOS prevents the application from opening, navigate to **System Settings → Privacy & Security** and select **Open Anyway**, if available.

> [!NOTE]
> PulseLens installers are not currently code-signed or notarized. Download releases directly from the official GitHub repository.

---

## Features

### Real-Time Resource Monitoring

Monitor system-wide resource utilization through interactive radial visualizers and continuously updating waveform graphs.

- CPU utilization
- GPU utilization
- Physical memory utilization
- Disk utilization
- Color-coded resource indicators
- Real-time numerical utilization statistics
- Rolling 60-second resource history
- Adjustable data collection frequency

Resource collection operates independently of the graphical interface, allowing monitoring to continue while PulseLens is running in the background.

### Interactive Resource Graphs

PulseLens provides continuously scrolling graphs designed to communicate changes in resource utilization without abrupt visual transitions.

- Smooth waveform rendering and continuous horizontal movement.
- Independent graph animation and data collection.
- Adjustable sampling intervals.
- Graph playback controls.
- Individual application and process resource overlays.
- Distinct line styles for CPU, GPU, and memory measurements.
- Simultaneous monitoring of multiple processes.
- Automatic fading at graph boundaries.

Select an application or process to visualize its resource consumption alongside overall system utilization. Individual resource measurements can also be selected independently.

### Application and Process Management

Inspect active applications and their associated processes through interactive, sortable process lists.

- Automatic grouping of related processes by application.
- Aggregated resource consumption for application groups.
- Expandable groups revealing individual child processes.
- Live and average resource utilization statistics.
- Sorting by application name and resource consumption.
- Ability to freeze automatic process reordering.
- Native application icon retrieval.
- Process ownership identification.
- Individual process termination controls.
- Filtering options for PulseLens and operating system processes.

Application grouping reduces visual clutter from applications that rely on multiple background processes, making their combined resource consumption easier to identify.

### Hardware Information

View hardware specifications and available system measurements from a dedicated Hardware tab.

- Processor identification and specifications.
- Graphics hardware identification.
- Physical memory capacity and utilization.
- Swap memory information.
- Storage capacity and utilization.
- Available hardware temperature measurements.
- Platform-specific system information.

Hardware metrics are retrieved locally through native system interfaces. Available measurements vary depending on the operating system, hardware, and system permissions.

### Appearance and Customization

PulseLens shares the optical, glass-inspired design language of SpaceLens while maintaining its own visual identity.

- Translucent, layered interface elements.
- Smooth tab and interface transitions.
- Animated resource visualizers.
- Automatically fading scrollbars.
- Consistent interface layout across themes.
- Persistent appearance and application preferences.

#### Available Themes

| Theme | Appearance |
|---|---|
| **Abyss** | Near-black surfaces with luminous resource indicators |
| **Amethyst** | Rich violet and lavender tones |
| **Emerald** | Vibrant emerald greens |
| **Glacier** | Cool blues and icy cyan accents |
| **Graphite** | Neutral charcoal and metallic gray tones |
| **Green Goblin** | Electric green with retro-inspired accents |
| **Midnight** | Deep navy blues with subtle violet highlights |
| **Rose Quartz** | Rich rose-red surfaces with bright white accents |
| **Solar Flare** | Radiant amber, orange, and golden-yellow tones |
| **SpaceLens** | Blue and violet tones inspired by SpaceLens |

Graphite is the default theme. Themes can be changed at any time through Settings.

### System Status

A persistent status bar provides useful system and application information without occupying additional interface space.

- Active application group count.
- Running process count.
- Thread count, where supported.
- Application runtime.
- Current PulseLens version.
- Direct access to the GitHub repository.

### Performance

PulseLens is designed to minimize the overhead associated with continuous system monitoring.

- Native resource collection through Rust.
- Independent background sampling.
- Cached application identification and icon retrieval.
- Optimized process grouping and table rendering.
- Decoupled graph animation and measurement updates.
- Adjustable collection frequency.
- Lightweight desktop architecture using Tauri and the operating system's native WebView.

---

## Privacy

PulseLens operates entirely on your device.

- No telemetry.
- No analytics or tracking.
- No advertisements.
- No user accounts.
- No cloud-based processing.
- No external transmission of collected system metrics.
- No internet connection required for system monitoring.

System measurements, process information, and application preferences are handled locally.

---

## Development

PulseLens is built using a native Rust backend and a lightweight TypeScript frontend, connected through Tauri.

### Technologies

| Technology | Purpose |
|---|---|
| Rust | Native system monitoring and process management |
| Tauri | Desktop application framework and native integration |
| TypeScript | Frontend logic and application state |
| HTML | Interface structure |
| CSS | Styling, themes, and animations |
| Vite | Frontend development and production builds |
| GitHub Actions | Automated builds and release distribution |

### Project Structure

```text
PulseLens/
├── .github/
│   └── workflows/
├── scripts/
├── src/
│   ├── assets/
│   ├── app-groups.ts
│   ├── main.ts
│   ├── motion.ts
│   ├── ownership.ts
│   └── style.css
├── src-tauri/
│   ├── capabilities/
│   ├── icons/
│   ├── src/
│   ├── Cargo.toml
│   └── tauri.conf.json
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Prerequisites

- Node.js and npm
- Rust and Cargo
- Git
- Platform-specific Tauri build dependencies

**Windows:** Microsoft C++ Build Tools and Microsoft Edge WebView2.

**macOS:** Xcode Command Line Tools.

For additional platform-specific setup instructions, refer to the [Tauri prerequisites documentation](https://v2.tauri.app/start/prerequisites/).

### Running Locally

Clone the repository:

```bash
git clone https://github.com/calebketterer/PulseLens.git
cd PulseLens
```

Install dependencies:

```bash
npm install
```

Launch PulseLens in development mode:

```bash
npm run app
```

### Development Commands

| Command | Description |
|---|---|
| `npm run app` | Launch PulseLens in development mode |
| `npm run restore` | Restore project dependencies |
| `npm run build` | Build the production frontend |
| `npm run test` | Run automated regression tests |
| `npm run package` | Build native application installers |
| `npm run version:check` | Validate version consistency |
| `npm run version:sync -- <version>` | Synchronize project version metadata |
| `npm run release:check` | Perform release validation |
| `npm run deploy` | Create and push a release tag |

### Building Installers

To build a native installer for your current platform:

```bash
npm run package
```

Generated application bundles and installers can be found in:

```text
src-tauri/target/release/bundle/
```

### Version Management

PulseLens maintains synchronized version metadata across its frontend, native backend, and application configuration.

To update the project version:

```bash
npm run version:sync -- 0.1.11
```

To verify version consistency:

```bash
npm run version:check
```

### Automated Releases

PulseLens uses GitHub Actions to automate cross-platform installer builds and release preparation.

After committing changes and synchronizing version metadata, run:

```bash
npm run deploy
```

The deployment workflow validates the project, creates a version tag, and triggers automated builds for supported platforms.

Generated installers are attached to a draft GitHub release for review before publication.

---

## Current Limitations

PulseLens is under active development. Certain features and hardware measurements remain dependent on platform-specific interfaces and permissions.

- GPU monitoring capabilities vary across hardware and operating systems.
- Per-process GPU utilization may be unavailable on certain systems.
- Hardware temperature and thread count availability varies by platform.
- Protected system processes may expose limited information.
- Some processes may not provide accessible application icons.
- Terminating protected processes may require elevated permissions.
- Application installers are currently unsigned.
- Linux distribution is not yet available.

---

## Planned Improvements

- [ ] Linux support and distribution.
- [ ] Expanded GPU monitoring capabilities.
- [ ] Improved hardware sensor coverage.
- [ ] More comprehensive application icon retrieval.
- [ ] Further improvements to background collection efficiency.
- [ ] Expanded process inspection capabilities.
- [ ] Additional hardware and platform compatibility testing.
- [ ] Continued performance and memory usage optimization.
- [ ] Code signing and macOS notarization.

---

## Related Projects

### SpaceLens

[SpaceLens](https://github.com/calebketterer/SpaceLens) is a lightweight, cross-platform disk space analysis utility featuring interactive storage visualizations, storage history, and file management.

Together, SpaceLens and PulseLens provide complementary tools for understanding storage consumption and system performance through a consistent desktop experience.

---

## Feedback and Contributions

Bug reports, feature requests, and contributions are welcome.

If you encounter an issue, please include your operating system, PulseLens version, relevant hardware information, and steps to reproduce the problem.

- [Report an issue](https://github.com/calebketterer/PulseLens/issues)
- [View releases](https://github.com/calebketterer/PulseLens/releases)
- [Developer website](https://calebketterer.github.io/)
- [GitHub profile](https://github.com/calebketterer)

---

<p align="center">
  <img src="src-tauri/icons/icon.png" alt="PulseLens" width="48" height="48">
</p>

<p align="center">
  <b>PulseLens</b><br>
  A clearer view of your system.
</p>

<p align="center">
  Designed and developed by <a href="https://github.com/calebketterer">Caleb Ketterer</a>.
</p>
