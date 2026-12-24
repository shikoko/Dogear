# Presses keys as a person would, in whatever window is in front:
#
#   keys.ps1 "%q"                          Alt+Q
#   keys.ps1 "%q" "Dogear test window"     the same, with that window put in front first
param([Parameter(Mandatory)][string]$Keys, [string]$Window)
$shell = New-Object -ComObject WScript.Shell
if ($Window) {
  # Windows lets a program put another one in front right after a key is pressed.
  $shell.SendKeys("{F15}")
  if (-not $shell.AppActivate($Window)) { Write-Error "There's no window called $Window."; exit 1 }
  Start-Sleep -Seconds 3
}
$shell.SendKeys($Keys)
