$env:PSModulePath = $null
$o = "$env:TEMP\o"; mkdir $o | Out-Null
function Go($name, $file, $line, $sec) {
  $p = Start-Process $file $line -PassThru -WindowStyle Hidden -RedirectStandardOutput "$o\1.txt" -RedirectStandardError "$o\2.txt" -RedirectStandardInput "$o\in.txt"
  $null = $p.Handle
  $done = $p.WaitForExit($sec * 1000)
  "######## $name  ended=$done code=$(if ($done) { $p.ExitCode })"
  Get-Content "$o\1.txt" -TotalCount 120; '-- err'; Get-Content "$o\2.txt" -TotalCount 60
  if (-not $done) { taskkill /pid $p.Id /T /F 2>&1 | Out-Null }
}
'{"event":"user","message":{"content":"Say hi"}}' | Set-Content "$o\in.txt" -Encoding ascii
$ps = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
foreach ($u in 'https://dev.meta.ai/install.ps1', 'https://antigravity.google/cli/install.ps1', 'https://claude.ai/install.ps1') { Go "install $u" $ps "-NoLogo -NoProfile -NonInteractive -Command `"irm $u | iex`"" 200 }
$m = "$env:LOCALAPPDATA\Programs\muse\muse.cmd"; $a = "$env:LOCALAPPDATA\agy\bin\agy.exe"; $c = "$env:USERPROFILE\.local\bin\claude.exe"
"hello" | Set-Content "$o\p.txt" -Encoding ascii
Go 'muse login' $m 'login' 15
Go 'muse login help' $m 'login --help' 15
Go 'muse exec' $m "exec --json --approval-mode never --trust-workspace --contributor-mode off --prompt-file $o\p.txt" 40
Go 'agy ask' $a '--input-format stream-json --output-format stream-json --disable-slash-commands --mode plan' 40
Go 'claude login' $c 'auth login' 12
Go 'muse help' $m '--help' 15
Go 'muse exec help' $m 'exec --help' 15
Get-ChildItem "$env:USERPROFILE\.config\muse" -Recurse -ErrorAction SilentlyContinue | Select-Object FullName, Length | Format-Table -Auto
'END'
