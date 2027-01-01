# Goes through the installer by hand and takes pictures of what a person sees.
param($Setup, $Pics)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System; using System.Runtime.InteropServices; public static class W { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e); public struct R { public int L, T, Rr, B; } }'
function Shoot($name) { Start-Sleep 2; $r = New-Object W+R; [W]::GetWindowRect([W]::GetForegroundWindow(), [ref]$r) | Out-Null; $w = [Math]::Max(200, $r.Rr - $r.L - 14); $h = [Math]::Max(100, $r.B - $r.T - 7); $p = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($p); $g.CopyFromScreen($r.L + 7, $r.T, 0, 0, $p.Size); $p.Save("$Pics\$name.png"); "$name $w x $h" }
function Click-Last-Button { $r = New-Object W+R; [W]::GetWindowRect([W]::GetForegroundWindow(), [ref]$r) | Out-Null; [W]::SetCursorPos($r.Rr - 60, $r.B - 32) | Out-Null; Start-Sleep -Milliseconds 300; [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
Start-Process $Setup; Start-Sleep 4
Shoot 'wizard-1'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Shoot 'wizard-2'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
for ($i = 0; $i -lt 60 -and -not (Test-Path "$env:LOCALAPPDATA\Programs\AI Hub\unins000.dat"); $i++) { Start-Sleep 1 }
Start-Sleep 3; Shoot 'wizard-3'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
for ($i = 0; $i -lt 40 -and -not (Get-Process AIHub -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
if (-not (Get-Process AIHub -ErrorAction SilentlyContinue)) { throw 'AI Hub did not open after the installer' }
Start-Sleep 8; Shoot 'opened'
& "$env:LOCALAPPDATA\Programs\AI Hub\AIHub.exe" --quit | Out-Null
# removing: Yes to the program, and No to the data
$app = "$env:LOCALAPPDATA\Programs\AI Hub"
Start-Process "$app\unins000.exe"; Start-Sleep 3
Shoot 'remove-1'; [System.Windows.Forms.SendKeys]::SendWait('{LEFT}{ENTER}')
Start-Sleep 2; Shoot 'remove-2'; Click-Last-Button
for ($i = 0; $i -lt 40 -and (Test-Path "$app\AIHub.exe"); $i++) { Start-Sleep 1 }
Start-Sleep 2; Shoot 'remove-3'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
if (Test-Path "$app\AIHub.exe") { throw 'The program is still there' }
if (-not (Test-Path "$env:LOCALAPPDATA\AIHub\aihub.db")) { throw 'No must keep the data' }
'ok: No keeps the groups and chats'
