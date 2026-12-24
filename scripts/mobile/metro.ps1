<#
.SYNOPSIS
  Starts Metro for the debug app: for the emulator, or for a phone on a USB cable with -Usb.
.DESCRIPTION
  Everything listens on this computer only. With -Usb the phone reaches Metro and the local API through the cable
  (adb reverse), so no port is opened in the home network.
#>
param([switch]$Usb, [string]$Device)
. "$PSScriptRoot/_common.ps1"
Assert-Docker
$name = "10.0.2.2"
if ($Usb) {
    $name = "127.0.0.1"
    $adb = Get-Adb
    $target = if ($Device) { @("-s", $Device) } else { @("-d") }
    foreach ($port in 8081, 8400) {
        & $adb @target reverse "tcp:$port" "tcp:$port"
        if ($LASTEXITCODE -ne 0) { throw "No phone on the cable. Turn on USB debugging and allow this computer." }
    }
}
docker rm -f $Tools 2>$null | Out-Null
Write-Host "Metro for http://${name}:8081. Stop with Ctrl+C." -ForegroundColor Green
docker run --rm -it --init --name $Tools --cpus 4 --memory 8g -p "127.0.0.1:8081:8081" -v "${Root}:/repo" -v "${Modules}:/repo/apps/mobile/node_modules" -w /repo/apps/mobile -e EXPO_NO_TELEMETRY=1 -e APP_VARIANT=development -e "MOBILE_API_URL=http://${name}:8400" -e "REACT_NATIVE_PACKAGER_HOSTNAME=$name" $NodeImage sh -c "test -x node_modules/.bin/expo || npm ci --no-audit --no-fund; npx expo start --port 8081"
