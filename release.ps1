# Builds a signed installer, plus the latest.json file the app reads to find updates.
param(
    [string]$Notes = '',
    [string]$Key = "$env:USERPROFILE\.lifeos-keys\lifeos-updates.key",
    [string]$Google = "$env:USERPROFILE\.lifeos-google\client.json"
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path $Key)) { throw "The signing key was not found at $Key" }
if (-not (Test-Path $Google)) { throw "The Google client was not found at $Google, so this version could not sync" }

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if (-not (Select-String -Path src-tauri\Cargo.toml -Pattern "^version = `"$version`"" -Quiet)) {
    throw "package.json says $version, but src-tauri\Cargo.toml has a different version"
}

$env:TAURI_SIGNING_PRIVATE_KEY = $Key
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
Remove-Item Env:LIFEOS_RELEASES, Env:LIFEOS_GOOGLE -ErrorAction SilentlyContinue
$client = (Get-Content $Google -Raw | ConvertFrom-Json).installed
$env:LIFEOS_GOOGLE_ID = $client.client_id
$env:LIFEOS_GOOGLE_SECRET = $client.client_secret
# Keep the Windows user name of whoever builds this out of the published app.
$env:RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=~"
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw 'The build failed' }

$built = "src-tauri\target\release\bundle\nsis\Life OS_${version}_x64-setup.exe"
$out = "release\v$version"
New-Item -ItemType Directory -Force $out | Out-Null
$name = "LifeOS-$version-setup.exe"
Copy-Item $built "$out\$name" -Force
# The app sends iPhones to the newest release for this file, so every release needs it.
Copy-Item shortcut\Life-OS-steps.shortcut $out -Force
$json = @{
    version   = $version
    notes     = $Notes
    pub_date  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = @{
        'windows-x86_64' = @{
            signature = (Get-Content "$built.sig" -Raw).Trim()
            url       = "https://github.com/tarnowetzki/life-os-downloads/releases/download/v$version/$name"
        }
    }
} | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText("$PSScriptRoot\$out\latest.json", $json)
Write-Host "Ready to publish as v${version}:"
Get-ChildItem $out | ForEach-Object { Write-Host "  $($_.FullName)" }
