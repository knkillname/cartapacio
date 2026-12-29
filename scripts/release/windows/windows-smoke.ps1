<#
.SYNOPSIS
Windows CI/release smoke for the portable ZIP and PowerShell installer.

.DESCRIPTION
Validates ZIP checksums/layout, launches the packaged application and MCP
launcher against a fixture notebook, exercises installer checksum/signature
rejection, install/update/repair, shortcut and Explorer context-menu creation,
uninstall cleanup, and user-data preservation. In ci mode the CI artifact stays
unsigned and an ephemeral self-signed copy is used for the successful install
smoke (real Authenticode verification still runs through
Get-AuthenticodeSignature); release mode validates the signed release ZIP.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$DistDir = 'dist',
  [ValidateSet('ci', 'release')][string]$Mode = 'ci'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$installScript = Join-Path $repoRoot 'install/install-windows.ps1'
$packagedSmoke = Join-Path $repoRoot 'scripts\release\smoke\packaged-app-smoke.ts'
$finalizeScript = Join-Path $repoRoot 'scripts\release\windows\finalize-windows.ts'
$tsxLoader = if ($env:CARTAPACIO_TSX_LOADER) { $env:CARTAPACIO_TSX_LOADER } else { ([System.Uri]::new((Join-Path $repoRoot 'node_modules\tsx\dist\loader.mjs'))).AbsoluteUri }
$scriptHost = if (Test-Path -LiteralPath (Join-Path $PSHOME 'pwsh.exe')) {
  Join-Path $PSHOME 'pwsh.exe'
} else {
  Join-Path $PSHOME 'powershell.exe'
}

function Resolve-RepoPath {
  param([string]$Path)
  if ([IO.Path]::IsPathRooted($Path)) {
    return (Resolve-Path -LiteralPath $Path).Path
  }
  return (Resolve-Path -LiteralPath (Join-Path $repoRoot $Path)).Path
}

function Write-Utf8File {
  param([string]$Path, [string]$Content)
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
  }
  [IO.File]::WriteAllText($Path, $Content, [Text.UTF8Encoding]::new($false))
}

function Invoke-InstallerScript {
  param([string[]]$Arguments)
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & $scriptHost -NoProfile -ExecutionPolicy Bypass -File $installScript @Arguments 2>&1
    $exitCode = $LASTEXITCODE
    $text = ($output | Out-String)
  } finally {
    $ErrorActionPreference = $previous
  }
  return [pscustomobject]@{ ExitCode = $exitCode; Output = $text }
}

function Expand-AndValidateBundle {
  param([string]$ZipPath, [string]$Destination)
  if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) {
    throw "Windows smoke: missing ZIP $ZipPath"
  }
  $checksumPath = "$ZipPath.sha256"
  if (-not (Test-Path -LiteralPath $checksumPath -PathType Leaf)) {
    throw "Windows smoke: missing checksum $checksumPath"
  }
  $checksumText = (Get-Content -LiteralPath $checksumPath -Raw).Trim()
  if ($checksumText -notmatch '^([0-9a-fA-F]{64})(\s|$)') {
    throw 'Windows smoke: malformed checksum file'
  }
  $expected = $Matches[1].ToLowerInvariant()
  $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $ZipPath).Hash.ToLowerInvariant()
  if ($actual -ne $expected) {
    throw 'Windows smoke: ZIP checksum mismatch'
  }
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $Destination -Force
  $bundle = Join-Path $Destination 'Cartapacio-win32-x64'
  foreach ($required in @(
      'Cartapacio.exe',
      'Cartapacio.ico',
      'LICENSE',
      'cartapacio-mcp.cmd',
      'resources\app\out\main\index.js',
      'resources\app\out\main\mcp.js',
      'resources\app\package.json',
      'resources\locale\cartapacio.es.json'
    )) {
    if (-not (Test-Path -LiteralPath (Join-Path $bundle $required))) {
      throw "Windows smoke: ZIP missing $required"
    }
  }
  return $bundle
}

function Test-PackagedApp {
  param([string]$Executable, [string]$NotebookDir)
  & node --import $tsxLoader $packagedSmoke $Executable $NotebookDir
  if ($LASTEXITCODE -ne 0) {
    throw "Windows smoke: packaged app failed to render fixture notebook"
  }
}

function Test-McpLauncher {
  param([string]$LauncherPath)
  $output = & $LauncherPath --version 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "Windows smoke: cartapacio-mcp launcher failed"
  }
  if (($output | Out-String) -notmatch 'cartapacio-mcp') {
    throw "Windows smoke: cartapacio-mcp did not print its version"
  }
}

function Get-UserDataSnapshot {
  param([string[]]$Files)
  $snapshot = @{}
  foreach ($file in $Files) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
      throw "Windows smoke: user-data file missing before snapshot: $file"
    }
    $snapshot[$file] = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
  }
  return $snapshot
}

function Assert-UserDataUnchanged {
  param([hashtable]$Before, [string]$Label)
  foreach ($file in $Before.Keys) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
      throw "Windows smoke: $Label removed user data $file"
    }
    $after = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
    if ($after -ne $Before[$file]) {
      throw "Windows smoke: $Label changed user data $file"
    }
  }
}

function Get-DesktopShortcutPath {
  $desktop = [Environment]::GetFolderPath('Desktop')
  if ([string]::IsNullOrWhiteSpace($desktop)) {
    $desktop = Join-Path $env:USERPROFILE 'Desktop'
  }
  return (Join-Path $desktop 'Cartapacio.lnk')
}

function Get-StartMenuShortcutPath {
  return (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Cartapacio.lnk')
}

$dist = Resolve-RepoPath -Path $DistDir
$zipName = "Cartapacio-$Version-win32-x64.zip"
$zipPath = Join-Path $dist $zipName
$smokeRoot = Join-Path ([IO.Path]::GetTempPath()) ('cartapacio-windows-smoke-' + [Guid]::NewGuid().ToString('N'))
$cert = $null
$originalAppData = $env:APPDATA
$originalLocalAppData = $env:LOCALAPPDATA
$originalUserProfile = $env:USERPROFILE
$originalHome = $env:HOME

try {
  New-Item -ItemType Directory -Force -Path $smokeRoot | Out-Null
  $env:APPDATA = Join-Path $smokeRoot 'AppData\Roaming'
  $env:LOCALAPPDATA = Join-Path $smokeRoot 'AppData\Local'
  $env:USERPROFILE = Join-Path $smokeRoot 'UserProfile'
  $env:HOME = $env:USERPROFILE
  New-Item -ItemType Directory -Force -Path $env:APPDATA, $env:LOCALAPPDATA, $env:USERPROFILE | Out-Null

  Write-Host "Validating $zipName ($Mode mode)..."
  $extractDir = Join-Path $smokeRoot 'extracted'
  $extractedBundle = Expand-AndValidateBundle -ZipPath $zipPath -Destination $extractDir
  $extractedExe = Join-Path $extractedBundle 'Cartapacio.exe'
  $extractedSignature = Get-AuthenticodeSignature -LiteralPath $extractedExe
  if ($Mode -eq 'release') {
    if ($extractedSignature.Status -ne 'Valid') {
      throw "Windows smoke: release executable signature is $($extractedSignature.Status)"
    }
  } elseif ($extractedSignature.Status -eq 'Valid') {
    throw 'Windows smoke: CI artifact unexpectedly has a valid Authenticode signature'
  }

  $notebookDir = Join-Path $env:USERPROFILE 'smoke-notebook'
  Write-Utf8File -Path (Join-Path $notebookDir 'cartapacio.toml') -Content "initial_page = ""Welcome.md""`n"
  Write-Utf8File -Path (Join-Path $notebookDir 'Welcome.md') -Content @'
---
mime: application/x-cartapacio-note
title: Welcome
created: 2026-12-28T00:00:00+00:00
updated: 2026-12-28T00:00:00+00:00
---

# Welcome

Windows packaged app smoke fixture.
'@
  Write-Host 'Launching extracted packaged app and MCP launcher...'
  Test-PackagedApp -Executable $extractedExe -NotebookDir $notebookDir
  Test-McpLauncher -LauncherPath (Join-Path $extractedBundle 'cartapacio-mcp.cmd')

  $downloadDist = $dist
  if ($Mode -eq 'ci') {
    Write-Host 'Checking unsigned installer rejection...'
    $env:CARTAPACIO_DOWNLOAD_BASE = $dist
    $unsignedInstall = Join-Path $smokeRoot 'unsigned-install'
    $unsignedResult = Invoke-InstallerScript -Arguments @(
      '-Version', $Version,
      '-InstallDir', $unsignedInstall
    )
    if ($unsignedResult.ExitCode -eq 0) {
      throw 'Windows smoke: installer accepted an unsigned executable'
    }
    if ($unsignedResult.Output -notmatch 'Signature verification failed') {
      throw "Windows smoke: unsigned installer rejection did not report signature failure:`n$($unsignedResult.Output)"
    }
    if (Test-Path -LiteralPath $unsignedInstall) {
      throw 'Windows smoke: rejected unsigned installer wrote an installation'
    }

    Write-Host 'Creating an ephemeral trusted certificate and signed local smoke fixture...'
    Write-Host '  generating ephemeral code-signing certificate...'
    $cert = New-SelfSignedCertificate `
      -Type CodeSigningCert `
      -Subject 'CN=Cartapacio CI Smoke' `
      -CertStoreLocation 'Cert:\CurrentUser\My' `
      -KeyExportPolicy Exportable `
      -NotAfter (Get-Date).AddDays(1)
    $cerPath = Join-Path $smokeRoot 'ci-smoke.cer'
    Write-Host '  exporting ephemeral certificate...'
    Export-Certificate -Cert $cert -FilePath $cerPath | Out-Null
    Write-Host '  trusting ephemeral certificate as root...'
    & certutil.exe -addstore -f Root $cerPath | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw 'Windows smoke: failed to trust ephemeral root certificate'
    }
    Write-Host '  trusting ephemeral certificate as publisher...'
    & certutil.exe -addstore -f TrustedPublisher $cerPath | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw 'Windows smoke: failed to trust ephemeral publisher certificate'
    }
    $signedParent = Join-Path $smokeRoot 'signed-release'
    New-Item -ItemType Directory -Force -Path $signedParent | Out-Null
    $signedBundle = Join-Path $signedParent 'Cartapacio-win32-x64'
    Write-Host '  copying extracted bundle for signing...'
    Copy-Item -LiteralPath $extractedBundle -Destination $signedBundle -Recurse -Force
    Write-Host '  signing Cartapacio.exe with ephemeral certificate...'
    Set-AuthenticodeSignature `
      -LiteralPath (Join-Path $signedBundle 'Cartapacio.exe') `
      -Certificate $cert `
      -HashAlgorithm SHA256 | Out-Null
    $signedStatus = (Get-AuthenticodeSignature -LiteralPath (Join-Path $signedBundle 'Cartapacio.exe')).Status
    if ($signedStatus -ne 'Valid') {
      throw "Windows smoke: ephemeral signed fixture status is $signedStatus"
    }
    $downloadDist = Join-Path $smokeRoot 'signed-dist'
    New-Item -ItemType Directory -Force -Path $downloadDist | Out-Null
    Write-Host '  finalizing signed smoke ZIP...'
    & node --import $tsxLoader $finalizeScript --mode unsigned --bundle $signedBundle --version $Version --arch x64 --output-dir $downloadDist
    if ($LASTEXITCODE -ne 0) {
      throw 'Windows smoke: finalizing signed smoke fixture failed'
    }
  }

  $env:CARTAPACIO_DOWNLOAD_BASE = $downloadDist
  $installDir = Join-Path $smokeRoot 'Programs\Cartapacio'
  Write-Host "Installing Cartapacio $Version..."
  $installResult = Invoke-InstallerScript -Arguments @(
    '-Version', $Version,
    '-InstallDir', $installDir,
    '-DesktopShortcut'
  )
  if ($installResult.ExitCode -ne 0) {
    throw "Windows smoke: installer failed:`n$($installResult.Output)"
  }
  if (-not $installResult.Output.Contains('Cartapacio installed successfully.')) {
    throw "Windows smoke: installer missing success message:`n$($installResult.Output)"
  }
  $installedExe = Join-Path $installDir 'Cartapacio.exe'
  $installedMcp = Join-Path $installDir 'cartapacio-mcp.cmd'
  foreach ($required in @($installedExe, $installedMcp, (Join-Path $installDir 'Cartapacio.ico'), (Join-Path $installDir 'LICENSE'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
      throw "Windows smoke: installed file missing: $required"
    }
  }
  $startMenu = Get-StartMenuShortcutPath
  if (-not (Test-Path -LiteralPath $startMenu -PathType Leaf)) {
    throw 'Windows smoke: Start Menu shortcut was not created'
  }
  $desktopShortcut = Get-DesktopShortcutPath
  if (-not (Test-Path -LiteralPath $desktopShortcut -PathType Leaf)) {
    throw 'Windows smoke: Desktop shortcut was not created'
  }
  $commandKey = Get-Item -LiteralPath 'HKCU:\Software\Classes\Directory\shell\Cartapacio\command'
  $contextCommand = [string]$commandKey.GetValue('')
  if ($contextCommand -notlike "*$installedExe*" -or $contextCommand -notlike '*"%1"*') {
    throw "Windows smoke: unexpected Explorer context-menu command: $contextCommand"
  }
  Test-PackagedApp -Executable $installedExe -NotebookDir $notebookDir

  $userDataFiles = @(
    (Join-Path $env:APPDATA 'cartapacio\config\preferences.conf'),
    (Join-Path $env:APPDATA 'cartapacio\state\state.conf'),
    (Join-Path $env:USERPROFILE 'Documents\Notebook\Journal.md'),
    (Join-Path $env:APPDATA 'cartapacio\data\trash\entries\sample\meta.conf')
  )
  Write-Utf8File -Path $userDataFiles[0] -Content "version=2`ncolor-theme=automatic`n"
  Write-Utf8File -Path $userDataFiles[1] -Content "version=2`n"
  Write-Utf8File -Path $userDataFiles[2] -Content "---`nmime: application/x-cartapacio-note`ntitle: Journal`ncreated: 2026-12-28T00:00:00+00:00`nupdated: 2026-12-28T00:00:00+00:00`n---`n`n# Journal`n"
  Write-Utf8File -Path $userDataFiles[3] -Content "version=1`n"
  $userDataBefore = Get-UserDataSnapshot -Files $userDataFiles

  $damagedMarker = Join-Path $installDir 'damaged-marker.txt'
  Write-Utf8File -Path $damagedMarker -Content 'damaged'
  Remove-Item -LiteralPath $installedExe -Force
  $updateResult = Invoke-InstallerScript -Arguments @(
    '-Version', $Version,
    '-InstallDir', $installDir,
    '-DesktopShortcut'
  )
  if ($updateResult.ExitCode -ne 0) {
    throw "Windows smoke: update failed:`n$($updateResult.Output)"
  }
  if (-not $updateResult.Output.Contains('Cartapacio updated successfully.')) {
    throw "Windows smoke: update missing success message:`n$($updateResult.Output)"
  }
  if (Test-Path -LiteralPath $damagedMarker) {
    throw 'Windows smoke: reinstall did not replace damaged files'
  }
  if (-not (Test-Path -LiteralPath $installedExe -PathType Leaf)) {
    throw 'Windows smoke: reinstall did not restore Cartapacio.exe'
  }
  Assert-UserDataUnchanged -Before $userDataBefore -Label 'update'
  Test-McpLauncher -LauncherPath $installedMcp

  Write-Host 'Checking failed update preserves the existing installation...'
  $badDist = Join-Path $smokeRoot 'bad-dist'
  New-Item -ItemType Directory -Force -Path $badDist | Out-Null
  Copy-Item -LiteralPath (Join-Path $downloadDist $zipName) -Destination (Join-Path $badDist $zipName) -Force
  $checksumSource = Join-Path $downloadDist "$zipName.sha256"
  $checksumValue = (Get-Content -LiteralPath $checksumSource -Raw).Trim()
  $badChecksum = if ($checksumValue.StartsWith('0')) { '1' + $checksumValue.Substring(1) } else { '0' + $checksumValue.Substring(1) }
  Write-Utf8File -Path (Join-Path $badDist "$zipName.sha256") -Content ($badChecksum + "`n")
  $env:CARTAPACIO_DOWNLOAD_BASE = $badDist
  $stableMarker = Join-Path $installDir 'stable-marker.txt'
  Write-Utf8File -Path $stableMarker -Content 'stable'
  $failedUpdate = Invoke-InstallerScript -Arguments @(
    '-Version', $Version,
    '-InstallDir', $installDir,
    '-DesktopShortcut'
  )
  if ($failedUpdate.ExitCode -eq 0) {
    throw 'Windows smoke: installer accepted a corrupted checksum'
  }
  if ($failedUpdate.Output -notmatch 'Checksum verification failed') {
    throw "Windows smoke: failed update did not report checksum failure:`n$($failedUpdate.Output)"
  }
  if (-not (Test-Path -LiteralPath $stableMarker -PathType Leaf)) {
    throw 'Windows smoke: failed update modified the existing installation'
  }
  Assert-UserDataUnchanged -Before $userDataBefore -Label 'failed update'

  Write-Host 'Uninstalling Cartapacio...'
  $uninstallResult = Invoke-InstallerScript -Arguments @(
    '-Uninstall',
    '-InstallDir', $installDir
  )
  if ($uninstallResult.ExitCode -ne 0) {
    throw "Windows smoke: uninstall failed:`n$($uninstallResult.Output)"
  }
  if (-not $uninstallResult.Output.Contains('Cartapacio uninstalled successfully.')) {
    throw "Windows smoke: uninstall missing success message:`n$($uninstallResult.Output)"
  }
  foreach ($removed in @($installDir, $startMenu, $desktopShortcut)) {
    if (Test-Path -LiteralPath $removed) {
      throw "Windows smoke: uninstall left $removed"
    }
  }
  if (Test-Path -LiteralPath 'HKCU:\Software\Classes\Directory\shell\Cartapacio') {
    throw 'Windows smoke: uninstall left Explorer context-menu registry key'
  }
  Assert-UserDataUnchanged -Before $userDataBefore -Label 'uninstall'
  Write-Host "Windows installer smoke passed for $Version (x64, mode $Mode)"
} finally {
  if ($cert) {
    foreach ($certPath in @(
        "Cert:\CurrentUser\My\$($cert.Thumbprint)",
        "Cert:\LocalMachine\Root\$($cert.Thumbprint)",
        "Cert:\LocalMachine\TrustedPublisher\$($cert.Thumbprint)"
      )) {
      if (Test-Path -LiteralPath $certPath) {
        try {
          Remove-Item -LiteralPath $certPath -Force -ErrorAction Stop
        } catch {
          Write-Warning "Windows smoke: could not remove temporary certificate $certPath"
        }
      }
    }
  }
  if (Test-Path -LiteralPath $smokeRoot) {
    Remove-Item -LiteralPath $smokeRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
  $env:APPDATA = $originalAppData
  $env:LOCALAPPDATA = $originalLocalAppData
  $env:USERPROFILE = $originalUserProfile
  $env:HOME = $originalHome
}
