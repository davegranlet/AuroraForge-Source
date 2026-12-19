$procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'"
foreach ($p in $procs) {
  if ($p.CommandLine -and ($p.CommandLine -match 'CAMMoveData')) {
    Write-Output ("KILL node PID " + $p.ProcessId + " :: " + $p.CommandLine)
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}
$pys = Get-CimInstance Win32_Process -Filter "Name='python.exe'"
foreach ($p in $pys) {
  if ($p.CommandLine -and ($p.CommandLine -match 'decode_one.py')) {
    Write-Output ("KILL python PID " + $p.ProcessId + " :: " + $p.CommandLine)
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}
Write-Output "done"
