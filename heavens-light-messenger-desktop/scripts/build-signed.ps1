# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds and digitally signs Heaven's Light Messenger for Windows (NSIS Setup + Portable .exe)
# and verifies the Authenticode signature for Windows 11 Smart App Control compatibility.

param(
  [switch]$DeployToServer
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$envFile = Join-Path $root '.env.signing'
if (Test-Path $envFile) {
  Write-Host "Loading signing credentials from .env.signing..." -ForegroundColor Cyan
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
}

$hasAzure = $env:AZURE_SIGNING_ENDPOINT -and $env:AZURE_SIGNING_ACCOUNT -and $env:AZURE_CERT_PROFILE -and $env:AZURE_PUBLISHER_NAME
$hasPfx = [bool]$env:CSC_LINK

if (-not $hasAzure -and -not $hasPfx) {
  Write-Error "No signing credentials configured! Copy .env.signing.example to .env.signing and fill in Azure Trusted Signing (Option A) or CSC_LINK (Option B)."
  exit 1
}

if ($hasAzure) {
  Write-Host "Signing mode: Microsoft Azure Trusted Signing ($env:AZURE_SIGNING_ACCOUNT / $env:AZURE_CERT_PROFILE)" -ForegroundColor Green
} else {
  Write-Host "Signing mode: Authenticode PFX ($env:CSC_LINK)" -ForegroundColor Green
}

$builder = Join-Path $root '..\windows-employee-app\node_modules\.bin\electron-builder.cmd'
if (-not (Test-Path $builder)) {
  $builder = 'npx.cmd'
  & $builder electron-builder --config electron-builder.config.cjs --win --x64 --config.npmRebuild=false
} else {
  & $builder --config electron-builder.config.cjs --win --x64 --config.npmRebuild=false
}

if ($LASTEXITCODE -ne 0) {
  Write-Error "electron-builder failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}

$artifacts = @(
  (Join-Path $root 'dist-win\HeavensLight-Messenger-Setup.exe'),
  (Join-Path $root 'dist-win\HeavensLight-Messenger-Windows.exe')
)

Write-Host "`nVerifying Authenticode digital signatures:" -ForegroundColor Cyan
foreach ($file in $artifacts) {
  if (Test-Path $file) {
    $sig = Get-AuthenticodeSignature -FilePath $file
    Write-Host " - $(Split-Path -Leaf $file): Status=$($sig.Status) | Signer=$($sig.SignerCertificate.Subject)"
    if ($sig.Status -ne 'Valid') {
      Write-Warning "Signature status for $file is $($sig.Status) ($($sig.StatusMessage))"
    }
  }
}

if ($DeployToServer) {
  Write-Host "`nUploading signed Windows installers to OptiPlex (heavenslight.online/downloads/)..." -ForegroundColor Cyan
  foreach ($file in $artifacts) {
    if (Test-Path $file) {
      $leaf = Split-Path -Leaf $file
      scp -o BatchMode=yes "$file" "heavenslightserver:/opt/heavens-light/server/downloads/$leaf"
    }
  }
  Write-Host "Upload complete!" -ForegroundColor Green
}
