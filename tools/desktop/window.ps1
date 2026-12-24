# A window for the test of the real app to record: it changes colour ten times a second, as only
# changes are recorded.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = "Dogear test window"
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
[void]$form.ShowDialog()
