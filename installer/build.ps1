# Builds installer\out\AIHub-Setup.exe on Windows. Needs Inno Setup 6 and npm, both on GitHub's Windows machines.
# Everything that goes inside is pinned here and checked against its SHA-256 before use.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$here = $PSScriptRoot; $root = Split-Path $here
$node = '24.24.0'
$parts = @{
  'node.exe'     = @("https://nodejs.org/dist/v$node/win-x64/node.exe", '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e')
  'webview2.zip' = @('https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4443.33/microsoft.web.webview2.1.0.4443.33.nupkg', 'a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b')
}
$tmp = Join-Path $here 'tmp'; $stage = Join-Path $here 'stage'; $out = Join-Path $here 'out'
foreach ($d in $tmp, $stage, $out) { if (Test-Path $d) { Remove-Item $d -Recurse -Force }; New-Item -ItemType Directory $d | Out-Null }

foreach ($name in $parts.Keys) {
  $file = Join-Path $tmp $name
  Invoke-WebRequest $parts[$name][0] -OutFile $file
  if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $parts[$name][1]) { throw "$name is not the file that was expected" }
}
Expand-Archive "$tmp\webview2.zip" "$tmp\webview2"

# what AI Hub needs to run, and nothing else
New-Item -ItemType Directory "$stage\app", "$stage\runtime" | Out-Null
Copy-Item "$tmp\node.exe" "$stage\runtime"
foreach ($x in 'server', 'web', 'package.json', 'package-lock.json', 'README.md', 'README.bn.md') { Copy-Item "$root\$x" "$stage\app" -Recurse }
Push-Location "$stage\app"
npm ci --omit=dev --ignore-scripts --no-fund --no-audit
if ($LASTEXITCODE) { throw 'npm ci failed' }
Pop-Location
$wv = "$tmp\webview2"
Copy-Item "$wv\lib\net462\Microsoft.Web.WebView2.Core.dll", "$wv\lib\net462\Microsoft.Web.WebView2.WinForms.dll", "$wv\runtimes\win-x64\native\WebView2Loader.dll" $stage
New-Item -ItemType Directory "$stage\licenses" | Out-Null
Copy-Item "$wv\LICENSE.txt" "$stage\licenses\WebView2.txt"
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/v$node/LICENSE" -OutFile "$stage\licenses\Node.js.txt"

$version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version
Set-Content "$tmp\version.cs" "[assembly: System.Reflection.AssemblyVersion(`"$version.0`")]"
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /optimize /target:winexe /platform:x64 "/win32icon:$here\aihub.ico" "/win32manifest:$here\app.manifest" `
  /r:System.Web.Extensions.dll "/r:$stage\Microsoft.Web.WebView2.Core.dll" "/r:$stage\Microsoft.Web.WebView2.WinForms.dll" "/out:$stage\AIHub.exe" "$here\AIHub.cs" "$tmp\version.cs"
if ($LASTEXITCODE) { throw 'The program did not compile' }

$iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
& $iscc /Qp "/DVersion=$version" "/DStage=$stage" "$here\AIHub.iss"
if ($LASTEXITCODE) { throw 'The installer was not built' }
$hash = (Get-FileHash "$out\AIHub-Setup.exe" -Algorithm SHA256).Hash.ToLower()
Set-Content "$out\AIHub-Setup.exe.sha256" "$hash  AIHub-Setup.exe"
"AIHub-Setup.exe $version, $([math]::Round((Get-Item "$out\AIHub-Setup.exe").Length / 1MB, 1)) MB, SHA-256 $hash"
