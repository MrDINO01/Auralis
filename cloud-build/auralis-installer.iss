#define MyAppName "Auralis Windows"
#define MyAppVersion "1.0.1"

[Setup]
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=Shevon Charles
AppPublisherURL=https://github.com/MrDINO01/Auralis
OutputDir=..\output
OutputBaseFilename=Auralis_Windows_v1.0.1_Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
CreateAppDir=no
Uninstallable=no
DisableProgramGroupPage=yes
AllowNoIcons=yes

[Files]
Source: "..\payload\*"; DestDir: "{tmp}\auralis"; Flags: ignoreversion recursesubdirs createallsubdirs deleteafterinstall
Source: "install-auralis.ps1"; DestDir: "{tmp}\auralis"; Flags: ignoreversion deleteafterinstall

[Code]
function InitializeSetup(): Boolean;
begin
  Result := MsgBox(
    'This installer installs a Windows UWP app package (MSIX/AppX) and adds its ' +
    'SELF-SIGNED DEVELOPMENT certificate to this PC''s Trusted People certificate store.' + #13#10#13#10 +
    'Only continue if you trust this build and understand it is a development preview.' + #13#10#13#10 +
    'Continue with Auralis installation?',
    mbConfirmation, MB_YESNO) = IDYES;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ExitCode: Integer;
  OK: Boolean;
  Command: String;
begin
  if CurStep = ssPostInstall then
  begin
    Command := '-NoProfile -ExecutionPolicy Bypass -File "' +
      ExpandConstant('{tmp}\auralis\install-auralis.ps1') +
      '" -PayloadRoot "' + ExpandConstant('{tmp}\auralis') + '"';
    OK := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      Command, '', SW_SHOW, ewWaitUntilTerminated, ExitCode);
    if (not OK) or (ExitCode <> 0) then
    begin
      MsgBox('Auralis could not be installed. A detailed error report was saved to:' + #13#10 + #13#10 +
        ExpandConstant('{commonappdata}\Auralis\install-error.txt') + #13#10 + #13#10 +
        'Open that file in Notepad and copy the error message to troubleshoot. ' +
        'The application was not confirmed installed.', mbError, MB_OK);
    end;
  end;
end;
