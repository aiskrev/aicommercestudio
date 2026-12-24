<#
.SYNOPSIS
  Runs the unchanged API and web suites (typecheck, lint, unit, protected content) on the isolated test stack.
.DESCRIPTION
  The API suite runs in independent parts at the same time. Every part has its own throwaway database in memory.
#>
param([ValidateSet("api", "web", "all")][string]$Suite = "all", [int]$Parts = 4)
. "$PSScriptRoot/_common.ps1"
Assert-Docker
if (-not (Test-Path $ApiEnv)) { throw "Run .\scripts\mobile\api-up.ps1 first." }
$logs = New-Item -ItemType Directory -Force (Join-Path $App "evidence\regression")
$jobs = @()
if ($Suite -ne "api") {
    Invoke-Compose --profile test build web-tests
    foreach ($step in "typecheck", "lint", "test") {
        $jobs += Start-ThreadJob -Name "web-$step" -ThrottleLimit 8 -ArgumentList $step, $PSScriptRoot, "$logs\web-$step.txt" -ScriptBlock {
            param($step, $here, $log); . "$here/_common.ps1"
            Invoke-Compose --profile test run --rm --no-deps -T web-tests npm run $step *> $log
        }
    }
}
if ($Suite -ne "web") {
    Invoke-Compose --profile test build api-tests
    $sets = @(1..$Parts | ForEach-Object { , [System.Collections.Generic.List[string]]::new() }); $sizes = [long[]]::new($Parts)
    foreach ($file in Get-ChildItem (Join-Path $Root "apps/api/tests/test_*.py") | Sort-Object Length -Descending) {
        $least = 0; for ($k = 1; $k -lt $Parts; $k++) { if ($sizes[$k] -lt $sizes[$least]) { $least = $k } }
        $sets[$least].Add("tests/$($file.Name)"); $sizes[$least] += $file.Length
    }
    for ($i = 0; $i -lt $Parts; $i++) {
        $jobs += Start-ThreadJob -Name "api-$($i + 1)" -ThrottleLimit 8 -ArgumentList ($i + 1), ($sets[$i] -join " "), $PSScriptRoot, "$logs\api-$($i + 1).txt" -ScriptBlock {
            param($n, $files, $here, $log); . "$here/_common.ps1"
            $db = "$ApiProject-testdb-$n"
            docker rm -f $db 2>$null | Out-Null
            docker run -d --name $db --network "${ApiProject}_default" --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=acs -e POSTGRES_PASSWORD=test-only -e POSTGRES_DB=acs postgres:17-alpine -c fsync=off -c full_page_writes=off | Out-Null
            try {
                for ($t = 0; $t -lt 60; $t++) { docker exec $db pg_isready -h 127.0.0.1 -U acs 2>$null | Out-Null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 1 }
                Invoke-Compose --profile test run --rm --no-deps -T -e "DATABASE_URL=postgresql+psycopg://acs:test-only@${db}:5432/acs" api-tests python -m pytest -q $files.Split(" ") *> $log
            } finally { docker rm -f $db 2>$null | Out-Null }
        }
    }
}
$jobs | Wait-Job | Out-Null
$failed = 0
foreach ($job in $jobs) {
    $state = if ($job.State -eq "Completed") { "PASS" } else { $failed++; "FAIL" }
    $last = Get-Content "$logs\$($job.Name).txt" -ErrorAction SilentlyContinue | Where-Object { $_ -match "passed|failed|Tests " } | Select-Object -Last 1
    Write-Host ("{0} {1,-14} {2}" -f $state, $job.Name, $last)
}
$jobs | Remove-Job -Force
if ($failed) { Write-Host "Full output: $logs"; exit 1 }
