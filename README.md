<p align="center">
  <img src="assets/auralis-icon.png" alt="Auralis icon" width="138" />
</p>

<h1 align="center">Auralis Media Studio</h1>

<p align="center">
  <strong>Your media. One beautifully organized space.</strong><br />
  A Windows-first media workspace with a refined, liquid-glass-inspired interface.
</p>

<p align="center">
  <a href="https://github.com/MrDINO01/Auralis/actions/workflows/build-windows.yml"><img src="https://img.shields.io/badge/Get%20Windows%20build-GitHub%20Actions-745DE1?style=for-the-badge&logo=github&logoColor=white" alt="Windows build" /></a>
  <a href="https://github.com/MrDINO01/Auralis/issues"><img src="https://img.shields.io/badge/Report%20an%20issue-232840?style=for-the-badge&logo=github" alt="Issues" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-2C65AA?style=flat-square" alt="Windows 10 and 11" />
  <img src="https://img.shields.io/badge/Repo%20version-0.5.0-8D62D7?style=flat-square" alt="Repository version 0.5.0" />
  <img src="https://img.shields.io/badge/Tauri-2-32ACAC?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-19-348DD8?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/Stage-Early%20preview-C18A3D?style=flat-square" alt="Early preview" />
</p>

<p align="center">
  <a href="#download--install">Download</a> ·
  <a href="#the-experience">Features</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/MrDINO01/Auralis-Android">Android project</a>
</p>

---

## ✦ Made for your media

**Auralis** makes supported, authorized media-saving workflows easier to manage. It brings source inspection, playlist selection, download preferences, and queue monitoring into one deliberately styled desktop interface.

The focus is simple: a calm workspace, useful controls, and responsive interactions—without unnecessary clutter.

> [!IMPORTANT]
> **Version available in this repository: v0.5.0 (early preview).** This README describes the checked-in code, not unreleased development builds. Auralis is under active development; successful compilation does not guarantee compatibility with every media site or source.

## The experience

<table>
<tr>
<td width="50%" valign="top">

### 🎵 Music
- Convert supported sources to MP3
- Request available metadata and thumbnail artwork
- Select a destination folder

</td>
<td width="50%" valign="top">

### 🎬 Video
- Choose maximum resolution, up to 4K when available
- Use Best Available, 1440p, 1080p and other presets
- Let FFmpeg handle compatible stream merging

</td>
</tr>
<tr>
<td valign="top">

### 📚 Playlists & library workflow
- Inspect supported playlists
- Choose individual entries or entire lists
- Organize output using a native folder picker

</td>
<td valign="top">

### ✨ Interface & controls
- Translucent, liquid-glass-inspired surfaces
- Selectable accent palettes
- Download progress, speed, ETA and cancellation when available
- Reduced-motion and reduced-transparency accommodations

</td>
</tr>
</table>

*Availability depends on the source, supported extractors, and bundled media tools.*

## Download & install

**[Open Auralis Windows builds →](https://github.com/MrDINO01/Auralis/actions/workflows/build-windows.yml)**

1. Sign in to GitHub if asked, then open a successful **Build Auralis for Windows** run.
2. Find **Artifacts** and download **`Auralis-Windows-Installer`**.
3. Extract the artifact ZIP and run the Windows installer inside.

These are automated build artifacts, not official signed releases. GitHub artifacts can expire. The in-app updater also needs a configured signing key and release endpoint before it can be relied upon.

**System:** Windows 10/11 (64-bit). Auralis uses Tauri 2, React, TypeScript, Rust, yt-dlp, and FFmpeg.

## How Auralis works

```text
Auralis interface
React 19 · TypeScript · Motion
          │
          ▼
       Tauri 2
          │
          ▼
     Rust commands
       ├── yt-dlp  · inspect and download authorized media
       └── FFmpeg  · convert, merge, and process metadata
```

The installer workflow also downloads Deno and the supported media tools during its build.

## Build from source

Install **Node.js**, **Rust**, and the [Tauri 2 Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm install
npm run tauri dev
```

For a packaged Windows installer:

```powershell
npm run tauri build
```

The repo also has [GitHub Actions build automation](.github/workflows/build-windows.yml) if you'd rather build remotely.

<details>
<summary><strong>Project structure</strong></summary>

```text
src/                    React UI, view state and interactions
src-tauri/src/          Rust backend and media-tool integration
src-tauri/tauri.conf.json
                        Window, bundle and updater configuration
assets/                 Auralis branding assets
.github/workflows/      Windows installer build
CHANGELOG.md            Confirmed changes in the repo version
UPDATER-SETUP.md         Release signing and updater requirements
```

</details>

## What's next

The broader Auralis vision includes a unified experience for **music, video, photos, books, and library management**. Those modules are **not claimed as finished in v0.5.0**.

See the [development roadmap](ROADMAP.md) for the distinction between what is checked in and what is planned.

## Contributing & support

Suggestions, bug reports, and focused improvements are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). When reporting an issue, include the app version, Windows version, reproduction steps, and error text. Don't upload login credentials or private download links.

Auralis is for media you own or are authorized to download. Respect creators' rights and source-site terms; the project is not intended to bypass DRM or access restrictions.

## Creator & licensing

**Auralis Media Studio — created by Shevon Charles.**

Auralis uses independent open-source components, including Tauri, React, Motion, yt-dlp, and FFmpeg. Their respective licenses and copyrights remain with their authors.

**Repository license:** Not selected yet. Unless a license is added, do not assume the source can be redistributed or reused beyond applicable law.

---

<p align="center">
  <strong>AURALIS</strong><br />
  <sub>Designed for a smoother media workflow.</sub>
</p>
