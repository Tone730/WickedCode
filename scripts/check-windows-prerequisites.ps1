# Wicked Code Windows installation preflight.
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$UpstreamRoot = Join-Path $RepoRoot "upstream\opencode"
$ExpectedOpenCodeCommit = "07a1a43eb8454276548cb488ce31b852154319b6"

function Write-Check([string]$Label, [bool]$Passed, [string]$Detail) {
  $status = if ($Passed) { "PASS" } else { "FAIL" }
  $color = if ($Passed) { "Green" } else { "Red" }
  Write-Host "[$status] $Label — $Detail" -ForegroundColor $color
}

$failures = 0
$git = Get-Command git -ErrorAction SilentlyContinue
if (-not $git) {
  Write-Check "Git" $false "Install Git for Windows; the pinned upstream revision cannot be verified."
  $failures++
} elseif (-not (Test-Path (Join-Path $UpstreamRoot "package.json"))) {
  Write-Check "OpenCode source" $false "The upstream submodule is missing. Clone with --recurse-submodules or run git submodule update --init --recursive."
  $failures++
} else {
  $gitOutput = & $git.Source -C $UpstreamRoot rev-parse HEAD 2>$null
  $gitExitCode = $LASTEXITCODE
  $actualCommit = ($gitOutput | Out-String).Trim()
  if ($gitExitCode -eq 0 -and $actualCommit -eq $ExpectedOpenCodeCommit) {
    Write-Check "Pinned OpenCode source" $true $actualCommit
  } else {
    Write-Check "Pinned OpenCode source" $false "Expected $ExpectedOpenCodeCommit; found '$actualCommit'. Update submodules to the repository-pinned revision."
    $failures++
  }
}

$bun = Get-Command bun -ErrorAction SilentlyContinue
if ($bun) {
  $bunOutput = & $bun.Source --version 2>$null
  $bunExitCode = $LASTEXITCODE
  $bunVersion = ($bunOutput | Out-String).Trim()
  if ($bunExitCode -eq 0 -and $bunVersion) {
    Write-Check "Bun runtime" $true $bunVersion
  } else {
    Write-Check "Bun runtime" $false "Bun was found but could not report its version."
    $failures++
  }
} else {
  Write-Check "Bun runtime" $false "Install Bun and reopen PowerShell before running the installer."
  $failures++
}

foreach ($tool in @("ffmpeg", "ffprobe", "llama-server")) {
  $command = Get-Command $tool -ErrorAction SilentlyContinue
  if ($command) {
    Write-Check $tool $true $command.Source
  } else {
    Write-Host "[OPTIONAL] $tool — not found on PATH; related local workflows will remain unavailable until installed." -ForegroundColor Yellow
  }
}

if ($failures -gt 0) {
  throw "Preflight failed with $failures blocking issue(s). No files were installed. Resolve the checks above and rerun."
}

Write-Host "Preflight passed. This installs the Wicked Code plugin into an existing OpenCode configuration; it does not install the OpenCode desktop application or optional media/model runtimes." -ForegroundColor Green
return $true
