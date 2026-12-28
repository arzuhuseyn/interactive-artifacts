# Per-user Open With registration. Preserve the user's chosen default.
$ErrorActionPreference = 'Stop'
$player = Join-Path $PSScriptRoot 'IA Player.exe'
if (!(Test-Path -LiteralPath $player -PathType Leaf)) { throw 'IA Player.exe missing' }
$classes = 'HKCU:\Software\Classes'
$command = Join-Path $classes 'IA.Player.Document\shell\open\command'
New-Item -Path $command -Force | Out-Null
Set-Item -Path $command -Value ('"' + $player + '" "%1"')
$openWith = Join-Path $classes '.ia\OpenWithProgids'
New-Item -Path $openWith -Force | Out-Null
New-ItemProperty -Path $openWith -Name 'IA.Player.Document' -PropertyType String -Value '' -Force | Out-Null
