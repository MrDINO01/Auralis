# Auralis 1.5.4 — Release validation checklist

This archive is a source release. Package/TypeScript syntax/config static checks can be completed here; dependency installation and the full Windows build/runtime tests must still be done on the target PC.

## Static checks to confirm for 1.5.4

- TS/TSX syntax transpilation for `src/App.tsx`, `src/BooksHub.tsx`, `src/main.tsx`, and `vite.config.ts`.
- `package.json`, `tsconfig.json`, Tauri configuration, and default Tauri capabilities JSON parse successfully.
- `src-tauri/Cargo.toml` parses and matches version 1.5.4.
- CSS brace balance checks pass for `src/styles.css` and `src/books.css`.
- Build configuration still includes `src-tauri/resources/*` so the full build can package the media tools when those files are present.
- Confirm `package-lock.json` root dependency declarations and version match `package.json`.
- Confirm the brand artwork and four Tauri icon assets are byte-identical to the supplied 1.4.0 source.
- Dependency installation could not finish here: offline mode lacks cached package tarballs, and online npm registry requests failed with DNS `EAI_AGAIN`. A full TypeScript typecheck/Vite build is therefore not verified in this environment. The partial `node_modules` folder used for diagnosis is not included in the source ZIP. Rust/Cargo is unavailable here, so no Tauri/Windows installer build was run.

## Required Windows acceptance tests

### Downloader and conversion

- [ ] URL inspection, download queue, progress, cancellation and retries.
- [ ] Build with all four media tools staged: `yt-dlp.exe`, `deno.exe`, `ffmpeg.exe`, and `ffprobe.exe`.
- [ ] Convert one supported video to MP4 and extract audio to MP3.
- [ ] Confirm failed/unsupported formats show an error rather than a stuck spinner.

### Music

- [ ] Play/pause, seek, volume/mute, next/previous and queue ordering.
- [ ] Embedded cover art loads; missing art falls back to a theme-matched Auralis mark.
- [ ] Equalizer changes audible output; presets and custom settings persist.
- [ ] Queue/search/sort/favorites remain responsive with a large library.

### Videos

- [ ] Open videos from the library and file/folder scans.
- [ ] Check that volume and seek tracks follow the chosen palette, with live fill matching the current values.
- [ ] Confirm transport controls remain centered and music/video offer the same speed options.
- [ ] Fullscreen entry/exit, Esc, double-click and keyboard reveal/hide controls.
- [ ] Seeking, speed, volume, next/previous and saved playback progress.
- [ ] Verify representative H.264 MP4, WebM and MKV files; WebView2 codec support varies by installed codecs. Convert files that cannot be decoded natively.
- [ ] External subtitle handling and picture-in-picture on supported files/systems.

### Photos

- [ ] Scan a folder containing several thousand images; scroll quickly up and down.
- [ ] Verify virtualized items do not trigger full-resolution image loads when thumbnails fail.
- [ ] Open an image, go fullscreen, zoom/pan/rotate, navigate previous/next, and exit with Esc.
- [ ] Create, select and delete a virtual photo album; verify original files remain untouched.
- [ ] Check sorting, density preference, favorites and missing/deleted files.

### Books and PDF reader

- [ ] Import a local EPUB and a local PDF, then open them from the shelf.
- [ ] For PDF: page rendering, mixed orientation, scrolling, zoom/fit, page number, thumbnails, outline, text selection, search (case/whole-word), password prompt, bookmarks, local notes and progress persistence.
- [ ] Open a large PDF and verify scrolling/page jumps work while only a small window of page components is mounted.
- [ ] For EPUB: local resources, navigation, font size and reading progress.
- [ ] Confirm notes are stored locally and are not embedded into the PDF.
- [ ] Confirm scanned PDFs are viewable but do not claim OCR/searchable text without an OCR pipeline.
- [ ] Check catalogue covers and download only from the explicitly supported Standard Ebooks direct EPUB paths.
- [ ] Verify WeLib and Scribd remain official-site links/import routes; no access-control bypass is included.

## Known limitations

- No full runtime build or UI automation was performed in the packaging environment.
- Scanned-PDF OCR, annotations permanently written into PDF files, complete non-destructive photo editing, advanced duplicate detection, native VLC/libmpv decoding, native audio-stream switching, true gapless/crossfade playback, and an exhaustive regression suite are not complete.
- Browser/WebView playback does not guarantee every codec/container; media-tool conversion remains the fallback.
- This package is source only and does not bundle the large media executables. `scripts/setup-media-tools.ps1` reuses valid nearby Auralis copies when available and downloads only missing tools.


## Earlier v1.5.2 checks (retained)

- [ ] Large-folder scan remains responsive while scanning runs in the Tauri blocking pool.
- [ ] Thumbnail cache prunes old generated files once it exceeds the approximately 512 MiB budget and thumbnails can be regenerated after eviction.
- [ ] Previous/next photo navigation uses adjacent pre-decodes without triggering whole-library image preloading.
- [ ] Confirm original `auralis-icon.png`, `public/auralis-icon.png`, and `src-tauri/icons/*` are unchanged.

- [ ] Check the music dock glow is subtle and absent from library artwork cards.
- [ ] Check the music speed menu and video speed menu show the same playback rates.
- [ ] Minimize, restore, and maximize the video player.
- [ ] Reopen an imported PDF after restarting Auralis; confirm pages render and scrolling remains responsive.
- [ ] Change each palette and verify the Overview turntable, volume/progress tracks, and glass controls update.


## Additional v1.5.3 PDF/player checks

- [ ] Open existing imported PDFs after application restart; exact file permissions should be re-authorized, then actual document bytes should be read into PDF.js.
- [ ] Confirm the PDF sidebar and viewport are side-by-side, the viewport fills available reader height, and page canvases render at fit width/page/actual scale.
- [ ] Check the music dock sheen is faint and slow and never appears on music library cards.
- [ ] Verify music-library cover art remains full-bleed while card borders and surfaces follow the chosen palette.
- [ ] Switch through all 11 accent palettes and confirm Overview turntable groove, label, orbit, speed menus, player controls and PDF controls react to theme tokens.


## Additional v1.5.4 checks

- PDF cover art is not obscured by a title overlay on the shelf.
- Scroll rapidly through long PDFs with portrait, landscape, and mixed-size pages; verify that pages remain aligned and render without progressive lag.
- Audio and video artwork fills its card edges without an inner white strip.
- Confirm only the intended top title-bar minimize/maximize controls are visible in the video player and the glass header/footer follow the selected theme.
