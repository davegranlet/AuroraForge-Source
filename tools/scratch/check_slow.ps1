$procs = Get-CimInstance Win32_Process
foreach ($p in $procs) {
  if ($p.CommandLine -and ($p.CommandLine -match 'decode_slow|inspect-jsfb-graph-fast')) {
    Write-Output ("PID " + $p.ProcessId + " [" + $p.Name + "] :: " + $p.CommandLine)
  }
}
Write-Output "check done"
