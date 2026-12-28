# Use a disposable Windows CI account, never the developer's desktop.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Requires a disposable CI runner' }
$setup = (Resolve-Path '.build/releases/IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe').Path
$dir = Join-Path $env:LOCALAPPDATA 'Programs\IA Player'
$program = Join-Path $dir 'IA Player.exe'
$key = 'HKCU:\Software\Classes\IA.Player.Document\shell\open\command'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'IA Player.lnk'
function Invoke-Setup([string]$Path) {
    $result = Start-Process -FilePath $Path -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER' -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "Setup exited with $($result.ExitCode)" }
}
if (Test-Path $dir) { throw 'Installation directory already exists' }
Invoke-Setup $setup
try {
    if (!(Test-Path $shortcut)) { throw 'Missing shortcut' }
    if ((Get-Item $key).GetValue('') -ne ('"' + $program + '" "%1"')) { throw 'Incorrect Open With command' }
    if ((Get-FileHash $program).Hash -ne (Get-FileHash '.build/windows/IA Player/IA Player.exe').Hash) { throw 'Player mismatch' }
    $env:IA_SMOKE_SOURCE = $dir
    node windows/smoke.cjs
    if ($LASTEXITCODE -ne 0) { throw 'Installed build failed playback' }
} finally {
    Invoke-Setup (Join-Path $dir 'unins000.exe')
}
if ((Test-Path $key) -or (Test-Path $shortcut) -or (Test-Path $program)) { throw 'Incomplete removal' }
Write-Host 'PASS per-user setup, shortcut, Open With, installed payload and removal'
