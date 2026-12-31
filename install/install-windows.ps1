<#
.SYNOPSIS
Install or update Cartapacio from GitHub Releases on Windows without administrator rights.

.DESCRIPTION
Downloads Cartapacio-<version>-win32-x64.zip and its .sha256 checksum, verifies
the checksum and archive layout, then atomically installs or updates the
portable application under
%LOCALAPPDATA%\Programs\Cartapacio (or -InstallDir), creates Start Menu and
optional Desktop shortcuts, and registers a per-user Explorer folder context
menu. Rerunning repairs the same version and preserves notebooks, preferences,
state, and Trash outside the installation directory. Windows builds are
unsigned, so Windows may show an unknown publisher or SmartScreen warning; if
prompted, choose More info and Run anyway. Use -Uninstall to remove application
files, shortcuts, and registry entries only.

.EXAMPLE
irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1 | iex

.EXAMPLE
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1))) -Version 1.0.0 -InstallDir "$env:LOCALAPPDATA\Programs\Cartapacio" -DesktopShortcut

.EXAMPLE
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/knkillname/cartapacio/main/install/install-windows.ps1))) -Dev

.NOTES
-Dev installs the latest development build from main. Development builds are unstable and used at your own risk.
#>
[CmdletBinding()]
param(
  [string]$Version = $env:CARTAPACIO_VERSION,
  [string]$InstallDir = $env:CARTAPACIO_INSTALL_DIR,
  [switch]$DesktopShortcut,
  [switch]$Dev,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
  # PowerShell 7 uses the platform TLS defaults.
}

$script:Repo = if ($env:CARTAPACIO_REPO) { $env:CARTAPACIO_REPO } else { 'knkillname/cartapacio' }
$script:LocalBase = $null
$script:BaseUrl = $null

function Resolve-CartapacioInstallDir {
  param([string]$Requested)
  $value = $Requested
  if ([string]::IsNullOrWhiteSpace($value)) {
    if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
      throw 'LOCALAPPDATA is not set. Specify -InstallDir or set CARTAPACIO_INSTALL_DIR.'
    }
    $value = Join-Path $env:LOCALAPPDATA 'Programs\Cartapacio'
  }
  $value = [Environment]::ExpandEnvironmentVariables($value).Trim()
  if ([string]::IsNullOrWhiteSpace($value)) {
    throw '-InstallDir must not be empty.'
  }
  $full = [IO.Path]::GetFullPath($value).TrimEnd('\', '/')
  $root = [IO.Path]::GetPathRoot($full).TrimEnd('\', '/')
  if ($full -eq $root -or [string]::IsNullOrWhiteSpace($full)) {
    throw '-InstallDir must not be a filesystem root.'
  }
  return $full
}

function Resolve-CartapacioVersion {
  param([string]$Requested)
  if (-not [string]::IsNullOrWhiteSpace($Requested)) {
    $normalized = $Requested.Trim() -replace '^[vV]', ''
    if ([string]::IsNullOrWhiteSpace($normalized)) {
      throw '-Version must not be empty.'
    }
    return $normalized
  }
  $apiUrl = if ($env:CARTAPACIO_API_URL) {
    $env:CARTAPACIO_API_URL
  } else {
    "https://api.github.com/repos/$script:Repo/releases/latest"
  }
  try {
    $release = Invoke-RestMethod -Uri $apiUrl -Headers @{
      'User-Agent' = 'CartapacioInstaller'
      'Accept' = 'application/vnd.github+json'
    } -UseBasicParsing
  } catch {
    throw 'Could not resolve the latest Cartapacio release. Check your connection or publish a release tag first.'
  }
  $tag = [string]$release.tag_name
  $latest = $tag.Trim() -replace '^[vV]', ''
  if ([string]::IsNullOrWhiteSpace($latest)) {
    throw 'Could not determine the latest Cartapacio release tag.'
  }
  return $latest
}

function Initialize-CartapacioReleaseBase {
  param([string]$ResolvedVersion)
  $script:LocalBase = $null
  $script:BaseUrl = $null
  $override = $env:CARTAPACIO_DOWNLOAD_BASE
  if (-not [string]::IsNullOrWhiteSpace($override)) {
    $raw = $override.Trim().TrimEnd('/', '\')
    if ($raw -match '^file:') {
      $script:LocalBase = ([Uri]$raw).LocalPath
    } elseif (Test-Path -LiteralPath $raw -PathType Container) {
      $script:LocalBase = (Resolve-Path -LiteralPath $raw).Path
    } else {
      $script:BaseUrl = $raw
    }
  } elseif ($ResolvedVersion -eq 'dev') {
    $script:BaseUrl = "https://github.com/$script:Repo/releases/download/dev"
  } else {
    $script:BaseUrl = "https://github.com/$script:Repo/releases/download/v$ResolvedVersion"
  }
}

function Get-CartapacioReleaseFile {
  param(
    [string]$AssetName,
    [string]$Destination
  )
  if ($script:LocalBase) {
    $source = Join-Path $script:LocalBase $AssetName
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
      throw "Release asset is missing: $AssetName"
    }
    Copy-Item -LiteralPath $source -Destination $Destination -Force
    return
  }
  $url = "$script:BaseUrl/$AssetName"
  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $Destination
}

function New-CartapacioShortcut {
  param(
    [string]$ShortcutPath,
    [string]$TargetPath,
    [string]$WorkingDirectory,
    [string]$IconPath
  )
  $parent = Split-Path -Parent $ShortcutPath
  if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
  }
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($ShortcutPath)
  $shortcut.TargetPath = $TargetPath
  $shortcut.WorkingDirectory = $WorkingDirectory
  $shortcut.IconLocation = $IconPath
  $shortcut.Description = 'Cartapacio personal desktop wiki'
  $shortcut.Save()
}

function Get-CartapacioStartMenuShortcut {
  $appData = $env:APPDATA
  if ([string]::IsNullOrWhiteSpace($appData)) {
    throw 'APPDATA is not set.'
  }
  return Join-Path $appData 'Microsoft\Windows\Start Menu\Programs\Cartapacio.lnk'
}

function Get-CartapacioDesktopShortcut {
  $desktop = [Environment]::GetFolderPath('Desktop')
  if ([string]::IsNullOrWhiteSpace($desktop)) {
    $desktop = Join-Path $env:USERPROFILE 'Desktop'
  }
  return Join-Path $desktop 'Cartapacio.lnk'
}

function Install-CartapacioShortcuts {
  param([string]$InstallPath)
  $exePath = Join-Path $InstallPath 'Cartapacio.exe'
  $iconPath = Join-Path $InstallPath 'Cartapacio.ico'
  New-CartapacioShortcut `
    -ShortcutPath (Get-CartapacioStartMenuShortcut) `
    -TargetPath $exePath `
    -WorkingDirectory $InstallPath `
    -IconPath $iconPath
  if ($DesktopShortcut) {
    New-CartapacioShortcut `
      -ShortcutPath (Get-CartapacioDesktopShortcut) `
      -TargetPath $exePath `
      -WorkingDirectory $InstallPath `
      -IconPath $iconPath
  }
}

function Set-CartapacioContextMenu {
  param([string]$InstallPath)
  $exePath = Join-Path $InstallPath 'Cartapacio.exe'
  $key = 'HKCU:\Software\Classes\Directory\shell\Cartapacio'
  New-Item -Path $key -Force | Out-Null
  Set-Item -Path $key -Value 'Open in Cartapacio'
  New-ItemProperty -Path $key -Name 'Icon' -Value $exePath -PropertyType String -Force | Out-Null
  $commandKey = "$key\command"
  New-Item -Path $commandKey -Force | Out-Null
  Set-Item -Path $commandKey -Value ('"' + $exePath + '" "%1"')
}

function Remove-CartapacioInstallation {
  param([string]$InstallPath)
  if (Test-Path -LiteralPath $InstallPath) {
    Remove-Item -LiteralPath $InstallPath -Recurse -Force
  }
  $startMenu = Get-CartapacioStartMenuShortcut
  if (Test-Path -LiteralPath $startMenu) {
    Remove-Item -LiteralPath $startMenu -Force
  }
  try {
    $desktop = Get-CartapacioDesktopShortcut
    if (Test-Path -LiteralPath $desktop) {
      Remove-Item -LiteralPath $desktop -Force
    }
  } catch {
    # Desktop resolution may be unavailable in service-like sessions.
  }
  Remove-Item -Path 'HKCU:\Software\Classes\Directory\shell\Cartapacio' -Recurse -Force -ErrorAction SilentlyContinue
}

$installPath = Resolve-CartapacioInstallDir -Requested $InstallDir

if ($Dev -and -not [string]::IsNullOrWhiteSpace($Version)) {
  throw '-Dev cannot be combined with -Version or CARTAPACIO_VERSION.'
}

if ($Uninstall) {
  Remove-CartapacioInstallation -InstallPath $installPath
  Write-Host 'Cartapacio uninstalled successfully.'
  return
}

if ($Dev) {
  Write-Warning 'development builds come from the latest main branch, may be unstable or lose data, and are used at your own risk.'
  $resolvedVersion = 'dev'
} else {
  $resolvedVersion = Resolve-CartapacioVersion -Requested $Version
}
Initialize-CartapacioReleaseBase -ResolvedVersion $resolvedVersion
$archiveName = "Cartapacio-$resolvedVersion-win32-x64.zip"
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ('cartapacio-install-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $tempDir | Out-Null

try {
  $archivePath = Join-Path $tempDir $archiveName
  $checksumPath = Join-Path $tempDir "$archiveName.sha256"

  Write-Host "Downloading Cartapacio ($resolvedVersion)..."
  try {
    Get-CartapacioReleaseFile -AssetName $archiveName -Destination $archivePath
  } catch {
    if ($Dev) {
      throw 'Could not download the latest development build from the dev prerelease.'
    }
    throw "Could not download Cartapacio $resolvedVersion. Check that the release exists."
  }
  try {
    Get-CartapacioReleaseFile -AssetName "$archiveName.sha256" -Destination $checksumPath
  } catch {
    throw "Could not download the checksum for $archiveName."
  }

  Write-Host 'Verifying SHA-256 checksum...'
  $checksumText = (Get-Content -LiteralPath $checksumPath -Raw).Trim()
  if ($checksumText -notmatch '^([0-9a-fA-F]{64})(\s|$)') {
    throw 'Checksum verification failed.'
  }
  $expectedHash = $Matches[1].ToLowerInvariant()
  $actualHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath).Hash.ToLowerInvariant()
  if ($actualHash -ne $expectedHash) {
    throw 'Checksum verification failed.'
  }

  $extractDir = Join-Path $tempDir 'extracted'
  try {
    Expand-Archive -LiteralPath $archivePath -DestinationPath $extractDir -Force
  } catch {
    throw 'Could not extract the release archive.'
  }
  $sourceBundle = Join-Path $extractDir 'Cartapacio-win32-x64'
  if (-not (Test-Path -LiteralPath $sourceBundle -PathType Container)) {
    throw 'Release archive is missing Cartapacio-win32-x64.'
  }
  foreach ($required in @(
      'Cartapacio.exe',
      'Cartapacio.ico',
      'LICENSE',
      'cartapacio-mcp.cmd',
      'resources\app\out\main\index.js',
      'resources\app\out\main\mcp.js',
      'resources\locale'
    )) {
    if (-not (Test-Path -LiteralPath (Join-Path $sourceBundle $required))) {
      throw "Release archive is missing $required."
    }
  }

  Write-Host 'Note: Cartapacio Windows builds are unsigned; Windows may show an unknown publisher or SmartScreen warning.'
  Write-Host 'If prompted, choose "More info" and "Run anyway".'

  $installParent = Split-Path -Parent $installPath
  if (-not (Test-Path -LiteralPath $installParent)) {
    New-Item -ItemType Directory -Force -Path $installParent | Out-Null
  }
  $stagedPath = Join-Path $installParent ('.Cartapacio.stage-' + [Guid]::NewGuid().ToString('N'))
  try {
    Copy-Item -LiteralPath $sourceBundle -Destination $stagedPath -Recurse -Force
  } catch {
    if (Test-Path -LiteralPath $stagedPath) {
      Remove-Item -LiteralPath $stagedPath -Recurse -Force -ErrorAction SilentlyContinue
    }
    throw 'Could not stage the application files.'
  }

  $updating = Test-Path -LiteralPath $installPath
  if ($updating) {
    Write-Host "Updating Cartapacio in $installPath..."
  } else {
    Write-Host "Installing Cartapacio in $installPath..."
  }
  $backupPath = $null
  if ($updating) {
    $backupPath = Join-Path $installParent ('.Cartapacio.old-' + [Guid]::NewGuid().ToString('N'))
    try {
      Move-Item -LiteralPath $installPath -Destination $backupPath
    } catch {
      Remove-Item -LiteralPath $stagedPath -Recurse -Force -ErrorAction SilentlyContinue
      throw 'Could not replace the existing Cartapacio installation.'
    }
  }
  try {
    Move-Item -LiteralPath $stagedPath -Destination $installPath
  } catch {
    if ($backupPath -and (Test-Path -LiteralPath $backupPath)) {
      Move-Item -LiteralPath $backupPath -Destination $installPath -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $stagedPath -Recurse -Force -ErrorAction SilentlyContinue
    throw 'Could not install Cartapacio files.'
  }
  if ($backupPath -and (Test-Path -LiteralPath $backupPath)) {
    Remove-Item -LiteralPath $backupPath -Recurse -Force -ErrorAction SilentlyContinue
  }

  Install-CartapacioShortcuts -InstallPath $installPath
  Set-CartapacioContextMenu -InstallPath $installPath

  if ($updating) {
    Write-Host 'Cartapacio updated successfully.'
  } else {
    Write-Host 'Cartapacio installed successfully.'
  }
  Write-Host "  App:      $(Join-Path $installPath 'Cartapacio.exe')"
  Write-Host "  MCP CLI:  $(Join-Path $installPath 'cartapacio-mcp.cmd')"
} finally {
  if (Test-Path -LiteralPath $tempDir) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
