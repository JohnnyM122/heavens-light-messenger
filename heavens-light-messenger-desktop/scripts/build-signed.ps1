# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds and digitally signs Heaven's Light Messenger for Windows (NSIS Setup + Portable .exe)
# using SSL.com eSigner (Cloud HSM), Microsoft Azure Trusted Signing, or a local PFX,
# and verifies Authenticode signatures for Windows 11 Smart App Control compatibility.

param(
  [switch]$DeployToServer,
  [ValidateSet('', 'esigner', 'azure', 'pfx')]
  [string]$Provider = '',
  [ValidateSet('all', 'nsis', 'portable')]
  [string]$Target = 'all'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Import-EnvFile([string]$Path) {
  if (-not (Test-Path $Path)) { return $false }
  Write-Host "Loading signing credentials from $Path..." -ForegroundColor Cyan
  Get-Content $Path | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith('#')) { return }
    $idx = $line.IndexOf('=')
    if ($idx -gt 0) {
      $k = $line.Substring(0, $idx).Trim()
      $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
      if ($v) { [System.Environment]::SetEnvironmentVariable($k, $v, 'Process') }
    }
  }
  return $true
}

function Find-CodeSignToolDir([string[]]$SearchDirs) {
  foreach ($dir in $SearchDirs) {
    if (-not $dir -or -not (Test-Path $dir)) { continue }
    $resolved = (Resolve-Path $dir).Path
    if ((Test-Path (Join-Path $resolved 'CodeSignTool.bat')) -or (Test-Path (Join-Path $resolved 'jar'))) {
      return $resolved
    }
    $nested = Get-ChildItem -Path $resolved -Directory -ErrorAction SilentlyContinue | Where-Object {
      (Test-Path (Join-Path $_.FullName 'CodeSignTool.bat')) -or (Test-Path (Join-Path $_.FullName 'jar'))
    } | Select-Object -First 1
    if ($nested) { return $nested.FullName }
  }
  return $null
}

$envFile = Join-Path $root '.env.signing'
[void](Import-EnvFile $envFile)

if ($Provider) {
  [System.Environment]::SetEnvironmentVariable('SIGNING_PROVIDER', $Provider, 'Process')
}

$hasESigner = ($env:SSL_COM_ESIGNER_USERNAME -or $env:ES_USERNAME) -and
              ($env:SSL_COM_ESIGNER_PASSWORD -or $env:ES_PASSWORD) -and
              ($env:SSL_COM_ESIGNER_CREDENTIAL_ID -or $env:CREDENTIAL_ID) -and
              ($env:SSL_COM_ESIGNER_TOTP_SECRET -or $env:ES_TOTP_SECRET)
$hasAzure = $env:AZURE_SIGNING_ENDPOINT -and $env:AZURE_SIGNING_ACCOUNT -and $env:AZURE_CERT_PROFILE -and $env:AZURE_PUBLISHER_NAME
$hasPfx = [bool]$env:CSC_LINK

$activeProvider = if ($env:SIGNING_PROVIDER) { $env:SIGNING_PROVIDER.ToLower() } `
  elseif ($hasESigner) { 'esigner' } `
  elseif ($hasAzure) { 'azure' } `
  elseif ($hasPfx) { 'pfx' } `
  else { '' }

if (-not $activeProvider) {
  Write-Error "No signing credentials configured! Copy .env.signing.example to .env.signing and fill in SSL.com eSigner (Option A), Azure Trusted Signing (Option B), or CSC_LINK (Option C)."
  exit 1
}

if ($activeProvider -eq 'esigner') {
  if (-not $hasESigner) {
    Write-Error "Provider 'esigner' selected, but SSL_COM_ESIGNER_USERNAME, SSL_COM_ESIGNER_PASSWORD, SSL_COM_ESIGNER_CREDENTIAL_ID, or SSL_COM_ESIGNER_TOTP_SECRET is missing."
    exit 1
  }
  $credId = if ($env:SSL_COM_ESIGNER_CREDENTIAL_ID) { $env:SSL_COM_ESIGNER_CREDENTIAL_ID } else { $env:CREDENTIAL_ID }
  Write-Host "Signing mode: SSL.com eSigner Cloud HSM (Credential ID: $credId)" -ForegroundColor Green

  $toolDir = Find-CodeSignToolDir @(
    $env:CODE_SIGN_TOOL_PATH,
    $env:SSL_COM_CODE_SIGN_TOOL_DIR,
    (Join-Path $root 'tools\CodeSignTool'),
    (Join-Path $root '..\tools\CodeSignTool')
  )

  if (-not $toolDir) {
    $destDir = Join-Path $root 'tools\CodeSignTool'
    $zipPath = Join-Path $env:TEMP 'CodeSignTool-windows.zip'
    Write-Host "Downloading SSL.com CodeSignTool for Windows to $destDir..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    Invoke-WebRequest -Uri 'https://www.ssl.com/download/codesigntool-for-windows/' -OutFile $zipPath -UseBasicParsing
    Expand-Archive -Path $zipPath -DestinationPath $destDir -Force
    Remove-Item -Path $zipPath -Force -ErrorAction SilentlyContinue
    $toolDir = Find-CodeSignToolDir @($destDir)
    if (-not $toolDir) {
      Write-Error "Downloaded CodeSignTool archive, but could not locate CodeSignTool.bat or jar\ inside $destDir."
      exit 1
    }
  }

  Write-Host "Using CodeSignTool at: $toolDir" -ForegroundColor Cyan
  [System.Environment]::SetEnvironmentVariable('CODE_SIGN_TOOL_PATH', $toolDir, 'Process')
} elseif ($activeProvider -eq 'azure') {
  Write-Host "Signing mode: Microsoft Azure Trusted Signing ($env:AZURE_SIGNING_ACCOUNT / $env:AZURE_CERT_PROFILE)" -ForegroundColor Green
} else {
  Write-Host "Signing mode: Authenticode PFX ($env:CSC_LINK)" -ForegroundColor Green
}

$winTargets = switch ($Target) {
  'nsis' { @('nsis') }
  'portable' { @('portable') }
  default { @('nsis', 'portable') }
}

$builderArgs = @('--config', 'electron-builder.config.cjs', '--win') + $winTargets + @('--x64', '--config.npmRebuild=false')

$localBuilder = Join-Path $root 'node_modules\.bin\electron-builder.cmd'
$sharedBuilder = Join-Path $root '..\windows-employee-app\node_modules\.bin\electron-builder.cmd'

if (Test-Path $localBuilder) {
  & $localBuilder @builderArgs
} elseif (Test-Path $sharedBuilder) {
  & $sharedBuilder @builderArgs
} else {
  & npx.cmd electron-builder @builderArgs
}

if ($LASTEXITCODE -ne 0) {
  Write-Error "electron-builder failed with exit code $LASTEXITCODE"
  exit $LASTEXITCODE
}

$artifacts = @()
if ($Target -eq 'all' -or $Target -eq 'nsis') {
  $artifacts += (Join-Path $root 'dist-win\HeavensLight-Messenger-Setup.exe')
}
if ($Target -eq 'all' -or $Target -eq 'portable') {
  $artifacts += (Join-Path $root 'dist-win\HeavensLight-Messenger-Windows.exe')
}

$innerExe = Get-ChildItem -Path (Join-Path $root 'dist-win\win-unpacked') -Filter '*.exe' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notlike 'elevate*' } | Select-Object -First 1

$allToVerify = @($artifacts)
if ($innerExe) { $allToVerify += $innerExe.FullName }

Write-Host "`nVerifying Authenticode digital signatures:" -ForegroundColor Cyan
$hasInvalid = $false
foreach ($file in $allToVerify) {
  if (Test-Path $file) {
    $sig = Get-AuthenticodeSignature -FilePath $file
    $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '(none)' }
    Write-Host " - $(Split-Path -Leaf $file): Status=$($sig.Status) | Signer=$subject"
    if ($sig.Status -ne 'Valid') {
      Write-Warning "Signature status for $file is $($sig.Status) ($($sig.StatusMessage))"
      $hasInvalid = $true
    }
  } else {
    Write-Warning "Expected artifact not found: $file"
    $hasInvalid = $true
  }
}

if ($hasInvalid) {
  Write-Error "One or more built executables failed Authenticode verification."
  exit 1
}

if ($DeployToServer) {
  Write-Host "`nUploading signed Windows installers and auto-update metadata to OptiPlex (heavenslight.online/downloads/)..." -ForegroundColor Cyan
  $uploadList = @($artifacts)
  $extraUpdateFiles = @(
    (Join-Path $root 'dist-win\latest.yml'),
    (Join-Path $root 'dist-win\HeavensLight-Messenger-Setup.exe.blockmap')
  )
  foreach ($extra in $extraUpdateFiles) {
    if (Test-Path $extra) { $uploadList += $extra }
  }
  foreach ($file in $uploadList) {
    if (Test-Path $file) {
      $leaf = Split-Path -Leaf $file
      scp -o BatchMode=yes "$file" "heavenslightserver:/opt/heavens-light/server/downloads/$leaf"
      if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to upload $leaf to server."
        exit $LASTEXITCODE
      }
    }
  }
  Write-Host "Upload complete!" -ForegroundColor Green
}
