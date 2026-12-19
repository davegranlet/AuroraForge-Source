# RECON — `showtabs-v1-3-1`

**Item:** `ShowTabs v1.3.1` (T1, kind `dotnet`: native host + .NET payload)
**Worker:** W2
**Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\ShowTabs_v1.3.1\ShowTabs_v1.3.1\`
**Evidence (not committed):** `.local/addons-analysis/showtabs-v1-3-1/`

---

## 1. Files (measured)

| File | Size (B) | SHA-256 |
|---|---:|---|
| `Install Show Tabs.bat` | 240 | `888B2A3D6F99EC33BB9B54A7BEB808243864BF964E0CA1164097B499A27C001F` |
| `install.ps1` | 5,329 | `86EAF291239DC2B944606D8ABC021A1B58B80E0DEE06E2EAE4E8E5EF7AF38498` |
| `INSTALL.txt` | 9,254 | `6A790C3FFF5475342D694927E7B669CC508A68AA135C45D872A37603CFC8412F` |
| `ShowTabs\plugin.json` | 188 | `A53E2308639BE3202FE41AFEC3981FC684B4F7F5331CC9B125A15163487C6BB1` |
| `ShowTabs\ShowTabs.dlp` | 175,104 | `448E0D319FBC3EF596FC696664652BF0897BB296171A4CB61884D9A69BD94A4A` |
| `ShowTabs\ShowTabs.TributePlugin.dll` | 416,256 | `0449E895F517BB80C7FFC0C4BFB77D1F7BED7EC576F2D2954FE39B655361BB12` |
| `ShowTabs\ShowTabs.TributePlugin.deps.json` | 458 | `959DC387DDC3052DC8B6505239C15F4A2A6BB6A5808A2F5A3E331EB46BFB173C` |

Both hashes in the brief were re-verified and match.

## 2. `ShowTabs.dlp` — the in-game half

| Property | Value |
|---|---|
| Format | PE32+ DLL, x64 (`0x8664`), subsystem GUI (2) |
| Image base / SizeOfImage | `0x180000000` / `0x32000` |
| Entry point | RVA `0x2A40` (MinGW CRT `entry`, which calls the DLL's own `DllMain`) |
| `TimeDateStamp` | `0xAF630B2C` (deterministic `/Brepro` value, not a date) |
| Sections | `.text .rdata .buildid .data .pdata .tls .reloc` |
| CLR directory | **none** |
| Exports | `_CRT_INIT`, `___chkstk`, `__mingw_module_is_dll`, `atexit` — no `PluginInit`, no proxy exports |
| Debug directory | 2 entries: CODEVIEW (37 B, `"x86_64"`) + REPRO (0 B) |
| Toolchain | MinGW-w64 / LLVM-MinGW (`.buildid`, `Mingw-w64 runtime failure:`, `Unknown pseudo relocation`, TLS callbacks) |

**Imports (complete):** `strtoul`, `calloc`, `malloc`, `free`, `strchr`, `strrchr`, the UCRT
`api-ms-win-crt-*` set (`fopen fgets fclose fputc fwrite __stdio_common_vsprintf
__stdio_common_vsscanf ...`, `_stricmp _strnicmp strlen strncat strncmp`), and from
`KERNEL32.dll`: `CloseHandle CompareFileTime CreateDirectoryA CreateThread
DeleteCriticalSection DeleteFileA DisableThreadLibraryCalls EnterCriticalSection
FlushInstructionCache GetCurrentProcess GetEnvironmentVariableA GetFileAttributesExA
GetLastError GetLocalTime GetModuleFileNameA GetModuleHandleA InitializeCriticalSection
LeaveCriticalSection Sleep TlsGetValue VirtualProtect VirtualQuery`.

Note what is **absent**: no `LoadLibrary*`, no `GetProcAddress`, no `coreclr.dll` /
`hostfxr.dll` / `nethost.dll`, no `winhttp`/`wininet`, no `bcrypt`, no `WriteProcessMemory`.
The `.dlp` cannot and does not host .NET code; it is a self-contained C++ plugin that
patches the running game in-process.

## 3. `ShowTabs.TributePlugin.dll` — the authoring half

| Property | Value |
|---|---|
| Format | PE32+ DLL, x64, subsystem 3, `DllCharacteristics 0x8560` |
| Image base / SizeOfImage | `0x180000000` / `0x6A000` |
| CLR directory | present at RVA `0x2000` (managed assembly) |
| Imports | none (pure managed) |
| Resources | `.rsrc` `0x3A8` bytes only — the 175 KB `.dlp` is **not** embedded there |
| Target framework | `netcoreapp9.0`, `UseWPF`, `PlatformTarget x64` (from the decompiled `.csproj`) |
| Assembly reference | `Tribute.DevKit` (bare `<Reference>`, resolved by TRIBUTE at runtime) |
| Types | 30 source types (`ilspycmd -p`); `ShowTabsPlugin` is the entry |

The managed assembly's own `GameLink.ShippedDlp` resolves the `.dlp` **next to the
assembly**, so the payload ships as a sibling file, not as an embedded resource.

## 4. `plugin.json` (Tribute plugin manifest)

```json
{ "id": "showtabs", "name": "Show Tabs", "version": "1.3.1", "api": 1,
  "assembly": "ShowTabs.TributePlugin.dll", "entry": "ShowTabs.TributePlugin.ShowTabsPlugin" }
```

`deps.json` declares `runtimeTarget .NETCoreApp,Version=v9.0` and the single library
`ShowTabs.TributePlugin/1.3.1` with no package dependencies.

## 5. Installer behaviour (`install.ps1`, summarised — not reproduced)

1. Requires the `ShowTabs` folder next to itself.
2. Finds TRIBUTE Remastered by testing for `TCore\Tribute.DevKit.dll`; scans Desktop,
   Documents, Downloads, `%USERPROFILE%`, then every fixed drive two levels deep; falls
   back to a folder picker.
3. Refuses to run while a `Tribute` process whose image lives under that folder is alive.
4. Copies `ShowTabs\*` into `<TRIBUTE>\Plugins\ShowTabs` and `Unblock-File`s it.
5. Tells the user that the first "Save to game" puts the in-game part into
   `WWE 2K26\plugins` and needs one game restart.

`Install Show Tabs.bat` is a two-line wrapper that runs `install.ps1` with
`-NoProfile -ExecutionPolicy Bypass`.

**Nothing in the installer edits a game file, a manifest or a registry key.** The only
game-side write is performed by the plugin later, when the user presses "Save to game".

## 6. Where things land at runtime

| Path | Written by | Purpose |
|---|---|---|
| `<TRIBUTE>\Plugins\ShowTabs\` | installer | managed authoring plugin (TRIBUTE loads it) |
| `%LOCALAPPDATA%\ShowTabs\shows.json` | managed plugin | the user's shows, logos, extra wrestlers |
| `%LOCALAPPDATA%\ShowTabs\{rosters,wikipedia,profiles,profile_codes,fandom_links,profiles_undo}.json` | managed plugin | caches and undo data for the online/profile features |
| `<game>\plugins\ShowTabs.dlp` | managed plugin ("Save to game") | the in-game half, loaded by the community `.dlp` loader |
| `<game>\plugins\ShowTabs\tabs.ini` | managed plugin ("Save to game") | the tab list the `.dlp` reads |
| `<game>\plugins\ShowTabs\ShowTabs.log` | `.dlp` | its own log |

## 7. Tooling used

| Tool | Version | Output |
|---|---|---|
| Ghidra headless (`addons/_tools/ghidra`) | 12.2 | `export/decompiled.c` (797 KB), `functions.txt` (78 functions), `strings.txt` |
| `pefile` | 2024.8.26 | section/import/export/debug facts |
| `capstone` | 5.0.7 | spot checks of the patch sites |
| `ilspycmd` | 7.2.1.6856 on dotnet 6.0.421 | `ilspy/*.cs` and a full `ilspy/project/` |
| `clang++` (LLVM-MinGW 22.1.8) | — | our plugin and tests |

## 8. Classification

Two independent halves that share only files on disk:

1. **Managed authoring plugin** (416 KB, .NET 9 / WPF) — loaded by TRIBUTE Remastered,
   builds the shows/tabs, writes `tabs.ini`, copies `ShowTabs.dlp`.
2. **Native in-game plugin** (175 KB, MinGW C++) — loaded by whatever community loader
   reads `<game>\plugins\*.dlp`, reads `tabs.ini`, and patches the running game so the
   roster-select screen shows the described tabs.
