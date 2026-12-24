<#
.SYNOPSIS
  Installs the newest built APK on the emulator, or on a phone connected by USB with -Device <serial from adb devices>.
#>
param([string]$Device = "emulator-5580", [string]$Apk)
. "$PSScriptRoot/_common.ps1"
$adb = Get-Adb
if (-not $Apk) { $Apk = (Get-ChildItem (Join-Path $App "artifacts\*.apk") | Sort-Object LastWriteTime | Select-Object -Last 1).FullName }
if (-not $Apk) { throw "No APK yet. Run build-apk.ps1." }
& $adb -s $Device install -r $Apk
if ($LASTEXITCODE -ne 0) { throw "The installation failed." }
