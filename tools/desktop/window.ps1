# A window for the test of the real app to record: it changes colour ten times a second, as only
# changes are recorded.
#
#   window.ps1                                      a window that can be recorded at once
#   window.ps1 -Title "Another window" -Opening 5   one that can't be for its first 5 seconds
param([string]$Title = "Dogear test window", [int]$Opening = 0)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
if ($Opening) { $form.FormBorderStyle = "FixedToolWindow" }
$form.StartPosition = "Manual"
$form.Location = New-Object System.Drawing.Point(60, 60)
$form.Size = New-Object System.Drawing.Size(800, 560)
$script:step = 0
$script:shown = [System.Diagnostics.Stopwatch]::new()
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
  $script:step = ($script:step + 8) % 256
  $form.BackColor = [System.Drawing.Color]::FromArgb($script:step, 90, 255 - $script:step)
  if ($form.FormBorderStyle -eq "FixedToolWindow" -and $script:shown.Elapsed.TotalSeconds -ge $Opening) {
    $form.FormBorderStyle = "Sizable"
  }
})
$form.Add_Shown({ $form.Activate(); $script:shown.Start(); $timer.Start() })
[void]$form.ShowDialog()
