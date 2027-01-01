# Goes through the installer by hand and takes pictures of what a person sees.
param($Setup, $Pics)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System; using System.Runtime.InteropServices; public static class W { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); public struct R { public int L, T, Rr, B; } }'
function Shoot($name) { Start-Sleep 2; $r = New-Object W+R; [W]::GetWindowRect([W]::GetForegroundWindow(), [ref]$r) | Out-Null; $w = [Math]::Max(200, $r.Rr - $r.L - 14); $h = [Math]::Max(100, $r.B - $r.T - 7); $p = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($p); $g.CopyFromScreen($r.L + 7, $r.T, 0, 0, $p.Size); $p.Save("$Pics\$name.png"); "$name $w x $h" }
Start-Process $Setup; Start-Sleep 4
Shoot 'wizard-1'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Shoot 'wizard-2'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
for ($i = 0; $i -lt 60 -and -not (Test-Path "$env:LOCALAPPDATA\Programs\AI Hub\unins000.dat"); $i++) { Start-Sleep 1 }
Start-Sleep 3; Shoot 'wizard-3'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
for ($i = 0; $i -lt 40 -and -not (Get-Process AIHub -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
if (-not (Get-Process AIHub -ErrorAction SilentlyContinue)) { throw 'AI Hub did not open after the installer' }
Start-Sleep 8; Shoot 'opened'
& "$env:LOCALAPPDATA\Programs\AI Hub\AIHub.exe" --quit | Out-Null
# the question of the uninstaller, answered with Enter: keep the data
Start-Process "$env:LOCALAPPDATA\Programs\AI Hub\unins000.exe" '/LANG=bn'; Start-Sleep 3
Shoot 'remove-1'; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Shoot 'remove-2'
Get-Process | Where-Object Name -like '*unins*' | Stop-Process -Force
