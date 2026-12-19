param(
  [ValidateRange(1, 500)][int]$MaxNodes = 300,
  [ValidateRange(1, 12)][int]$MaxDepth = 8
)

$ErrorActionPreference = "Stop"
$script:NodeCount = 0
$script:Truncated = $false

try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes

  if (-not ("WickedForegroundWindow" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class WickedForegroundWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", SetLastError=true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
}
"@
  }

  function Get-SafeProperty {
    param([System.Windows.Automation.AutomationElement]$Element, [string]$Property)
    try {
      switch ($Property) {
        "Name" { return [string]$Element.Current.Name }
        "AutomationId" { return [string]$Element.Current.AutomationId }
        "ClassName" { return [string]$Element.Current.ClassName }
        "IsPassword" { return [bool]$Element.Current.IsPassword }
        "IsEnabled" { return [bool]$Element.Current.IsEnabled }
        "IsOffscreen" { return [bool]$Element.Current.IsOffscreen }
        "HasKeyboardFocus" { return [bool]$Element.Current.HasKeyboardFocus }
        "ControlType" { return [string]$Element.Current.ControlType.ProgrammaticName }
        "BoundingRectangle" { return $Element.Current.BoundingRectangle }
      }
    } catch { return $null }
  }

  function Convert-UiaNode {
    param([System.Windows.Automation.AutomationElement]$Element, [int]$Depth)
    if ($script:NodeCount -ge $MaxNodes) {
      $script:Truncated = $true
      return $null
    }
    $script:NodeCount++
    $controlType = Get-SafeProperty $Element "ControlType"
    $role = if ($controlType) { ($controlType -replace "^ControlType\.", "") } else { "Unknown" }
    $password = (Get-SafeProperty $Element "IsPassword") -eq $true
    $node = @{
      role = $role
      name = (Get-SafeProperty $Element "Name")
      automationId = (Get-SafeProperty $Element "AutomationId")
      className = (Get-SafeProperty $Element "ClassName")
      isPassword = $password
      isEnabled = (Get-SafeProperty $Element "IsEnabled")
      isOffscreen = (Get-SafeProperty $Element "IsOffscreen")
      isFocused = (Get-SafeProperty $Element "HasKeyboardFocus")
      children = @()
    }
    $bounds = Get-SafeProperty $Element "BoundingRectangle"
    if ($null -ne $bounds -and -not $bounds.IsEmpty) {
      $node.bounds = @{ x = [double]$bounds.X; y = [double]$bounds.Y; width = [double]$bounds.Width; height = [double]$bounds.Height }
    }
    if ($Depth -ge $MaxDepth) {
      $first = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetFirstChild($Element)
      if ($null -ne $first) { $script:Truncated = $true }
      return $node
    }
    $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetFirstChild($Element)
    while ($null -ne $child -and $script:NodeCount -lt $MaxNodes) {
      $converted = Convert-UiaNode -Element $child -Depth ($Depth + 1)
      if ($null -ne $converted) { $node.children += $converted }
      $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetNextSibling($child)
    }
    if ($null -ne $child) { $script:Truncated = $true }
    return $node
  }

  $handle = [WickedForegroundWindow]::GetForegroundWindow()
  if ($handle -eq [IntPtr]::Zero) { throw "No foreground window is available." }
  [uint32]$processId = 0
  [void][WickedForegroundWindow]::GetWindowThreadProcessId($handle, [ref]$processId)
  if ($processId -le 0) { throw "Foreground process identity could not be read." }
  $titleBuffer = New-Object System.Text.StringBuilder 1024
  [void][WickedForegroundWindow]::GetWindowText($handle, $titleBuffer, $titleBuffer.Capacity)

  $window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
  if ($null -eq $window) { throw "Windows UI Automation could not resolve the foreground window." }
  $root = Convert-UiaNode -Element $window -Depth 0

  # Do not return a tree under the wrong window if focus changed during traversal.
  $finalHandle = [WickedForegroundWindow]::GetForegroundWindow()
  [uint32]$finalProcessId = 0
  [void][WickedForegroundWindow]::GetWindowThreadProcessId($finalHandle, [ref]$finalProcessId)
  if ($finalHandle -ne $handle -or $finalProcessId -ne $processId) {
    throw "Foreground window changed during accessibility inspection. Retry against the newly focused window."
  }

  $response = @{
    version = 1
    capturedAt = [DateTime]::UtcNow.ToString("o")
    window = @{ handle = ("0x{0:X}" -f $handle.ToInt64()); processId = [int]$processId; title = $titleBuffer.ToString() }
    truncated = $script:Truncated
    root = $root
  }
  ConvertTo-Json -InputObject $response -Depth 32 -Compress
  exit 0
}
catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
