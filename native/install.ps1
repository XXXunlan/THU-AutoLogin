$ErrorActionPreference='Stop'
$path=(Resolve-Path (Join-Path $PSScriptRoot '..\extension')).ProviderPath
$path=$path.Substring(0,1).ToUpperInvariant()+$path.Substring(1)
$hash=[Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::Unicode.GetBytes($path))
$id=-join ($hash[0..15] | ForEach-Object { [char](97+($_ -shr 4)); [char](97+($_ -band 15)) })
$origin="chrome-extension://$id/"
$dir=Join-Path $env:LOCALAPPDATA 'THU-Login-Design\host'
New-Item -ItemType Directory -Force $dir | Out-Null
$allowed=Join-Path $dir 'Allowed.cs'
('static class Allowed {public const string Origin="'+$origin+'";}') | Set-Content -LiteralPath $allowed -Encoding ASCII
$exe=Join-Path $dir 'ThuLocal.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /r:System.Security.dll /r:System.Web.Extensions.dll "/out:$exe" $allowed (Join-Path $PSScriptRoot 'ThuLocal.cs')
if($LASTEXITCODE -ne 0){throw "Build failed"}
$name='cn.thu.local_login'
$file=Join-Path $dir 'host.json'
$json=@{name=$name;description='THU Login DPAPI';path=$exe;type='stdio';allowed_origins=@($origin)} | ConvertTo-Json
[IO.File]::WriteAllText($file,$json,[Text.UTF8Encoding]::new($false))
$key="HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$name"
if((Test-Path $key) -and (Get-Item $key).GetValue('') -ne $file){throw "Host name is already taken"}
New-Item -Path $key -Force | Out-Null
Set-Item -LiteralPath $key -Value $file
(Get-Item $key).GetValue('')
$origin
