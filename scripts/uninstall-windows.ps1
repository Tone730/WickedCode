[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = "Medium")]
param(
  [string]$ConfigDirectory
)

$ErrorActionPreference = "Stop"

if (-not $ConfigDirectory) {
  if ($env:OPENCODE_CONFIG_DIR) {
    $ConfigDirectory = $env:OPENCODE_CONFIG_DIR
  } elseif ($env:XDG_CONFIG_HOME) {
    $ConfigDirectory = Join-Path $env:XDG_CONFIG_HOME "opencode"
  } else {
    $ConfigDirectory = Join-Path $HOME ".config\opencode"
  }
}

if (-not [System.IO.Path]::IsPathRooted($ConfigDirectory)) {
  throw "ConfigDirectory must be an absolute path."
}

$OwnedPaths = @(
  (Join-Path $ConfigDirectory "plugins\wicked-code"),
  (Join-Path $ConfigDirectory "agents\wicked-code")
)

foreach ($Path in $OwnedPaths) {
  if (Test-Path $Path) {
    if ($PSCmdlet.ShouldProcess($Path, "Remove Wicked Code plugin/profile files")) {
      Remove-Item -LiteralPath $Path -Recurse -Force
    }
  }
}

Write-Host "Wicked Code plugin/profile files removed from: $ConfigDirectory"
Write-Host "Other OpenCode settings, providers, credentials, and projects were not modified."
