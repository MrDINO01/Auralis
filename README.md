<div align="center">

# Auralis

### Music for Windows, beautifully simple.

**Auralis Windows Music Edition** — standalone Windows music player preview.

[Windows build workflow](https://github.com/MrDINO01/Auralis/actions/workflows/auralis-windows-music.yml) · [Build instructions](windows-music/README.md) · [Existing Auralis Media Studio](https://github.com/MrDINO01/Auralis/tree/main)

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-2866BA)
![Stage](https://img.shields.io/badge/status-early%20preview-BC8A43)
![License](https://img.shields.io/badge/license-GPLv3-6C56BA)

</div>

---

## Auralis for Windows — Music Edition

A separate, artwork-focused music player with a refined desktop experience, adapted from an open-source Kotlin Multiplatform desktop foundation. Our goal is consistent Auralis branding, smooth interactions, and preserving the working music experience.

### Preview scope

- Full-size player, home and search views, library, queues and playlists.
- Desktop audio playback, lyric presentation, music controls and themes inherited from the upstream desktop foundation.
- Windows window, tray, installer, menu and icons rebranded as **Auralis**.
- Auralis-specific contributor details and preserved original open-source credits.
- Dedicated build workflow, separate from the existing Auralis Media Studio.

**Current status:** the rebrand and automated installer build are under development. An installable release has **not** yet been verified. Feature compatibility must be tested on a completed Windows build.

## Build and downloads

See [the Windows Music build instructions](windows-music/README.md). Successful GitHub Actions runs, when available, expose preview installers as workflow artifacts, not public releases. The workflow builds from a pinned open-source revision with reproducible Auralis patches.

## Project credits and licensing

Auralis project direction and brand: **Shevon Charles**.

This edition modifies software from the [desktop music foundation](https://github.com/Inventor365/BitChord-PlusPC), incorporating original contributors' work and the [upstream music client](https://github.com/kushagrasinghx/BitChord). Modified source code and corresponding source archives are maintained under the applicable **GPL-3.0-or-later** license, with original copyright and attribution retained.

This branch focuses solely on the standalone music desktop edition. **The existing Auralis Media Studio remains on [main](https://github.com/MrDINO01/Auralis/tree/main).**
