<#
.SYNOPSIS
  Runs the native end-to-end flows (Maestro) on the installed preview app. Results go to apps/mobile/evidence.
#>
param([string]$Device = "emulator-5580", [string]$Flow = "")
. "$PSScriptRoot/_common.ps1"
$maestro = Join-Path $AndroidHome "maestro\bin\maestro.bat"
if (-not (Test-Path $maestro)) { throw "Maestro is not in $AndroidHome. Run setup-android.ps1." }
$env:JAVA_HOME = Join-Path $AndroidHome "jdk-17"; $env:MAESTRO_CLI_NO_ANALYTICS = "1"; $env:JAVA_TOOL_OPTIONS = "-Dfile.encoding=UTF-8"; $env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = "true"; $env:MAESTRO_DRIVER_STARTUP_TIMEOUT = "240000"
$env:PATH = "$AndroidHome\platform-tools;$env:JAVA_HOME\bin;$env:PATH"
$out = Join-Path $App "evidence\android-e2e"
New-Item -ItemType Directory -Force $out | Out-Null
$target = Join-Path $App ("e2e" + $(if ($Flow) { "\$Flow.yaml" } else { "" }))
Push-Location $out
try { & $maestro --device $Device test --format junit --output "$out\report.xml" $target } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw "An end-to-end flow failed. See $out." }
