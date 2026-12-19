# Builds and runs the offline tests. Binaries are written outside the repository,
# into the private analysis tree.
#
#   pwsh -File tests/build-and-run.ps1            # unit tests only
#   pwsh -File tests/build-and-run.ps1 -Probe     # unit tests + installed-exe anchor probe
#
param(
    [switch]$Probe,
    [string]$BuildDir = 'C:\nt100-codebasemain\.local\addons-analysis\alt-attire-render-limit-unlocker-v2\build'
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = Split-Path -Parent $here
$include = Join-Path $root 'src'
$core = Join-Path $root 'src\attire_limit.cpp'

New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null

function Build-And-Run([string]$Name, [string]$Source) {
    $exe = Join-Path $BuildDir "$Name.exe"
    & clang++ -std=c++17 -O2 -Wall -Wextra -Werror -I $include $Source $core -o $exe
    if ($LASTEXITCODE -ne 0) { throw "clang++ failed for $Name (exit $LASTEXITCODE)" }
    & $exe
    if ($LASTEXITCODE -ne 0) { throw "$Name failed (exit $LASTEXITCODE)" }
}

Build-And-Run 'test_attire_limit' (Join-Path $here 'test_attire_limit.cpp')
if ($Probe) { Build-And-Run 'probe_installed_exe' (Join-Path $here 'probe_installed_exe.cpp') }
exit 0
