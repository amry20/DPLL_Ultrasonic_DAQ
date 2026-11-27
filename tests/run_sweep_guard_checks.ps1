$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$testDir = Join-Path ([IO.Path]::GetTempPath()) ('dpll-sweep-guard-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testDir | Out-Null
Copy-Item -LiteralPath (Join-Path $repo 'Services\SweepStartGuard.cs') -Destination (Join-Path $testDir 'SweepStartGuard.cs')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'sweep_guard_checks.cs.txt') -Destination (Join-Path $testDir 'Program.cs')
@'
<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup></Project>
'@ | Set-Content -LiteralPath (Join-Path $testDir 'GuardChecks.csproj') -Encoding UTF8
dotnet run --project (Join-Path $testDir 'GuardChecks.csproj') --nologo
if ($LASTEXITCODE -ne 0) { throw 'Sweep guard checks failed' }
