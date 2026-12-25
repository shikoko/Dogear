# Says where one of Dogear's windows is, in the screen's own pixels: left, top, right, bottom, and whether it's
# maximized. With -To or -Maximize it's moved first, and put in front. -Front only puts it in front.
#
#   place.ps1
#   place.ps1 -To "60,40,860,560"
#   place.ps1 -Maximize
#   place.ps1 -Title "Dogear test window" -Minimize
param([string]$Title = "Dogear", [string]$To, [switch]$Maximize, [switch]$Minimize, [switch]$Front)
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Place {
  delegate bool Each(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr nothing);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, int[] edges);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint how);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  // Without this, Windows gives other numbers on a screen with another scale.
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

  // Dogear has hidden windows of the same name.
  public static IntPtr Find(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((window, nothing) => {
      var text = new StringBuilder(200);
      GetWindowText(window, text, 200);
      if (IsWindowVisible(window) && text.ToString() == title) found = window;
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    return found;
  }
  public static int[] Edges(IntPtr window) {
    var edges = new int[4];
    GetWindowRect(window, edges);
    return edges;
  }
  // Twice, as it changes size when it arrives on a screen with another scale.
  public static void Move(IntPtr window, int[] to) {
    for (int i = 0; i < 2; i++) SetWindowPos(window, IntPtr.Zero, to[0], to[1], to[2] - to[0], to[3] - to[1], 0x0014);
  }
}
"@
[void][Place]::SetThreadDpiAwarenessContext([IntPtr]-4)
$window = [Place]::Find($Title)
if ($window -eq [IntPtr]::Zero) { Write-Output "There's no window called $Title."; exit 1 }
if ($To) { [Place]::Move($window, [int[]]($To -split ",")) }
if ($Maximize) { [void][Place]::ShowWindow($window, 3) }
if ($Minimize) { [void][Place]::ShowWindow($window, 6) }
if ($To -or $Maximize -or $Front) {
  # Windows lets a program put a window in front right after a key is pressed.
  (New-Object -ComObject WScript.Shell).SendKeys("{F15}")
  [void][Place]::SetForegroundWindow($window)
  Start-Sleep -Seconds 1
}
Write-Output ("$([Place]::Edges($window) -join ',')" + $(if ([Place]::IsZoomed($window)) { " maximized" }))
