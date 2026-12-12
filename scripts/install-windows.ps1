[CmdletBinding()]
param(
  [string]$ConfigDirectory
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

if (-not $ConfigDirectory) {
  if ($env:OPENCODE_CONFIG_DIR) {
    $ConfigDirectory = $env:OPENCODE_CONFIG_DIR
  } elseif ($env:XDG_CONFIG_HOME) {
    $ConfigDirectory = Join-Path $env:XDG_CONFIG_HOME "opencode"
  } else {
    # Matches OpenCode's XDG default on Windows: ~/.config/opencode.
    $ConfigDirectory = Join-Path $HOME ".config\opencode"
  }
}

if (-not [System.IO.Path]::IsPathRooted($ConfigDirectory)) {
  throw "ConfigDirectory must be an absolute path."
}

$Bun = Get-Command bun -ErrorAction SilentlyContinue
if (-not $Bun) {
  throw "Bun is required. Install Bun, then rerun scripts/install-windows.ps1."
}

$Dist = Join-Path $RepoRoot "wicked\plugin\dist"
$ServerBundle = Join-Path $Dist "server.js"
$GuiBundle = Join-Path $Dist "gui-experimental.js"

if (-not (Test-Path $ServerBundle) -or -not (Test-Path $GuiBundle)) {
  Push-Location (Join-Path $RepoRoot "upstream\opencode")
  try {
    & bun install --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw "OpenCode dependency installation failed." }
    & bun run ../../wicked/plugin/build.ts
    if ($LASTEXITCODE -ne 0) { throw "Wicked Code plugin build failed." }
  } finally {
    Pop-Location
  }
}

Push-Location $RepoRoot
try {
  & bun run wicked/plugin/stage.ts --config-dir $ConfigDirectory
  if ($LASTEXITCODE -ne 0) { throw "Wicked Code plugin staging failed." }
} finally {
  Pop-Location
}

Write-Host "Wicked Code plugin installed in: $ConfigDirectory"
Write-Host "Restart OpenCode Desktop. The server plugin and Wicked Model Hub GUI are discovered from this config directory."
Write-Host "The installer does not change provider credentials, permissions, or existing OpenCode settings."
