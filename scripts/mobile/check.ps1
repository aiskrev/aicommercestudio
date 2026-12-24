<#
.SYNOPSIS
  All checks of the mobile app: shared code, lint, types, unit and screen tests, Expo packages, both bundles.
.PARAMETER Integration
  Also sends one test request to the isolated API (start it with api-up.ps1).
#>
param([switch]$Integration, [int]$Port = 8400)
. "$PSScriptRoot/_common.ps1"
Start-Tools
if ((docker exec $Tools sh -c "test -x node_modules/.bin/expo && echo yes") -ne "yes") { Invoke-Tools "npm ci --no-audit --no-fund" }
Invoke-Tools "npm run --silent check"
Invoke-Tools "npm run --silent check:scripts"
Invoke-Tools "npx expo install --check"
Invoke-Tools "npm run --silent bundle:android && npm run --silent bundle:ios"
if ($Integration) { Invoke-Tools "MOBILE_API_URL=http://host.docker.internal:$Port npx jest api.integration" }
Write-Host "All mobile checks passed. The iOS bundle is JavaScript only, not a tested iPhone build." -ForegroundColor Green
