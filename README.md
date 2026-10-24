<p align="center">
  <img src="assets/auralis-icon.png" width="126" alt="Auralis icon">
</p>

<h1 align="center">Auralis Media Studio</h1>

<p align="center"><strong>Your media. One place.</strong><br>A Windows desktop media hub for music, videos, photos, books and more.</p>

<p align="center">
  <a href="https://github.com/MrDINO01/Auralis/releases"><strong>Download for Windows</strong></a> ·
  <a href="FEATURES.md">Features</a> ·
  <a href="VERSIONS.md">Versions</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="https://github.com/MrDINO01/Auralis/issues">Report a bug</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-2F65AD?style=flat-square" alt="Windows 10 and 11">
  <img src="https://img.shields.io/badge/version-2.0.0--beta.11-7460D6?style=flat-square" alt="Beta 11">
  <img src="https://img.shields.io/badge/channel-Beta-D6A14D?style=flat-square" alt="Beta channel">
  <img src="https://img.shields.io/badge/Tauri-2-229AB6?style=flat-square" alt="Tauri 2">
  <img src="https://img.shields.io/badge/React-TypeScript-4D78C2?style=flat-square" alt="React and TypeScript">
</p>

---

## Meet Auralis 2.0 Beta 11

Auralis started as a better way to work with your media. I wanted one application for local files, music, movies, pictures, reading and everyday tasks, without the feeling of constantly switching between unrelated programs.

**Beta 11 is the next step in that direction.** It has a bigger local-media workspace, more library controls, a redesigned interface, built-in players and a collection of practical tools. There's still work to do—and the repository's feature tracker makes that visible.

> [!IMPORTANT]
> **This is a beta, not the finished 285-feature release.** Automated source and logic tests pass, but not every feature has been checked in the Windows installer. The release is only downloadable when the GitHub Actions installer build finishes successfully. See [release notes](RELEASE_NOTES.md).

## The main features

| Section | What you can explore |
| --- | --- |
| **Music** | Local audio, playlists, player controls, lyrics timing and LRC/M3U import/export. |
| **Video** | Built-in video playback workspace with a queue and practical player controls. |
| **Photos** | Local image browsing and photo tools, including a source-level RGB histogram preview. |
| **Books** | Book and PDF workspace with local reading and organization controls. |
| **Library** | Search, sorting, favorites, ratings, file information and duplicate-candidate analysis. |
| **Media Studio** | Utilities for local media operations and conversions, subject to format support. |
| **Downloads** | Source inspection, playlist selection, queue progress and quality controls for authorized media. |
| **Interface** | Glass-inspired surfaces, coordinated themes, animated interactions and performance adjustments. |

Specific formats and actions vary. Some features are partial or experimental; see [FEATURES.md](FEATURES.md).

## Download for Windows

**[Download Auralis 2.0 Beta 11 from GitHub Releases →](https://github.com/MrDINO01/Auralis/releases/tag/v2.0.0-beta.11)**

When the Beta 11 Windows build succeeds, its release is configured to include `Auralis_2.0.0-beta.11_x64-setup.exe`. Run it on Windows 10/11 (64-bit).

If the release does not exist yet, or if the build fails, check the [Windows build workflow](https://github.com/MrDINO01/Auralis/actions/workflows/build-windows.yml). **Don't use an older v0.5.0 installer and assume it contains the Beta 11 features.**

This is preview software. Save your important local libraries and settings before upgrading. An unsigned installer may trigger Windows SmartScreen; only run a file you've obtained from a source you trust.

## What this beta can—and can't—claim

The source archive includes a **285-item development tracker**: 29 marked source-supported, 65 partial and 191 planned. Those numbers describe tracked code status; they are not a substitute for hands-on Windows testing.

The built-in music module does **not** execute arbitrary third-party Android extensions. Embedded video and other media features likewise need real-device testing. For details, see [VERSIONS.md](VERSIONS.md) and [V2-FEATURE-TRACKER.md](V2-FEATURE-TRACKER.md).

## Build from source

Requires Node.js 22, Rust, Windows build prerequisites for [Tauri 2](https://v2.tauri.app/start/prerequisites/), and the downloadable media tools used by the build workflow.

```powershell
npm ci
npm run verify:source
npm run verify:logic
npm run verify:ui
npm run verify:screenbox
npm run verify:download
npm run build
npx tauri build --bundles nsis
```

On Windows, run `npm run setup:media-tools` before building the installer if the media tools aren't already staged under `src-tauri/resources`.

## Versions and backups

| Version | Status |
| --- | --- |
| **2.0.0 Beta 11** | Current `main` development source; Windows installer CI is the release gate. |
| **0.5.0** | Previously verified installer build, preserved on [`backup/windows-v0.5.0-working`](https://github.com/MrDINO01/Auralis/tree/backup/windows-v0.5.0-working). |

More historical source archives are covered in [VERSIONS.md](VERSIONS.md).

## Creator and licensing

**Auralis Media Studio — Shevon Charles.**

Auralis uses open-source dependencies with separate copyright and license requirements. Their notices must remain intact; source distributions include third-party notices for embedded media components. This desktop repository does not currently have a general reuse license.

Please report reproducible bugs in [Issues](https://github.com/MrDINO01/Auralis/issues), with the version, Windows release, relevant logs and steps to reproduce. Don't post passwords, private links, tokens or personal files.

Use Auralis for media you're permitted to download or modify. Respect copyright, source service terms and access restrictions.

---

<p align="center"><strong>AURALIS MEDIA STUDIO</strong><br><sub>One place for the media that matters.</sub></p>
