[CmdletBinding()]
param(
  [ValidateSet("x64", "arm64")]
  [string]$Architecture = "x64",
  [string]$Version,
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

if ($Architecture -ne "x64") {
  throw "The offline inference payload is currently verified for Windows x64 only; ARM64 installer builds are disabled until a native runtime/model pack is validated."
}
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repoRoot "dist\desktop" }
if (-not [System.IO.Path]::IsPathRooted($OutputDirectory)) {
  throw "OutputDirectory must be an absolute path."
}
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)

$manifest = Get-Content -LiteralPath (Join-Path $repoRoot "wicked\desktop\version.json") -Raw | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace([string]$manifest.version)) {
  throw "Wicked desktop version manifest is invalid."
}
$releaseVersion = if ([string]::IsNullOrWhiteSpace($Version)) { [string]$manifest.version } else { $Version.Trim() }
if ($releaseVersion -notmatch '^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$') {
  throw "Version must be a valid semantic version without a leading v: $releaseVersion"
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

# Bundle bootstrap: the packaged desktop installs only Wicked-owned files into
# the user's active OpenCode config root before the sidecar server starts.
$configurePath = Join-Path $desktopRoot "src\main\lifecycle\configure.ts"
if (-not (Test-Path -LiteralPath $configurePath -PathType Leaf)) {
  throw "Pinned desktop configure source is missing: $configurePath"
}
$configureSource = Get-Content -LiteralPath $configurePath -Raw
$configureReplacements = @(
  @{
    From = 'import { mkdirSync, rmSync } from "node:fs"'
    To = 'import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"'
  },
  @{
    From = 'const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"'
    To = @'
const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"

function installWickedCodePayload() {
  const source = path.join(process.resourcesPath, "wicked-code")
  const pluginSource = path.join(source, "plugins", "wicked-code")
  const agentsSource = path.join(source, "agents")
  const trainingWorkerSource = path.join(source, "training", "peft-worker")
  const configRoot = process.env.OPENCODE_CONFIG_DIR
    ? path.resolve(process.env.OPENCODE_CONFIG_DIR)
    : process.env.XDG_CONFIG_HOME
      ? path.resolve(process.env.XDG_CONFIG_HOME, "opencode")
      : process.env.APPDATA
        ? path.resolve(process.env.APPDATA, "opencode")
        : path.resolve(homedir(), ".config", "opencode")

  if (!existsSync(path.join(pluginSource, "dist", "server.js")))
    throw new Error("Wicked Code server plugin payload is missing from the desktop installation")
  if (!existsSync(path.join(pluginSource, "node_modules", "effect", "package.json")))
    throw new Error("Wicked Code plugin runtime dependency is missing from the desktop installation")
  if (!existsSync(path.join(agentsSource, "reviewer.md")))
    throw new Error("Wicked Code specialist agent payload is missing from the desktop installation")
  if (!existsSync(path.join(trainingWorkerSource, "worker.py")) || !existsSync(path.join(trainingWorkerSource, "requirements.txt")))
    throw new Error("Wicked Code offline student-training worker payload is missing from the desktop installation")
  const runtimeSource = path.join(source, "runtime", "win-x64")
  const vulkanRuntimeSource = path.join(source, "runtime", "win-x64-vulkan")
  const modelsSource = path.join(source, "models")
  const licensesSource = path.join(source, "licenses")
  const defaultModel = "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
  const evaluatorModel = "smollm2-1.7b-instruct-q4_k_m.gguf"
  const lightweightModel = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
  if (!existsSync(path.join(runtimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp CPU runtime is missing from the desktop installation")
  if (!existsSync(path.join(vulkanRuntimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp Vulkan runtime is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, defaultModel)))
    throw new Error("Bundled offline Qwen coding model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, evaluatorModel)))
    throw new Error("Bundled offline SmolLM2 evaluator model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, lightweightModel)))
    throw new Error("Bundled offline Qwen 0.5B Q4_K_M lightweight model is missing from the desktop installation")
  if (!existsSync(path.join(licensesSource, "Apache-2.0.txt")) || !existsSync(path.join(licensesSource, "MIT.txt")))
    throw new Error("Offline model/runtime license notices are missing from the desktop installation")

  const pluginDestination = path.join(configRoot, "plugins", "wicked-code")
  const agentsDestination = path.join(configRoot, "agents", "wicked-code")
  const runtimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64")
  const vulkanRuntimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64-vulkan")
  const modelsDestination = path.join(configRoot, "models")
  const licensesDestination = path.join(configRoot, "wicked-code", "licenses")
  const trainingWorkerDestination = path.join(configRoot, "wicked-code", "training", "peft-worker")
  mkdirSync(path.dirname(pluginDestination), { recursive: true })
  mkdirSync(path.dirname(agentsDestination), { recursive: true })
  mkdirSync(runtimeDestination, { recursive: true })
  mkdirSync(vulkanRuntimeDestination, { recursive: true })
  mkdirSync(modelsDestination, { recursive: true })
  mkdirSync(licensesDestination, { recursive: true })
  mkdirSync(trainingWorkerDestination, { recursive: true })
  cpSync(pluginSource, pluginDestination, { recursive: true, force: true, dereference: true })
  cpSync(runtimeSource, runtimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(vulkanRuntimeSource, vulkanRuntimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(licensesSource, licensesDestination, { recursive: true, force: true, dereference: true })
  cpSync(trainingWorkerSource, trainingWorkerDestination, { recursive: true, force: true, dereference: true })
  // Seed every bundled offline model without overwriting a user's existing model files.
  for (const entry of readdirSync(modelsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".gguf")) continue
    const destination = path.join(modelsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(modelsSource, entry.name), destination)
  }
  // Seed new specialist profiles without overwriting profiles the user has customized.
  for (const entry of readdirSync(agentsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue
    const destination = path.join(agentsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(agentsSource, entry.name), destination)
  }
}
'@
  },
  @{
    From = '  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"'
    To = @'
  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"
  // Preserve the user's OpenCode config; install only the Wicked-owned plugin and agent directories.
  if (app.isPackaged) installWickedCodePayload()
'@
  }
)
foreach ($replacement in $configureReplacements) {
  if (-not $configureSource.Contains($replacement.From)) {
    throw "Pinned desktop configure source no longer matches the expected upstream source: $($replacement.From)"
  }
  $configureSource = $configureSource.Replace($replacement.From, $replacement.To.TrimEnd())
}
Set-Content -LiteralPath $configurePath -Value $configureSource -Encoding utf8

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

$env:OPENCODE_CHANNEL = "prod"
$env:OPENCODE_TARGET = if ($Architecture -eq "arm64") { "windows-arm64" } else { "windows-x64" }
$env:OPENCODE_VERSION = $releaseVersion
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"

try {
  & (Join-Path $PSScriptRoot "prepare-offline-models.ps1") -DestinationRoot (Join-Path $repoRoot "wicked\offline-payload")
  Invoke-Bun -Arguments @("install", "--frozen-lockfile") -WorkingDirectory $upstreamRoot
  # electron-builder 26.15.7 rejects valid base64 SHA-512 custom NSIS checksums.
  # 26.16.1 includes the upstream checksum-parser fix while retaining the v26 config API.
  Invoke-Bun -Arguments @("add", "--dev", "--exact", "electron-builder@26.16.1", "app-builder-lib@26.16.1") -WorkingDirectory $desktopRoot
  Invoke-Bun -Arguments @("install") -WorkingDirectory (Join-Path $repoRoot "wicked\plugin")
  Invoke-Bun -Arguments @("run", "..\..\wicked\plugin\build.ts") -WorkingDirectory $upstreamRoot
  foreach ($required in @(
    (Join-Path $repoRoot "wicked\plugin\dist\server.js"),
    (Join-Path $repoRoot "wicked\plugin\dist\gui-experimental.js"),
    (Join-Path $repoRoot "wicked\plugin\node_modules\effect\package.json"),
    (Join-Path $repoRoot "wicked\plugin\agents\reviewer.md"),
    (Join-Path $repoRoot "training\peft-worker\worker.py"),
    (Join-Path $repoRoot "training\peft-worker\requirements.txt")
  )) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Wicked desktop payload input is missing: $required" }
  }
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

  $updateConfig = Join-Path $desktopRoot "dist\win-unpacked\resources\app-update.yml"
  if (-not (Test-Path -LiteralPath $updateConfig -PathType Leaf)) {
    throw "Wicked Code update feed was not embedded in the packaged app: $updateConfig"
  }
  $updateConfigText = Get-Content -LiteralPath $updateConfig -Raw
  foreach ($requiredSetting in @("provider: github", "owner: Tone730", "repo: WickedCode")) {
    if (-not $updateConfigText.Contains($requiredSetting)) {
      throw "Packaged update feed is missing the expected Wicked Code setting: $requiredSetting"
    }
  }

  $artifact = Join-Path $desktopRoot ("dist\WickedCode-{0}-{1}.exe" -f $releaseVersion, $Architecture)
  if (-not (Test-Path -LiteralPath $artifact -PathType Leaf)) {
    throw "Expected installer was not produced: $artifact"
  }
  $item = Get-Item -LiteralPath $artifact
  if ($item.Length -lt 50MB) {
    throw "Installer is unexpectedly small ($($item.Length) bytes); refusing to publish a likely incomplete package."
  }

  New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
  $destination = Join-Path $OutputDirectory ("WickedCode-Setup-{0}-{1}.exe" -f $releaseVersion, $Architecture)
  Copy-Item -LiteralPath $artifact -Destination $destination -Force

  # Preserve electron-builder's exact asset names because latest.yml references them.
  Copy-Item -LiteralPath $artifact -Destination (Join-Path $OutputDirectory (Split-Path -Leaf $artifact)) -Force
  $updateMetadata = Join-Path $desktopRoot "dist\latest.yml"
  if (Test-Path -LiteralPath $updateMetadata -PathType Leaf) {
    Copy-Item -LiteralPath $updateMetadata -Destination (Join-Path $OutputDirectory "latest.yml") -Force
  }
  $blockmap = "$artifact.blockmap"
  if (Test-Path -LiteralPath $blockmap -PathType Leaf) {
    Copy-Item -LiteralPath $blockmap -Destination (Join-Path $OutputDirectory (Split-Path -Leaf $blockmap)) -Force
  }

  Write-Host "Wicked Code desktop installer created:"
  Write-Host "  $destination"
  Write-Host "This build packages the branded Electron host, Wicked Code plugin/agents, the offline PEFT worker source, three offline keyless GGUF models, and llama.cpp CPU/Vulkan runtimes. Additional catalog models remain available through the model hub."
  Write-Host "A graphical Windows smoke test is still required before public release."
} finally {
  Remove-Item Env:OPENCODE_CHANNEL -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_TARGET -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_VERSION -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_IDENTITY_AUTO_DISCOVERY -ErrorAction SilentlyContinue
}
) {
  throw "Version must be a valid semantic version without a leading v: $releaseVersion"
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

# Bundle bootstrap: the packaged desktop installs only Wicked-owned files into
# the user's active OpenCode config root before the sidecar server starts.
$configurePath = Join-Path $desktopRoot "src\main\lifecycle\configure.ts"
if (-not (Test-Path -LiteralPath $configurePath -PathType Leaf)) {
  throw "Pinned desktop configure source is missing: $configurePath"
}
$configureSource = Get-Content -LiteralPath $configurePath -Raw
$configureReplacements = @(
  @{
    From = 'import { mkdirSync, rmSync } from "node:fs"'
    To = 'import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"'
  },
  @{
    From = 'const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"'
    To = @'
const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"

function installWickedCodePayload() {
  const source = path.join(process.resourcesPath, "wicked-code")
  const pluginSource = path.join(source, "plugins", "wicked-code")
  const agentsSource = path.join(source, "agents")
  const trainingWorkerSource = path.join(source, "training", "peft-worker")
  const configRoot = process.env.OPENCODE_CONFIG_DIR
    ? path.resolve(process.env.OPENCODE_CONFIG_DIR)
    : process.env.XDG_CONFIG_HOME
      ? path.resolve(process.env.XDG_CONFIG_HOME, "opencode")
      : process.env.APPDATA
        ? path.resolve(process.env.APPDATA, "opencode")
        : path.resolve(homedir(), ".config", "opencode")

  if (!existsSync(path.join(pluginSource, "dist", "server.js")))
    throw new Error("Wicked Code server plugin payload is missing from the desktop installation")
  if (!existsSync(path.join(pluginSource, "node_modules", "effect", "package.json")))
    throw new Error("Wicked Code plugin runtime dependency is missing from the desktop installation")
  if (!existsSync(path.join(agentsSource, "reviewer.md")))
    throw new Error("Wicked Code specialist agent payload is missing from the desktop installation")
  if (!existsSync(path.join(trainingWorkerSource, "worker.py")) || !existsSync(path.join(trainingWorkerSource, "requirements.txt")))
    throw new Error("Wicked Code offline student-training worker payload is missing from the desktop installation")
  const runtimeSource = path.join(source, "runtime", "win-x64")
  const vulkanRuntimeSource = path.join(source, "runtime", "win-x64-vulkan")
  const modelsSource = path.join(source, "models")
  const licensesSource = path.join(source, "licenses")
  const defaultModel = "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
  const evaluatorModel = "smollm2-1.7b-instruct-q4_k_m.gguf"
  const lightweightModel = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
  if (!existsSync(path.join(runtimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp CPU runtime is missing from the desktop installation")
  if (!existsSync(path.join(vulkanRuntimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp Vulkan runtime is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, defaultModel)))
    throw new Error("Bundled offline Qwen coding model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, evaluatorModel)))
    throw new Error("Bundled offline SmolLM2 evaluator model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, lightweightModel)))
    throw new Error("Bundled offline Qwen 0.5B Q4_K_M lightweight model is missing from the desktop installation")
  if (!existsSync(path.join(licensesSource, "Apache-2.0.txt")) || !existsSync(path.join(licensesSource, "MIT.txt")))
    throw new Error("Offline model/runtime license notices are missing from the desktop installation")

  const pluginDestination = path.join(configRoot, "plugins", "wicked-code")
  const agentsDestination = path.join(configRoot, "agents", "wicked-code")
  const runtimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64")
  const vulkanRuntimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64-vulkan")
  const modelsDestination = path.join(configRoot, "models")
  const licensesDestination = path.join(configRoot, "wicked-code", "licenses")
  const trainingWorkerDestination = path.join(configRoot, "wicked-code", "training", "peft-worker")
  mkdirSync(path.dirname(pluginDestination), { recursive: true })
  mkdirSync(path.dirname(agentsDestination), { recursive: true })
  mkdirSync(runtimeDestination, { recursive: true })
  mkdirSync(vulkanRuntimeDestination, { recursive: true })
  mkdirSync(modelsDestination, { recursive: true })
  mkdirSync(licensesDestination, { recursive: true })
  mkdirSync(trainingWorkerDestination, { recursive: true })
  cpSync(pluginSource, pluginDestination, { recursive: true, force: true, dereference: true })
  cpSync(runtimeSource, runtimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(vulkanRuntimeSource, vulkanRuntimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(licensesSource, licensesDestination, { recursive: true, force: true, dereference: true })
  cpSync(trainingWorkerSource, trainingWorkerDestination, { recursive: true, force: true, dereference: true })
  // Seed every bundled offline model without overwriting a user's existing model files.
  for (const entry of readdirSync(modelsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".gguf")) continue
    const destination = path.join(modelsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(modelsSource, entry.name), destination)
  }
  // Seed new specialist profiles without overwriting profiles the user has customized.
  for (const entry of readdirSync(agentsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue
    const destination = path.join(agentsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(agentsSource, entry.name), destination)
  }
}
'@
  },
  @{
    From = '  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"'
    To = @'
  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"
  // Preserve the user's OpenCode config; install only the Wicked-owned plugin and agent directories.
  if (app.isPackaged) installWickedCodePayload()
'@
  }
)
foreach ($replacement in $configureReplacements) {
  if (-not $configureSource.Contains($replacement.From)) {
    throw "Pinned desktop configure source no longer matches the expected upstream source: $($replacement.From)"
  }
  $configureSource = $configureSource.Replace($replacement.From, $replacement.To.TrimEnd())
}
Set-Content -LiteralPath $configurePath -Value $configureSource -Encoding utf8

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
  & (Join-Path $PSScriptRoot "prepare-offline-models.ps1") -DestinationRoot (Join-Path $repoRoot "wicked\offline-payload")
  Invoke-Bun -Arguments @("install", "--frozen-lockfile") -WorkingDirectory $upstreamRoot
  # electron-builder 26.15.7 rejects valid base64 SHA-512 custom NSIS checksums.
  # 26.16.1 includes the upstream checksum-parser fix while retaining the v26 config API.
  Invoke-Bun -Arguments @("add", "--dev", "--exact", "electron-builder@26.16.1", "app-builder-lib@26.16.1") -WorkingDirectory $desktopRoot
  Invoke-Bun -Arguments @("install") -WorkingDirectory (Join-Path $repoRoot "wicked\plugin")
  Invoke-Bun -Arguments @("run", "..\..\wicked\plugin\build.ts") -WorkingDirectory $upstreamRoot
  foreach ($required in @(
    (Join-Path $repoRoot "wicked\plugin\dist\server.js"),
    (Join-Path $repoRoot "wicked\plugin\dist\gui-experimental.js"),
    (Join-Path $repoRoot "wicked\plugin\node_modules\effect\package.json"),
    (Join-Path $repoRoot "wicked\plugin\agents\reviewer.md"),
    (Join-Path $repoRoot "training\peft-worker\worker.py"),
    (Join-Path $repoRoot "training\peft-worker\requirements.txt")
  )) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Wicked desktop payload input is missing: $required" }
  }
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
  Write-Host "This build packages the branded Electron host, Wicked Code plugin/agents, the offline PEFT worker source, three offline keyless GGUF models, and llama.cpp CPU/Vulkan runtimes. Additional catalog models remain available through the model hub."
  Write-Host "A graphical Windows smoke test is still required before public release."
} finally {
  Remove-Item Env:OPENCODE_CHANNEL -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_TARGET -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_VERSION -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_IDENTITY_AUTO_DISCOVERY -ErrorAction SilentlyContinue
}
) {
  throw "Version must be a valid semantic version without a leading v: $releaseVersion"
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

# Bundle bootstrap: the packaged desktop installs only Wicked-owned files into
# the user's active OpenCode config root before the sidecar server starts.
$configurePath = Join-Path $desktopRoot "src\main\lifecycle\configure.ts"
if (-not (Test-Path -LiteralPath $configurePath -PathType Leaf)) {
  throw "Pinned desktop configure source is missing: $configurePath"
}
$configureSource = Get-Content -LiteralPath $configurePath -Raw
$configureReplacements = @(
  @{
    From = 'import { mkdirSync, rmSync } from "node:fs"'
    To = 'import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"'
  },
  @{
    From = 'const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"'
    To = @'
const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"

function installWickedCodePayload() {
  const source = path.join(process.resourcesPath, "wicked-code")
  const pluginSource = path.join(source, "plugins", "wicked-code")
  const agentsSource = path.join(source, "agents")
  const trainingWorkerSource = path.join(source, "training", "peft-worker")
  const configRoot = process.env.OPENCODE_CONFIG_DIR
    ? path.resolve(process.env.OPENCODE_CONFIG_DIR)
    : process.env.XDG_CONFIG_HOME
      ? path.resolve(process.env.XDG_CONFIG_HOME, "opencode")
      : process.env.APPDATA
        ? path.resolve(process.env.APPDATA, "opencode")
        : path.resolve(homedir(), ".config", "opencode")

  if (!existsSync(path.join(pluginSource, "dist", "server.js")))
    throw new Error("Wicked Code server plugin payload is missing from the desktop installation")
  if (!existsSync(path.join(pluginSource, "node_modules", "effect", "package.json")))
    throw new Error("Wicked Code plugin runtime dependency is missing from the desktop installation")
  if (!existsSync(path.join(agentsSource, "reviewer.md")))
    throw new Error("Wicked Code specialist agent payload is missing from the desktop installation")
  if (!existsSync(path.join(trainingWorkerSource, "worker.py")) || !existsSync(path.join(trainingWorkerSource, "requirements.txt")))
    throw new Error("Wicked Code offline student-training worker payload is missing from the desktop installation")
  const runtimeSource = path.join(source, "runtime", "win-x64")
  const vulkanRuntimeSource = path.join(source, "runtime", "win-x64-vulkan")
  const modelsSource = path.join(source, "models")
  const licensesSource = path.join(source, "licenses")
  const defaultModel = "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
  const evaluatorModel = "smollm2-1.7b-instruct-q4_k_m.gguf"
  const lightweightModel = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
  if (!existsSync(path.join(runtimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp CPU runtime is missing from the desktop installation")
  if (!existsSync(path.join(vulkanRuntimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp Vulkan runtime is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, defaultModel)))
    throw new Error("Bundled offline Qwen coding model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, evaluatorModel)))
    throw new Error("Bundled offline SmolLM2 evaluator model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, lightweightModel)))
    throw new Error("Bundled offline Qwen 0.5B Q4_K_M lightweight model is missing from the desktop installation")
  if (!existsSync(path.join(licensesSource, "Apache-2.0.txt")) || !existsSync(path.join(licensesSource, "MIT.txt")))
    throw new Error("Offline model/runtime license notices are missing from the desktop installation")

  const pluginDestination = path.join(configRoot, "plugins", "wicked-code")
  const agentsDestination = path.join(configRoot, "agents", "wicked-code")
  const runtimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64")
  const vulkanRuntimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64-vulkan")
  const modelsDestination = path.join(configRoot, "models")
  const licensesDestination = path.join(configRoot, "wicked-code", "licenses")
  const trainingWorkerDestination = path.join(configRoot, "wicked-code", "training", "peft-worker")
  mkdirSync(path.dirname(pluginDestination), { recursive: true })
  mkdirSync(path.dirname(agentsDestination), { recursive: true })
  mkdirSync(runtimeDestination, { recursive: true })
  mkdirSync(vulkanRuntimeDestination, { recursive: true })
  mkdirSync(modelsDestination, { recursive: true })
  mkdirSync(licensesDestination, { recursive: true })
  mkdirSync(trainingWorkerDestination, { recursive: true })
  cpSync(pluginSource, pluginDestination, { recursive: true, force: true, dereference: true })
  cpSync(runtimeSource, runtimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(vulkanRuntimeSource, vulkanRuntimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(licensesSource, licensesDestination, { recursive: true, force: true, dereference: true })
  cpSync(trainingWorkerSource, trainingWorkerDestination, { recursive: true, force: true, dereference: true })
  // Seed every bundled offline model without overwriting a user's existing model files.
  for (const entry of readdirSync(modelsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".gguf")) continue
    const destination = path.join(modelsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(modelsSource, entry.name), destination)
  }
  // Seed new specialist profiles without overwriting profiles the user has customized.
  for (const entry of readdirSync(agentsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue
    const destination = path.join(agentsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(agentsSource, entry.name), destination)
  }
}
'@
  },
  @{
    From = '  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"'
    To = @'
  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"
  // Preserve the user's OpenCode config; install only the Wicked-owned plugin and agent directories.
  if (app.isPackaged) installWickedCodePayload()
'@
  }
)
foreach ($replacement in $configureReplacements) {
  if (-not $configureSource.Contains($replacement.From)) {
    throw "Pinned desktop configure source no longer matches the expected upstream source: $($replacement.From)"
  }
  $configureSource = $configureSource.Replace($replacement.From, $replacement.To.TrimEnd())
}
Set-Content -LiteralPath $configurePath -Value $configureSource -Encoding utf8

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

$env:OPENCODE_CHANNEL = "prod"
$env:OPENCODE_TARGET = if ($Architecture -eq "arm64") { "windows-arm64" } else { "windows-x64" }
$env:OPENCODE_VERSION = $releaseVersion
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"

try {
  & (Join-Path $PSScriptRoot "prepare-offline-models.ps1") -DestinationRoot (Join-Path $repoRoot "wicked\offline-payload")
  Invoke-Bun -Arguments @("install", "--frozen-lockfile") -WorkingDirectory $upstreamRoot
  # electron-builder 26.15.7 rejects valid base64 SHA-512 custom NSIS checksums.
  # 26.16.1 includes the upstream checksum-parser fix while retaining the v26 config API.
  Invoke-Bun -Arguments @("add", "--dev", "--exact", "electron-builder@26.16.1", "app-builder-lib@26.16.1") -WorkingDirectory $desktopRoot
  Invoke-Bun -Arguments @("install") -WorkingDirectory (Join-Path $repoRoot "wicked\plugin")
  Invoke-Bun -Arguments @("run", "..\..\wicked\plugin\build.ts") -WorkingDirectory $upstreamRoot
  foreach ($required in @(
    (Join-Path $repoRoot "wicked\plugin\dist\server.js"),
    (Join-Path $repoRoot "wicked\plugin\dist\gui-experimental.js"),
    (Join-Path $repoRoot "wicked\plugin\node_modules\effect\package.json"),
    (Join-Path $repoRoot "wicked\plugin\agents\reviewer.md"),
    (Join-Path $repoRoot "training\peft-worker\worker.py"),
    (Join-Path $repoRoot "training\peft-worker\requirements.txt")
  )) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Wicked desktop payload input is missing: $required" }
  }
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

  $updateConfig = Join-Path $desktopRoot "dist\win-unpacked\resources\app-update.yml"
  if (-not (Test-Path -LiteralPath $updateConfig -PathType Leaf)) {
    throw "Wicked Code update feed was not embedded in the packaged app: $updateConfig"
  }
  $updateConfigText = Get-Content -LiteralPath $updateConfig -Raw
  foreach ($requiredSetting in @("provider: github", "owner: Tone730", "repo: WickedCode")) {
    if (-not $updateConfigText.Contains($requiredSetting)) {
      throw "Packaged update feed is missing the expected Wicked Code setting: $requiredSetting"
    }
  }

  $artifact = Join-Path $desktopRoot ("dist\WickedCode-{0}-{1}.exe" -f $releaseVersion, $Architecture)
  if (-not (Test-Path -LiteralPath $artifact -PathType Leaf)) {
    throw "Expected installer was not produced: $artifact"
  }
  $item = Get-Item -LiteralPath $artifact
  if ($item.Length -lt 50MB) {
    throw "Installer is unexpectedly small ($($item.Length) bytes); refusing to publish a likely incomplete package."
  }

  New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
  $destination = Join-Path $OutputDirectory ("WickedCode-Setup-{0}-{1}.exe" -f $releaseVersion, $Architecture)
  Copy-Item -LiteralPath $artifact -Destination $destination -Force

  # Preserve electron-builder's exact asset names because latest.yml references them.
  Copy-Item -LiteralPath $artifact -Destination (Join-Path $OutputDirectory (Split-Path -Leaf $artifact)) -Force
  $updateMetadata = Join-Path $desktopRoot "dist\latest.yml"
  if (Test-Path -LiteralPath $updateMetadata -PathType Leaf) {
    Copy-Item -LiteralPath $updateMetadata -Destination (Join-Path $OutputDirectory "latest.yml") -Force
  }
  $blockmap = "$artifact.blockmap"
  if (Test-Path -LiteralPath $blockmap -PathType Leaf) {
    Copy-Item -LiteralPath $blockmap -Destination (Join-Path $OutputDirectory (Split-Path -Leaf $blockmap)) -Force
  }

  Write-Host "Wicked Code desktop installer created:"
  Write-Host "  $destination"
  Write-Host "This build packages the branded Electron host, Wicked Code plugin/agents, the offline PEFT worker source, three offline keyless GGUF models, and llama.cpp CPU/Vulkan runtimes. Additional catalog models remain available through the model hub."
  Write-Host "A graphical Windows smoke test is still required before public release."
} finally {
  Remove-Item Env:OPENCODE_CHANNEL -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_TARGET -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_VERSION -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_IDENTITY_AUTO_DISCOVERY -ErrorAction SilentlyContinue
}
) {
  throw "Version must be a valid semantic version without a leading v: $releaseVersion"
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

# Bundle bootstrap: the packaged desktop installs only Wicked-owned files into
# the user's active OpenCode config root before the sidecar server starts.
$configurePath = Join-Path $desktopRoot "src\main\lifecycle\configure.ts"
if (-not (Test-Path -LiteralPath $configurePath -PathType Leaf)) {
  throw "Pinned desktop configure source is missing: $configurePath"
}
$configureSource = Get-Content -LiteralPath $configurePath -Raw
$configureReplacements = @(
  @{
    From = 'import { mkdirSync, rmSync } from "node:fs"'
    To = 'import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"'
  },
  @{
    From = 'const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"'
    To = @'
const testOnboarding = process.env.OPENCODE_TEST_ONBOARDING === "1"

function installWickedCodePayload() {
  const source = path.join(process.resourcesPath, "wicked-code")
  const pluginSource = path.join(source, "plugins", "wicked-code")
  const agentsSource = path.join(source, "agents")
  const trainingWorkerSource = path.join(source, "training", "peft-worker")
  const configRoot = process.env.OPENCODE_CONFIG_DIR
    ? path.resolve(process.env.OPENCODE_CONFIG_DIR)
    : process.env.XDG_CONFIG_HOME
      ? path.resolve(process.env.XDG_CONFIG_HOME, "opencode")
      : process.env.APPDATA
        ? path.resolve(process.env.APPDATA, "opencode")
        : path.resolve(homedir(), ".config", "opencode")

  if (!existsSync(path.join(pluginSource, "dist", "server.js")))
    throw new Error("Wicked Code server plugin payload is missing from the desktop installation")
  if (!existsSync(path.join(pluginSource, "node_modules", "effect", "package.json")))
    throw new Error("Wicked Code plugin runtime dependency is missing from the desktop installation")
  if (!existsSync(path.join(agentsSource, "reviewer.md")))
    throw new Error("Wicked Code specialist agent payload is missing from the desktop installation")
  if (!existsSync(path.join(trainingWorkerSource, "worker.py")) || !existsSync(path.join(trainingWorkerSource, "requirements.txt")))
    throw new Error("Wicked Code offline student-training worker payload is missing from the desktop installation")
  const runtimeSource = path.join(source, "runtime", "win-x64")
  const vulkanRuntimeSource = path.join(source, "runtime", "win-x64-vulkan")
  const modelsSource = path.join(source, "models")
  const licensesSource = path.join(source, "licenses")
  const defaultModel = "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
  const evaluatorModel = "smollm2-1.7b-instruct-q4_k_m.gguf"
  const lightweightModel = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
  if (!existsSync(path.join(runtimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp CPU runtime is missing from the desktop installation")
  if (!existsSync(path.join(vulkanRuntimeSource, "llama-server.exe")))
    throw new Error("Bundled offline llama.cpp Vulkan runtime is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, defaultModel)))
    throw new Error("Bundled offline Qwen coding model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, evaluatorModel)))
    throw new Error("Bundled offline SmolLM2 evaluator model is missing from the desktop installation")
  if (!existsSync(path.join(modelsSource, lightweightModel)))
    throw new Error("Bundled offline Qwen 0.5B Q4_K_M lightweight model is missing from the desktop installation")
  if (!existsSync(path.join(licensesSource, "Apache-2.0.txt")) || !existsSync(path.join(licensesSource, "MIT.txt")))
    throw new Error("Offline model/runtime license notices are missing from the desktop installation")

  const pluginDestination = path.join(configRoot, "plugins", "wicked-code")
  const agentsDestination = path.join(configRoot, "agents", "wicked-code")
  const runtimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64")
  const vulkanRuntimeDestination = path.join(configRoot, "wicked-code", "runtime", "win-x64-vulkan")
  const modelsDestination = path.join(configRoot, "models")
  const licensesDestination = path.join(configRoot, "wicked-code", "licenses")
  const trainingWorkerDestination = path.join(configRoot, "wicked-code", "training", "peft-worker")
  mkdirSync(path.dirname(pluginDestination), { recursive: true })
  mkdirSync(path.dirname(agentsDestination), { recursive: true })
  mkdirSync(runtimeDestination, { recursive: true })
  mkdirSync(vulkanRuntimeDestination, { recursive: true })
  mkdirSync(modelsDestination, { recursive: true })
  mkdirSync(licensesDestination, { recursive: true })
  mkdirSync(trainingWorkerDestination, { recursive: true })
  cpSync(pluginSource, pluginDestination, { recursive: true, force: true, dereference: true })
  cpSync(runtimeSource, runtimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(vulkanRuntimeSource, vulkanRuntimeDestination, { recursive: true, force: true, dereference: true })
  cpSync(licensesSource, licensesDestination, { recursive: true, force: true, dereference: true })
  cpSync(trainingWorkerSource, trainingWorkerDestination, { recursive: true, force: true, dereference: true })
  // Seed every bundled offline model without overwriting a user's existing model files.
  for (const entry of readdirSync(modelsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".gguf")) continue
    const destination = path.join(modelsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(modelsSource, entry.name), destination)
  }
  // Seed new specialist profiles without overwriting profiles the user has customized.
  for (const entry of readdirSync(agentsSource, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue
    const destination = path.join(agentsDestination, entry.name)
    if (!existsSync(destination)) copyFileSync(path.join(agentsSource, entry.name), destination)
  }
}
'@
  },
  @{
    From = '  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"'
    To = @'
  process.env.OPENCODE_DISABLE_EMBEDDED_WEB_UI = "true"
  // Preserve the user's OpenCode config; install only the Wicked-owned plugin and agent directories.
  if (app.isPackaged) installWickedCodePayload()
'@
  }
)
foreach ($replacement in $configureReplacements) {
  if (-not $configureSource.Contains($replacement.From)) {
    throw "Pinned desktop configure source no longer matches the expected upstream source: $($replacement.From)"
  }
  $configureSource = $configureSource.Replace($replacement.From, $replacement.To.TrimEnd())
}
Set-Content -LiteralPath $configurePath -Value $configureSource -Encoding utf8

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
  & (Join-Path $PSScriptRoot "prepare-offline-models.ps1") -DestinationRoot (Join-Path $repoRoot "wicked\offline-payload")
  Invoke-Bun -Arguments @("install", "--frozen-lockfile") -WorkingDirectory $upstreamRoot
  # electron-builder 26.15.7 rejects valid base64 SHA-512 custom NSIS checksums.
  # 26.16.1 includes the upstream checksum-parser fix while retaining the v26 config API.
  Invoke-Bun -Arguments @("add", "--dev", "--exact", "electron-builder@26.16.1", "app-builder-lib@26.16.1") -WorkingDirectory $desktopRoot
  Invoke-Bun -Arguments @("install") -WorkingDirectory (Join-Path $repoRoot "wicked\plugin")
  Invoke-Bun -Arguments @("run", "..\..\wicked\plugin\build.ts") -WorkingDirectory $upstreamRoot
  foreach ($required in @(
    (Join-Path $repoRoot "wicked\plugin\dist\server.js"),
    (Join-Path $repoRoot "wicked\plugin\dist\gui-experimental.js"),
    (Join-Path $repoRoot "wicked\plugin\node_modules\effect\package.json"),
    (Join-Path $repoRoot "wicked\plugin\agents\reviewer.md"),
    (Join-Path $repoRoot "training\peft-worker\worker.py"),
    (Join-Path $repoRoot "training\peft-worker\requirements.txt")
  )) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Wicked desktop payload input is missing: $required" }
  }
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
  Write-Host "This build packages the branded Electron host, Wicked Code plugin/agents, the offline PEFT worker source, three offline keyless GGUF models, and llama.cpp CPU/Vulkan runtimes. Additional catalog models remain available through the model hub."
  Write-Host "A graphical Windows smoke test is still required before public release."
} finally {
  Remove-Item Env:OPENCODE_CHANNEL -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_TARGET -ErrorAction SilentlyContinue
  Remove-Item Env:OPENCODE_VERSION -ErrorAction SilentlyContinue
  Remove-Item Env:CSC_IDENTITY_AUTO_DISCOVERY -ErrorAction SilentlyContinue
}
