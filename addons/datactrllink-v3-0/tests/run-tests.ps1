# Aurora Forge - offline build + test for addons/datactrllink-v3-0
#
# Builds into .local/addons-analysis/datactrllink-v3-0/build/ (never the repo).
#   1. loader-contract unit tests (pure C++, no Windows APIs);
#   2. the load_plan_cli tool;
#   3. a smoke run of the tool over a synthetic plugins directory.
#
# Usage: powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
$slug = 'datactrllink-v3-0'
$src = Join-Path $root "addons\$slug\src"
$tests = Join-Path $root "addons\$slug\tests"
$out = Join-Path $root ".local\addons-analysis\$slug\build"
New-Item -ItemType Directory -Force -Path $out | Out-Null

$cxx = (Get-Command 'clang++.exe' -ErrorAction Stop).Source
$common = @('-std=c++20', '-O2', '-Wall', '-Wextra', '-Wpedantic', '-Werror', '-I', $src)

Write-Host '1/3 loader contract tests'
& $cxx @common (Join-Path $src 'host_contract.cpp') (Join-Path $tests 'test_host_contract.cpp') `
    '-o' (Join-Path $out 'test_host_contract.exe')
if ($LASTEXITCODE -ne 0) { throw "test build failed ($LASTEXITCODE)" }
& (Join-Path $out 'test_host_contract.exe')
if ($LASTEXITCODE -ne 0) { throw "tests failed ($LASTEXITCODE)" }

Write-Host '2/3 load_plan_cli'
& $cxx @common (Join-Path $src 'host_contract.cpp') (Join-Path $src 'load_plan_cli.cpp') `
    '-o' (Join-Path $out 'load_plan_cli.exe')
if ($LASTEXITCODE -ne 0) { throw "cli build failed ($LASTEXITCODE)" }

Write-Host '3/3 cli smoke test on a synthetic plugins folder'
$sandbox = Join-Path $out 'plugins-sandbox'
New-Item -ItemType Directory -Force -Path $sandbox | Out-Null
foreach ($name in @('AuroraForge.CAKModLoader.ftrib', 'AuroraForge.Entrance60FPS.ftrib', 'Stray.dlp')) {
    [IO.File]::WriteAllBytes((Join-Path $sandbox $name), [byte[]](1, 2, 3, 4))
}
$registry = Join-Path $out 'registry.tsv'
$lines = @(
    "# filename`tsha256`tpriority`tcore|extra",
    "AuroraForge.CAKModLoader.ftrib`t-`t10`textra",
    "AuroraForge.Entrance60FPS.ftrib`t-`t20`textra"
)
[IO.File]::WriteAllLines($registry, $lines, (New-Object Text.UTF8Encoding($false)))

& (Join-Path $out 'load_plan_cli.exe') '--scan' $sandbox '--registry' $registry
$scanExit = $LASTEXITCODE
Write-Host ("  scan exit code: {0}" -f $scanExit)

& (Join-Path $out 'load_plan_cli.exe') '--scan' $sandbox '--registry' $registry '--json' |
    Out-String | ForEach-Object {
        [IO.File]::WriteAllText((Join-Path $out 'plan.json'), $_, (New-Object Text.UTF8Encoding($false)))
    }
Write-Host ("  plan.json written to {0}" -f (Join-Path $out 'plan.json'))

Write-Host "artifacts in $out"
