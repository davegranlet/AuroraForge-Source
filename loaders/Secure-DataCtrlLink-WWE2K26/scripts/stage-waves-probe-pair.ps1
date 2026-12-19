$ErrorActionPreference = 'Stop'

# Stage the rebuilt Aurora loader DLL and Waves Water Probe addon. Preserve a
# verified rollback and leave the manifest, other plugins, and config untouched.
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$BuildRoot = Join-Path $ProjectRoot 'build'
$GameRoot = 'C:\SteamLibrary\steamapps\common\WWE 2K26'
$BuiltDll = Join-Path $BuildRoot 'dinput8.dll'
$BuiltProbe = Join-Path $BuildRoot 'plugins\AuroraForge.WavesWaterProbe.ftrib'
$GameDll = Join-Path $GameRoot 'dinput8.dll'
$GameProbe = Join-Path $GameRoot 'Plugins\AuroraForge.WavesWaterProbe.ftrib'
$Manifest = Join-Path $GameRoot 'mods\manifest.json'
$OutputRoot = Join-Path $ProjectRoot 'outputs\loader-staging'
$AddonRegistry = Join-Path $ProjectRoot 'src\core\addon_registry.hpp'

foreach ($Path in @($BuiltDll, $BuiltProbe, $GameDll, $GameProbe, $Manifest, $AddonRegistry)) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Required file missing: $Path" }
}
$Running = Get-Process -Name 'WWE2K26_x64' -ErrorAction SilentlyContinue
if ($Running) { throw 'WWE2K26_x64.exe is running; close the game before staging loader files.' }

function Get-Sha256([string]$Path) {
    (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash.ToUpperInvariant()
}

$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$RollbackRoot = Join-Path $GameRoot "aurora-loader-backup-$Stamp-fogpro-v5"
$Receipt = Join-Path $OutputRoot "stage-$Stamp-waves-probe-pair.json"
if (Test-Path -LiteralPath $RollbackRoot) { throw "Rollback already exists: $RollbackRoot" }
if (Test-Path -LiteralPath $Receipt) { throw "Receipt already exists: $Receipt" }

$BeforeManifest = Get-Sha256 $Manifest
$BeforeDll = Get-Sha256 $GameDll
$BeforeProbe = Get-Sha256 $GameProbe
$CandidateDll = Get-Sha256 $BuiltDll
$CandidateProbe = Get-Sha256 $BuiltProbe
$RegistryText = [System.IO.File]::ReadAllText($AddonRegistry)
if (-not $RegistryText.Contains($CandidateProbe.ToLowerInvariant())) {
    throw "Built probe SHA-256 $CandidateProbe is not approved by the loader registry; refusing to stage a loader that would reject its addon."
}
New-Item -ItemType Directory -Force -Path $RollbackRoot, $OutputRoot | Out-Null
Copy-Item -LiteralPath $GameDll -Destination (Join-Path $RollbackRoot 'dinput8.dll')
Copy-Item -LiteralPath $GameProbe -Destination (Join-Path $RollbackRoot 'AuroraForge.WavesWaterProbe.ftrib')
if ((Get-Sha256 (Join-Path $RollbackRoot 'dinput8.dll')) -ne $BeforeDll -or
    (Get-Sha256 (Join-Path $RollbackRoot 'AuroraForge.WavesWaterProbe.ftrib')) -ne $BeforeProbe) {
    throw 'Rollback copy verification failed; installed files were not changed.'
}

try {
    Copy-Item -LiteralPath $BuiltDll -Destination $GameDll -Force
    Copy-Item -LiteralPath $BuiltProbe -Destination $GameProbe -Force
    if ((Get-Sha256 $GameDll) -ne $CandidateDll -or
        (Get-Sha256 $GameProbe) -ne $CandidateProbe) {
        throw 'Staged loader hash verification failed.'
    }
    if ((Get-Sha256 $Manifest) -ne $BeforeManifest) { throw 'Game mod manifest changed during staging.' }
    $Result = [ordered]@{
        schema = 'aurora-forge/staged-waves-probe-pair/v1'
        stagedAt = (Get-Date).ToString('o')
        gameRoot = $GameRoot
        dll = [ordered]@{ path = $GameDll; sha256 = $CandidateDll; rollbackSha256 = $BeforeDll }
        probe = [ordered]@{ path = $GameProbe; sha256 = $CandidateProbe; rollbackSha256 = $BeforeProbe }
        rollbackRoot = $RollbackRoot
        manifestSha256 = $BeforeManifest
        gameProcessChecked = 'WWE2K26_x64.exe absent'
    }
    [System.IO.File]::WriteAllText($Receipt, ($Result | ConvertTo-Json -Depth 6) + "`n", (New-Object System.Text.UTF8Encoding($false)))
    $Result | ConvertTo-Json -Depth 6
} catch {
    Copy-Item -LiteralPath (Join-Path $RollbackRoot 'dinput8.dll') -Destination $GameDll -Force
    Copy-Item -LiteralPath (Join-Path $RollbackRoot 'AuroraForge.WavesWaterProbe.ftrib') -Destination $GameProbe -Force
    if ((Get-Sha256 $GameDll) -ne $BeforeDll -or
        (Get-Sha256 $GameProbe) -ne $BeforeProbe) {
        throw "Staging failed and rollback verification failed: $($_.Exception.Message)"
    }
    throw
}
