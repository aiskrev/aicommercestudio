<#
.SYNOPSIS
  Unpacks adb, the Android emulator with Android 16, Java 17 and Maestro into one folder. No installer, no PATH change.
.PARAMETER AcceptAndroidLicense
  Required: accepts https://developer.android.com/studio/terms in your name. About 3 GB from Google, Microsoft, GitHub.
#>
param([switch]$AcceptAndroidLicense)
. "$PSScriptRoot/_common.ps1"
if (-not $AcceptAndroidLicense) { throw "Read https://developer.android.com/studio/terms and add -AcceptAndroidLicense. About 3 GB will be downloaded to $AndroidHome." }
$ProgressPreference = "SilentlyContinue"
$temp = New-Item -ItemType Directory -Force (Join-Path $AndroidHome "download")
$google = "https://dl.google.com/android/repository"

function Get-Checksum([string]$Index, [string]$File) { # Google publishes a SHA-1 for every package
    $xml = (Invoke-WebRequest "$google/$Index" -UseBasicParsing).Content
    if ($xml -is [byte[]]) { $xml = [System.Text.Encoding]::UTF8.GetString($xml) }
    $match = [regex]::Match($xml, "<checksum[^>]*>([0-9a-f]{40})</checksum>\s*<url>$([regex]::Escape($File))</url>")
    if (-not $match.Success) { throw "$File is no longer in Google's list. Update the version in setup-android.ps1." }
    return $match.Groups[1].Value
}
function Expand-Package([string]$Url, [string]$To, [string]$Algorithm, [string]$Hash) {
    if (Test-Path $To) { Write-Host "Already there: $To"; return }
    $zip = Join-Path $temp ([System.IO.Path]::GetFileName($Url))
    Write-Host "Downloading $Url"
    Invoke-WebRequest $Url -OutFile $zip -UseBasicParsing
    if ($Hash -and (Get-FileHash $zip -Algorithm $Algorithm).Hash -ne $Hash) { Remove-Item $zip; throw "Wrong checksum: $Url" }
    $parts = "$To.unpack"
    Expand-Archive $zip $parts -Force
    New-Item -ItemType Directory -Force (Split-Path $To) | Out-Null
    $inner = @(Get-ChildItem $parts)
    if ($inner.Count -eq 1 -and $inner[0].PSIsContainer) { Move-Item $inner[0].FullName $To; Remove-Item $parts } else { Move-Item $parts $To }
    Remove-Item $zip
}
Expand-Package "$google/platform-tools_r37.0.3-win.zip" "$AndroidHome\platform-tools" SHA1 (Get-Checksum "repository2-3.xml" "platform-tools_r37.0.3-win.zip")
Expand-Package "$google/emulator-windows_x64-16970787.zip" "$AndroidHome\emulator" SHA1 (Get-Checksum "repository2-3.xml" "emulator-windows_x64-16970787.zip")
Expand-Package "$google/sys-img/google_apis/x86_64-36_r07.zip" "$AndroidHome\system-images\android-36\google_apis\x86_64" SHA1 (Get-Checksum "sys-img/google_apis/sys-img2-3.xml" "x86_64-36_r07.zip")
$jdk = "https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip"
$sum = (Invoke-WebRequest "$jdk.sha256sum.txt" -UseBasicParsing).Content
if ($sum -is [byte[]]) { $sum = [System.Text.Encoding]::ASCII.GetString($sum) }
Expand-Package $jdk "$AndroidHome\jdk-17" SHA256 ($sum -split "\s+")[0]
Expand-Package "https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.14.0/maestro.zip" "$AndroidHome\maestro" SHA256 "8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500"

# Only the stable channel: newer adb/emulator builds are under a different licence (SDK Preview).
# The virtual phone: 1080 x 2400, Android 16.
$home_ = Join-Path $AndroidHome "avd"
$dir = Join-Path $home_ "$Avd.avd"
New-Item -ItemType Directory -Force $dir | Out-Null
Set-Content "$home_\$Avd.ini" "avd.ini.encoding=UTF-8`npath=$dir`ntarget=android-36" -Encoding ascii
Set-Content "$dir\config.ini" @"
AvdId=$Avd
abi.type=x86_64
hw.cpu.arch=x86_64
hw.cpu.ncore=4
hw.ramSize=3072
hw.lcd.density=420
hw.lcd.width=1080
hw.lcd.height=2400
hw.keyboard=yes
hw.gpu.enabled=yes
hw.gpu.mode=auto
disk.dataPartition.size=4G
image.sysdir.1=system-images\android-36\google_apis\x86_64\
tag.id=google_apis
PlayStore.enabled=false
"@ -Encoding ascii
Write-Host "Ready. Next: .\scripts\mobile\emulator.ps1" -ForegroundColor Green
