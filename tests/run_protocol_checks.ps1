$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$testDir = Join-Path ([IO.Path]::GetTempPath()) ('dpll-protocol-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testDir | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'protocol_checks.cs.txt') -Destination (Join-Path $testDir 'Program.cs')
$projectPath = [System.Security.SecurityElement]::Escape((Join-Path $repo 'DPLL_Ultrasonic_Freq_Tracking_DAQ.csproj'))
@"
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable></PropertyGroup>
  <ItemGroup><ProjectReference Include="$projectPath" /></ItemGroup>
</Project>
"@ | Set-Content -LiteralPath (Join-Path $testDir 'ProtocolChecks.csproj') -Encoding UTF8
dotnet run --project (Join-Path $testDir 'ProtocolChecks.csproj') --nologo
if ($LASTEXITCODE -ne 0) { throw 'Protocol checks failed' }
