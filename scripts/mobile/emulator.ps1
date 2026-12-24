<#
.SYNOPSIS
  Starts the project's Android emulator and waits until it is ready. Only this emulator is stopped by stop.ps1.
#>
param([switch]$NoWindow, [switch]$Wipe, [string]$Language = "bg-BG")
. "$PSScriptRoot/_common.ps1"
$adb = Get-Adb
$exe = Join-Path $AndroidHome "emulator\emulator.exe"
if (-not (Test-Path $exe)) { throw "The emulator is not in $AndroidHome. Run setup-android.ps1." }
$env:ANDROID_HOME = $AndroidHome; $env:ANDROID_SDK_ROOT = $AndroidHome; $env:ANDROID_AVD_HOME = Join-Path $AndroidHome "avd"
$arguments = @("-avd", $Avd, "-port", "5580", "-no-snapshot", "-no-boot-anim", "-no-metrics", "-gpu", "host", "-change-locale", $Language) # software drawing makes the system interface hang
if ($NoWindow) { $arguments += "-no-window" }
if ($Wipe) { $arguments += "-wipe-data" }
New-Item -ItemType Directory -Force (Join-Path $App "artifacts") | Out-Null
$process = Start-Process $exe -ArgumentList $arguments -PassThru
Set-Content (Join-Path $App "artifacts\emulator.pid") $process.Id
$until = (Get-Date).AddMinutes(5)
do {
    Start-Sleep 3
    if ($process.HasExited) { throw "The emulator closed (code $($process.ExitCode))." }
    $ready = & $adb -s emulator-5580 shell getprop sys.boot_completed 2>$null
} until ("$ready".Trim() -eq "1" -or (Get-Date) -gt $until)
if ("$ready".Trim() -ne "1") { throw "The emulator did not start within 5 minutes." }
Write-Host "Emulator ready: emulator-5580" -ForegroundColor Green
