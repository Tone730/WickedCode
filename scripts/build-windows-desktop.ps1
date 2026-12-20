[CmdletBinding()]
param(
  [ValidateSet("x64", "arm64")]
  [string]$Architecture = "x64",
  [string]$OutputDirectory
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$upstreamRoot = Join-Path $repoRoot "upstream\opencode"
$desktopRoot = Join-Path $upstreamRoot "packages\desktop"
$builderConfig = Join-Path $repoRoot "wicked\desktop\electron-builder.config.ts"

if ($env:OS -ne "Windows_NT") {
  throw "The Wicked Code desktop installer must be built on Windows. Cross-building is not supported by this script."
}
if (-not (Test-Path -LiteralPath (Join-Path $upstreamRoot "packages\desktop\package.json") -PathType Leaf)) {
  throw "Pinned OpenCode submodule is missing. Run git submodule update --init --recursive."
}
if (-not (Test-Path -LiteralPath $builderConfig -PathType Leaf)) {
  throw "Wicked Code electron-builder configuration is missing: $builderConfig"
}
$bun = Get-Command bun -ErrorAction SilentlyContinue
if (-not $bun) { throw "Bun is required to build the pinned OpenCode desktop host." }

if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repoRoot "dist\desktop" }
if (-not [System.IO.Path]::IsPathRooted($OutputDirectory)) {
  throw "OutputDirectory must be an absolute path."
}
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)

$manifest = Get-Content -LiteralPath (Join-Path $repoRoot "wicked\desktop\version.json") -Raw | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace([string]$manifest.version)) {
  throw "Wicked desktop version manifest is invalid."
}

# The upstream desktop host compiles its own app name and Windows AppUserModelID
# from identity.ts. Override those values in the disposable CI/build checkout so
# the installed application, taskbar identity, and Electron shell all say Wicked Code.
$identityPath = Join-Path $desktopRoot "src\main\identity.ts"
if (-not (Test-Path -LiteralPath $identityPath -PathType Leaf)) {
  throw "Pinned desktop identity source is missing: $identityPath"
}
$identitySource = Get-Content -LiteralPath $identityPath -Raw
$identityReplacements = @(
  @{ From = 'local: "OpenCode Dev",'; To = 'local: "Wicked Code",'; },
  @{ From = 'dev: "OpenCode Dev",'; To = 'dev: "Wicked Code",'; },
  @{ From = 'beta: "OpenCode Beta",'; To = 'beta: "Wicked Code",'; },
  @{ From = 'prod: "OpenCode",'; To = 'prod: "Wicked Code",'; },
  @{ From = 'local: "ai.opencode.desktop.dev",'; To = 'local: "com.wickedcode.desktop",'; },
  @{ From = 'dev: "ai.opencode.desktop.dev",'; To = 'dev: "com.wickedcode.desktop",'; },
  @{ From = 'beta: "ai.opencode.desktop.beta",'; To = 'beta: "com.wickedcode.desktop",'; },
  @{ From = 'prod: "ai.opencode.desktop",'; To = 'prod: "com.wickedcode.desktop",'; },
  @{ From = 'const LOCAL_APP_USER_MODEL_ID = "ai.opencode.desktop.local"'; To = 'const LOCAL_APP_USER_MODEL_ID = "com.wickedcode.desktop.local"'; },
  @{ From = 'packaged ? appNames[channel] : "OpenCode Dev"'; To = 'packaged ? appNames[channel] : "Wicked Code"'; },
  @{ From = 'packaged ? appIDs[channel] : "ai.opencode.desktop.dev"'; To = 'packaged ? appIDs[channel] : "com.wickedcode.desktop"'; },
  @{ From = 'OpenCode Dev shortcut'; To = 'Wicked Code shortcut'; }
)
foreach ($replacement in $identityReplacements) {
  if (-not $identitySource.Contains($replacement.From)) {
    throw "Pinned desktop identity no longer matches the expected upstream source: $($replacement.From)"
  }
  $identitySource = $identitySource.Replace($replacement.From, $replacement.To)
}
if ($identitySource.Contains("ai.opencode.desktop") -or $identitySource.Contains("OpenCode Dev")) {
  throw "Wicked desktop identity override was incomplete."
}
Set-Content -LiteralPath $identityPath -Value $identitySource -Encoding utf8

function Invoke-Bun {
  param([string[]]$Arguments, [string]$WorkingDirectory)
  Push-Location $WorkingDirectory
  try {
    & bun @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "Bun command failed ($LASTEXITCODE): bun $($Arguments -join ' ')"
    }
  } finally {
    Pop-Location
  }
}

$env:OPENCODE_CHANNEL = "dev"
$env:OPENCODE_TARGET = if ($Architecture -eq "arm64") { "windows-arm64" } else { "windows-x64" }
$env:OPENCODE_VERSION = [string]$manifest.version
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"

try {
  Invoke-Bun -Arguments @("install", "--frozen-lockfile") -WorkingDirectory $upstreamRoot
  Invoke-Bun -Arguments @("run", "build") -WorkingDirectory $desktopRoot

  Push-Location $desktopRoot
  try {
    $archFlag = if ($Architecture -eq "arm64") { "--arm64" } else { "--x64" }
    $configRelative = "..\..\..\..\wicked\desktop\electron-builder.config.ts"
    & bunx electron-builder --win $archFlag --publish never --config $configRelative
    if ($LASTEXITCODE -ne 0) {
      throw "electron-builder failed ($LASTEXITCODE)."
    }
  } finally {
    Pop-Location
  }

  $artifact = Join-Path $desktopRoot ("dist\WickedCode-{0}-{1}.exe" -f $manifest.version, $Architecture)
  if (-not (Test-Path -LiteralPath $artifact -PathType Leaf)) {
    throw "Expected installer was not produced: $artifact"
  }
  $item = Get-Item -LiteralPath $artifact
  if ($item.Length -lt 50MB) {
    throw "Installer is unexpectedly small ($($item.Length) bytes); refusing to publish a likely incomplete package."
  }

  New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
  $destination = Join-Path $OutputDirectory ("WickedCode-Setup-{0}-{1}.exe" -f $manifest.version, $Architecture)
  Copy-Item -LiteralPath $artifact -Destination $destination -Force

  Write-Host "Wicked Code desktop installer created:"
  Write-Host "  $destination"
  Write-Host "This build packages the branded Electron host. The Wicked plugin overlay is still installed separately; this is not yet the all-in-one release."
} finally {
  Remove-Item Env:OPENCODE_CHANNEL -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_TARGET -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_VERSION -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_IDENTITY_AUTO_DISCOVERY -ErrorAction SilentlyContinue
}
