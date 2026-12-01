<div align="center">

<img src="assets/icon/icon.png" width="120" alt="Auralis icon" />

# Auralis

**A fast, native YouTube Music desktop app — rebuilt in Rust.**

No Electron. No embedded browser player. Just your music, drawn natively with egui and played through rodio.

<p>
  <a href="https://github.com/MrDINO01/Auralis/releases/latest"><img src="https://img.shields.io/github/v/release/MrDINO01/Auralis?style=flat-square&color=a855f7&labelColor=0d1117" alt="Latest release"></a>
  <a href="https://github.com/MrDINO01/Auralis/releases"><img src="https://img.shields.io/github/downloads/MrDINO01/Auralis/total?style=flat-square&color=a855f7&labelColor=0d1117" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-333?style=flat-square&labelColor=0d1117" alt="Platforms">
  <img src="https://img.shields.io/badge/Rust-2024%20edition-a855f7?style=flat-square&labelColor=0d1117" alt="Rust 2024 edition">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/MrDINO01/Auralis?style=flat-square&color=333&labelColor=0d1117" alt="License: GPL-3.0"></a>
</p>

<p>
  <a href="https://github.com/MrDINO01/Auralis/releases/latest"><b>Download</b></a> ·
  <a href="#features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#building-from-source">Build from source</a> ·
  <a href="#whats-new">What's new</a>
</p>

</div>

---

<img src="docs/readme/hero.jpg" alt="Auralis now playing with synced lyrics" width="100%" />

---

> Auralis is an independent, unofficial client. It is not affiliated with, endorsed by, or connected to YouTube, Google, Apple, or BitChord.

> **Auralis is a rebrand of [BitChord Desktop Revived](https://github.com/LoserDenji/Bitchord-Desktop-Revived)**, which is itself a fork of [ytm-rs](https://github.com/grapedjuice/ytm-rs) by [grapedjuice](https://github.com/grapedjuice). Most of the code it runs, from the playback engine and UI to the jam sync and installers, comes from ytm-rs, and the desktop fork line continues [BitChord-PC-Continued](https://github.com/jackychan4891/BitChord-PC-Continued) by [jackychan4891](https://github.com/jackychan4891), in the style of the [BitChord Android app](https://github.com/kushagrasinghx/BitChord) by kushagrasinghx. See [Acknowledgements](#acknowledgements) for the full credits.

## What's new

**1.0.1 — the startup and presence update**

- **Instant native startup splash** — on Windows, a true Win32 splash now appears the moment the app launches, *before* the main window exists: the Auralis icon springs in on pure black while "AURALIS" reveals letter by letter, then hands off seamlessly to the app. No white flash, no blank window.
- **Deferred backend startup** — the music backend now comes up on a worker while the window is already drawing, so a slow disk or a cold network never shows an empty frame.
- **Discord Rich Presence with your own Application ID** — enter an Application ID in *Settings › Discord* and the card works through the Discord desktop app, no Auralis credentials required. The on/off switch stays exactly where you left it.

## Features

<table>
<tr>
<td width="50%" valign="top">

**Playback**

- **YouTube Music, natively** — search, browse, albums, playlists, artist pages, radio, mixes, charts and your library.
- **Lossless / Hi-Res Lossless / Dolby Atmos** — play higher-quality copies from configured hi-res addon sources when a matching copy exists, with YouTube audio as the fallback.
- **Quality controls in the player** — see the active audio quality, prefer Dolby Atmos, and revert or upgrade quality from the player menu.
- **Automix and crossfade** — DJ-style transitions with a mixing state shown while they run.
- **Playback speed** — 0.5× to 2× from the player bar. Pitch moves with the speed, like a record, and lyrics stay in time.
- **Queue and controls** — shuffle, repeat, autoplay, song radio, next-track prefetch, volume normalization and output-device selection.
- **Downloads** — save songs for offline playback.

</td>
<td width="50%" valign="top">

**Lyrics and interface**

- **Synced lyrics** — timed lyrics with provider fallbacks, timing controls, romanization and translation.
- **Native Rust UI** — a fast egui/rodio interface with system media controls, tray integration, background song notifications and keyboard-friendly navigation.
- **Instant native startup splash** — the icon pop and letter reveal on Windows, before the main window.
- **Themes** — 26 presets, from minimal to animated, plus a theme editor.
- **Command palette** — jump to any page, song or action from the keyboard.

**Accounts and library**

- **Google sign-in** — unlock your feed, likes, playlists, history and recommendations.
- **Library and uploads** — saved music and uploaded tracks where available.
- **Listen Together / jams** — start or join a shared listening session through the relay.
- **Spotify transfer** — bring playlists and liked music over from Spotify.

</td>
</tr>
</table>

**Off until Auralis has its own release feed:** automatic updates. **Off until Auralis has its own application credentials:** Last.fm scrobbling and Discord account linking. Discord Rich Presence itself works with your own Application ID in *Settings › Discord*, through the Discord desktop app. Nothing here uses BitChord's Discord application or API keys. The settings pages say so rather than showing a failed check.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/readme/home.jpg" alt="Auralis home with shelves"></td>
    <td width="50%"><img src="docs/readme/listen-together.jpg" alt="Listen Together in Auralis"></td>
  </tr>
  <tr>
    <td align="center"><b>Home</b> — your music, shelves and navigation</td>
    <td align="center"><b>Listen Together</b> — a shared listening session</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/settings-themes.jpg" alt="Auralis theme presets"></td>
    <td width="50%"><img src="docs/readme/spotify-transfer.jpg" alt="Spotify playlist transfer"></td>
  </tr>
  <tr>
    <td align="center"><b>Themes</b> — 26 presets and an editor</td>
    <td align="center"><b>Spotify transfer</b> — bring your playlists over</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/readme/screenshot-1.png" alt="Auralis player with artwork, lyrics and controls" width="100%"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Now playing</b> — artwork, synced lyrics and controls in one view</td>
  </tr>
</table>

## Installation

**[Download the latest release →](https://github.com/MrDINO01/Auralis/releases/latest)**

| Platform | Download | Notes |
| :-- | :-- | :-- |
| **Windows** | `auralis-setup-<version>.exe` · `auralis-portable-<version>.zip` | x64 and ARM64. SmartScreen may warn on unsigned builds: **More info → Run anyway**. |
| **macOS** | `auralis-<version>-macos-aarch64.dmg` · `-macos-x86_64.dmg` | macOS 11+. Not notarized yet: right-click → **Open** the first time. |
| **Linux** | one-line installer · `.deb` · `.tar.gz` | x86_64. The installer needs no root and adds an app-menu entry. |

### Windows

Download `auralis-setup-<version>.exe` (or `-arm64` on ARM, or `auralis-portable-<version>.zip`), install or extract it, and run **`auralis.exe`**.

If Windows SmartScreen appears for an unsigned build, choose **More info → Run anyway**.

### macOS

Download `auralis-setup-<version>-macos-aarch64.dmg` (Apple silicon) or `-macos-x86_64.dmg` (Intel), open it, and drag **Auralis** to Applications. Requires macOS 11 or later.

The app isn't notarized, so the first time, right-click it and pick **Open**, or run:

```sh
xattr -dr com.apple.quarantine /Applications/auralis.app
```

Sign-ins are kept in your login Keychain. Jam links don't open the app on macOS yet; type the code on the **Listen Together** page instead.

### Linux

```sh
curl -fsSL https://raw.githubusercontent.com/MrDINO01/Auralis/main/linux/install.sh | sh
```

This installs Auralis for your user (no root) in `~/.local/lib/auralis`, with an `auralis` command and an app-menu entry. If WebKitGTK, other required libraries or desktop-file-utils (which lets the browser open party links in the app) are missing, it installs them too (that step asks for your password). You can also download `auralis-<version>-linux-x86_64.tar.gz`, extract it and run `./install.sh`.

On Debian, Ubuntu and their derivatives you can instead download `auralis_<version>_amd64.deb` and open it, or run `sudo apt install ./auralis_<version>_amd64.deb`. To uninstall it, run `sudo apt remove auralis`.

Sign-ins are kept in your keyring (GNOME Keyring or KWallet). To uninstall the one-line install, run `~/.local/lib/auralis/install.sh --uninstall`.

> **Auralis installs side by side with BitChord.** It uses `%APPDATA%\auralis` (or `~/.local/share/auralis`, or `~/Library/Application Support/auralis`) and never reads, moves, overwrites or deletes BitChord's data, install, uninstaller, credentials or `bitchord://` / `ytm-rs://` registrations.

## Building from source

You need the [Rust toolchain](https://rustup.rs/).

```sh
git clone https://github.com/MrDINO01/Auralis.git
cd Auralis
cargo build --release
```

The built app will be in `target/release/auralis` (`auralis.exe` on Windows).

Platform builds may require native dependencies (audio/system libraries and toolchain components used by sign-in or platform integrations). Check the repository's platform docs and release workflow for the exact prerequisites.

## Logs

The app writes `auralis.log` beside its settings, keeping the previous run as `auralis.prev.log` — attach both (secrets removed) to a bug report. Panics, warnings and errors are captured in it on Windows, macOS and Linux. Find it at:

- **Windows** — `%APPDATA%\auralis\data\auralis.log` (portable builds: a `data` folder next to the exe)
- **macOS** — `~/Library/Application Support/auralis/data/auralis.log`
- **Linux** — `~/.local/share/auralis/data/auralis.log`

The sign-in windows are separate processes and log to `auralis-login.log`, `auralis-spotify.log` and `auralis-turnstile.log` in the same folder.

Two launch flags help when the tray icon misbehaves (taskbar replacements can keep it from ever showing):

- `auralis --show` — bring a running copy's window back up (a plain launch does this too).
- `auralis --no-tray` — start a session where × quits for real instead of hiding to the tray.

## Notes

- Audio and the main interface are native (Rust + egui + rodio). Sign-in and some web flows may open a system webview window.
- Hi-res/Lossless/Atmos playback depends on configured addon sources and whether a matching, playable copy exists for the selected track.
- Auralis does not bypass subscriptions, DRM, or regional restrictions. Availability depends on the services and sources you use.
- Third-party services (YouTube Music, lyrics providers, Discord, Last.fm, Spotify, addon sources) can change behavior over time.

## Contributing

Bug reports and pull requests are welcome. Please open an issue with clear reproduction steps, platform details, and relevant logs (with secrets/tokens removed).

## License

Auralis is licensed under [GPL-3.0](LICENSE), like the projects it is built on.

## Acknowledgements

Auralis stands on the work of others:

- **[BitChord Desktop Revived](https://github.com/LoserDenji/Bitchord-Desktop-Revived)** — the fork this project is rebranded from; its features and compatibility work are the foundation of 1.0.x.
- **[ytm-rs](https://github.com/grapedjuice/ytm-rs) by [grapedjuice](https://github.com/grapedjuice)** — the app most of this code comes from (playback, UI, jam sync, installers, updater), ported forward and built upon here. The jam relay in `server/` is built on ytm-rs's jam server design.
- **[BitChord-PC-Continued](https://github.com/jackychan4891/BitChord-PC-Continued) by [jackychan4891](https://github.com/jackychan4891)** — the desktop fork line this project continues, which brought the ytm-rs app to BitChord's feature set.
- **[BitChord for Android](https://github.com/kushagrasinghx/BitChord) by kushagrasinghx** — the Listen Together relay that parties run on (`api.bitchord.kushagrasingh.in`), the wire protocol its backend speaks, and the addon format Auralis stays compatible with.
- **[nxfu](https://github.com/nxfu)** — the customizable Discord Rich Presence card ([PR #6](https://github.com/LoserDenji/Bitchord-Desktop-Revived/pull/6)).
- **[unwrten](https://github.com/unwrten)** — the screenshots in `docs/readme`.
- **ForkChord** — the extra lyrics sources, the tray and the artist-page hero follow its providers and layout.
- **[Sonora](https://github.com/sonorahq/sonora)** and **[Mochy-Music](https://github.com/realidkroo/Mochy-Music)** — optimization and feature inspirations, and the recommendation and gacha systems.
- **[egui](https://github.com/emilk/egui)** for the interface, **[rodio](https://github.com/RustAudio/rodio)** and Symphonia for audio playback and decoding, and the maintainers of every crate in `Cargo.toml`.
- A Linux CI fix came from GitHub Copilot ([PR #3](https://github.com/LoserDenji/Bitchord-Desktop-Revived/pull/3)); CodeRabbit reviewed pull requests.

Lyrics, metadata, playback, and integrations depend on the upstream libraries and third-party services used by this project.
