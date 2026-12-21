# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds the Microsoft Store upload package (HeavensLight-Messenger-Store.appx / MSIX).
# Microsoft automatically signs the package with the Microsoft Store Root Certificate
# upon submission, clearing Windows 11 Smart App Control for every user!

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$envFile = Join-Path $root '.env.msstore'
if (Test-Path $envFile) {
  Write-Host "Loading Microsoft Store Product Identity from .env.msstore..." -ForegroundColor Cyan
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith('#')) { return }
    $idx = $line.IndexOf('=')
    if ($idx -gt 0) {
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
      if ($v) { [System.Environment]::SetEnvironmentVariable($k, $v, 'Process') }
    }
  }
} else {
  Write-Warning ".env.msstore not found — building test package with placeholder Partner Center identity. Copy .env.msstore.example to .env.msstore before uploading to Partner Center!"
}

Write-Host "IdentityName:         $($env:MS_STORE_IDENTITY_NAME)"
Write-Host "Publisher:            $($env:MS_STORE_PUBLISHER)"
Write-Host "PublisherDisplayName: $($env:MS_STORE_PUBLISHER_DISPLAY_NAME)"

$builder = Join-Path $root '..\windows-employee-app\node_modules\.bin\electron-builder.cmd'
if (Test-Path $builder) {
  & $builder --config electron-builder.config.cjs --win appx --x64 --config.npmRebuild=false
} else {
  npx.cmd electron-builder --config electron-builder.config.cjs --win appx --x64 --config.npmRebuild=false
}

if ($LASTEXITCODE -ne 0) {
  Write-Error "Microsoft Store AppX build failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}

$out = Join-Path $root 'dist-win\HeavensLight-Messenger-Store.appx'
if (Test-Path $out) {
  $sizeMB = [Math]::Round((Get-Item $out).Length / 1MB, 1)
  Write-Host "`n✅ Built Microsoft Store package: $out ($sizeMB MB)" -ForegroundColor Green
  Write-Host "Upload this file directly to Microsoft Partner Center -> Packages." -ForegroundColor Cyan
}
