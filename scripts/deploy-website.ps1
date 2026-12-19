<#
.SYNOPSIS
  Uploads the per-release Aurora Forge website files to auroraforge.live (cPanel/FTPS).

.DESCRIPTION
  The binaries are served from GitHub, so a release only changes two files on the
  server: .htaccess and downloads/SHA256SUMS.txt.

  Credentials are read from a private file that is never committed:

      .local/deploy/site-credentials.json
      {
        "host": "ftp.auroraforge.live", "port": 21,
        "user": "user@auroraforge.live", "password": "...",
        "remoteRoot": "/public_html/", "explicitTls": true,
        "certThumbprint": "..."        // pinned; blank to trust on first use
      }

  `.local/` is gitignored, so nothing here can be committed or published.

.EXAMPLE
  .\scripts\deploy-website.ps1 -List          # remote state, no changes
  .\scripts\deploy-website.ps1 -DryRun        # what would be uploaded
  .\scripts\deploy-website.ps1 -Verify        # upload, then check the live site
#>
[CmdletBinding()]
param(
  [string]$CredentialsPath,
  [string[]]$Files = @('.htaccess', 'downloads/SHA256SUMS.txt'),
  [switch]$List,
  [switch]$DryRun,
  [switch]$VerifyOnly,
  [switch]$Verify,
  [switch]$AcceptNewCertificate
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $CredentialsPath) {
  $CredentialsPath = Join-Path $repoRoot '.local/deploy/site-credentials.json'
}

$siteDir = Join-Path $repoRoot 'umbrella-app/website'
if (-not (Test-Path $siteDir)) { throw "Website source not found: $siteDir" }
if (-not (Test-Path $CredentialsPath)) {
  throw "Credentials file not found: $CredentialsPath (see the header of this script)"
}

$cfg = Get-Content $CredentialsPath -Raw | ConvertFrom-Json
if (-not $cfg.host -or -not $cfg.user -or -not $cfg.password) { throw 'Credentials file is missing host, user or password' }

$remoteRoot = if ($cfg.remoteRoot) { $cfg.remoteRoot } else { '/public_html/' }
if (-not $remoteRoot.StartsWith('/')) { $remoteRoot = '/' + $remoteRoot }
if (-not $remoteRoot.EndsWith('/')) { $remoteRoot += '/' }

$script:credential = New-Object Net.NetworkCredential($cfg.user, $cfg.password)
$script:certAccepted = $false

if ($cfg.certThumbprint) {
  $script:expectedThumb = ($cfg.certThumbprint -replace '\s', '').ToUpper()
  [Net.ServicePointManager]::ServerCertificateValidationCallback = {
    param($sender, $cert, $chain, $errors)
    $thumb = $cert.GetCertHashString()
    if ($thumb -eq $script:expectedThumb) { return $true }
    $script:actualThumb = $thumb
    return $false
  }
}
else {
  [Net.ServicePointManager]::ServerCertificateValidationCallback = { param($a, $b, $c, $d) return $true }
}

function Invoke-Ftp {
  param(
    [Parameter(Mandatory)][string]$Path,
    [string]$Method = 'ListDirectory',
    [byte[]]$Payload
  )

  $uri = 'ftp://{0}:{1}{2}' -f $cfg.host, $cfg.port, $Path
  $request = [Net.FtpWebRequest]::Create($uri)
  $request.Method = $Method
  $request.Credentials = $script:credential
  $request.EnableSsl = [bool]$cfg.explicitTls
  $request.UseBinary = $true
  $request.UsePassive = $true
  $request.KeepAlive = $false
  $request.Timeout = 60000
  $request.ReadWriteTimeout = 120000

  if ($Payload -ne $null) {
    $request.ContentLength = $Payload.Length
    # Recorded gotcha for this host: open the request stream before GetResponse().
    $stream = $request.GetRequestStream()
    $stream.Write($Payload, 0, $Payload.Length)
    $stream.Close()
    $response = $request.GetResponse()
  }
  else {
    $response = $request.GetResponse()
  }

  $result = $null
  if ($Method -eq ([Net.WebRequestMethods+Ftp]::ListDirectory) -or
      $Method -eq ([Net.WebRequestMethods+Ftp]::ListDirectoryDetails)) {
    $reader = New-Object IO.StreamReader($response.GetResponseStream())
    $result = $reader.ReadToEnd()
    $reader.Close()
  }
  elseif ($Method -eq ([Net.WebRequestMethods+Ftp]::GetFileSize)) {
    $result = [int64]$response.ContentLength
  }
  elseif ($Method -eq ([Net.WebRequestMethods+Ftp]::DownloadFile)) {
    $memory = New-Object IO.MemoryStream
    $response.GetResponseStream().CopyTo($memory)
    $result = $memory.ToArray()
    $memory.Dispose()
  }

  $response.Close()
  return $result
}

function Get-RemoteSize {
  param([string]$Path)
  try { return (Invoke-Ftp -Path $Path -Method ([Net.WebRequestMethods+Ftp]::GetFileSize)) }
  catch { return $null }
}

function Get-RemoteBytes {
  param([string]$Path)
  try { return (Invoke-Ftp -Path $Path -Method ([Net.WebRequestMethods+Ftp]::DownloadFile)) }
  catch { return $null }
}

function Get-Sha256OfBytes {
  param([byte[]]$Bytes)
  if ($null -eq $Bytes) { return $null }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash($Bytes)) -replace '-', '') }
  finally { $sha.Dispose() }
}

function Test-LiveSite {
  param([string[]]$Routes = @('/downloads/2-series/windows', '/downloads/SHA256SUMS.txt'))

  # The FTPS pin below is scoped to the FTP host; HTTPS must use normal
  # validation, otherwise the site's own certificate is rejected.
  [Net.ServicePointManager]::ServerCertificateValidationCallback = $null

  $expected = $null
  $htaccess = Join-Path $siteDir '.htaccess'
  if (Test-Path $htaccess) {
    $line = (Get-Content $htaccess | Where-Object { $_ -match '/downloads/2-series/windows\s+\S+' } | Select-Object -First 1)
    if ($line -match '(https?://\S+)') { $expected = $Matches[1] }
  }

  foreach ($route in $Routes) {
    $uri = 'https://auroraforge.live' + $route
    $request = [Net.HttpWebRequest]::Create($uri)
    $request.AllowAutoRedirect = $false
    $request.Timeout = 30000
    $request.UserAgent = 'AuroraForge-deploy-check/1.0'
    $response = $null
    try { $response = $request.GetResponse() }
    catch [Net.WebException] { $response = $_.Exception.Response }
    if (-not $response) { Write-Host ("  {0} -> ERROR" -f $route) -ForegroundColor Red; continue }

    $status = [int]$response.StatusCode
    $location = $response.Headers['Location']
    $bytes = $response.ContentLength
    $response.Close()

    if ($location) {
      $stale = $expected -and ($location -ne $expected)
      $colour = if ($stale) { 'Yellow' } else { 'Green' }
      Write-Host ("  {0} -> {1} {2}" -f $route, $status, $location) -ForegroundColor $colour
      if ($stale) { Write-Host ("    expected " + $expected) -ForegroundColor Yellow }
    }
    else {
      Write-Host ("  {0} -> {1} ({2} bytes)" -f $route, $status, $bytes) -ForegroundColor Green
    }
  }
}

if ($VerifyOnly) {
  Write-Host 'Live site state:' -ForegroundColor Cyan
  Test-LiveSite
  return
}

# Preflight: prove the host, certificate and login work before doing anything.
try {
  $script:rootListing = Invoke-Ftp -Path $remoteRoot -Method ([Net.WebRequestMethods+Ftp]::ListDirectory)
}
catch {
  if ($script:actualThumb -and $AcceptNewCertificate) {
    Write-Host ("WARNING: accepting new server certificate {0}" -f $script:actualThumb) -ForegroundColor Yellow
    $script:expectedThumb = $script:actualThumb
    $script:rootListing = Invoke-Ftp -Path $remoteRoot -Method ([Net.WebRequestMethods+Ftp]::ListDirectory)
  }
  elseif ($script:actualThumb) {
    throw ("Server certificate is {0}, which does not match the pinned value. Verify it is the host, then update certThumbprint in {1} (or re-run with -AcceptNewCertificate)." -f $script:actualThumb, $CredentialsPath)
  }
  else { throw }
}
Write-Host ("Connected to {0} as {1}." -f $cfg.host, $cfg.user) -ForegroundColor Green

# Resolve what is on the server now, so a no-op run is visible.
$pending = @()
foreach ($relative in $Files) {
  $local = Join-Path $siteDir $relative
  if (-not (Test-Path $local)) { throw "Local file missing: $local" }
  $remotePath = $remoteRoot + ($relative -replace '\\', '/')
  $localHash = (Get-FileHash $local -Algorithm SHA256).Hash
  $localBytes = (Get-Item $local).Length
  $remoteContent = Get-RemoteBytes -Path $remotePath
  $remoteHash = Get-Sha256OfBytes -Bytes $remoteContent
  $pending += [pscustomobject]@{
    Relative = $relative
    Bytes    = $localBytes
    Remote   = if ($null -eq $remoteContent) { 'absent' } else { $remoteContent.Length }
    Changed  = if ($null -eq $remoteHash) { 'not on server' }
               elseif ($remoteHash -eq $localHash) { 'identical' }
               else { 'differs' }
    Sha256   = $localHash
  }
}

Write-Host 'Remote comparison:' -ForegroundColor Cyan
$pending | Format-Table Relative, Bytes, Remote, Changed -AutoSize | Out-String | Write-Host
$pending | Format-Table Relative, Sha256 -AutoSize | Out-String | Write-Host

if ($List) {
  Write-Host 'Remote /public_html listing:' -ForegroundColor Cyan
  $listing = Invoke-Ftp -Path $remoteRoot -Method ([Net.WebRequestMethods+Ftp]::ListDirectory)
  ($listing -split "`r?`n") | Where-Object { $_ } | Select-Object -First 40 | ForEach-Object { Write-Host "  $_" }
  return
}

if ($DryRun) { Write-Host 'Dry run: nothing transferred.' -ForegroundColor Yellow; return }

$failed = @()
foreach ($item in $pending) {
  $local = Join-Path $siteDir $item.Relative
  $remotePath = $remoteRoot + ($item.Relative -replace '\\', '/')
  Write-Host ("Uploading {0} ({1} bytes) ..." -f $item.Relative, $item.Bytes) -ForegroundColor Cyan
  try {
    Invoke-Ftp -Path $remotePath -Method ([Net.WebRequestMethods+Ftp]::UploadFile) -Payload ([IO.File]::ReadAllBytes($local)) | Out-Null
    $after = Get-RemoteSize -Path $remotePath
    if ($after -ne $item.Bytes) {
      Write-Host ("  size mismatch after upload: remote {0} vs local {1}" -f $after, $item.Bytes) -ForegroundColor Red
      $failed += $item.Relative
    }
    else { Write-Host '  ok' -ForegroundColor Green }
  }
  catch {
    Write-Host ("  FAILED: {0}" -f $_.Exception.Message) -ForegroundColor Red
    $failed += $item.Relative
  }
}

if ($failed.Count) {
  Write-Host ("Upload failed for: {0}" -f ($failed -join ', ')) -ForegroundColor Red
  exit 1
}

Write-Host 'All files uploaded.' -ForegroundColor Green
if ($Verify) {
  Write-Host 'Checking the live site:' -ForegroundColor Cyan
  Test-LiveSite
}