# Auralis Beta 10 — Screenbox source-integrated media player

The earlier Beta 9 Windows app activation bridge has been removed. **No Screenbox installation is needed** to use the integrated player.

## What is integrated

- Screenbox's actual source files for controls and queue/player behavior are included in `third_party/Screenbox` with the upstream GPL-3.0 license and notices.
- `src/EmbeddedScreenboxPlayer.tsx`, `src/screenboxQueue.ts`, and `src/embeddedScreenbox.css` implement a cross-framework port of Screenbox's player control layout, playback queue/navigation, repeat/shuffle, compact timeline, keyboard handling, and auto-hiding overlays using Auralis's React/Tauri frontend.
- Local audio and video files clicked inside **Library → Media Player** play **inside the Auralis window**. There is no external Screenbox launcher or companion executable.
- The existing Auralis video/music players remain usable elsewhere in the app.

## Important compatibility boundary

This is a **source-derived port**, NOT the same upstream UWP executable or LibVLCSharp video decoder running inside Auralis. Directly copying a UWP XAML/C# user control into a WebView is not technically valid. Playback uses the Windows WebView2 media engine; unsupported codecs (some MKV/HEVC/AV1/FLAC variants) may require conversion. The actual Screenbox/LibVLC engine would require a separate native integration.

## Licensing

Screenbox is GPL-3.0. Its original source excerpts and license are preserved in `third_party/Screenbox`. Changes adapted from its player designs and behaviors are clearly marked in the new Auralis source. **Publishing a combined derivative build can trigger GPLv3 source distribution obligations for the complete corresponding work.** Review third-party dependency notices and satisfy the license before public redistribution. Auralis branding and original icon are retained.

## Test

Run `npm.cmd ci`, `npm.cmd run verify:screenbox`, `npm.cmd run build`, then `npm.cmd run build:windows`. The final Windows UI and actual codec playback have not been tested in this Linux environment.
