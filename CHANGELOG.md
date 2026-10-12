# Changelog

## 0.5.0 — Liquid Glass & Quality Controls

- Added a native folder picker and searchable list of common download locations.
- Added maximum video-resolution choices: Best available, 2160p, 1440p, 1080p, 720p, 480p, and 360p. Resolution selection is allow-listed in Rust and passed to yt-dlp as a maximum height.
- Added a liquid-glass-inspired material style with translucent panels, softly blurred surfaces, subtle reflections, ambient color light, and smoother control transitions.
- Added reduced-transparency and reduced-motion accommodations.
- Added the Tauri dialog plugin and permissions for folder selection.
- Updated the cloud build to produce a standard installer even before the updater signing secret is configured; signed in-app updates still require the one-time key setup.
