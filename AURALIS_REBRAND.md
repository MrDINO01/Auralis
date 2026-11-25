# Auralis rebrand — implementation checklist

Status: **baseline captured, no rebrand changes made.** This file is the plan of
record. Every item is a checkbox so progress is reviewable commit by commit.

- Baseline tag: `baseline-2.0.2-nightly.20261124` (annotated)
- Baseline commit: `87623692cb4711f3bc2892eb38f6654d7f80ac9c`
- Baseline tree: 385 files, 96,548 lines, working tree clean
- Offline backup: `C:\Users\xctpv\AppData\Local\Temp\opencode\auralis-baseline-backup\auralis-baseline-8762369.bundle`
  (38.8 MB, SHA-256 `7986161F3F1A8D551CFA9AAF9E0BED7D0C38A60FFC871EFCF5BCAB95EC4D9D1B`)
- Target: **Auralis 1.0.0**, slug `auralis`, Windows x64 first, GPL-3.0-only

## Restore the original source

```powershell
# See what changed since the import
git diff baseline-2.0.2-nightly.20261124 --stat

# Restore the whole working tree (tracked files) to the untouched snapshot
git restore --source=baseline-2.0.2-nightly.20261124 --worktree --staged .
git clean -fd            # only after reviewing: removes untracked files

# Or check the baseline out somewhere else, without touching this tree
git worktree add ..\auralis-baseline baseline-2.0.2-nightly.20261124

# Last resort: rebuild the repository from the offline bundle
git clone auralis-baseline-8762369.bundle auralis-restored
```

The restore drill was run against a detached worktree: **385 source files,
0 missing, 0 extra, 0 SHA-256 mismatches.** `git fsck --full --strict` is clean.
The baseline commit is the root commit, so every rebrand change is visible as a
diff against it.

---

## Locked decisions

- [x] Product name **Auralis**; slug, binary, package and protocol `auralis`
- [x] Version **1.0.0**
- [x] Fresh `%APPDATA%\auralis\data`; the old `%APPDATA%\bitchord` tree is **never
      deleted, moved or imported**
- [x] Automatic updates **disabled** in 1.0.0 until an Auralis release repository exists
- [x] No invented Discord or Last.fm credentials; those integrations stay off in
      the shipped build unless real Auralis credentials are supplied at build time
- [x] Preserve all features and GPL-3.0 attribution
- [x] Preserve addon auth identifiers, jam relay wire protocol and legacy invite parsing
- [x] One logical change per commit, `feat:`/`fix:`/`build:`/`docs:` prefixes,
      author `LoserDenji <loserdenji@proton.me>`

## Never rename (compatibility and attribution)

| Identifier | Where | Why |
|---|---|---|
| `bitchordAuth`, `bitchord_auth` | `src/hires.rs` | Addon manifest flag and error code; servers and manifests depend on the literal |
| `RELEASE_AGENT = "BitChord/v1.9"` | `src/hires.rs` | Addon servers allow-list this agent; the code deliberately falls back to it |
| `bitchord.v1`, `bitchord.token.*` | `src/jam.rs`, `src/party.rs`, `server/` | Jam relay WebSocket subprotocol and token prefix |
| `bitchord://party/...`, `ytm-rs://jam/...` **parsing** | `src/deeplink.rs` | Existing invites must keep opening; parsing stays even though Auralis registers only `auralis://` |
| `api.bitchord.kushagrasingh.in`, `bitchord.kushagrasingh.in` | `src/jam.rs`, `src/party.rs` | BitChord relay; keep while using it |
| `BitChord-PC-Continued`, `BitChord Android`, `ytm-rs` credits | `README.md`, About UI, `assets/themes/presets.json` (`Fluent` creator) | GPL attribution and honest lineage |
| `LICENSE` (GPL-3.0) and source-file copyright headers | repo root, `src/` | Licence obligation |
| `YTM_*` developer hooks | throughout | Internal test hooks, not user-facing branding |
| Old `%APPDATA%\bitchord` data and `bitchord` credential-service entries | user profile | Must survive the rebrand untouched |
| BitChord Discord application ID `1543679166967193620` | `src/discord_link.rs` | BitChord's app; Auralis must not impersonate it. Feature is off without a new Auralis app |

A global search-and-replace is explicitly forbidden. Rename file by file and
run `cargo check --tests` after each phase.

---

## Phase 1 — build and profile identity

- [ ] `Cargo.toml`: `name = "auralis"`, `version = "1.0.0"`,
      `description = "Native Auralis client"`; omit `repository` until the
      Auralis repository exists (do not point it at BitChord); keep
      `license = "GPL-3.0-only"` and the author credit.
- [ ] Regenerate `Cargo.lock` once without `--locked`; then confirm
      `cargo check --locked` succeeds and the lock has one `auralis` package.
- [ ] `src/main.rs`: window title `Auralis`; `with_app_id("auralis")`;
      `ProjectDirs::from("", "", "auralis")`; startup/crash strings;
      `--reset-install-profile` path.
- [ ] `src/logging.rs`: `auralis.log`, `auralis.prev.log`, `auralis-<tag>.log`,
      default filter `warn,auralis=info`, banner and stderr prefix.
- [ ] `src/vault.rs`: `SERVICE = "auralis"`; comment about
      `%AppData%\auralis\data`; `is_ours` filter; install-profile reset targets
      only Auralis. Add a test proving a `bitchord` credential target is **not**
      considered ours and is not deleted.
- [ ] Audit `ProjectDirs::from("", "", "bitchord")` in `src/cache.rs`,
      `src/backend.rs`, `src/ytm.rs`, `src/transfer/*` (including `#[ignore]`d
      live tests) and route them through one Auralis path helper.
- [ ] Confirm no `src/migrate.rs` exists in this snapshot (it does not); do
      **not** add a migration that imports `ytm-rs` or `bitchord` data.

Verification gate:

```powershell
cargo check --tests
cargo test --lib
```

## Phase 2 — protocol, single instance and OS integration

- [ ] `src/deeplink.rs`: register **only** `Software\Classes\auralis`; do not
      overwrite or delete `Software\Classes\bitchord` or `ytm-rs`. Keep
      `parse()` accepting `auralis://`, `bitchord://` and `ytm-rs://` (and the
      `/invite/<CODE>` HTTPS form).
- [ ] Rename the per-user single-instance channel `bitchord-jam-*` →
      `auralis-jam-*`, and the Linux runtime dir `bitchord-<uid>` →
      `auralis-<uid>`. This prevents a running BitChord and Auralis from
      consuming each other's launches.
- [ ] `src/notify.rs`: toast launch `auralis://show`, Linux desktop-entry hint,
      app name in the notification call, XML tests.
- [ ] `src/media.rs`: SMTC `display_name`, MPRIS `dbus_name` and `desktop_entry`.
- [ ] `src/tray.rs`: tooltip, `Open Auralis`, `Quit Auralis`, tests.
- [ ] `src/autostart.rs`: Run-key `NAME = "Auralis"`; Linux `.desktop`
      `Name`/`Comment`/filename; macOS LaunchAgent label and plist name.
- [ ] `src/appicon.rs`: `Auralis.lnk`; icon file paths stay
      `assets/icon/icon.ico` / `icon.png`; icon-variant decision below.
- [ ] `src/downloads.rs`: default `Music\Auralis`; test temp prefix.
- [ ] `src/ui/*`: every visible `BitChord` string — title bar, About, Settings,
      empty states, storage, mini player, jam/party pages, update card.
      Update `SECTIONS` in `src/ui/palette.rs` **and** the matching
      `(ui, "Name")` call in `src/ui/pages.rs` together; the
      `sections_are_in_settings` test enforces this.
- [ ] `src/theme.rs`, `src/preset.rs`, `assets/themes/presets.json`: default
      theme id/name/blurb and brand accent. Keep the `Fluent` preset's
      `"creators": ["BitChord"]` credit. Do not repurpose `theme::RED` (also
      the error colour) as the brand accent.

Verification gate:

```powershell
cargo check --tests
cargo test deeplink:: tray:: autostart:: appicon:: palette::
```

## Phase 3 — integrations, kept but not impersonating BitChord

- [ ] `src/discord.rs`: `AURALIS_DISCORD_CLIENT_ID` (empty default keeps the
      card off), `APP_NAME = "Auralis"`, project button/URL and invite gated on
      real Auralis URLs (hide when empty), icon constants neutral until hosted.
- [ ] `src/discord_link.rs`: replace the hardcoded BitChord application ID with
      `AURALIS_DISCORD_APPLICATION_ID` (empty default); gate the link UI and
      every external-asset call on a non-empty ID. No BitChord app ID fallback.
- [ ] `src/discord_artwork.rs`: `ASSETS` URL only once Auralis artwork is hosted;
      until then use bundled/static art. Replace `discord.png`.
- [ ] `src/lastfm.rs`: `AURALIS_LASTFM_API_KEY` / `AURALIS_LASTFM_SECRET`
      (empty default keeps scrobbling off); keep the saved-key mismatch guard.
- [ ] `src/hires.rs`: client `USER_AGENT` → Auralis. **Keep**
      `RELEASE_AGENT = "BitChord/v1.9"`, `bitchordAuth` and `bitchord_auth`.
- [ ] `src/artist_signature.rs`, `src/lyrics.rs`: user-agent/project strings.
- [ ] `src/update.rs`: `pub const ENABLED: bool = false`; gate `updatable()` in
      `src/ui/mod.rs` on it (allow `YTM_UPDATE_FEED` for dev); no startup GitHub
      request; Settings says updates are off for this release instead of
      showing a failed check. Keep the updater code intact for 1.1.
- [ ] Audit `update::RELEASES`, `discord::PROJECT_URL`, `discord::DISCORD_INVITE`
      usages so no dead or BitChord-owned link is shown.

Verification gate:

```powershell
cargo check --tests
cargo test discord:: discord_link:: lastfm:: update::
```

## Phase 4 — brand assets

Current assets and exact replacements:

| Path | Current | Action |
|---|---|---|
| `assets/icon/icon.png` | 512×512 | New Auralis 512 PNG (transparent) |
| `assets/icon/icon.ico` | 10 PNG entries: 16, 20, 24, 32, 40, 48, 64, 96, 128, 256 | Regenerate from master with the same entries; **entries must be PNG**, not BMP |
| `assets/icon/discord.png` | 356×356 | New Auralis Discord card icon |
| `assets/icon/liquid-glass-foreground.png` | 432×432, unused at runtime | Replace with Auralis source art or remove |
| `assets/icon/variants/*.ico` + `*.svg` | 9 BitChord variants (`official`, `smilering`, `gear`, `wave`, `vinyl`, `lyrics`, `duet`, `kawarp`, `fluent`) | Either 9 Auralis variants, or reduce `appicon::ALL` to `classic` for 1.0.0 (see decision) |
| `site/favicon.ico` | BitChord mark | New Auralis multi-size ICO |
| `site/favicon-32.png` | 32×32 | Regenerate |
| `site/apple-touch-icon.png` | 180×180 | Regenerate |
| `site/icon-192.png` | 192×192 | Regenerate |
| `site/icon-512.png` | 512×512 | Regenerate |
| `site/og.png` | 1200×630 | Recompose with Auralis mark/name |
| `site/discord/playing-00..20.png`, `paused-00..20.png` | 42 frames, 96×96 | Regenerate from the Auralis mark, or switch the default Discord artwork away from the animated logo |
| `docs/readme/*` | 12 screenshots | Recapture after the UI rebrand |
| `site/img/app/*` | 24 WebP screenshots | Recapture |
| `site/img/themes/*` | 26 WebP theme shots | Recapture |

`assets/icon/glyphs/*` are Material UI glyphs, not brand art: keep them.

### What I need from you

**Required (one file):**

1. `auralis-master.png` — square, **1024×1024 or larger**, RGBA, transparent
   background, mark centred with about 10% clear padding. This single file is
   enough for me to generate the 512 PNG, the 10-entry PNG-compressed ICO, the
   356 Discord icon, all site favicons, the 180/192/512 touch icons and the
   installer icon.

**Recommended:**

2. `auralis-small.png` — a **256×256** simplified version for 16–24 px tray and
   title-bar rendering, if the master has fine detail that would blur. If you
   don't have one, I will derive a simplified small mark and show it for approval.

**Optional:**

3. `auralis-wordmark.svg` (or PNG) for the site header and README, if the brand
   has a wordmark; otherwise the site uses styled text "Auralis".
4. Nine variant marks if the Settings icon picker should keep all ten choices.
   Without them, 1.0.0 ships the classic Auralis icon only; the picker
   mechanism stays, with one choice.
5. A 1200×630 social/OG background, if you want more than the mark on a brand
   gradient.
6. Direction for the Discord card: static mark (simplest), or a 42-frame
   animation generated from the mark.

I can generate every derivative and ICO from the master; I will not reuse
BitChord's Liquid Glass artwork as the Auralis product mark.

## Phase 5 — Windows packaging

- [ ] Rename `installer/bitchord.iss` → `installer/auralis.iss`.
- [ ] New `AppId` GUID (generate once and record it). A new ID means Auralis is
      a **side-by-side** product, not an upgrade of BitChord.
- [ ] **Delete** the legacy `RemoveLegacyInstall`, `WipeLeftovers`,
      `DefaultDir` legacy lookup and `RemoveStaleScheme` code. Auralis must not
      run BitChord's uninstaller, delete `%APPDATA%\bitchord`, or remove
      `bitchord://` / `ytm-rs://` registrations.
- [ ] `AppName=Auralis`, `AppVersion=1.0.0`, `AppExe=auralis.exe`,
      publisher/URLs (URLs only when they exist), `OutputBaseFilename=auralis-payload-...`.
- [ ] `[Registry]`: only `Software\Classes\auralis`; never write
      `Software\Classes\bitchord`.
- [ ] `[Icons]`: Start-menu/desktop `Auralis`; keep the shortcut because Windows
      toasts need one.
- [ ] `[UninstallDelete]`: `{userappdata}\auralis\data\updates` and the Auralis
      Start-menu link only.
- [ ] Remove the per-install `--reset-install-profile` call and the `[Dirs]`
      wipe hook: Auralis has no legacy profile to clear, and updates should keep
      user data. Keep the app's `--reset-install-profile` code for manual use.
      Drop `CanLaunchApp` / exit code 10 if the call goes.
- [ ] `installer/launcher.rs`: `AURALIS_INNO_SETUP`, `%APPDATA%\auralis`,
      `auralis-setup-<pid>-<n>`, `AURALIS_SETUP_STAGE`, "Auralis Setup" dialog.
- [ ] `installer/portable.txt`: Auralis wording and `%APPDATA%\auralis`.
- [ ] `build.rs`: unchanged; still embeds `assets/icon/icon.ico` and the
      SegmentHeap manifest.
- [ ] `installer/auralis.iss` default `AppVersion` must equal `Cargo.toml`
      (1.0.0); the release workflow checks this.

## Phase 6 — CI, docs and other platforms

- [ ] `.github/workflows/release.yml`: 47 BitChord references — script path,
      `AURALIS_*` vars, artifact names, portable zip contents, version check,
      Linux/macOS steps. Leave credential vars unset; the build must still
      compile with Discord/Last.fm off.
- [ ] `.github/workflows/check.yml`: job labels and any path names.
- [ ] `README.md`: Auralis title, screenshots, install instructions, feature
      list; keep a prominent **Attribution** section (BitChord Desktop Revived
      → ytm-rs, GPL-3.0, links) and an **unofficial / not affiliated** note for
      YouTube, Google, Apple, BitChord.
- [ ] `AGENTS.md`, `CODE_SIGNING.md`, issue templates, `site/*` (including the
      stale `grapedjuice.github.io/ytm-rs` canonical/OG URLs and
      `/Bitchord-Desktop-Revived/` 404 link).
- [ ] Linux: `bitchord.desktop` → `auralis.desktop`, `install.sh`, `deb.sh`,
      `arch.sh`, `package.nix`, `flake.nix`, portable marker.
- [ ] macOS: `Info.plist` bundle id/name/executable, `bundle.sh`, portable
      marker. Choose a reverse-DNS bundle id deliberately; don't copy BitChord's.
- [ ] `server/` and its `wrangler.jsonc`: leave as BitChord's relay for 1.0.0
      unless self-hosting is chosen; rename only if deployed separately.

## Phase 7 — build and validate

```powershell
cargo check --tests
cargo test
cargo build --release --locked
# -> target\release\auralis.exe

winget install --id JRSoftware.InnoSetup -e
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /Q /DAppVersion=1.0.0 installer\auralis.iss
$env:AURALIS_INNO_SETUP = (Resolve-Path installer\Output\auralis-payload-1.0.0.exe).Path
rustc --edition 2024 -O installer\launcher.rs -o installer\Output\auralis-setup-1.0.0.exe
```

Portable:

```powershell
$out = "installer\Output\portable"
New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item target\release\auralis.exe, installer\portable.txt, README.md, LICENSE $out
tar -a -c -f installer\Output\auralis-portable-1.0.0.zip -C $out auralis.exe portable.txt README.md LICENSE
```

### Acceptance checklist

- [ ] `auralis.exe` launches with no console; title, taskbar, tray, tooltip,
      Start-menu shortcut and file properties all say Auralis.
- [ ] First launch creates `%APPDATA%\auralis\data` and `auralis.log`; settings
      persist across restarts.
- [ ] `%APPDATA%\bitchord` is byte-for-byte untouched (snapshot before/after).
- [ ] WebView2 Google and Spotify sign-ins work; credentials land under the
      `auralis` service, not `bitchord`.
- [ ] Playback: YTM search/stream, hi-res addon, Dolby Atmos, downloads, EQ,
      crossfade, speed, video mode.
- [ ] Lyrics/karaoke, themes, mini player, now-playing, command palette.
- [ ] Jam: create/join through the existing relay; `bitchord.v1` handshake still
      works; both `auralis://party/...` and legacy `bitchord://party/...` parse.
- [ ] Addon auth still works with `bitchordAuth` / `BitChord/v1.9` unchanged.
- [ ] Installer: per-user install, protocol `auralis://` opens the app, toast
      click works, autostart entry named Auralis, uninstall removes only Auralis.
- [ ] Installing Auralis leaves an existing BitChord install and its data
      intact; uninstalling Auralis does not touch BitChord.
- [ ] Portable: `portable.txt` keeps data beside the exe; updater is off.
- [ ] Settings shows updates as intentionally disabled, with no failed network
      check and no dead GitHub link.
- [ ] Discord/Last.fm show as unavailable/off (no credentials), and no BitChord
      application ID is used.
- [ ] No user-visible BitChord naming remains; the documented protocol and
      attribution exceptions are the only occurrences.
- [ ] `LICENSE`, attribution, source links and the non-affiliation note are
      present in the installer output and About.

## Known behaviour changes (deliberate, not feature loss)

1. Automatic updates are off until an Auralis release repository exists.
2. Discord Rich Presence, Discord account linking and Last.fm scrobbling are off
   until real Auralis credentials are supplied at build time.
3. Auralis installs side by side with BitChord; it never upgrades or uninstalls it.
4. Updates no longer wipe the app profile (recommended); user data survives.
5. If no variant art is supplied, the icon picker has one choice in 1.0.0.

## Open decisions

1. Nine Auralis icon variants, or classic-only for 1.0.0?
2. Keep BitChord's jam relay for 1.0.0, or self-host `server/`?
3. Legacy invite flow: BitChord's invite pages emit `bitchord://`; Auralis
   registers only `auralis://`. Decide whether to add an Auralis invite page or
   accept that legacy links open BitChord when both are installed.
4. Code signing certificate for SmartScreen, or ship unsigned with a note?
5. macOS bundle identifier and Linux package maintainer details.

## Commit plan

1. `docs: add the Auralis rebrand implementation checklist` (this file)
2. `feat: make Auralis 1.0.0 its own app identity`
3. `feat: give Auralis its own profile, protocol and OS integration`
4. `feat: rebrand the interface as Auralis`
5. `feat: keep BitChord-hosted integrations off for Auralis`
6. `feat: add the Auralis icon set`
7. `build: package Auralis for Windows`
8. `ci: rebrand the release pipeline`
9. `docs: rewrite the README and attribution for Auralis`

Each commit must pass `cargo check --tests`; phases 1–3 also run the relevant
unit tests. The baseline tag is never moved.
