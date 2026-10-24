#!/usr/bin/env python3
"""Apply the Auralis-facing rebrand to a pinned upstream UWP source checkout.
Internal Screenbox namespaces remain untouched so the C# project compiles.
The original GPL-3.0 LICENSE and NOTICE.md remain in the project.
"""
from pathlib import Path
from io import BytesIO
from urllib.request import urlopen
from PIL import Image
import re
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent.parent / "windows-uwp"
def edit(path, callback):
    file = root / path
    original = file.read_text(encoding="utf-8-sig")
    updated = callback(original)
    if original == updated:
        print("unchanged", path)
    else:
        file.write_text(updated, encoding="utf-8", newline="")
        print("updated", path)
def swap(path, old, new):
    def f(s):
        if old not in s:
            raise ValueError(f"Missing expected text {old[:80]!r} in {path}")
        return s.replace(old, new)
    edit(path, f)

manifest = "Screenbox/Package.appxmanifest"
for old, new in [
  ('\n    Name="Screenbox"', '\n    Name="Auralis.MediaPlayer"'),
  ('Publisher="CN=ABCDF790-DBE4-48F7-8204-32FCB69ADF9C"', 'Publisher="CN=Auralis"'),
  ('[Debug] Screenbox', 'Auralis'),
  ('<PublisherDisplayName>Tung H.</PublisherDisplayName>',
    '<PublisherDisplayName>Shevon Charles</PublisherDisplayName>'),
  ('ShortName="Screenbox"', 'ShortName="Auralis"')
]:
    swap(manifest, old, new)
swap("Screenbox/App.xaml.cs", "options.Dsn = Secrets.SentryDsn;", "options.Dsn = null; // No upstream telemetry connection.")
swap("Screenbox/App.xaml.cs", '"screenbox@', '"auralis@') if False else None
edit("Screenbox/App.xaml.cs", lambda s:s.replace('Release = $"screenbox@','Release = $"auralis@'))
swap("Screenbox/Services/SentryTelemetryService.cs",
  "private readonly string _dsn = Secrets.SentryDsn;",
  "private readonly string _dsn = string.Empty; // Upstream telemetry disabled.")
swap("Screenbox/Pages/MainPage.xaml",
  'NavigateUri="https://github.com/huynhsontung/Screenbox"',
  'NavigateUri="https://github.com/MrDINO01/Auralis"')

credits = """<!--  Auralis creator credits and open-source notices  -->
                <TextBlock Style="{StaticResource SettingsSectionHeaderTextBlockStyle}" Text="Credits &amp; about" />
                <ctc:SettingsExpander
                    Margin="{StaticResource SettingsCardMargin}"
                    Description="Created by Shevon Charles"
                    Header="Auralis"
                    HeaderIcon="{ui:BitmapIcon Source=ms-appx:///Assets/StoreLogo.png}">
                    <TextBlock
                        Foreground="{ThemeResource TextFillColorSecondaryBrush}"
                        IsTextSelectionEnabled="True"
                        Text="Your media. Your space." />
                    <ctc:SettingsExpander.Items>
                        <ctc:SettingsCard Header="Creator" Description="Shevon Charles" />
                        <ctc:SettingsCard Header="Application" Description="Auralis Windows media player, customized and branded by Shevon Charles." />
                        <ctc:SettingsCard Header="Open-source credits" Description="Based on GPLv3 open-source software. Original author and third-party notices are preserved.">
                            <StackPanel Margin="{StaticResource HyperlinkButtonInlineMargin}" Orientation="Vertical">
                                <HyperlinkButton Content="Auralis project" NavigateUri="https://github.com/MrDINO01/Auralis" />
                                <HyperlinkButton Content="Original source and license" NavigateUri="https://github.com/huynhsontung/Screenbox" />
                                <HyperlinkButton Content="GPLv3 license" NavigateUri="https://github.com/huynhsontung/Screenbox/blob/main/LICENSE" />
                                <HyperlinkButton Content="Third-party notices" NavigateUri="https://github.com/huynhsontung/Screenbox/blob/main/NOTICE.md" />
                            </StackPanel>
                        </ctc:SettingsCard>
                    </ctc:SettingsExpander.Items>
                </ctc:SettingsExpander>
"""
def update_settings(s):
    start=s.index("<!--  About section  -->")
    end=s.index("\n            </StackPanel>\n        </ScrollViewer>",start)
    return s[:start]+credits+s[end:]
edit("Screenbox/Pages/SettingsPage.xaml",update_settings)

for f in (root/"Screenbox/Strings").rglob("*"):
    if f.is_file() and f.suffix.lower() in (".resw",".md"):
        s=f.read_text(encoding="utf-8-sig")
        t=s.replace("Screenbox", "Auralis").replace("screenbox", "auralis")
        if t != s:
            f.write_text(t,encoding="utf-8",newline="")

# Recreate the Windows tile and file-association logo sizes from the original
# artwork already maintained in the user's Auralis repository.
icon_url="https://raw.githubusercontent.com/MrDINO01/Auralis/main/assets/auralis-icon.png"
with urlopen(icon_url,timeout=30) as response:
    brand=Image.open(BytesIO(response.read())).convert("RGBA")
assets=root/"Screenbox/Assets"
targets=[p for p in assets.glob("*.png") if any(tag in p.name for tag in (
    "Logo","Tile","SplashScreen","LockScreen","LivelyWallpaper"))]
targets+=list((assets/"Icons").glob("*.png"))
for p in targets:
    with Image.open(p) as original:
        width,height=original.size
    transparent=Image.new("RGBA",(width,height),(0,0,0,0))
    size=max(1,int(min(width,height)*0.85))
    drawing=brand.copy()
    drawing.thumbnail((size,size),Image.Resampling.LANCZOS)
    transparent.alpha_composite(drawing,((width-drawing.width)//2,(height-drawing.height)//2))
    transparent.save(p,"PNG",optimize=True)
brand.save(assets/"AuralisIcon.png")
print("Replaced app-facing imagery:",len(targets))
for file in ["Screenbox/Package.appxmanifest","Screenbox/Pages/SettingsPage.xaml"]:
    ET.parse(root/file)
print("Auralis rebrand and XML checks complete.")
