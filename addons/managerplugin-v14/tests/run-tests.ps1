# Aurora Forge — offline build + test for addons/managerplugin-v14
#
# Builds everything into .local/addons-analysis/managerplugin-v14/build/ (never
# into the repo). Two steps:
#   1. the offline test binary (artificial image buffer, no Windows needed);
#   2. a compile-only check of the two loader plugin modules against the real
#      loader headers, which proves the ABI usage is correct without linking.
#
# Usage: powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1
#        powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1 -SkipPlugins

param([switch]$SkipPlugins)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
$slug = 'managerplugin-v14'
$src = Join-Path $root "addons\$slug\src"
$tests = Join-Path $root "addons\$slug\tests"
$out = Join-Path $root ".local\addons-analysis\$slug\build"
New-Item -ItemType Directory -Force -Path $out | Out-Null

$cxx = (Get-Command 'clang++.exe' -ErrorAction Stop).Source
$common = @('-std=c++20', '-O2', '-Wall', '-Wextra', '-Wpedantic', '-Werror', '-I', $src)

Write-Host "1/2 offline anchor-engine tests"
& $cxx @common (Join-Path $tests 'test_anchor_engine.cpp') '-o' (Join-Path $out 'test_anchor_engine.exe')
if ($LASTEXITCODE -ne 0) { throw "test build failed ($LASTEXITCODE)" }
& (Join-Path $out 'test_anchor_engine.exe')
if ($LASTEXITCODE -ne 0) { throw "offline tests failed ($LASTEXITCODE)" }

if (-not $SkipPlugins) {
    Write-Host "2/2 compile-only check of the loader plugin modules"
    $loader = Join-Path $root 'loaders\Secure-DataCtrlLink-WWE2K26\src'
    $pluginFlags = $common + @('-I', (Join-Path $loader 'shared'), '-I', (Join-Path $loader 'core'),
                               '-Wno-cast-function-type', '-Wno-microsoft-anon-tag')
    foreach ($module in @('no_manager_eject.cpp', 'manager_brawl.cpp')) {
        $object = Join-Path $out ([System.IO.Path]::GetFileNameWithoutExtension($module) + '.o')
        & $cxx @pluginFlags '-c' (Join-Path $src $module) '-o' $object
        if ($LASTEXITCODE -ne 0) { throw "$module did not compile ($LASTEXITCODE)" }
        Write-Host "  compiled $module"
    }
} else {
    Write-Host "2/2 skipped (-SkipPlugins)"
}

Write-Host "artifacts in $out"
