<#
.SYNOPSIS
  Checks the signed production .apk before it is published, and runs the main flows with it on the emulator.
.DESCRIPTION
  Run it after sign-release.ps1. Needs: emulator.ps1. The flows work without network and send nothing.
  The file has ARM code only and the emulator has an Intel processor. Android translates the code, but the app looks
  for its libraries under the processor of the device, so they are copied from the same file to where it looks.
  The app itself is not changed. A phone does not need this.
#>
param(
    [Parameter(Mandatory)][string]$File,
    [string[]]$Flows = @("01-first-flow", "02-brief-and-share", "06-contacts-android"),
    [string]$Device = "emulator-5580"
)
. "$PSScriptRoot/_common.ps1"
if ($Device -notlike "emulator-*") { throw "Only for the emulator: the installed app and the projects in it are removed." }
$adb = Get-Adb; $id = "com.aicommercestudio.mobile"; $File = (Resolve-Path $File).Path; $script:failed = 0
$env:JAVA_HOME = Join-Path $AndroidHome "jdk-17"; $env:MAESTRO_CLI_NO_ANALYTICS = "1"; $env:JAVA_TOOL_OPTIONS = "-Dfile.encoding=UTF-8"; $env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = "true"; $env:MAESTRO_DRIVER_STARTUP_TIMEOUT = "240000"
$env:PATH = "$AndroidHome\platform-tools;$env:JAVA_HOME\bin;$env:PATH"
function Result([string]$What, [bool]$Ok) { Write-Host ("{0}  {1}" -f $(if ($Ok) { "PASS" } else { "FAIL" }), $What); if (-not $Ok) { $script:failed++ } }
function Contents([string]$Apk) { # name and checksum of every file inside, without the signature
    $zip = [IO.Compression.ZipFile]::OpenRead($Apk)
    try { ($zip.Entries | Where-Object FullName -notmatch '^META-INF/(MANIFEST\.MF|\w+\.(SF|RSA))$' | ForEach-Object { "$($_.FullName) $($_.Crc32)" } | Sort-Object) -join "`n" } finally { $zip.Dispose() }
}

# The file
$signer = & "$env:JAVA_HOME\bin\java.exe" -jar "$AndroidHome\apksigner.jar" verify --print-certs $File 2>&1 | Out-String
Result "the signature is valid" ($LASTEXITCODE -eq 0)
Result "it is not the public test signature" ($signer -match "certificate DN" -and $signer -notmatch "Android Debug")
$unsigned = $File -replace '-signed\.apk$', '-unsigned.apk'
Result "the same contents as $(Split-Path $unsigned -Leaf)" ($unsigned -ne $File -and (Test-Path $unsigned) -and (Contents $File) -ceq (Contents $unsigned))
if ($failed) { throw "Do not publish this file." }

# The app
$until = (Get-Date).AddMinutes(5) # a busy computer: the system of the emulator may still be starting
while (-not ("$(& $adb -s $Device shell pm path android 2>&1)" -match "package:")) { if ((Get-Date) -gt $until) { throw "The emulator does not answer. Start it again with emulator.ps1." }; Start-Sleep 5 }
& $adb -s $Device uninstall $id | Out-Null # a file with another signature is not installed over it
& $adb -s $Device install $File | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { throw "The installation failed." }
$libraries = Join-Path ([IO.Path]::GetTempPath()) "aics-arm-$PID"; New-Item -ItemType Directory $libraries | Out-Null
$zip = [IO.Compression.ZipFile]::OpenRead($File)
try { $zip.Entries | Where-Object FullName -like "lib/arm64-v8a/*.so" | ForEach-Object { [IO.Compression.ZipFileExtensions]::ExtractToFile($_, (Join-Path $libraries $_.Name)) } } finally { $zip.Dispose() }
& $adb -s $Device root | Out-Null; Start-Sleep 3; & $adb -s $Device wait-for-device
& $adb -s $Device push $libraries /data/local/tmp/aics-arm | Select-Object -Last 1
Remove-Item -Recurse $libraries
& $adb -s $Device shell ('D=$(dirname $(pm path ' + $id + ' | cut -d: -f2)); mkdir -p $D/lib/arm64; cp /data/local/tmp/aics-arm/*.so $D/lib/arm64/; rm -r /data/local/tmp/aics-arm; chown -R system:system $D/lib; chmod 755 $D/lib $D/lib/arm64 $D/lib/arm64/*; restorecon -R $D 2>/dev/null')

# The flows, written for the preview version
$out = Join-Path $App "evidence\signed"; if (Test-Path $out) { Remove-Item -Recurse $out }
Copy-Item -Recurse (Join-Path $App "e2e") "$out\e2e"
Get-ChildItem "$out\e2e" -Recurse -Filter *.yaml | ForEach-Object { Set-Content $_ ((Get-Content $_ -Raw) -replace 'com\.aicommercestudio\.mobile\.preview', $id) -NoNewline }
& $adb -s $Device logcat -b crash -c
try {
    foreach ($flow in $Flows) {
        foreach ($attempt in 1..3) {
            & $adb -s $Device shell cmd connectivity airplane-mode enable
            & "$AndroidHome\maestro\bin\maestro.bat" --device $Device test --test-output-dir "$out\$flow-$attempt" "$out\e2e\$flow.yaml" *> "$out\$flow-$attempt.txt"
            $ok = $LASTEXITCODE -eq 0
            # Repeated only when the tool lost the emulator before a check could fail, never after a failed check
            if ($ok -or (Select-String -Quiet -CaseSensitive "FAILED" "$out\$flow-$attempt.txt")) { break }
            Write-Host "      the test tool stopped by itself (attempt $attempt)"
        }
        Result "flow $flow" $ok
    }
} finally { & $adb -s $Device shell cmd connectivity airplane-mode disable }
Result "no crash of the app" (-not (& $adb -s $Device logcat -d -b crash | Select-String $id -SimpleMatch))
if ($failed) { throw "$failed check(s) failed. See $out." }
