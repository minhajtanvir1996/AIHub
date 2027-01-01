# Installs, runs, updates and removes AI Hub on a real Windows, the way a person would.
# Usage: installer.ps1 <AIHub-Setup.exe> <folder of version 0.2.0> <folder for pictures>
param($Setup, $Old, $Pics)
$ErrorActionPreference = 'Stop'
$app = "$env:LOCALAPPDATA\Programs\AI Hub"; $exe = "$app\AIHub.exe"; $data = "$env:LOCALAPPDATA\AIHub"
$here = $PSScriptRoot; $nodeForTests = (Get-Command node).Source
New-Item -ItemType Directory $Pics -Force | Out-Null
$env:VERSION = (Get-Content "$here\..\..\package.json" -Raw | ConvertFrom-Json).version
$env:GROUP = "$env:USERPROFILE\Documents\Shop site"; New-Item -ItemType Directory $env:GROUP -Force | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

try { Set-DisplayResolution -Width 1600 -Height 900 -Force } catch { "screen stays $([System.Windows.Forms.Screen]::PrimaryScreen.Bounds)" }
(New-Object -ComObject Shell.Application).MinimizeAll()

function Ok($what, $test) { if (-not $test) { throw "NOT OK: $what" }; "ok: $what" }
function Wait-For($what, $test, $s = 40) { for ($i = 0; $i -lt $s * 4; $i++) { if (& $test) { "ok: $what"; return }; Start-Sleep -Milliseconds 250 }; throw "NOT OK: $what" }
function Shoot($name) { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $p = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($p); $g.CopyFromScreen(0, 0, 0, 0, $b.Size); $p.Save("$Pics\$name.png"); $g.Dispose() }
function Ours { @(Get-Process AIHub -ErrorAction SilentlyContinue) + @(Get-Process node, chrome, msedge -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$app*" }) }
function Start-Hub {
  # as on a PC without Node.js, and with a door for this test
  $keep = $env:PATH; $env:PATH = "$env:WINDIR\System32;$env:WINDIR;$env:WINDIR\System32\WindowsPowerShell\v1.0"
  Ok 'node is not on the PATH of AI Hub' (-not (Get-Command node -ErrorAction SilentlyContinue))
  Start-Process $exe '--test-port=9333'
  $env:PATH = $keep
}
function Window($step, $pic) { & $nodeForTests "$here\window.mjs" $step $pic; if ($LASTEXITCODE) { Shoot "failed-$step"; Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Select-Object -First 1 -ExpandProperty CommandLine; if (Test-Path "$data\aihub.log") { Get-Content "$data\aihub.log" }; throw "NOT OK: $step" } }
function Install { $p = Start-Process $Setup '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/LANG=bn', "/LOG=$Pics\setup.log" -Wait -PassThru; Ok 'silent install' ($p.ExitCode -eq 0) }

'--- data of 0.2.0, made by the real 0.2.0'
& $nodeForTests "$here\old-data.mjs" $Old "$env:USERPROFILE\Documents\Old site"; if ($LASTEXITCODE) { throw 'no old data' }

'--- install'
Install
Ok 'the program is there' (Test-Path $exe)
Ok 'Start menu icon' (Test-Path "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\AI Hub.lnk")
Ok 'desktop icon' (Test-Path "$([Environment]::GetFolderPath('Desktop'))\AI Hub.lnk")
$reg = Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall | Get-ItemProperty | Where-Object DisplayName -eq 'AI Hub'
Ok 'listed in the Windows settings for this user only' ($reg.DisplayVersion -eq $env:VERSION)
Ok 'nothing for all users' (-not (Test-Path 'C:\Program Files\AI Hub'))

'--- start, with the old group going on'
Start-Hub
Window old "$Pics\group.png"
Ok 'the work is in the folder' (Test-Path "$env:USERPROFILE\Documents\Old site\index.html")
Shoot 'desktop'
Ok 'no black window' (-not (Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like '*node*' }))

'--- a second double-click only brings the window forward'
Start-Process $exe -Wait
Ok 'one AI Hub' (@(Get-Process AIHub).Count -eq 1)

'--- an update while work is running'
Window demo "$Pics\today.png"
$env:HASH = '#/'; Window go ''; Start-Sleep 3; Shoot 'windows'
Ok 'work is running' ((Ours).Count -ge 2)
Install
Ok 'the update closed everything' ((Ours).Count -eq 0)
Start-Hub
Window same ''
Ok 'old data kept its copy and its place' ((Test-Path "$data\aihub.db"))

'--- closing'
$p = Get-Process AIHub; $p.CloseMainWindow() | Out-Null
Wait-For 'the X with no work running ends everything' { (Ours).Count -eq 0 }
Start-Hub
Window demo ''
(Get-Process AIHub).CloseMainWindow() | Out-Null; Start-Sleep 2; Shoot 'close-question'
Ok 'the X with work running asks first' ((Ours).Count -ge 2)
Stop-Process -Name AIHub -Force
Wait-For 'even a killed AI Hub leaves nothing behind' { (Ours).Count -eq 0 }

'--- the same place is taken by the ZIP version'
$z = Start-Process $nodeForTests '--disable-warning=ExperimentalWarning', "$here\..\..\server\index.js" -PassThru -WindowStyle Hidden
Start-Sleep 4; Start-Hub; Start-Sleep 5; Shoot 'already-open'
Ok 'AI Hub says so and waits' ((Get-Process AIHub).MainWindowHandle -ne 0 -and -not (Get-Process node | Where-Object { $_.Path -like "$app*" }))
Stop-Process -Name AIHub -Force; & taskkill /pid $z.Id /T /F | Out-Null

'--- a PC that can not show our own window'
Start-Process $exe '--in-browser'; Start-Sleep 12; Shoot 'in-browser'
Ok 'the browser shows it, and the small window stays' ((Get-Process AIHub).MainWindowHandle -ne 0 -and (Get-Content "$data\aihub.log" -Raw) -match 'No window of our own')
& $exe --quit | Out-Null; Wait-For 'and it ends as well' { (Ours).Count -eq 0 }
Get-Process msedge, chrome, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

'--- installing an AI tool from the page'
Start-Hub
Window install "$Pics\ai.png"
Shoot 'install-window'
Get-Process powershell -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Stop-Process -Force

'--- uninstall'
$un = ($reg.UninstallString -replace '"', '')
Start-Process $un '/VERYSILENT', '/SUPPRESSMSGBOXES' -Wait
Wait-For 'the program is gone' { -not (Test-Path $exe) }
Ok 'it closed AI Hub first' ((Ours).Count -eq 0)
Ok 'icons are gone' (-not (Test-Path "$([Environment]::GetFolderPath('Desktop'))\AI Hub.lnk"))
Ok 'groups and chats are still there' (Test-Path "$data\aihub.db")

'--- installing again brings everything back'
Install; Start-Hub; Window same ''
& $exe --quit | Out-Null; Wait-For 'quit from outside' { (Ours).Count -eq 0 }
'ALL OK'
