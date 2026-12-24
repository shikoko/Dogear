# Installs Dogear with its setup, opens it, updates it and uninstalls it, as someone's PC would:
#
#   .github/scripts/setup-works.ps1 <the setup>
#
# For a machine without Dogear: it installs for real, and makes a notes folder in the user's folder.
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = "Stop"
$Setup = (Resolve-Path $Setup).Path
$entry = "Software\Microsoft\Windows\CurrentVersion\Uninstall\Dogear"
$log = "$env:LOCALAPPDATA\io.github.shikoko.dogear\logs\setup.log"

function Stop-Check([string]$Why) {
  Write-Output "::error::$Why"
  if (Test-Path $log) { Get-Content $log }
  exit 1
}
function Wait-Until([int]$Seconds, [scriptblock]$Condition) {
  $until = (Get-Date).AddSeconds($Seconds)
  while (-not (& $Condition)) {
    if ((Get-Date) -gt $until) { return $false }
    Start-Sleep -Milliseconds 300
  }
  return $true
}
function Invoke-Setup([string[]]$With) {
  $run = Start-Process $Setup -ArgumentList $With -PassThru
  if (-not $run.WaitForExit(180000)) { Stop-Check "The setup didn't finish in 3 minutes ($With)." }
  if ($run.ExitCode -ne 0) { Stop-Check "The setup ended with $($run.ExitCode) ($With)." }
}
# Asked of Windows itself: a process's MainWindowTitle can be one of Dogear's hidden windows.
Add-Type -Namespace Native -Name Windows -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern IntPtr FindWindowW(string type, string title);
[DllImport("user32.dll")]
public static extern bool IsWindowVisible(IntPtr window);
'@
function Test-Window([string]$Title) {
  $window = [Native.Windows]::FindWindowW([NullString]::Value, $Title)
  return $window -ne [IntPtr]::Zero -and [Native.Windows]::IsWindowVisible($window)
}
function Test-Opens([string]$When) {
  if (-not (Wait-Until 60 { Test-Window "Dogear" })) { Stop-Check "$When, Dogear's window didn't open within a minute." }
  Start-Sleep -Seconds 5
  if (-not (Test-Window "Dogear")) { Stop-Check "$When, Dogear's window opened and was gone 5 seconds later." }
  Write-Output "$When, Dogear's window opens."
}
function Stop-Dogear {
  Get-Process dogear -ErrorAction SilentlyContinue | Stop-Process -Force
  if (-not (Wait-Until 20 { -not (Get-Process dogear -ErrorAction SilentlyContinue) })) { Stop-Check "Dogear didn't stop." }
}

$notes = "$env:USERPROFILE\Dogear"
New-Item -ItemType Directory -Force "$notes\Lantern" | Out-Null
Set-Content "$notes\Lantern\kept.txt" "A note"

foreach ($kind in "just me", "everyone") {
  $everyone = $kind -eq "everyone"
  $registry = if ($everyone) { "HKLM:\$entry" } else { "HKCU:\$entry" }
  $menu = if ($everyone) { $env:ProgramData } else { $env:APPDATA }
  $shortcut = "$menu\Microsoft\Windows\Start Menu\Programs\Dogear.lnk"

  if ($everyone) { Invoke-Setup "/S", "/ALLUSERS", "/NS" } else { Invoke-Setup "/S", "/NS" }
  if (-not (Test-Path $registry)) { Stop-Check "Installed for $kind, it isn't in Windows' list of apps." }
  $about = Get-ItemProperty $registry
  $folder = $about.InstallLocation.Trim('"')
  foreach ($file in "$folder\dogear.exe", "$folder\dogear-uninstall.exe", $shortcut) {
    if (-not (Test-Path $file)) { Stop-Check "Installed for $kind, there's no $file." }
  }
  if ($about.UninstallString -notlike "*dogear-uninstall.exe*") { Stop-Check "Uninstalling opens $($about.UninstallString), not Dogear's own window." }
  Write-Output "Installed version $($about.DisplayVersion) for $kind, in $folder."

  Start-Process "$folder\dogear.exe"
  Test-Opens "Installed for $kind"
  Stop-Dogear

  # As the updater starts it when you press Restart to update: with a window, then Dogear opens again.
  Remove-Item "$folder\dogear-uninstall.exe"
  $update = Start-Process $Setup -ArgumentList "/P", "/UPDATE", "/R", "`"/INSTALLED=$folder`"" -PassThru
  if (-not (Wait-Until 30 { $update.HasExited -or (Test-Window "Updating Dogear") }) -or $update.HasExited) { Stop-Check "The update's window didn't open." }
  if (-not $update.WaitForExit(180000)) { Stop-Check "The update didn't finish in 3 minutes." }
  if (-not (Test-Path "$folder\dogear-uninstall.exe")) { Stop-Check "The update didn't install its files in $folder." }
  Test-Opens "Updated for $kind"
  Stop-Dogear

  Start-Process "$folder\uninstall.exe" -ArgumentList "/S" -Wait
  if (-not (Wait-Until 60 { -not (Test-Path $registry) -and -not (Test-Path "$folder\dogear.exe") })) { Stop-Check "Uninstalling left Dogear in $folder." }
  if (Test-Path $shortcut) { Stop-Check "Uninstalling left $shortcut." }
  Write-Output "Uninstalled for $kind."
}

if ((Get-Content "$notes\Lantern\kept.txt") -ne "A note") { Stop-Check "Uninstalling touched the notes." }
Write-Output "The notes are still there."
