$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$desktopRoot = Join-Path $repoRoot "upstream/opencode/packages/desktop"
$packagePath = Join-Path $desktopRoot "package.json"
$configPath = Join-Path $desktopRoot "electron-builder.config.ts"
$viteConfigPath = Join-Path $desktopRoot "electron.vite.config.ts"

if (-not (Test-Path -LiteralPath $packagePath -PathType Leaf)) {
  throw "Pinned OpenCode desktop package is missing. Initialize the upstream/opencode submodule recursively."
}

$package = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json
foreach ($entry in @(
  @{ Name = "build script"; Value = $package.scripts.build },
  @{ Name = "pack script"; Value = $package.scripts.pack },
  @{ Name = "Electron runtime"; Value = $package.devDependencies.electron },
  @{ Name = "electron-builder"; Value = $package.devDependencies.'electron-builder' },
  @{ Name = "Electron Vite"; Value = $package.devDependencies.'electron-vite' }
)) {
  if ([string]::IsNullOrWhiteSpace([string]$entry.Value)) {
    throw "Pinned desktop host is missing required $($entry.Name)."
  }
}

foreach ($path in @($configPath, $viteConfigPath)) {
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Pinned desktop host configuration is missing: $path"
  }
}

if ([string]::IsNullOrWhiteSpace([string]$package.main)) {
  throw "Pinned desktop package does not declare its Electron main entry."
}

Write-Host "Standalone desktop host verified:"
Write-Host "  Package: $($package.name)@$($package.version)"
Write-Host "  Main: $($package.main)"
Write-Host "  Electron: $($package.devDependencies.electron)"
Write-Host "  Packaging: electron-builder $($package.devDependencies.'electron-builder')"
Write-Host "This verifies the upstream host exists; it does not build or install Wicked Code."
