# Installs an older beta and lets it update itself from GitHub to the newest one, as someone's PC would:
#
#   .github/scripts/updates-work.ps1 <the older setup>
#
# For a machine without Dogear: it installs for real, and makes a notes folder in the user's folder.
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = "Stop"
$channel = "https://raw.githubusercontent.com/shikoko/dogear/updates/beta/latest.json"
$registry = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Dogear"
$log = "$env:LOCALAPPDATA\io.github.shikoko.dogear\logs\setup.log"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

function Stop-Check([string]$Why) {
  Write-Output "::error::$Why"
  if (Test-Path $log) { Get-Content $log }
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $picture.Save("$PWD\screen.png")
  Write-Output "What Dogear's window says:"
  $window = Find-Window
  if ($window) {
    $window.FindAll("Descendants", [System.Windows.Automation.Condition]::TrueCondition) |
      ForEach-Object { "$($_.Current.ControlType.ProgrammaticName) $($_.Current.Name)" }
  }
  exit 1
}
function Wait-For([int]$Seconds, [scriptblock]$Find) {
  $until = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $until) {
    $found = & $Find
    if ($found) { return $found }
    Start-Sleep -Milliseconds 500
  }
}
function Find-Named($Inside, [string]$Scope, [string]$Name) {
  $named = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $Name
  $Inside.FindAll($Scope, $named)
}
# Dogear has hidden windows of the same name, which Windows doesn't list here.
function Find-Window { Find-Named ([System.Windows.Automation.AutomationElement]::RootElement) "Children" "Dogear" | Select-Object -First 1 }
function Get-Version { (Get-ItemProperty $registry).DisplayVersion }

$note = "$env:USERPROFILE\Dogear\Lantern\kept.txt"
New-Item -ItemType Directory -Force (Split-Path $note) | Out-Null
Set-Content $note "A note"

Start-Process $Setup -ArgumentList "/S", "/NS" -Wait
$old = Get-Version
$folder = (Get-ItemProperty $registry).InstallLocation.Trim('"')
Write-Output "Installed $old in $folder."

# GitHub can go on answering with the channel as it was for five minutes, and Dogear only looks
# again after six hours.
$new = Wait-For 420 {
  $offered = (Invoke-RestMethod $channel).version
  if ($offered -ne $old) { $offered } else { Start-Sleep -Seconds 10 }
}
if (-not $new) { Stop-Check "The beta channel still offers $old." }
Write-Output "The beta channel offers $new."

Start-Process "$folder\dogear.exe"
if (-not (Wait-For 60 { Find-Window })) { Stop-Check "Dogear's window didn't open." }
$button = Wait-For 180 { $window = Find-Window; if ($window) { Find-Named $window "Descendants" "Restart to update" | Select-Object -First 1 } }
if (-not $button) { Stop-Check "Dogear didn't offer to restart to update." }
Write-Output "Dogear found the update by itself and downloaded it."

$before = (Get-Process dogear).Id
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
if (-not (Wait-For 180 { (Get-Version) -eq $new })) { Stop-Check "Windows still lists Dogear $(Get-Version), not $new." }
$opened = Wait-For 60 { Get-Process dogear -ErrorAction SilentlyContinue | Where-Object { $_.Id -notin $before } }
if (-not $opened -or -not (Wait-For 60 { Find-Window })) { Stop-Check "Dogear didn't open again after the update." }
Write-Output "Dogear updated itself to $new and opened again."

# The button in the settings starts a look in another way than Dogear does by itself. It's off while Dogear looks.
function Find-Button([string]$Name) {
  $window = Find-Window
  if (-not $window) { return }
  Find-Named $window "Descendants" $Name | Select-Object -First 1
}
function Press($Button) { $Button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
function Find-Free-Check { $check = Find-Button "Check for updates"; if ($check -and $check.Current.IsEnabled) { $check } }
# With no apps added, Dogear opens on its settings, at the apps. A page's button stays pressed, so Windows calls it a toggle.
$page = Wait-For 60 { Find-Button "Updates" }
if (-not $page) { Stop-Check "The settings don't have a page for updates." }
$page.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle()
if (-not (Wait-For 60 { Find-Button "Check for updates" })) { Stop-Check "The settings don't show Check for updates." }
# Dogear looks by itself 10 seconds after it opens.
Start-Sleep -Seconds 20
$check = Wait-For 100 { Find-Free-Check }
if (-not $check) { Stop-Check "Dogear is still looking for updates by itself." }
Press $check
Start-Sleep -Seconds 2
if (-not (Wait-For 100 { Find-Free-Check })) { Stop-Check "Check for updates never ended." }
Write-Output "Check for updates works too."

if ((Get-Content $note) -ne "A note") { Stop-Check "The update touched the notes." }
Write-Output "The notes are still there."
