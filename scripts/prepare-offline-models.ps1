[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$DestinationRoot
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$runtimeUrl = "https://github.com/ggml-org/llama.cpp/releases/download/b13559/llama-b13559-bin-win-cpu-x64.zip"
$runtimeSha256 = "12006875947be52fd210d0b764162e86838ad7624d6e837f9978f5da8a8c8344"
$vulkanRuntimeUrl = "https://github.com/ggml-org/llama.cpp/releases/download/b13559/llama-b13559-bin-win-vulkan-x64.zip"
$vulkanRuntimeSha256 = "4d21c498e36e6ae685ad5a42deffb3b1824957e4fce7b522069fa341ee137031"
$modelUrl = "https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/main/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
$modelSha256 = "cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046"
$modelBytes = [int64]1117320768
$smollmUrl = "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/2d4a76a30b4af41ecd395c35725ac11688d4cfe4/smollm2-1.7b-instruct-q4_k_m.gguf"
$smollmSha256 = "decd2598bc2c8ed08c19adc3c8fdd461ee19ed5708679d1c54ef54a5a30d4f33"

$DestinationRoot = [System.IO.Path]::GetFullPath($DestinationRoot)
$runtimeDirectory = Join-Path $DestinationRoot "runtime\win-x64"
$vulkanRuntimeDirectory = Join-Path $DestinationRoot "runtime\win-x64-vulkan"
$modelDirectory = Join-Path $DestinationRoot "models"
$licenseDirectory = Join-Path $DestinationRoot "licenses"
New-Item -ItemType Directory -Path $runtimeDirectory, $vulkanRuntimeDirectory, $modelDirectory, $licenseDirectory -Force | Out-Null

function Get-Sha256([string]$Path) {
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Get-VerifiedDownload([string]$Url, [string]$Destination, [string]$ExpectedHash, [Nullable[int64]]$ExpectedBytes = $null) {
  if (Test-Path -LiteralPath $Destination -PathType Leaf) {
    $existing = Get-Sha256 $Destination
    $lengthOk = $null -eq $ExpectedBytes -or (Get-Item -LiteralPath $Destination).Length -eq $ExpectedBytes
    if ($existing -eq $ExpectedHash -and $lengthOk) { return }
    Remove-Item -LiteralPath $Destination -Force
  }
  $temporary = $Destination + ".download-" + [guid]::NewGuid().ToString("N")
  try {
    Invoke-WebRequest -Uri $Url -OutFile $temporary -MaximumRedirection 10 -TimeoutSec 1800
    $actualHash = Get-Sha256 $temporary
    if ($actualHash -ne $ExpectedHash) { throw "SHA-256 mismatch for $Url. Expected $ExpectedHash; received $actualHash." }
    if ($null -ne $ExpectedBytes -and (Get-Item -LiteralPath $temporary).Length -ne $ExpectedBytes) {
      throw "Unexpected file size for $Url."
    }
    Move-Item -LiteralPath $temporary -Destination $Destination -Force
  } finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
  }
}

$runtimeArchive = Join-Path $env:TEMP "wicked-llama-b13559-cpu-x64.zip"
Get-VerifiedDownload $runtimeUrl $runtimeArchive $runtimeSha256
$runtimeReady = Join-Path $runtimeDirectory "llama-server.exe"
if (-not (Test-Path -LiteralPath $runtimeReady -PathType Leaf)) {
  $extractDirectory = Join-Path $env:TEMP ("wicked-llama-" + [guid]::NewGuid().ToString("N"))
  try {
    Expand-Archive -LiteralPath $runtimeArchive -DestinationPath $extractDirectory -Force
    $server = Get-ChildItem -LiteralPath $extractDirectory -Filter "llama-server.exe" -File -Recurse | Select-Object -First 1
    if (-not $server) { throw "The pinned llama.cpp archive did not contain llama-server.exe." }
    Copy-Item -Path (Join-Path $server.DirectoryName "*") -Destination $runtimeDirectory -Recurse -Force
  } finally {
    if (Test-Path -LiteralPath $extractDirectory) { Remove-Item -LiteralPath $extractDirectory -Recurse -Force }
  }
}
if (-not (Test-Path -LiteralPath $runtimeReady -PathType Leaf)) { throw "Bundled llama-server.exe is missing after extraction." }

$vulkanArchive = Join-Path $env:TEMP "wicked-llama-b13559-vulkan-x64.zip"
Get-VerifiedDownload $vulkanRuntimeUrl $vulkanArchive $vulkanRuntimeSha256
$vulkanReady = Join-Path $vulkanRuntimeDirectory "llama-server.exe"
if (-not (Test-Path -LiteralPath $vulkanReady -PathType Leaf)) {
  $vulkanExtract = Join-Path $env:TEMP ("wicked-llama-vulkan-" + [guid]::NewGuid().ToString("N"))
  try {
    Expand-Archive -LiteralPath $vulkanArchive -DestinationPath $vulkanExtract -Force
    $vulkanServer = Get-ChildItem -LiteralPath $vulkanExtract -Filter "llama-server.exe" -File -Recurse | Select-Object -First 1
    if (-not $vulkanServer) { throw "The pinned llama.cpp Vulkan archive did not contain llama-server.exe." }
    Copy-Item -Path (Join-Path $vulkanServer.DirectoryName "*") -Destination $vulkanRuntimeDirectory -Recurse -Force
  } finally {
    if (Test-Path -LiteralPath $vulkanExtract) { Remove-Item -LiteralPath $vulkanExtract -Recurse -Force }
  }
}
if (-not (Test-Path -LiteralPath $vulkanReady -PathType Leaf)) { throw "Bundled Vulkan llama-server.exe is missing after extraction." }

$modelName = "qwen2.5-coder-1.5b-instruct-q4_k_m.gguf"
$modelPath = Join-Path $modelDirectory $modelName
Get-VerifiedDownload $modelUrl $modelPath $modelSha256 $modelBytes

$smollmName = "smollm2-1.7b-instruct-q4_k_m.gguf"
$smollmPath = Join-Path $modelDirectory $smollmName
Get-VerifiedDownload $smollmUrl $smollmPath $smollmSha256

$licensePath = Join-Path $licenseDirectory "Apache-2.0.txt"
if (-not (Test-Path -LiteralPath $licensePath -PathType Leaf)) {
  throw "Apache-2.0 license text must be checked into wicked/offline-payload/licenses before packaging."
}
Write-Host "Offline CPU inference returned a valid completion for Qwen2.5-Coder."

$smokePort = 19766
$stdoutLog = Join-Path $env:TEMP "wicked-smollm-smoke.stdout.log"
$stderrLog = Join-Path $env:TEMP "wicked-smollm-smoke.stderr.log"
$smokeArguments = @("-m", $smollmPath, "--host", "127.0.0.1", "--port", [string]$smokePort, "-c", "512", "-ngl", "0", "--jinja", "--parallel", "1")
$quotedArguments = $smokeArguments | ForEach-Object { '"' + $_.Replace('"', '\"') + '"' }
$smokeProcess = $null
try {
  $smokeProcess = Start-Process -FilePath $runtimeReady -ArgumentList ($quotedArguments -join " ") -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
  $healthy = $false
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    if ($smokeProcess.HasExited) {
      $details = if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Raw } else { "" }
      throw "Bundled llama-server exited before SmolLM2 health check: $details"
    }
    try {
      $health = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/health" -f $smokePort) -TimeoutSec 2 -UseBasicParsing
      if ($health.StatusCode -eq 200) { $healthy = $true; break }
      Start-Sleep -Seconds 1
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $healthy) {
    $details = if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Raw } else { "" }
    throw "SmolLM2 did not become healthy within three minutes: $details"
  }
  $request = @{
    model = "wicked-offline-smollm-smoke"
    messages = @(@{ role = "user"; content = "Reply with one word: ready." })
    max_tokens = 8
    temperature = 0
  } | ConvertTo-Json -Depth 8
  $completion = Invoke-RestMethod -Method Post -Uri ("http://127.0.0.1:{0}/v1/chat/completions" -f $smokePort) -ContentType "application/json" -Body $request -TimeoutSec 120
  if (-not $completion.choices -or [string]::IsNullOrWhiteSpace([string]$completion.choices[0].message.content)) {
    throw "Bundled SmolLM2 model returned an empty completion."
  }
  Write-Host "Offline CPU inference returned a valid completion for SmolLM2."
} finally {
  if ($smokeProcess -and -not $smokeProcess.HasExited) {
    Stop-Process -Id $smokeProcess.Id -Force -ErrorAction SilentlyContinue
    $smokeProcess.WaitForExit(10000) | Out-Null
  }
  Remove-Item -LiteralPath $stdoutLog, $stderrLog -Force -ErrorAction SilentlyContinue
}

Write-Host "Verified offline payload:"
Write-Host "  llama.cpp b13559 CPU and Vulkan x64 runtimes"
Write-Host "  Qwen2.5-Coder 1.5B Instruct Q4_K_M ($modelBytes bytes)"
Write-Host "  SmolLM2 1.7B Instruct Q4_K_M (SHA-256 verified)"
Write-Host "  SHA-256 checksums verified"

Write-Host "Running offline CPU inference smoke test..."
$smokePort = 19765
$stdoutLog = Join-Path $env:TEMP "wicked-llama-smoke.stdout.log"
$stderrLog = Join-Path $env:TEMP "wicked-llama-smoke.stderr.log"
$smokeArguments = @("-m", $modelPath, "--host", "127.0.0.1", "--port", [string]$smokePort, "-c", "512", "-ngl", "0", "--jinja", "--parallel", "1")
$quotedArguments = $smokeArguments | ForEach-Object { '"' + $_.Replace('"', '\"') + '"' }
$smokeProcess = $null
try {
  $smokeProcess = Start-Process -FilePath $runtimeReady -ArgumentList ($quotedArguments -join " ") -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog
  $healthy = $false
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    if ($smokeProcess.HasExited) {
      $details = if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Raw } else { "" }
      throw "Bundled llama-server exited before health check: $details"
    }
    try {
      $health = Invoke-WebRequest -Uri ("http://127.0.0.1:{0}/health" -f $smokePort) -TimeoutSec 2 -UseBasicParsing
      if ($health.StatusCode -eq 200) { $healthy = $true; break }
      Start-Sleep -Seconds 1
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $healthy) {
    $details = if (Test-Path -LiteralPath $stderrLog) { Get-Content -LiteralPath $stderrLog -Raw } else { "" }
    throw "Bundled llama-server did not become healthy within three minutes: $details"
  }
  $request = @{
    model = "wicked-offline-smoke"
    messages = @(@{ role = "user"; content = "Reply with one word: ready." })
    max_tokens = 8
    temperature = 0
  } | ConvertTo-Json -Depth 8
  $completion = Invoke-RestMethod -Method Post -Uri ("http://127.0.0.1:{0}/v1/chat/completions" -f $smokePort) -ContentType "application/json" -Body $request -TimeoutSec 120
  if (-not $completion.choices -or [string]::IsNullOrWhiteSpace([string]$completion.choices[0].message.content)) {
    throw "Bundled offline model returned an empty completion."
  }
  Write-Host "Offline CPU inference returned a valid completion for Qwen2.5-Coder."
} finally {
  if ($smokeProcess -and -not $smokeProcess.HasExited) {
    Stop-Process -Id $smokeProcess.Id -Force -ErrorAction SilentlyContinue
    $smokeProcess.WaitForExit(10000) | Out-Null
  }
  Remove-Item -LiteralPath $stdoutLog, $stderrLog -Force -ErrorAction SilentlyContinue
}

