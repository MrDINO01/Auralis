# Auralis — standalone Windows music edition

**Status:** first desktop rebrand build pipeline. No installer has been verified as working yet. This is **not** the existing Auralis Media Studio (Tauri) project.

This project produces a **separate Windows music player** with Auralis branding. It adapts a pinned revision of the open-source [desktop music client](https://github.com/Inventor365/BitChord-PlusPC) rather than rewriting that engine or merging it into the existing Auralis Media Studio code.

## Expected changes

- Windows window title, installation name, shortcut and menu group: **Auralis**.
- Desktop-facing resource strings changed to **Auralis**, while programmatic package names and resource keys stay stable for compatibility.
- Auralis logo in desktop Compose resources, provisional application icon, tray naming, and installation icon.
- Project direction credit to **Shevon Charles**, plus in-app original-author and license information.
- Upstream presence/usage reporting disabled; upstream update checker disabled until Auralis has its own release channel.
- Distinct Windows installer identity to avoid conflicts with other desktop applications.
- No deliberate removal of playback, playlist, equalizer, or integration features.

## Building on GitHub

Open [Auralis Windows Music Preview](../../actions/workflows/auralis-windows-music.yml) and run it from branch **auralis-windows-music**. The workflow also triggers automatically when these scripts change. When compilation succeeds, download the Windows installer and its **matching GPL source archive** from the workflow artifacts.

**These are build artifacts, not published releases.** Test on Windows 10/11 before publishing them as releases.

## Build from source

Requires Windows, Git, JDK 21, Python 3.12, Pillow, WiX Toolset 3, and the native/dependency toolchain required by the pinned source. From this repository checkout, run:

    git clone https://github.com/Inventor365/BitChord-PlusPC.git source
    git -C source checkout 37a1d54019208be82fa4917fc8786f2cae2f4dc2
    python -m pip install Pillow==11.3.0
    python windows-music/scripts/rebrand.py --source source
    cd source
    .\gradlew.bat --no-daemon :desktopApp:packageExe -Pbitchord.target=windows -Pbitchord.version=0.1.0-beta.1

## Scope and compatibility

- This is a **Windows-only** preview workflow, not a port of the entire Auralis Media Studio suite.
- The installed icon is **provisional** until the matching Android Auralis master artwork can be transferred.
- Technical identifiers, internal system properties, and some third-party service names remain unchanged to avoid breaking the original code.
- External services retain whatever limitations apply to the source implementation; no new streaming feature is claimed here.
- The source is fetched from a pinned upstream commit; upgrades require review and retesting.

## GPL and contributor credits

This desktop code is licensed under **GPL-3.0-or-later**. Original authors retain their copyrights. Auralis branding and project direction are credited to **Shevon Charles**; original copyright and source attributions remain in legal notices and matching source archive.

See generated AURALIS-ORIGIN-AND-CREDITS.md and the original LICENSE in the transformed source archive. Do not remove legally required licenses, attributions or source availability.

## Smoke test checklist

1. Install for a Windows user, checking the installer says **Auralis**.
2. Check the Start Menu entry, taskbar icon, window title, tray and About section.
3. Verify search, playback, queue, lyrics, playlists, library and local audio.
4. Test integrations and downloads only where supported and permitted.
5. Check no unexpected upstream update prompts or usage reporting.
6. Test uninstall, second launch, settings persistence, crash behavior and performance.
