<#
.SYNOPSIS
  Reports VirusTotal results for a release's artifacts, and uploads the small ones
  that VirusTotal has never seen.

.DESCRIPTION
  Reads the API key from the gitignored .local/security/virustotal.json.
  Large files (>32 MB) cannot be uploaded through the free API; the script reports
  that they need the web upload instead of failing.

.EXAMPLE
  .\scripts\vt-release-scan.ps1 -Version 2.2.7
  .\scripts\vt-release-scan.ps1 -Version 2.2.7 -UploadSmall
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Version,
  [string]$KeyPath = '.local/security/virustotal.json',
  [switch]$UploadSmall
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $repo $KeyPath))) { throw "API key file not found: $KeyPath" }
$key = (Get-Content (Join-Path $repo $KeyPath) -Raw | ConvertFrom-Json).apiKey
$curl = Join-Path $env:SystemRoot 'System32\curl.exe'

$releasesDir = Join-Path $repo "umbrella-app\build\releases\$Version"
$payload = Join-Path $repo 'umbrella-app\dist\installer\win-unpacked\AuroraForge NT100.exe'

$targets = @()
foreach ($name in @(
  "AuroraForge-NT100-Setup-$Version-x64.exe",
  "AuroraForge-WWE2K26-Loaders-Setup-$Version.exe",
  "AuroraForge-NT100-All-Source-$Version.zip"
)) {
  $path = Join-Path $releasesDir $name
  if (Test-Path $path) { $targets += [pscustomobject]@{ Label = $name; Path = $path } }
}
if (Test-Path $payload) { $targets += [pscustomobject]@{ Label = 'AuroraForge NT100.exe (payload)'; Path = $payload } }
if (-not $targets.Count) { throw "No artifacts found for $Version in $releasesDir" }

$vt = 'https://www.virustotal.com/api/v3'
$tmp = Join-Path $env:TEMP 'vt-scan-body.json'
$rows = @()

foreach ($target in $targets) {
  $hash = (Get-FileHash $target.Path -Algorithm SHA256).Hash
  $size = (Get-Item $target.Path).Length
  $lookup = & $curl -s -H "x-apikey: $key" "$vt/files/$hash" | ConvertFrom-Json
  $result = $null

  if ($lookup.data) {
    $result = $lookup.data.attributes.last_analysis_stats
    $state = 'known'
  }
  elseif ($UploadSmall -and $size -le 32MB) {
    $upload = & $curl -s -H "x-apikey: $key" -F "file=@$($target.Path)" "$vt/files" | ConvertFrom-Json
    if ($upload.data.id) {
      Start-Sleep -Seconds 25
      $analysis = & $curl -s -H "x-apikey: $key" "$vt/analyses/$($upload.data.id)" | ConvertFrom-Json
      $result = $analysis.data.attributes.stats
      $state = 'uploaded'
    }
    else { $state = 'upload failed: ' + $upload.error.message }
  }
  else { $state = 'not scanned (too large for the free API - upload via the website)' }

  $malicious = if ($result) { $result.malicious } else { $null }
  $total = if ($result) { $result.malicious + $result.suspicious + $result.undetected + $result.harmless + $result.timeout + $result.'confirmed-timeout' + $result.failure + $result.'type-unsupported' } else { $null }

  $rows += [pscustomobject]@{
    Artifact  = $target.Label
    Bytes     = $size
    SHA256    = $hash
    State     = $state
    Malicious = $malicious
    Engines   = $total
    Report    = "https://www.virustotal.com/gui/file/$hash"
  }
  Start-Sleep -Seconds 16
}

$rows | Format-Table Artifact, Bytes, State, Malicious, Engines -AutoSize
$rows | Format-Table Artifact, SHA256 -AutoSize
$rows | Format-Table Artifact, Report -AutoSize
