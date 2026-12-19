<#
.SYNOPSIS
  Makes the AuroraForge support bot start automatically when you log in to Windows.

.DESCRIPTION
  Preferred: a per-user Scheduled Task at logon that runs launch-hidden.vbs
  (no console window). If creating the task is refused, falls back to a shortcut
  in the current user's Startup folder, which has the same effect without admin.

.EXAMPLE
  .\install-autostart.ps1
  .\install-autostart.ps1 -Restart
#>
[CmdletBinding()]
param(
  [switch]$Restart
)

$ErrorActionPreference = 'Stop'
$folder = $PSScriptRoot
$vbs = Join-Path $folder 'launch-hidden.vbs'
$cmd = Join-Path $folder 'launch.cmd'
$taskName = 'AuroraForge Support Bot'

if (-not (Test-Path $vbs)) { throw "Missing $vbs" }
if (-not (Test-Path $cmd)) { throw "Missing $cmd" }

function Stop-RunningBot {
  $procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -match 'aurora-support-bot' }
  foreach ($proc in $procs) {
    Write-Host "stopping existing bot pid $($proc.ProcessId)"
    Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
  }
  if ($procs) { Start-Sleep -Seconds 2 }
}

$method = $null

# Preferred: scheduled task at logon. Creating a task needs elevation, so a
# refusal is expected on a normal account and must fall through, not abort.
$action = "wscript.exe `"$vbs`""
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$create = & schtasks.exe /create /tn $taskName /tr $action /sc onlogon /rl limited /f 2>&1
$taskExit = $LASTEXITCODE
$ErrorActionPreference = $previous
if ($taskExit -eq 0) {
  $method = 'scheduled task'
  Write-Host "registered scheduled task: $taskName"
}
else {
  Write-Host 'Scheduled task creation was refused (needs admin); using the Startup folder instead.'
  $startup = [Environment]::GetFolderPath('Startup')
  $shortcutPath = Join-Path $startup 'AuroraForge Support Bot.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = "$env:SystemRoot\System32\wscript.exe"
  $shortcut.Arguments = "`"$vbs`""
  $shortcut.WorkingDirectory = $folder
  $shortcut.Description = 'AuroraForge support bot (Discord bug reports)'
  $shortcut.Save()
  if (-not (Test-Path $shortcutPath)) { throw 'Could not create the Startup shortcut.' }
  $method = 'startup shortcut'
  Write-Host "created startup shortcut: $shortcutPath"
}

if ($Restart) {
  Stop-RunningBot
  Write-Host 'starting the bot now'
  & wscript.exe $vbs
  Start-Sleep -Seconds 8
  $log = Join-Path $folder 'reports\bot.log'
  if (Test-Path $log) { Get-Content $log -Tail 3 }
}

Write-Host ''
Write-Host "Autostart method : $method"
Write-Host "Starts on        : user logon"
Write-Host "Remove with      : .\uninstall-autostart.ps1"
