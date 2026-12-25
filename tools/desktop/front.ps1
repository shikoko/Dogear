# Says the title of the window in front.
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Front {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
  public static string Title() {
    var text = new StringBuilder(200);
    GetWindowText(GetForegroundWindow(), text, 200);
    return text.ToString();
  }
}
"@
Write-Output ([Front]::Title())
