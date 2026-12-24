# A window for the test of the real app to record: it changes colour ten times a second, as only
# changes are recorded.
#
#   window.ps1                                      a window that can be recorded at once
#   window.ps1 -Title "Another window" -Opening 5   one that's in front for 5 seconds before it shows
param([string]$Title = "Dogear test window", [int]$Opening = 0)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
$form.StartPosition = "Manual"
$form.Location = New-Object System.Drawing.Point(60, 60)
$form.Size = New-Object System.Drawing.Size(800, 560)
$script:step = 0
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
  $script:step = ($script:step + 8) % 256
  $form.BackColor = [System.Drawing.Color]::FromArgb($script:step, 90, 255 - $script:step)
})
$form.Add_Shown({ $form.Activate(); $timer.Start() })
if ($Opening) {
  Add-Type -Namespace Test -Name Front -MemberDefinition @"
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
"@
  # Asking for its number makes the window, without showing it.
  $window = $form.Handle
  $shell = New-Object -ComObject WScript.Shell
  $clock = [System.Diagnostics.Stopwatch]::StartNew()
  while ($clock.Elapsed.TotalSeconds -lt $Opening) {
    if ([Test.Front]::GetForegroundWindow() -ne $window) {
      # Windows lets a program put a window in front right after a key is pressed.
      $shell.SendKeys("{F15}")
      [void][Test.Front]::SetForegroundWindow($window)
    }
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 50
  }
}
[void]$form.ShowDialog()
