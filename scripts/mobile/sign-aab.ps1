<#
.SYNOPSIS
  Signs the production bundle for Google Play with the owner's upload key. Run it yourself: the password is typed
  into the Java tool in this window. It is not saved, printed or passed on a command line.
.PARAMETER Keystore
  Where the key file is kept. Outside the repository. Make a second copy before the first upload.
.PARAMETER NewKey
  Needed once. Creates the key. Stops if the file already exists.
#>
param(
    [Parameter(Mandatory)][string]$Bundle,
    [string]$Keystore = (Join-Path $HOME "aics-upload-key.p12"),
    [switch]$NewKey
)
. "$PSScriptRoot/_common.ps1"
$bin = Join-Path $AndroidHome "jdk-17\bin"
$Bundle = (Resolve-Path $Bundle).Path
$Keystore = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Keystore)
if ($Keystore.StartsWith([string]$Root, [StringComparison]::OrdinalIgnoreCase)) { throw "Keep the key outside the repository." }
if ($NewKey) {
    if (Test-Path $Keystore) { throw "There is already a key in $Keystore. It is never overwritten." }
    & "$bin\keytool.exe" -genkeypair -storetype PKCS12 -keystore $Keystore -alias upload -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=A.I. Commerce Studio"
    if ($LASTEXITCODE -ne 0) { throw "The key was not created." }
}
if (-not (Test-Path $Keystore)) { throw "No key in $Keystore. The first time add -NewKey." }
$signed = $Bundle -replace '\.aab$', '-signed.aab'
& "$bin\jarsigner.exe" -keystore $Keystore -sigalg SHA256withRSA -digestalg SHA-256 -signedjar $signed $Bundle upload
if ($LASTEXITCODE -ne 0) { throw "The bundle was not signed." }
& "$bin\jarsigner.exe" -verify $signed | Select-Object -First 3
if ($LASTEXITCODE -ne 0) { throw "The signature is not valid." }
& "$bin\keytool.exe" -printcert -jarfile $signed | Select-String "SHA256:|Owner:"
Write-Host "`nFile:    $signed`nBytes:   $((Get-Item $signed).Length)`nSHA-256: $((Get-FileHash $signed -Algorithm SHA256).Hash.ToLower())" -ForegroundColor Green
