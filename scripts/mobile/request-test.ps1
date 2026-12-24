<#
.SYNOPSIS
  Sends synthetic requests from the native app to the isolated API and compares them with the database rows.
.DESCRIPTION
  Uses the development variant: the same direct sending and online costs as the public one, but a local server.
  It never touches the real site. Needs: api-up.ps1, emulator.ps1, build-apk.ps1 -Variant development.
#>
param([string]$Device = "emulator-5580", [string]$Apk = "aics-development-0.1.0-1-release.apk")
. "$PSScriptRoot/_common.ps1"
$env:JAVA_HOME = Join-Path $AndroidHome "jdk-17"; $env:MAESTRO_CLI_NO_ANALYTICS = "1"; $env:JAVA_TOOL_OPTIONS = "-Dfile.encoding=UTF-8"; $env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = "true"; $env:MAESTRO_DRIVER_STARTUP_TIMEOUT = "240000"
$env:PATH = "$AndroidHome\platform-tools;$env:JAVA_HOME\bin;$env:PATH"; $env:MOBILE_API_PORT = "8400"
$out = Join-Path $App "evidence\requests"; New-Item -ItemType Directory -Force $out | Out-Null
$api = "$ApiProject-api-1"; $script:failed = 0
function Flow([string]$Name, [string]$Mark) {
    & "$AndroidHome\maestro\bin\maestro.bat" --device $Device test -e "MARK=$Mark" --test-output-dir "$out\$Name-$Mark" "$App\e2e\local\$Name.yaml" *> "$out\$Name-$Mark.txt"
    $ok = $LASTEXITCODE -eq 0; Result "flow $Name ($Mark)" $ok
    if (-not $ok) { throw "The next steps need this one. See $out\$Name-$Mark.txt" }
}
function Rows([string]$Mark) { # reference, type, service, locale, name, company, e-mail, status of the consent
    @(docker exec "$ApiProject-db-1" sh -c "psql -U `$POSTGRES_USER -d `$POSTGRES_DB -At -c `"select upper(left(replace(id::text,'-',''),8)), inquiry_type, service, locale, name, company, email from leads where message like '%$Mark%'`"" | Where-Object { $_ })
}
function Result([string]$What, [bool]$Ok) { Write-Host ("{0}  {1}" -f $(if ($Ok) { "PASS" } else { "FAIL" }), $What); if (-not $Ok) { $script:failed++ } }

adb -s $Device install -r (Join-Path $App "artifacts\$Apk") | Select-Object -Last 1
$one = "mark" + (Get-Random -Minimum 100000 -Maximum 999999); $two = "mark" + (Get-Random -Minimum 100000 -Maximum 999999)

Flow "fill" $one
Flow "back" $one
Result "nothing is recorded before Send" ((Rows $one).Count -eq 0)
Flow "send" $one
$rows = @(Rows $one); $rows | ForEach-Object { Write-Host "      row: $_" }
Result "two quick taps make exactly one row" ($rows.Count -eq 1)
$log = Get-ChildItem "$out\send-$one" -Recurse -Filter maestro.log | Select-Object -First 1
$shown = if ($log -and (Get-Content $log -Raw) -match "JsConsole: REFERENCE ([0-9A-F]{6,})") { $Matches[1] }
Result "the number on the screen ($shown) is the number of the row" ($rows.Count -eq 1 -and $shown -and $rows[0].StartsWith($shown))

Flow "fill" $two
docker pause $api | Out-Null
try { Flow "unknown" $two } finally { docker unpause $api | Out-Null }
Start-Sleep 10
$rows = @(Rows $two); Result "no answer: at most one row, no repeat ($($rows.Count))" ($rows.Count -le 1)
$log = docker logs $api 2>&1 | Out-String
Result "no contact details or text in the server log" (-not ($log -match "mobile-test@example.com|$one|$two|Test Person"))
if ($failed) { throw "$failed check(s) failed. See $out." }
