[Setup]
AppId=InteractiveArtifacts.IAPlayer
AppName=IA Player
AppVersion=0.4.0 Beta 2
VersionInfoVersion=0.4.0.9
AppPublisher=Interactive Artifacts
AppPublisherURL=https://iafiles.com/
AppSupportURL=https://github.com/arzuhuseyn/interactive-artifacts/issues
DefaultDirName={localappdata}\Programs\IA Player
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
ChangesAssociations=yes
WizardStyle=modern
UninstallDisplayIcon={app}\IA.ico
SetupIconFile=..\.build\windows\IA Player\IA.ico
OutputDir=..\.build\releases
OutputBaseFilename=IA-Player-0.4.0-beta.2-Windows-x64-Setup
Compression=lzma2/fast
SolidCompression=yes

[Files]
Source: "..\.build\windows\IA Player\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\IA Player"; Filename: "{app}\IA Player.exe"; IconFilename: "{app}\IA.ico"; AppUserModelID: "IA.Player"

[Registry]
Root: HKCU; Subkey: "Software\Classes\IA.Player.Document"; ValueType: string; ValueData: "Interactive Artifact"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\IA.Player.Document\DefaultIcon"; ValueType: string; ValueData: """{app}\IA.ico"",0"
Root: HKCU; Subkey: "Software\Classes\IA.Player.Document\shell\open\command"; ValueType: string; ValueData: """{app}\IA Player.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\.ia\OpenWithProgids"; ValueType: string; ValueName: "IA.Player.Document"; ValueData: ""; Flags: uninsdeletevalue uninsdeletekeyifempty
