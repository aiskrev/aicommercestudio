<#
.SYNOPSIS
  Stops only what the mobile scripts started: tools container, isolated API, emulator.
.PARAMETER RemoveData
  Also deletes the isolated test database, its settings file and the installed packages.
#>
param([switch]$RemoveData)
. "$PSScriptRoot/_common.ps1"
Assert-Docker
if (docker ps -aq -f "name=^$Tools$") { docker rm -f $Tools | Out-Null; Write-Host "Tools container stopped." }
if (Test-Path $ApiEnv) {
    if ($RemoveData) { Invoke-Compose down --volumes; Remove-Item $ApiEnv } else { Invoke-Compose down }
    Write-Host "Isolated API stopped."
}
if ($RemoveData -and (docker volume ls -q -f "name=^$Modules$")) { docker volume rm $Modules | Out-Null }
$pidFile = Join-Path $App "artifacts\emulator.pid"
if (Test-Path $pidFile) {
    $id = [int](Get-Content $pidFile)
    # The number may have been reused by another program since.
    if (Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like "emulator*" -or $_.ProcessName -like "qemu*" }) { Stop-Process -Id $id; Write-Host "Emulator stopped." }
    Remove-Item $pidFile
}
