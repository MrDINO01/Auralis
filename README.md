# Auralis — Media Studio v0.5.0

A polished Windows-first desktop app for a local media workflow. The UI is React + TypeScript + Motion, with Archivo and Instrument Serif fonts bundled locally; the desktop shell is Tauri 2; the download engine calls `yt-dlp` as a child process and listens to its real progress output. FFmpeg is used by `yt-dlp` for audio conversion and for merging separate video/audio streams.

> **Use responsibly:** only save media you own, are licensed to download, or that the source explicitly makes available for download. This project does not implement DRM removal, private-content scraping, paywall bypass, or other access-control circumvention. No application can promise support for every website: extractor support changes over time and depends on the source.

## Features in this starter

- ArtCraft-inspired warm-light / charcoal-dark visual direction, with an original Auralis identity and Ocean, Lavender, Forest, and Sunset accent palettes.
- Animated page transitions, hover/tap motion, progress bars, toasts, a compact scroll-jump control, and expandable format controls.
- Separate music and video workflows.
- Source inspection (title, creator, thumbnail, duration) before download.
- Playlist recognition with a scrollable item preview, select-all / clear-selection controls, and whole-playlist or selected-item batch downloads.
- Playlist files organized into a playlist-named folder with ordered filenames; metadata and per-item cover thumbnails are requested for each saved item where supported.
- MP3 workflow using best available audio, MP3 VBR quality 0 by default, optional 320K/192K CBR, and requests to embed thumbnail and available metadata.
- Video workflow with selectable maximum resolution (best available, 4K, 1440p, 1080p, 720p, 480p, or 360p) and MKV/MP4/WebM containers.
- Searchable common download locations, a native folder picker, editable destination paths, queue state, real progress/speed/ETA events, cancel control, local preferences, and completed-library view.
- A translucent liquid-glass-inspired surface system with soft reflections, blurred material layers, and fluid control transitions.
- Shell-safe subprocess invocation: URLs and paths are supplied as individual arguments rather than interpolated into a shell command. Windows subprocesses are launched without opening separate console windows.

This is a **source starter**, not a signed installer. Native compilation is not run in this environment, and the external media executables are intentionally not shipped in this archive.

## Build the Windows installer in the cloud (no local C++ Build Tools)

This repository includes `.github/workflows/build-windows.yml`. It builds the NSIS setup `.exe` on a Windows GitHub Actions runner and downloads `yt-dlp`, Deno, and FFmpeg into the package. That means you do not need to compile the app on your own PC. The generated installer has not been built or verified in this environment; the cloud workflow must complete successfully first.

1. Create a repository on GitHub (a private repository is fine).
2. Upload/push the **contents** of this project into the repository's `main` branch. Keep the `.github/workflows/build-windows.yml` file.
3. Open the repository's **Actions** tab. The workflow starts after a push to `main`; you can also select **Build Auralis for Windows** and choose **Run workflow**.
4. Open the completed run and download the `Auralis-Windows-Installer` artifact near the bottom of the run summary. GitHub downloads the artifact as a ZIP; extract it to find the setup `.exe`.

GitHub-hosted runners provide the Windows build environment, so this route avoids installing the local Visual Studio C++ Build Tools. A GitHub account and internet access are still required. The artifact expires after 14 days, so download it once it is ready. See the [official Tauri Windows installer guide](https://v2.tauri.app/distribute/windows-installer/) for the build process.


## In-app updates (0.5.0+)

Auralis 0.5.0 includes a Settings → Software updates panel using Tauri's signed updater. Key setup, public release hosting requirements, and release-by-tag steps are documented in [UPDATER-SETUP.md](UPDATER-SETUP.md). Do not share or commit the updater private signing key. Installations older than 0.5.0 must first install the 0.5.0 installer manually; later signed releases can install from inside the app.

## 1. Install prerequisites on Windows

1. Install Node.js 20 or newer.
2. Install the current stable Rust toolchain (Rust 1.90 or newer) using the official Rust installer.
3. Install Microsoft C++ Build Tools and ensure the WebView2 Runtime is present. These are required by Tauri on Windows.
4. Install `yt-dlp` and FFmpeg, or place the binaries in the project resource folder as described below.

## 2. Add the media executables

For the easiest local development setup, make sure `yt-dlp.exe` and `ffmpeg.exe`/`ffprobe.exe` are available on your Windows `PATH`.

For a self-contained packaged build, place these three files in:

```text
src-tauri/resources/yt-dlp.exe
src-tauri/resources/ffmpeg.exe
src-tauri/resources/ffprobe.exe
```

The Tauri configuration bundles files in `src-tauri/resources/` and the backend checks that location before falling back to `PATH`. Download binaries only from their official project release pages and review their own notices/licensing before redistributing them. The binaries are not included here.

## 3. Run the desktop app

Open a terminal in this folder:

```powershell
npm install
npm run tauri dev
```

The first run compiles the Rust desktop shell, so it can take a bit. Once it opens, choose Music or Video, paste a URL for content you are allowed to save, inspect it, review a playlist or select items if one is detected, then start the download. The destination defaults to a folder named `Auralis` inside your Downloads folder. Use Settings → Storage to search common folders, or use Browse to open the native folder picker. Video quality is adjustable under Quality & output options.

## 4. Build a Windows installer

```powershell
npm run tauri build
```

Tauri will create build output beneath `src-tauri/target/release/bundle/`. The exact installer type depends on the configured target and installed build prerequisites. For public distribution, add code signing, a privacy/usage page, update handling, and full third-party notices first.

## Development-only browser preview

```powershell
npm run dev
```

The interface can be previewed in the browser, but the downloader commands require the Tauri desktop host. In a browser, native download actions will report that the engine is unavailable rather than simulate a successful download.

## Notes about quality and metadata

- MP3 is lossy. `--audio-quality 0` requests FFmpeg's highest VBR quality for MP3 conversion; it does not create fidelity beyond the source stream. 320K CBR is also available in the UI.
- `yt-dlp --embed-metadata` can only embed fields exposed by a source/extractor. A YouTube upload may not expose a reliable album, track number, or canonical artist field. Auralis does not invent those fields.
- Playlist downloads use yt-dlp playlist positions for selection. Each successfully extracted item runs through the same metadata/artwork post-processing as a standalone item; entries unavailable to the current extractor may be skipped. Playlist support and exposed artwork/metadata depend on the source.
- `--embed-thumbnail` requests embedded cover art, and the thumbnail is converted to JPEG first for broader MP3-player compatibility.
- The queue is in-process. A finished download path is saved in local app history; unfinished jobs are marked interrupted if the app restarts. A future version should add a persistent Rust-backed job database and resume controls.
- The current destination is editable by path. A native folder picker, background tray downloads, concurrency controls, retry actions, extractor diagnostics, and a first-run dependency setup screen are sensible next upgrades.

## Stack and project structure

```text
src/                   React UI, state, styling, animations
src-tauri/src/lib.rs   Rust commands and yt-dlp process/event bridge
src-tauri/resources/   Optional local media executables for packaging
src-tauri/tauri.conf.json
```

The visual direction is inspired by contemporary desktop-launcher design: warm paper surfaces, muted blue accents, serif display headings, clear navigation, and restrained motion. Auralis is an independent starter project, not affiliated with ArtCraft or yt-dlp.
