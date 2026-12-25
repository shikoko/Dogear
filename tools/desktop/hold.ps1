# Holds a key down in the window that's in front, as a person would, and lets go of it:
#
#   hold.ps1 0x09 3      Tab, for 3 seconds
param([Parameter(Mandatory)][int]$Key, [Parameter(Mandatory)][double]$Seconds)
Add-Type -Namespace Native -Name Keys -MemberDefinition @'
[DllImport("user32.dll")]
public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
'@
$up = 2
[Native.Keys]::keybd_event($Key, 0, 0, [UIntPtr]::Zero)
try { Start-Sleep -Milliseconds ($Seconds * 1000) } finally { [Native.Keys]::keybd_event($Key, 0, $up, [UIntPtr]::Zero) }
