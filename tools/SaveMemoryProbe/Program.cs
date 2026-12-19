using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace AuroraForge.SaveMemoryProbe;

/// <summary>
/// Read-only memory scanner for WWE 2K26.
///
/// TRIBUTE's game-save editor works by scanning and patching the running game's
/// memory ("threads for memory scan" / "threads for memory search" in its own
/// binary); it does not decrypt the save files. This tool provides the same
/// primitive for AuroraForge: attach to the process, scan committed readable
/// regions for a byte pattern, and report the addresses.
///
/// It never writes to the process. All output is JSON.
/// </summary>
internal static class Program
{
    private const int PROCESS_QUERY_INFORMATION = 0x0400;
    private const int PROCESS_VM_READ = 0x0010;
    private const uint MEM_COMMIT = 0x1000;
    private const uint PAGE_GUARD = 0x100;
    private const uint PAGE_NOACCESS = 0x01;
    private const uint PAGE_READONLY = 0x02;
    private const uint PAGE_READWRITE = 0x04;
    private const uint PAGE_WRITECOPY = 0x08;
    private const uint PAGE_EXECUTE_READ = 0x20;
    private const uint PAGE_EXECUTE_READWRITE = 0x40;
    private const uint PAGE_EXECUTE_WRITECOPY = 0x80;
    private const uint MEM_RELEASE = 0x8000;
    private const uint MEM_COMMIT_ALLOC = 0x1000;
    private const uint PAGE_READWRITE_ALLOC = 0x04;
    private const long MaxReportedHits = 256;

    [StructLayout(LayoutKind.Sequential)]
    private struct MEMORY_BASIC_INFORMATION
    {
        public IntPtr BaseAddress;
        public IntPtr AllocationBase;
        public uint AllocationProtect;
        public IntPtr RegionSize;
        public uint State;
        public uint Protect;
        public uint Type;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(int access, bool inherit, int processId);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr VirtualQueryEx(IntPtr process, IntPtr address, out MEMORY_BASIC_INFORMATION information, IntPtr length);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool ReadProcessMemory(IntPtr process, IntPtr address, byte[] buffer, IntPtr size, out IntPtr read);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr VirtualAlloc(IntPtr address, IntPtr size, uint allocationType, uint protect);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool VirtualFree(IntPtr address, IntPtr size, uint freeType);

    private sealed class ScanResult
    {
        public bool Ok { get; set; }
        public string? Reason { get; set; }
        public string? Process { get; set; }
        public int ProcessId { get; set; }
        public long ModuleBase { get; set; }
        public string? Encoding { get; set; }
        public string? Pattern { get; set; }
        public int RegionsScanned { get; set; }
        public long BytesScanned { get; set; }
        public int HitCount { get; set; }
        public bool Truncated { get; set; }
        public List<object> Hits { get; set; } = new();
    }

    private static int Main(string[] args)
    {
        try
        {
            if (args.Contains("--selftest"))
            {
                return SelfTest();
            }

            var processName = Option(args, "--process") ?? "WWE2K26_x64";
            var patternText = Option(args, "--pattern");
            var text = Option(args, "--text");
            var patterns = new List<(string encoding, byte[] bytes)>();
            if (!string.IsNullOrWhiteSpace(patternText))
            {
                patterns.Add(("hex", ParsePattern(patternText!)));
            }
            else if (!string.IsNullOrWhiteSpace(text))
            {
                patterns.Add(("utf8", System.Text.Encoding.UTF8.GetBytes(text!)));
                patterns.Add(("utf16le", System.Text.Encoding.Unicode.GetBytes(text!)));
            }
            if (patterns.Count == 0)
            {
                Console.Error.WriteLine("usage: SaveMemoryProbe --pattern <hex> [--process WWE2K26_x64] [--max-hits N] [--selftest]");
                return 2;
            }

            var maxHits = int.TryParse(Option(args, "--max-hits"), out var parsed) ? parsed : 32;
            var pidOption = Option(args, "--pid");
            Process? target = null;
            if (int.TryParse(pidOption, out var pidValue))
            {
                try { target = Process.GetProcessById(pidValue); } catch { target = null; }
                if (target == null)
                {
                    WriteJson(new { ok = false, reason = $"process id {pidValue} is not running", hits = Array.Empty<object>() });
                    return 3;
                }
            }
            else
            {
                var processes = Process.GetProcessesByName(processName);
                if (processes.Length == 0)
                {
                    WriteJson(new { ok = false, reason = $"process '{processName}' is not running", hits = Array.Empty<object>() });
                    return 3;
                }
                target = processes.OrderByDescending(candidate => candidate.StartTime).First();
            }

            var results = patterns.Select(entry => Scan(target, entry.bytes, entry.encoding, maxHits)).ToList();
            if (results.Count == 1)
            {
                WriteJson(results[0]);
                return results[0].Ok ? 0 : 4;
            }
            WriteJson(new
            {
                ok = results.All(result => result.Ok),
                process = target.ProcessName,
                processId = target.Id,
                totalHits = results.Sum(result => result.HitCount),
                scans = results,
            });
            return results.All(result => result.Ok) ? 0 : 4;
        }
        catch (Exception error)
        {
            WriteJson(new { ok = false, reason = error.Message, hits = Array.Empty<object>() });
            return 1;
        }
    }

    private static ScanResult Scan(Process process, byte[] pattern, string encoding, int maxHits)
    {
        var handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, process.Id);
        if (handle == IntPtr.Zero)
        {
            return new ScanResult { Ok = false, Reason = $"OpenProcess failed ({Marshal.GetLastWin32Error()})" };
        }

        var hits = new List<object>();
        var regionsScanned = 0;
        var bytesScanned = 0L;
        try
        {
            var address = IntPtr.Zero;
            var infoSize = (IntPtr)Marshal.SizeOf<MEMORY_BASIC_INFORMATION>();
            while (VirtualQueryEx(handle, address, out var info, infoSize) != IntPtr.Zero)
            {
                var regionSize = info.RegionSize.ToInt64();
                if (regionSize <= 0) break;

                if (info.State == MEM_COMMIT && IsReadable(info.Protect) && regionSize <= 512L * 1024 * 1024)
                {
                    regionsScanned++;
                    var buffer = new byte[regionSize];
                    if (ReadProcessMemory(handle, info.BaseAddress, buffer, new IntPtr(regionSize), out var read))
                    {
                        bytesScanned += read.ToInt64();
                        FindAll(buffer, pattern, info.BaseAddress.ToInt64(), SafeModuleBase(process), hits, maxHits);
                    }
                }

                address = new IntPtr(info.BaseAddress.ToInt64() + regionSize);
            }
        }
        finally
        {
            CloseHandle(handle);
        }

        return new ScanResult
        {
            Ok = true,
            Process = process.ProcessName,
            ProcessId = process.Id,
            ModuleBase = SafeModuleBase(process),
            Encoding = encoding,
            Pattern = Convert.ToHexString(pattern),
            RegionsScanned = regionsScanned,
            BytesScanned = bytesScanned,
            HitCount = hits.Count,
            Truncated = hits.Count >= maxHits,
            Hits = hits,
        };
    }

    private static long SafeModuleBase(Process process)
    {
        try
        {
            return process.MainModule?.BaseAddress.ToInt64() ?? 0;
        }
        catch
        {
            return 0;
        }
    }

    private static void FindAll(byte[] haystack, byte[] needle, long baseAddress, long moduleBase, List<object> hits, int maxHits)
    {
        var index = 0;
        while (index <= haystack.Length - needle.Length && hits.Count < maxHits)
        {
            var found = haystack.AsSpan(index).IndexOf(needle);
            if (found < 0) return;
            var absolute = baseAddress + index + found;
            hits.Add(new
            {
                address = "0x" + absolute.ToString("X", CultureInfo.InvariantCulture),
                rva = "0x" + (absolute - (moduleBase == 0 ? 0x140000000L : moduleBase)).ToString("X", CultureInfo.InvariantCulture),
            });
            index += found + 1;
        }
    }

    private static bool IsReadable(uint protect)
    {
        if ((protect & PAGE_GUARD) != 0 || (protect & PAGE_NOACCESS) != 0) return false;
        return (protect & (PAGE_READONLY | PAGE_READWRITE | PAGE_WRITECOPY | PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) != 0;
    }

    private static byte[] ParsePattern(string text)
    {
        var cleaned = new string(text.Where(Uri.IsHexDigit).ToArray());
        if (cleaned.Length == 0 || cleaned.Length % 2 != 0)
        {
            throw new ArgumentException("pattern must be an even number of hex digits");
        }
        return Convert.FromHexString(cleaned);
    }

    private static string? Option(string[] args, string name)
    {
        var index = Array.IndexOf(args, name);
        return index >= 0 && index + 1 < args.Length ? args[index + 1] : null;
    }

    private static void WriteJson(object value)
    {
        Console.WriteLine(JsonSerializer.Serialize(value, new JsonSerializerOptions { WriteIndented = true }));
    }

    /// <summary>Scans a private buffer with a known pattern, so the scanner is testable without the game.</summary>
    private static int SelfTest()
    {
        var pattern = new byte[] { 0xDE, 0xAD, 0xBE, 0xEF, 0x01, 0x02, 0x03, 0x04 };
        var buffer = new byte[64 * 1024];
        Buffer.BlockCopy(pattern, 0, buffer, 1234, pattern.Length);
        Buffer.BlockCopy(pattern, 0, buffer, 40000, pattern.Length);
        var hits = new List<object>();
        FindAll(buffer, pattern, 0x1000, 0x1000, hits, 10);
        var ok = hits.Count == 2;
        WriteJson(new { ok, selftest = true, hitCount = hits.Count, hits });
        return ok ? 0 : 1;
    }
}
