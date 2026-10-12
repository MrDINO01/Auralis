<div align="center">
  <img src="assets/auralis-icon.png" width="112" alt="Auralis app icon" />
  <h1>Auralis</h1>
  <p><strong>Your media workflow, beautifully organized.</strong></p>
  <p>A Windows-first desktop workspace for organizing authorized media downloads, playlists, metadata, and artwork — wrapped in a fluid, liquid-glass-inspired interface.</p>
  <p>
    <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-4C78C2?style=flat-square&logo=windows&logoColor=white" />
    <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" />
    <img alt="Version 0.5.0" src="https://img.shields.io/badge/version-0.5.0-7C75D8?style=flat-square" />
    <img alt="Status: Preview" src="https://img.shields.io/badge/status-early%20preview-D49A38?style=flat-square" />
  </p>
  <p>
    <a href="https://github.com/MrDINO01/Auralis/actions">Builds</a> ·
    <a href="https://github.com/MrDINO01/Auralis/issues">Report an issue</a> ·
    <a href="https://github.com/MrDINO01/Auralis/blob/main/CHANGELOG.md">Changelog</a>
  </p>
</div>

---

## ✦ What is Auralis?

Auralis is an experimental Windows desktop app built around a simple idea: media tasks should feel organized, clear, and pleasant to use. It combines a carefully animated interface with a local downloader workflow powered by **yt-dlp** and **FFmpeg**.

> **Project status:** Early preview. Features and workflows are still being tested. A successful build does not guarantee that every site, playlist, codec, or updater configuration will work.

## Features

| Area | What it does |
| --- | --- |
| **Music** | Requests MP3 conversion, available metadata, and embedded thumbnail artwork. |
| **Video** | Offers a maximum-resolution preference, including Best Available, 4K, 1440p, 1080p, 720p, 480p, and 360p. |
| **Playlists** | Inspects supported playlists and lets you select the whole list or individual entries. |
| **Metadata & artwork** | Asks the extractor and FFmpeg to preserve the fields and thumbnail artwork exposed by the source. |
| **Download locations** | Search common Windows locations or use the native folder picker to choose a destination. |
| **Queue** | Displays progress, speed, ETA, and cancellation where supported. |
| **Appearance** | Liquid-glass-inspired surfaces, fluid transitions, and selectable accent palettes. |
| **Desktop integration** | Tauri 2 shell with a Rust backend; Windows downloader processes are configured not to open separate console windows. |

Feature availability depends on the source, the installed/bundled media tools, and the current extractor version.

## Download Auralis

The project currently uses the **GitHub Actions artifact** for Windows builds:

1. Open [Actions](https://github.com/MrDINO01/Auralis/actions).
2. Select the latest successful **Build Auralis for Windows** run.
3. Under **Artifacts**, download `Auralis-Windows-Installer`.
4. Extract the artifact ZIP and run the installer inside it.

Artifacts are temporary and may expire. A public, versioned Release is a better distribution option once release and updater signing are fully configured.

## How it works

```text
React + TypeScript + Motion
            │
            ▼
        Tauri 2 shell
            │
            ▼
       Rust command bridge
            │
            ├── yt-dlp  → source inspection and media download
            └── FFmpeg  → audio conversion, stream merging, metadata/artwork processing
```

### Main folders

```text
src/                         UI, state, and interactions
src-tauri/src/               Rust commands and downloader bridge
src-tauri/tauri.conf.json    Window, bundle, and updater configuration
.github/workflows/           Windows build and release automation
CHANGELOG.md                 Version notes
UPDATER-SETUP.md              Updater signing and release setup
```

## Development

A full local build requires Node.js, Rust, and the Windows prerequisites documented by Tauri. If you prefer not to install a local build toolchain, use the repository's GitHub Actions workflow.

```powershell
npm install
npm run tauri dev
```

To make a Windows installer locally after installing the prerequisites:

```powershell
npm run tauri build
```

See the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/) and the repository's [build workflow](.github/workflows/build-windows.yml).

## Updates

The project contains an updater integration, but automatic updates are **not ready until the signing key, public key, and release endpoint are correctly configured and tested**. Read [UPDATER-SETUP.md](UPDATER-SETUP.md) before publishing an update. Never commit or share the private signing key.

## Responsible use

Use Auralis only for media you own, have permission to download, are licensed to save, or that the source explicitly makes available. Respect the source site's terms, creator rights, and local law. Auralis does not promise support for every website and is not intended to bypass DRM, paywalls, private-content controls, or other access restrictions.

## Roadmap

- [ ] Validate clean installation and upgrade behavior on Windows 10/11.
- [ ] Add real screenshots and a short demo GIF after UI behavior is verified.
- [ ] Test playlists with missing or unavailable entries.
- [ ] Complete and test signed updater releases.
- [ ] Improve error messages, retry handling, and persistent queue history.
- [ ] Choose and document a project license before inviting broad reuse or redistribution.

## Credits

**Created by Shevon Charles.**

Auralis uses open-source projects including Tauri, React, Motion, yt-dlp, and FFmpeg. See their respective repositories and license notices for details. Auralis is independent and is not affiliated with those projects or with Apple/ArtCraft.

## License

No license has been selected for this repository yet. Until a license is added, please don't assume that the source code may be redistributed or reused. The maintainer should select a license before inviting external contributions or broader redistribution.
