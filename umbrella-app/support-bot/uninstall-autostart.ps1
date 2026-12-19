<#
.SYNOPSIS
  Removes the AuroraForge support bot autostart entry and stops the running bot.
#>
[CmdletBinding()]
param(
  [switch]$KeepRunning
)

$ErrorActionPreference = 'Continue'
$taskName = 'AuroraForge Support Bot'

& schtasks.exe /query /tn $taskName *> $null
if ($LASTEXITCODE -eq 0) {
  & schtasks.exe /delete /tn $taskName /f | Out-Null
  Write-Host "deleted scheduled task: $taskName"
}

$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'AuroraForge Support Bot.lnk'
if (Test-Path $shortcutPath) {
  Remove-Item $shortcutPath -Force
  Write-Host "deleted startup shortcut: $shortcutPath"
}

if (-not $KeepRunning) {
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -match 'aurora-support-bot' }
  foreach ($proc in $procs) {
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "stopped bot pid $($proc.ProcessId)"
  }
}

Write-Host 'Autostart removed.'
