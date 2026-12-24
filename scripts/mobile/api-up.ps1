<#
.SYNOPSIS
  Starts an isolated API with its own empty test database on http://127.0.0.1:8400 for the mobile app.
.DESCRIPTION
  Settings come from .env.example with random secrets (apps/mobile/.env.local-api, ignored by Git).
  AI_PROVIDER=mock, no e-mail, no CRM. The main .env and the main stack are not read or changed.
#>
param([int]$Port = 8400)
. "$PSScriptRoot/_common.ps1"
Assert-Docker
$env:MOBILE_API_PORT = $Port
if (-not (Test-Path $ApiEnv)) {
    $hex = { param($n) $b = New-Object byte[] $n; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString("x2") }) }
    $text = [System.IO.File]::ReadAllText((Join-Path $Root ".env.example"))
    $text = $text -replace "(?m)^POSTGRES_PASSWORD=.*$", "POSTGRES_PASSWORD=$(& $hex 18)" -replace "(?m)^SECRET_KEY=.*$", "SECRET_KEY=$(& $hex 32)" -replace "(?m)^ADMIN_BOOTSTRAP_PASSWORD=.*$", "ADMIN_BOOTSTRAP_PASSWORD=Adm-$(& $hex 10)-X9" -replace "(?m)^SEED_SAMPLE_DATA=.*$", "SEED_SAMPLE_DATA=false"
    foreach ($line in "AI_PROVIDER=mock", "EMAIL_PROVIDER=disabled", "CRM_PROVIDER=", "AUTOMATION_WEBHOOK_URL=", "BILLING_PROVIDER=disabled") {
        $key = $line.Split("=")[0]
        $text = $text -replace "(?m)^$key=.*$", $line
    }
    [System.IO.File]::WriteAllText($ApiEnv, $text, (New-Object System.Text.UTF8Encoding $false))
}
Invoke-Compose up -d --build --wait db api
Write-Host "API: http://127.0.0.1:$Port/api/health/ready  (emulator: http://10.0.2.2:$Port)" -ForegroundColor Green
Write-Host "Stop it with .\scripts\mobile\stop.ps1"
