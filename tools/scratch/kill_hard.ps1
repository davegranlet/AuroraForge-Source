$patterns = 'WWE2k26-resources|inspect-jsfb-graph|decode_full|decode_one|run_workers|redecode_truncated|CharMoveSetDataTable|w05-direct|worker05-final'
$procs = Get-CimInstance Win32_Process
$killed = 0
foreach ($p in $procs) {
  if ($p.ProcessId -eq $PID) { continue }
  if ($p.CommandLine -and ($p.CommandLine -match $patterns)) {
    Write-Output ("KILL PID " + $p.ProcessId + " [" + $p.Name + "]")
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    $killed++
  }
}
Write-Output ("KILLED=" + $killed)
Start-Sleep -Milliseconds 500
$left = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -match $patterns) -and $_.ProcessId -ne $PID }
Write-Output ("REMAINING=" + ($left | Measure-Object).Count)
