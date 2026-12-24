# Shared settings of the mobile scripts. Dot-sourced, never run directly.
$ErrorActionPreference = "Stop"
$script:Root = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
$script:App = Join-Path $Root "apps/mobile"
$script:ApiProject = "aics-mobile-api"
$script:ApiEnv = Join-Path $App ".env.local-api"
$script:Tools = "aics-mobile-tools"          # container with Node for tests and Metro
$script:Modules = "aics-mobile-node-modules" # its node_modules (Linux binaries, so not in the Windows folder)
$script:NodeImage = "node:22-alpine"
$script:AndroidHome = if ($env:AICS_ANDROID_HOME) { $env:AICS_ANDROID_HOME } else { "D:\Android" }
$script:Avd = "aics_pixel_api36"

function Assert-Docker {
    docker info --format "{{.ServerVersion}}" 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Docker Desktop is not running. Start it and try again." }
}
function Invoke-Compose { # compose for the isolated API only
    docker compose --project-directory $Root -p $ApiProject --env-file $ApiEnv -f (Join-Path $Root "docker-compose.yml") -f (Join-Path $App "docker-compose.api.yml") @args
    if ($LASTEXITCODE -ne 0) { throw "docker compose failed ($LASTEXITCODE)." }
}
function Start-Tools {
    Assert-Docker
    if (-not (docker ps -q -f "name=^$Tools$")) {
        docker rm -f $Tools 2>$null | Out-Null
        docker run -d --init --name $Tools --cpus 4 --memory 8g -p "127.0.0.1:8081:8081" -v "${Root}:/repo" -v "${Modules}:/repo/apps/mobile/node_modules" -w /repo/apps/mobile -e EXPO_NO_TELEMETRY=1 -e CI=1 $NodeImage sleep infinity | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "The tools container did not start." }
    }
}
function Invoke-Tools([string]$Command) {
    docker exec $Tools sh -c $Command
    if ($LASTEXITCODE -ne 0) { throw "Failed: $Command" }
}
function Get-Adb {
    $adb = Join-Path $AndroidHome "platform-tools\adb.exe"
    if (-not (Test-Path $adb)) { throw "adb.exe is not in $AndroidHome. See docs/mobile/START_WINDOWS_BG.md." }
    return $adb
}
