<#
.SYNOPSIS
  Checks what this computer has for the mobile app. Changes and downloads nothing.
#>
. "$PSScriptRoot/_common.ps1"
$ok = $true
function Show([string]$Name, [bool]$Found, [string]$Detail, [bool]$Needed = $true) {
    if (-not $Found -and $Needed) { $script:ok = $false }
    Write-Host ("{0,-9} {1,-28} {2}" -f $(if ($Found) { "OK" } elseif ($Needed) { "MISSING" } else { "optional" }), $Name, $Detail)
}
$docker = docker info --format "{{.ServerVersion}}" 2>$null
Show "Docker Desktop" ($LASTEXITCODE -eq 0) "$docker"
Show "PowerShell" $true "$($PSVersionTable.PSVersion)"
$drive = Get-PSDrive -Name (Split-Path $Root -Qualifier).TrimEnd(":")
Show "Free disk space (25 GB)" ($drive.Free -gt 25GB) ("{0:N0} GB on {1}:" -f ($drive.Free / 1GB), $drive.Name)
$image = docker images -q aics-mobile-android 2>$null
Show "Android build image" ([bool]$image) "for the APK: build-apk.ps1"
Show "adb" (Test-Path "$AndroidHome\platform-tools\adb.exe") "$AndroidHome (setup-android.ps1)" $false
Show "Android emulator" (Test-Path "$AndroidHome\emulator\emulator.exe") "$AndroidHome (setup-android.ps1)" $false
Show "Maestro" (Test-Path "$AndroidHome\maestro\bin\maestro.bat") "native end-to-end tests" $false
Show "Windows Hypervisor Platform" (Test-Path "$env:WINDIR\System32\WinHvPlatform.dll") "speeds up the emulator" $false
foreach ($port in 8081, 8400) {
    $used = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    Write-Host ("{0,-9} {1,-28} {2}" -f "info", "port $port", $(if ($used) { "in use" } else { "free" }))
}
if (-not $ok) { exit 1 }
