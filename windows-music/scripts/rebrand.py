#!/usr/bin/env python3
"""Apply the Auralis Windows music rebrand to a PINNED desktop source checkout.

This intentionally keeps upstream Kotlin package names, internal preferences,
Java class entry points and integration identifiers intact. It changes visible
branding and installer identity, but does not pretend the upstream code is original.
Requires Pillow for Windows icon output.
"""
from __future__ import annotations
import argparse
from pathlib import Path
import re
import uuid

VERSION = "0.1.0-beta.1"
UPSTREAM = "https://github.com/Inventor365/BitChord-PlusPC"
PROJECT = "https://github.com/MrDINO01/Auralis"
NEW_UPGRADE_UUID = str(uuid.uuid5(uuid.NAMESPACE_URL, PROJECT + "/windows-music"))
MODULE = Path("desktopApp/src/main/kotlin/com/music/bitchord/desktop")

def change_exact(path: Path, old: str, new: str, required: bool=True) -> None:
    contents = path.read_text(encoding="utf-8")
    if old not in contents:
        if required:
            raise RuntimeError(f"Expected {old!r} in {path}; upstream may have changed")
        return
    path.write_text(contents.replace(old, new), encoding="utf-8")

def xml_visible_strings(content: str) -> str:
    # Only text between XML elements, NEVER resource keys or identifiers.
    def patch(m: re.Match) -> str:
        return m.group(0).replace("BitChord", "Auralis")
    return re.sub(r"(?<=>)[^<>]*BitChord[^<>]*(?=<)", patch, content, flags=re.S)

KOTLIN_QUOTED = re.compile(r'(?<!\\)"(?:\\.|[^"\\])*"')
def kotlin_visible_strings(content: str) -> str:
    # Do not touch namespaces, internal protocols, or third-party network URLs.
    def patch(m: re.Match) -> str:
        s = m.group(0)
        if any(term in s.lower() for term in ("https://", "http://", "com.music.", "bitchord.", "bitchord_", "api.", "user-agent", "content://")):
            return s
        return s.replace("BitChord", "Auralis")
    return KOTLIN_QUOTED.sub(patch, content)

def brand_strings(root: Path) -> tuple[int, int]:
    xml_count = 0
    kt_count = 0
    for module in ("desktopApp", "desktopUi", "sharedUi", "shared"):
        base = root / module / "src"
        if not base.exists():
            continue
        for f in base.rglob("*.xml"):
            # Avoid modifying manifests or Android-only identifiers.
            if "resources" not in f.parts and "res" not in f.parts:
                continue
            original = f.read_bytes().decode("utf-8", errors="surrogateescape")
            new = xml_visible_strings(original)
            if new != original:
                f.write_bytes(new.encode("utf-8", errors="surrogateescape"))
                xml_count += 1
        for f in base.rglob("*.kt"):
            # Shared business logic includes network protocols: only the UI & desktop code.
            if module not in ("desktopApp", "desktopUi"):
                continue
            original = f.read_bytes().decode("utf-8", errors="surrogateescape")
            new = kotlin_visible_strings(original)
            if new != original:
                f.write_bytes(new.encode("utf-8", errors="surrogateescape"))
                kt_count += 1
    return xml_count, kt_count

def packaging(root: Path) -> None:
    gradle = root / "desktopApp/build.gradle.kts"
    config = root / "settings.gradle.kts"
    change_exact(config, 'rootProject.name = "BitChord"', 'rootProject.name = "Auralis"')
    substitutions = (
        ('val stage = windowsPortableDir.map { it.dir("BitChord") }', 'val stage = windowsPortableDir.map { it.dir("Auralis") }'),
        ('File(target, "BitChord.bat")', 'File(target, "Auralis.bat")'),
        ('"BitChord-$appVersion-windows-portable.zip"', '"Auralis-$appVersion-windows-portable.zip"'),
        ('packageName = "BitChord"', 'packageName = "Auralis"'),
        ('description = if (targetOs == "windows") "BitChord" else "Aesthetic YouTube Music client"', 'description = "Auralis music player for Windows"'),
        ('vendor = "BitChord contributors"', 'vendor = "Auralis"'),
        ('copyright = "Copyright © 2026 BitChord contributors"', 'copyright = "Copyright © 2026 respective contributors"'),
        ('menuGroup = "BitChord"', 'menuGroup = "Auralis"'),
        ('upgradeUuid = "8f3c1d24-6a2b-4f5e-9c17-2b8d54e0a913"', f'upgradeUuid = "{NEW_UPGRADE_UUID}"'),
        ('File(lib, "bitchord-app.jar")', 'File(lib, "auralis-app.jar")'),
    )
    for old, new in substitutions:
        change_exact(gradle, old, new)
    # Preserve com.music.bitchord desktop MainKt and internal JVM property names.
    # These are implementation details; renaming them globally would break binary linking.

def privacy_and_updates(root: Path) -> None:
    main = root / MODULE / "Main.kt"
    change_exact(main, '    DesktopPresence.install()', '    // Auralis: upstream presence reporting disabled by default.')
    change_exact(main, 'title = "BitChord",', 'title = "Auralis",')
    change_exact(main, 'DesktopWindowsFrame.install("BitChord")', 'DesktopWindowsFrame.install("Auralis")')
    update = root / MODULE / "DesktopUpdateChecker.kt"
    change_exact(
        update,
        '    suspend fun check(): UpdateInfo? {',
        '''    suspend fun check(): UpdateInfo? {
        // Auralis: disable upstream OTA checks until Auralis has its own verified
        // Windows music release channel. This avoids advertising unrelated builds.
        return null
''',
    )

def credits(root: Path) -> None:
    f = root / MODULE / "DesktopLicenses.kt"
    text = f.read_text(encoding="utf-8")
    needle = '''                    "Your music, your way.",
                ),
'''
    replacement = '''                    "Auralis Windows music edition. Project direction: Shevon Charles.",
                ),
                DesktopLicense(
                    "Original desktop music project",
                    "GPL-3.0-or-later",
                    "https://github.com/Inventor365/BitChord-PlusPC",
                    "Includes work by its original contributors and their upstream contributors.",
                ),
'''
    if needle not in text:
        raise RuntimeError("Upstream DesktopLicenses.kt changed; credits insertion needs review")
    f.write_text(text.replace(needle, replacement, 1), encoding="utf-8")
    info = root / "AURALIS-ORIGIN-AND-CREDITS.md"
    info.write_text(
        "# Auralis for Windows — provenance and credits\n\n"
        "Project direction and Auralis branding: **Shevon Charles**.\n\n"
        "This desktop edition adapts open-source code from "
        f"[the original desktop project]({UPSTREAM}), and its upstream "
        "[music project](https://github.com/kushagrasinghx/BitChord). "
        "The original authors retain their copyright. The application is "
        "distributed under **GPL-3.0-or-later**, subject to all applicable "
        "license and third-party notice requirements.\n\n"
        "The original project's license files and copyright headers are not removed. "
        "Package names, some internal configuration keys, and integration identifiers "
        "may remain unchanged for compatibility and do not imply authorship.\n\n"
        f"Auralis project repository: {PROJECT}\n", encoding="utf-8")

def art(root: Path) -> None:
    # Provisional vector brand until the exact matching Android source icon is
    # supplied and explicitly approved for this desktop edition.
    primary = '''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><linearGradient id="bg" x1="0" x2="1" y2="1"><stop stop-color="#11192C"/><stop offset="1" stop-color="#332150"/></linearGradient><linearGradient id="ink" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#5BE4E0"/><stop offset="1" stop-color="#B481FF"/></linearGradient></defs>
<rect width="1024" height="1024" rx="220" fill="url(#bg)"/>
<circle cx="512" cy="512" r="298" fill="none" stroke="#8168BE" stroke-width="20" opacity=".45"/>
<path d="M262 747 475 295Q512 223 549 295L762 747M355 575H666" stroke="url(#ink)" stroke-width="77" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
</svg>
'''
    mark = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><path d="M262 747 475 295Q512 223 549 295L762 747M355 575H666" stroke="#FFFFFF" stroke-width="77" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'''
    graphics = root / "desktopApp/src/main/composeResources/drawable"
    graphics.mkdir(parents=True, exist_ok=True)
    (graphics / "logo.svg").write_text(primary, encoding="utf-8")
    (graphics / "logo_mark.svg").write_text(mark, encoding="utf-8")
    # Native jpackage Windows icon and companion PNG.
    from PIL import Image, ImageDraw
    n = 512
    image = Image.new("RGBA", (n, n))
    pixels = image.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2 * (n-1))
            pixels[x,y] = (int(17+34*t), int(25-2*t), int(44+35*t), 255)
    mask = Image.new("L", (n,n), 0)
    m = ImageDraw.Draw(mask)
    m.rounded_rectangle((0,0,n-1,n-1),radius=108,fill=255)
    image.putalpha(mask)
    draw=ImageDraw.Draw(image)
    draw.ellipse((98,98,414,414),outline=(142,107,223,130),width=11)
    draw.line(((131,374),(245,154),(267,154),(381,374)), fill=(155,134,255),width=37,joint="curve")
    draw.line(((183,287),(329,287)), fill=(96,222,232),width=33)
    icons=root / "desktopApp/packaging/icons"
    icons.mkdir(parents=True,exist_ok=True)
    image.save(icons/"AppIcon.png")
    image.save(icons/"AppIcon.ico",sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])

def audit(root: Path) -> None:
    gradle = (root / "desktopApp/build.gradle.kts").read_text(encoding="utf-8")
    main = (root / MODULE / "Main.kt").read_text(encoding="utf-8")
    licenses = (root / MODULE / "DesktopLicenses.kt").read_text(encoding="utf-8")
    assert 'packageName = "Auralis"' in gradle
    assert 'menuGroup = "Auralis"' in gradle
    assert 'title = "Auralis"' in main
    assert 'DesktopPresence.install()' not in main.replace('// Auralis: upstream presence reporting disabled by default.', '')
    assert 'Project direction: Shevon Charles' in licenses
    assert 'Original desktop music project' in licenses
    assert (root/"desktopApp/packaging/icons/AppIcon.ico").exists()
    print(f"Auralis branding audit passed; version {VERSION}.")
    print("Note: internal identifiers, URLs and license attributions are deliberately preserved.")

def main() -> None:
    parser=argparse.ArgumentParser()
    parser.add_argument("--source",required=True,type=Path)
    args=parser.parse_args()
    root=args.source.resolve()
    if not (root / "desktopApp/build.gradle.kts").exists():
        raise SystemExit("Expected an unpacked upstream desktop checkout")
    packaging(root)
    privacy_and_updates(root)
    xml_count,kt_count = brand_strings(root)
    credits(root)
    art(root)
    audit(root)
    print(f"Patched {xml_count} XML files and {kt_count} Kotlin files.")

if __name__ == "__main__":
    main()
