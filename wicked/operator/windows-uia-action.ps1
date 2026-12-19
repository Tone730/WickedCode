param(
  [Parameter(Mandatory = $true)][ValidateSet("invoke", "toggle", "select")][string]$Action,
  [Parameter(Mandatory = $true)][ValidatePattern("^0x[0-9A-Fa-f]{1,16}$")][string]$WindowHandle,
  [Parameter(Mandatory = $true)][ValidateRange(1, 2147483647)][int]$ProcessId,
  [Parameter(Mandatory = $true)][ValidateRange(0, 499)][int]$PreorderIndex,
  [Parameter(Mandatory = $true)][ValidateLength(1, 80)][string]$Role,
  [Parameter(Mandatory = $true)][ValidateLength(0, 300)][string]$Name,
  [Parameter(Mandatory = $true)][ValidateLength(0, 128)][string]$AutomationId,
  [Parameter(Mandatory = $true)][ValidateLength(0, 128)][string]$ClassName
)

$ErrorActionPreference = "Stop"
$script:Index = 0
$script:Target = $null

try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes

  if (-not ("WickedForegroundWindow" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WickedForegroundWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", SetLastError=true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
  }

  $expectedHandle = [IntPtr]([Convert]::ToInt64($WindowHandle.Substring(2), 16))
  $actualHandle = [WickedForegroundWindow]::GetForegroundWindow()
  [uint32]$actualProcessId = 0
  [void][WickedForegroundWindow]::GetWindowThreadProcessId($actualHandle, [ref]$actualProcessId)
  if ($actualHandle -ne $expectedHandle -or $actualProcessId -ne [uint32]$ProcessId) {
    throw "Foreground window identity changed. Refresh the accessibility snapshot and request approval again."
  }

  $root = [System.Windows.Automation.AutomationElement]::FromHandle($expectedHandle)
  if ($null -eq $root) { throw "The approved foreground window is no longer available." }

  function Find-Target {
    param([System.Windows.Automation.AutomationElement]$Element, [int]$Depth)
    if ($script:Index -gt 499 -or $Depth -gt 12) { return }
    $currentIndex = $script:Index
    $script:Index++
    if ($currentIndex -eq $PreorderIndex) {
      $script:Target = $Element
      return
    }
    if ($Depth -ge 12) { return }
    $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetFirstChild($Element)
    while ($null -ne $child -and $null -eq $script:Target -and $script:Index -le 499) {
      Find-Target -Element $child -Depth ($Depth + 1)
      if ($null -eq $script:Target) {
        $child = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetNextSibling($child)
      }
    }
  }

  Find-Target -Element $root -Depth 0
  $element = $script:Target
  if ($null -eq $element) { throw "The approved element is no longer in the bounded foreground accessibility tree." }

  $current = $element.Current
  $actualRole = [string]$current.ControlType.ProgrammaticName -replace "^ControlType\.", ""
  if ($actualRole -cne $Role -or [string]$current.Name -cne $Name -or
      [string]$current.AutomationId -cne $AutomationId -or [string]$current.ClassName -cne $ClassName) {
    throw "The target element fingerprint changed. Refresh the snapshot and request approval again."
  }
  if (-not $current.IsEnabled -or $current.IsOffscreen -or $current.IsPassword) {
    throw "The target is disabled, offscreen, or marked as a password control."
  }
  if ([string]$current.Name -match "(?i)password|passcode|one[ -]?time code|security code|recovery code|credit.?card|card number|\bcvv\b|social security|\bssn\b|api.?key|secret|token") {
    throw "Potentially sensitive controls cannot be activated by this helper."
  }

  # Re-check the foreground identity immediately before invoking the UIA control pattern.
  $beforeActionHandle = [WickedForegroundWindow]::GetForegroundWindow()
  [uint32]$beforeActionProcessId = 0
  [void][WickedForegroundWindow]::GetWindowThreadProcessId($beforeActionHandle, [ref]$beforeActionProcessId)
  if ($beforeActionHandle -ne $expectedHandle -or $beforeActionProcessId -ne [uint32]$ProcessId) {
    throw "Foreground window changed before the action. No action was performed."
  }

  switch ($Action) {
    "invoke" {
      if ($Role -notin @("Button", "Hyperlink", "MenuItem", "SplitButton")) { throw "Role is not approved for InvokePattern." }
      $pattern = $element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
      ([System.Windows.Automation.InvokePattern]$pattern).Invoke()
    }
    "toggle" {
      if ($Role -notin @("CheckBox", "ToggleButton")) { throw "Role is not approved for TogglePattern." }
      $pattern = $element.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
      ([System.Windows.Automation.TogglePattern]$pattern).Toggle()
    }
    "select" {
      if ($Role -notin @("ListItem", "TabItem", "TreeItem", "RadioButton")) { throw "Role is not approved for SelectionItemPattern." }
      $pattern = $element.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
      ([System.Windows.Automation.SelectionItemPattern]$pattern).Select()
    }
  }

  @{ version = 1; action = $Action; status = "completed"; windowHandle = $WindowHandle; processId = $ProcessId; preorderIndex = $PreorderIndex } |
    ConvertTo-Json -Compress
  exit 0
}
catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
