# Auralis 2.0 Beta 11 — Features

The current `main` branch is the **2.0.0-beta.11 source**, not the old downloader-only v0.5.0 project.

## Available in the source

- **Music:** audio playback workflows, local playlists, LRC timed lyrics, M3U playlist exchange and music-library panels.
- **Video:** embedded audio/video player workspace, queue handling and playback controls. Actual codec support requires Windows testing.
- **Photos:** gallery and Photo Studio interfaces, a rendered-preview RGB histogram and local-media actions.
- **Books:** Books Hub and local reading interfaces. Some file-format support and reliability remain under review.
- **Library:** indexing and analysis, fast search, favorites, ratings, date/size sorting, duplicate-candidate checks, and CSV exports.
- **Downloads:** playlist inspection, progress events, speed/ETA, source selection, and authorized audio/video downloads.
- **Media Studio:** local-media operations and tool routing, subject to supported formats.
- **Design:** Auralis themes, materials and animation controls, plus reduced-motion accommodations.

## Incomplete and experimental

The repository includes [a 285-item tracker](V2-FEATURE-TRACKER.md) and [a generated readiness audit](RELEASE-READINESS.json).

| Audit class | Count |
| --- | ---: |
| Source-supported (not Windows-verified) | 29 |
| Partial | 65 |
| Planned | 191 |
| **Total** | **285** |

These numbers come from the codebase's checklist; they are not a guarantee that all 285 features work. The README highlights major implemented modules, not promises of a finished product.

## Priorities before a stable release

- Validate installed Windows builds on clean Windows 10/11 systems.
- Test media format support, local-library load times and renderer performance.
- Verify download cancellation and error handling with real permitted sources.
- Finish the updater signing/release process.
- Complete remaining media-player, gallery and reader work.
