# Ghidra headless helper (lead-owned, read-only for item workers)
#
# Imports a PE (or other binary) into a throw-away Ghidra project, runs
# ExportDecomp.java, and writes evidence to .local/addons-analysis/<Slug>/export/.
#
# Nothing here is committed: ghidra-projects/ and .local/ are gitignored.
#
# Examples
#   .\run-headless.ps1 -Slug thumbtacklimit -InputFile 'D:\Addons-Torip\decompile\ThumbtackLimit\ThumbtackLimit\ThumbtackLimit.asi'
#   .\run-headless.ps1 -Slug thumbtacklimit -InputFile <path> -KeepProject
#
# Outputs (under .local/addons-analysis/<Slug>/export/):
#   decompiled.c   pseudo-C per function (EVIDENCE ONLY - never copy into src/)
#   functions.txt  address, size, name
#   strings.txt    defined strings with addresses
#   sections.txt   memory blocks
param(
    [Parameter(Mandatory = $true)][string]$Slug,
    [Parameter(Mandatory = $true)][string]$InputFile,
    [switch]$KeepProject,
    [string]$ProjectSuffix = '',
    [string]$MaxMem = '2048M'
)

$ErrorActionPreference = 'Stop'
$base = 'C:\nt100-codebasemain'
$ghidra = Join-Path $base '.local\installed-tools\ghidra-12.2'
$env:JAVA_HOME = Join-Path $base '.local\installed-tools\temurin-25'
$env:MAXMEM = $MaxMem

if (-not (Test-Path -LiteralPath $InputFile)) { throw "Input not found: $InputFile" }

$analysisRoot = Join-Path $base ".local\addons-analysis\$Slug"
$exportDir = Join-Path $analysisRoot 'export'
New-Item -ItemType Directory -Force -Path $exportDir | Out-Null

$projName = if ($ProjectSuffix) { "$Slug-$ProjectSuffix" } else { $Slug }
$projDir = Join-Path $base "ghidra-projects\addons\$projName"
New-Item -ItemType Directory -Force -Path $projDir | Out-Null

$hash = (Get-FileHash -LiteralPath $InputFile -Algorithm SHA256).Hash
"input=$InputFile`nsha256=$hash`nproject=$projDir`nexport=$exportDir" |
    Set-Content -LiteralPath (Join-Path $analysisRoot 'run.txt') -Encoding ascii

$headlessArgs = @(
    $projDir,
    ('P_' + ($projName -replace '[^A-Za-z0-9_]', '_')),
    '-import', $InputFile,
    '-scriptPath', (Join-Path $base 'addons\_tools\ghidra'),
    '-postScript', 'ExportDecomp.java', $exportDir,
    '-analysisTimeoutPerFile', '1800'
)
if (-not $KeepProject) { $headlessArgs += '-deleteProject' }

# Note: never assign to $args - it is a reserved automatic variable in PowerShell.
& (Join-Path $ghidra 'support\analyzeHeadless.bat') @headlessArgs
if ($LASTEXITCODE -ne 0) { throw "analyzeHeadless failed with exit code $LASTEXITCODE" }

Get-ChildItem $exportDir | Select-Object Name, Length
