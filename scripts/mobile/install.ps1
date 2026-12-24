<#
.SYNOPSIS
  Installs the exact packages from apps/mobile/package-lock.json in a Linux container (no Node needed on Windows).
#>
. "$PSScriptRoot/_common.ps1"
Start-Tools
Invoke-Tools "npm ci --no-audit --no-fund"
