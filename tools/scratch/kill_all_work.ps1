$names = 'inspect-jsfb-graph|decode_full\.js|decode_one\.py|run_workers\.py|redecode_truncated\.py|crosspollinate\.js|find_charlotte|find_charlotte2|fnv_guids|inspect_cae_events|aggregate_manifests|make_report|make_paths|wrap_cam|wrap_cms|tmp_inspect|decode_chunk'
$procs = Get-CimInstance Win32_Process
$killed = 0
foreach ($p in $procs) {
  if ($p.CommandLine -and ($p.CommandLine -match $names)) {
    Write-Output ("KILL PID " + $p.ProcessId + " [" + $p.Name + "] :: " + $p.CommandLine)
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    $killed++
  }
}
Write-Output ("KILLED=" + $killed)
