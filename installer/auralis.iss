; Inno Setup script for Auralis.
; Build: cargo build --release, then
;   iscc installer\auralis.iss
; ISCC produces the inner payload. Package it with launcher.rs before distributing:
;   $env:AURALIS_INNO_SETUP = (Resolve-Path installer\Output\auralis-payload-<version>.exe).Path
;   rustc --edition 2024 -O installer\launcher.rs -o installer\Output\auralis-setup-<version>.exe
; The version comes from Cargo.toml by default; the release workflow stamps its own:
;   iscc /DAppVersion="1.0.0" installer\auralis.iss
; ARM64: cargo build --release --target aarch64-pc-windows-msvc, then
;   iscc /DArm64 installer\auralis.iss
; Add -arm64 to both filenames and --target aarch64-pc-windows-msvc to rustc.

#define AppName "Auralis"
#ifndef AppVersion
#define AppVersion "1.0.0"
#endif
#define AppExe "auralis.exe"
#ifdef Arm64
  #define Arch "arm64"
  #define Suffix "-arm64"
  #define BinDir "..\target\aarch64-pc-windows-msvc\release"
#else
  #define Arch "x64compatible"
  #define Suffix ""
  #define BinDir "..\target\release"
#endif

[Setup]
; Auralis's own ID: a new product, installed side by side with BitChord. It never
; upgrades, uninstalls or wipes a BitChord install, and BitChord never sees it.
AppId={{6307B4EB-164A-4153-B97B-74FBA9C4953D}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=LoserDenji
; AppPublisherURL and AppSupportURL are filled in once the Auralis repository exists.
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; Per-user install by default (no UAC prompt); the user can pick all-users instead.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed={#Arch}
ArchitecturesInstallIn64BitMode={#Arch}
MinVersion=10.0
OutputBaseFilename=auralis-payload-{#AppVersion}{#Suffix}
Compression=lzma2/ultra
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\assets\icon\icon.ico
UninstallDisplayIcon={app}\{#AppExe}
CloseApplications=yes
RestartApplications=no
SetupLogging=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; The exe statically links the WebView2 loader, so there's no DLL to ship.
Source: "{#BinDir}\{#AppExe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Registry]
; auralis:// links (jam and party invites). HKA is HKCU for per-user installs, HKLM
; for all-users. The installed app also re-registers itself under HKCU on launch.
; BitChord's and ytm-rs's schemes are not touched.
Root: HKA; Subkey: "Software\Classes\auralis"; ValueType: string; ValueName: ""; ValueData: "URL:auralis Protocol"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\auralis"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKA; Subkey: "Software\Classes\auralis\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"",0"
Root: HKA; Subkey: "Software\Classes\auralis\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

[UninstallDelete]
; Installers downloaded by the in-app updater, once it is turned back on.
Type: filesandordirs; Name: "{userappdata}\auralis\data\updates"
; The app's own Start menu shortcut on an all-users install, for a custom app icon.
Type: files; Name: "{userprograms}\{#AppName}\{#AppName}.lnk"
Type: dirifempty; Name: "{userprograms}\{#AppName}"

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
