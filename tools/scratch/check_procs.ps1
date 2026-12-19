$procs = Get-CimInstance Win32_Process
$found = 0
foreach ($p in $procs) {
  if ($p.CommandLine -and ($p.CommandLine -match 'inspect-jsfb-graph|decode_full\.js|decode_one\.py|run_workers\.py|redecode_truncated\.py')) {
    $found++
    Write-Output ("RUNNING PID " + $p.ProcessId + " [" + $p.Name + "] :: " + $p.CommandLine)
  }
}
Write-Output ("TOTAL_MATCHING=" + $found)
