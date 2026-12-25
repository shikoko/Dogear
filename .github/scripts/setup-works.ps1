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
  # Straight to the log, also from a function whose answer is kept.
  Write-Host "::error::$Why"
  if (Test-Path $log) { Get-Content $log | Write-Host }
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
[DllImport("user32.dll")]
public static extern bool PostMessageW(IntPtr window, uint message, IntPtr first, IntPtr second);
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
# Where Dogear's window is. With an answer from before, it's moved there first.
function Get-Place([string]$To) { & "$PSScriptRoot/../../tools/desktop/place.ps1" -To $To }
# Closes the window, as its button does. Dogear keeps where it was.
function Close-Window {
  $close = 0x0010
  [Native.Windows]::PostMessageW([Native.Windows]::FindWindowW([NullString]::Value, "Dogear"), $close, 0, 0) | Out-Null
  if (-not (Wait-Until 20 { -not (Test-Window "Dogear") })) { Stop-Check "Dogear's window didn't close." }
}
# Not the ones that an AI works through.
function Get-Dogear { Get-Process dogear -ErrorAction SilentlyContinue | Where-Object Id -NotIn $ais.Id }
function Stop-Dogear {
  Get-Dogear | Stop-Process -Force
  if (-not (Wait-Until 20 { -not (Get-Dogear) })) { Stop-Check "Dogear didn't stop." }
}
# An AI that works with the notes, as Claude Code starts it (src-tauri/notes/src/mcp.rs).
function Connect-AI {
  $start = [Diagnostics.ProcessStartInfo]::new("$folder\dogear.exe", "mcp")
  $start.RedirectStandardInput = $start.RedirectStandardOutput = $true
  $ai = [Diagnostics.Process]::Start($start)
  $hello = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},' +
    '"clientInfo":{"name":"setup-works","version":"1"}}}'
  Read-Answer $ai "Just connected" $hello | Out-Null
  $ai.StandardInput.WriteLine('{"jsonrpc":"2.0","method":"notifications/initialized"}')
  return $ai
}
function Read-Answer($AI, [string]$When, [string]$Question) {
  if ($AI.HasExited) { Stop-Check "$When, the AI had lost Dogear." }
  $AI.StandardInput.WriteLine($Question)
  $answer = $AI.StandardOutput.ReadLineAsync()
  if (-not $answer.Wait(20000) -or $answer.Result -notlike '*"result"*') { Stop-Check "$When, the AI got no answer from Dogear: $($answer.Result)" }
  return $answer.Result
}
function Test-AIs([string]$When) {
  $question = '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_notes","arguments":{}}}'
  foreach ($ai in $ais) { Read-Answer $ai $When $question | Out-Null }
  Write-Output "$When, Dogear still answers $($ais.Count) connected AI(s)."
}

$notes = "$env:USERPROFILE\Dogear"
New-Item -ItemType Directory -Force "$notes\Lantern" | Out-Null
Set-Content "$notes\Lantern\kept.txt" "A note"

foreach ($kind in "just me", "everyone") {
  $everyone = $kind -eq "everyone"
  $ais = @()
  $registry = if ($everyone) { "HKLM:\$entry" } else { "HKCU:\$entry" }
  $menu = if ($everyone) { $env:ProgramData } else { $env:APPDATA }
  $shortcut = "$menu\Microsoft\Windows\Start Menu\Programs\Dogear.lnk"

  if ($everyone) { Invoke-Setup "/S", "/ALLUSERS", "/NS" } else { Invoke-Setup "/S", "/NS" }
  if (-not (Test-Path $registry)) { Stop-Check "Installed for $kind, it isn't in Windows' list of apps." }
  $about = Get-ItemProperty $registry
  $folder = $about.InstallLocation.Trim('"')
  foreach ($file in "$folder\dogear.exe", "$folder\dogear-uninstall.exe", "$folder\dogear-hear.exe", $shortcut) {
    if (-not (Test-Path $file)) { Stop-Check "Installed for $kind, there's no $file." }
  }
  # With nothing to listen for, it closes.
  "" | & "$folder\dogear-hear.exe"
  if ($LASTEXITCODE -ne 0) { Stop-Check "Installed for $kind, the program that listens ended with $LASTEXITCODE." }
  if ($about.UninstallString -notlike "*dogear-uninstall.exe*") { Stop-Check "Uninstalling opens $($about.UninstallString), not Dogear's own window." }
  Write-Output "Installed version $($about.DisplayVersion) for $kind, in $folder."

  Start-Process "$folder\dogear.exe"
  Test-Opens "Installed for $kind"
  $place = Get-Place "70,50,870,550"
  Close-Window
  Stop-Dogear

  # As the updater starts it when you press Restart to update: with a window, then Dogear opens again.
  # Meanwhile an AI is connected, and stays connected.
  $ais += Connect-AI
  Remove-Item "$folder\dogear-uninstall.exe"
  $update = Start-Process $Setup -ArgumentList "/P", "/UPDATE", "/R", "`"/INSTALLED=$folder`"" -PassThru
  if (-not (Wait-Until 30 { $update.HasExited -or (Test-Window "Updating Dogear") }) -or $update.HasExited) { Stop-Check "The update's window didn't open." }
  if (-not $update.WaitForExit(180000)) { Stop-Check "The update didn't finish in 3 minutes." }
  if (-not (Test-Path "$folder\dogear-uninstall.exe")) { Stop-Check "The update didn't install its files in $folder." }
  Test-Opens "Updated for $kind"
  if ((Get-Place) -ne $place) { Stop-Check "Dogear was at $place, and after the update it's at $(Get-Place)." }
  Test-AIs "Updated for $kind"
  Stop-Dogear

  # As Dogear installs an update when you quit it, which it only does if it's installed just for you.
  if (-not $everyone) {
    $ais += Connect-AI
    Invoke-Setup "/S", "/UPDATE", "`"/INSTALLED=$folder`""
    Test-AIs "Updated again for $kind"
  }

  # With the AIs still connected. What was downloaded for talking goes too.
  New-Item -ItemType Directory -Force "$notes\.speech\model" | Out-Null
  Set-Content "$notes\.speech\model\large.bin" "A model"
  Start-Process "$folder\uninstall.exe" -ArgumentList "/S" -Wait
  if (-not (Wait-Until 60 { -not (Test-Path $registry) -and -not (Test-Path $folder) })) { Stop-Check "Uninstalling left Dogear in $folder." }
  foreach ($left in $shortcut, "$notes\.speech") {
    if (Test-Path $left) { Stop-Check "Uninstalling left $left." }
  }
  Write-Output "Uninstalled for $kind."
}

if ((Get-Content "$notes\Lantern\kept.txt") -ne "A note") { Stop-Check "Uninstalling touched the notes." }
Write-Output "The notes are still there."
