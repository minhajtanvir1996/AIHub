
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
Go 'install muse' $ps '-NoLogo -NoProfile -NonInteractive -Command "irm https://dev.meta.ai/install.ps1 | iex"' 200
$m = "$env:LOCALAPPDATA\Programs\muse\muse.cmd"; $a = "$env:LOCALAPPDATA\agy\bin\agy.exe"; $c = "$env:USERPROFILE\.local\bin\claude.exe"
"hello" | Set-Content "$o\p.txt" -Encoding ascii
"Write a file" | Set-Content "$o\p.txt" -Encoding ascii
Go 'muse echo' $m "exec --provider echo --json --approval-mode never --trust-workspace --contributor-mode off --prompt-file $o\p.txt" 60
Go 'muse usage' $m 'usage' 20
Go 'muse schema help' $m 'schema --help' 20
Go 'claude login' "$env:USERPROFILE\.local\bin\claude.exe" '--version' 1
