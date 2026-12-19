import json
import subprocess

PS = (
    "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -or $_.Name -eq 'python.exe' } "
    "| Select-Object ProcessId,Name,WorkingSetSize,CommandLine | ConvertTo-Json -Compress"
)
r = subprocess.run(["powershell", "-NoProfile", "-Command", PS], capture_output=True, text=True)
out = r.stdout.strip()
if not out:
    print("no processes; stderr:", r.stderr[:300])
    raise SystemExit
data = json.loads(out)
if isinstance(data, dict):
    data = [data]
for p in data:
    cmd = (p.get("CommandLine") or "")[:150]
    print(p["ProcessId"], p["Name"], round((p.get("WorkingSetSize") or 0) / 1024 ** 2), "MB")
    print("   ", cmd)
