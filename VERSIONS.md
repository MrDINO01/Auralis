# Auralis PC — Version history

| Version | Source | Build / release status |
| --- | --- | --- |
| **v0.5.0** | Preserved on [backup branch](https://github.com/MrDINO01/Auralis/tree/backup/windows-v0.5.0-working) | Windows Actions run [39912791168](https://github.com/MrDINO01/Auralis/actions/runs/39912791168) **succeeded** |
| **v1.5.6** | Historical local source archive | Frontend build previously succeeded, but not released as a verified GitHub Windows installer |
| **v2.0.0-beta.11** | **Current GitHub `main` source** | Automated source/library/UI integration tests pass; installer requires GitHub Windows CI success |
| **Golden v3** | Experimental development package | Not a separately verified production release |

### What changed moving to Beta 11?

Auralis has moved from a downloader-oriented shell to a broader local media workspace. Beta 11 adds music and multimedia panels, embedded player elements, Books Hub, Photo Studio, library analysis and a much larger React/Tauri/Rust codebase.

**Current source version:** `2.0.0-beta.11`, declared in `package.json` and `src-tauri/tauri.conf.json`.

### Known constraints

- Code-based checks cannot establish runtime stability on every Windows device.
- The 285-item tracker contains many planned and partially supported ideas.
- The public release is a beta preview, not a stable or complete 2.0 product.
- Original third-party notices for separately licensed components remain in `third_party/`.

### Working fallback

To inspect or rebuild the previously working 0.5.0 code, switch to `backup/windows-v0.5.0-working`. The earlier installer artifact may expire; it is not the Beta 11 installer.
