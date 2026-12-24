<#
.SYNOPSIS
  Signs the production app (.apk for the site, .aab for Google Play) with the owner's key. Run it yourself: the
  password is typed into the Java tool in this window. It is not saved, printed or passed on a command line.
.DESCRIPTION
  Every later version must be signed with the same key. Without the key file or its password nobody can update the
  installed app; people would have to remove it, together with the projects in it. Keep a second copy elsewhere.
.PARAMETER Keystore
  Where the key file is kept. Outside the repository.
.PARAMETER NewKey
  Needed once. Creates the key. Stops if the file already exists.
#>
param(
    [Parameter(Mandatory)][string]$File,
    [string]$Keystore = (Join-Path $HOME "aics-app-key.p12"),
    [switch]$NewKey
)
. "$PSScriptRoot/_common.ps1"
$bin = Join-Path $AndroidHome "jdk-17\bin"
$apksigner = Join-Path $AndroidHome "apksigner.jar"
$File = (Resolve-Path $File).Path
$kind = [IO.Path]::GetExtension($File)
if ($kind -notin ".apk", ".aab") { throw "Only .apk and .aab files are signed." }
$Keystore = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Keystore)
if ($Keystore.StartsWith([string]$Root, [StringComparison]::OrdinalIgnoreCase)) { throw "Keep the key outside the repository." }
if ($NewKey) {
    if (Test-Path $Keystore) { throw "There is already a key in $Keystore. It is never overwritten." }
    & "$bin\keytool.exe" -genkeypair -storetype PKCS12 -keystore $Keystore -alias aics -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=A.I. Commerce Studio"
    if ($LASTEXITCODE -ne 0) { throw "The key was not created." }
}
if (-not (Test-Path $Keystore)) { throw "No key in $Keystore. The first time add -NewKey." }
$signed = ($File -replace '(-unsigned)?\.(apk|aab)$', '') + "-signed$kind"
if ($kind -eq ".apk") {
    # The tool comes from the Android build image, so nothing new is downloaded.
    if (-not (Test-Path $apksigner)) {
        docker run --rm -v "${AndroidHome}:/out" --entrypoint sh aics-mobile-android -c 'cp $(ls -d $ANDROID_HOME/build-tools/* | tail -1)/lib/apksigner.jar /out/'
        if ($LASTEXITCODE -ne 0) { throw "The signing tool was not copied." }
    }
    & "$bin\java.exe" -jar $apksigner sign --v4-signing-enabled false --ks $Keystore --ks-key-alias aics --out $signed $File
    if ($LASTEXITCODE -ne 0) { throw "The app was not signed." }
    & "$bin\java.exe" -jar $apksigner verify --print-certs $signed | Select-String "certificate (DN|SHA-256)"
} else {
    & "$bin\jarsigner.exe" -keystore $Keystore -sigalg SHA256withRSA -digestalg SHA-256 -signedjar $signed $File aics
    if ($LASTEXITCODE -ne 0) { throw "The bundle was not signed." }
    & "$bin\jarsigner.exe" -verify $signed | Select-Object -First 3
}
if ($LASTEXITCODE -ne 0) { throw "The signature is not valid." }
Write-Host "`nFile:    $signed`nBytes:   $((Get-Item $signed).Length)`nSHA-256: $((Get-FileHash $signed -Algorithm SHA256).Hash.ToLower())" -ForegroundColor Green
