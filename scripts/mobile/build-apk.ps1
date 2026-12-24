<#
.SYNOPSIS
  Builds the Android app in Docker and prints the file, size and SHA-256.
.DESCRIPTION
  preview + release = the APK for testing on a phone: works without a computer, signed with the public Android debug key,
  so it is not for Google Play. production runs scripts/check-release.mjs first and refuses unconfirmed values.
.PARAMETER AcceptAndroidLicense
  Needed once. Downloads Google's Android SDK and accepts its licence in your name:
  https://developer.android.com/studio/terms
#>
param(
    [ValidateSet("development", "preview", "production")][string]$Variant = "preview",
    [ValidateSet("apk", "aab")][string]$Kind = "apk",
    [switch]$DebugBuild,
    [switch]$AcceptAndroidLicense,
    [int]$Cpus = 6
)
. "$PSScriptRoot/_common.ps1"
Assert-Docker
$image = "aics-mobile-android"
if (-not (docker images -q $image)) {
    if (-not $AcceptAndroidLicense) { throw "First run: read https://developer.android.com/studio/terms and add -AcceptAndroidLicense. About 3 GB will be downloaded." }
    docker build --build-arg ACCEPT_ANDROID_LICENSE=yes -t $image -f (Join-Path $App "docker/android.Dockerfile") (Join-Path $App "docker")
    if ($LASTEXITCODE -ne 0) { throw "The build image failed." }
}
$mode = if ($DebugBuild) { "debug" } else { "release" }
$log = docker run --rm --init --name aics-mobile-build --cpus $Cpus --memory 12g -e "WORKERS=$Cpus" -v "${Root}:/repo" -v "aics-mobile-build:/work" -v "aics-mobile-gradle:/gradle" $image sh /repo/apps/mobile/docker/build-android.sh $Variant $Kind $mode | Tee-Object -Variable lines | ForEach-Object { Write-Host $_; $_ }
if ($LASTEXITCODE -ne 0) { throw "The build failed." }
$artifact = ($log | Where-Object { $_ -like "ARTIFACT *" } | Select-Object -Last 1) -split " "
Write-Host "`nFile:    $(Join-Path $App "artifacts\$($artifact[1])")`nBytes:   $($artifact[2])`nSHA-256: $($artifact[3])" -ForegroundColor Green
