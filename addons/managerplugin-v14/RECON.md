# RECON — `managerplugin-v14` (ManagerPlugin v14)

Measured 2026-11-09 (America/New_York). Input is read-only; nothing under
`D:\Addons-Torip\decompile` was written.

## 1. Files received

| File | Bytes | SHA-256 | Role |
|---|---|---|---|
| `README.txt` | 4,073 | `D68C7C62C01FBA15A3806D943657363A2732BDA016C5B504D2149723770ACB59` | author documentation |
| `Plugins\ManagerBrawl.dlp` | 38,400 | `97C518056159892881A208BB67CBC20B5A4413ED892311B9C46F2BD5310EB593` | manager-fight plugin |
| `Plugins\NoManagerEject.dlp` | 11,776 | `A09ED4D7CAD767420E0AA073924454CDCE44F73DE850E0409F1CEB93C959A32B` | referee-eject plugin |

No `.ini` ships with the folder: both plugins create their own INI on first run
(`WritePrivateProfileStringA`) and read it with defaults afterwards.

## 2. Container check — `.dlp` is a plain PE, confirmed per file

Both files start `MZ`, carry a valid `PE\0\0` header and the PE32+ optional-header
magic `0x20B`. `IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR` (CLR runtime header) is
**absent** in both: they are native x64 DLLs, not .NET and not a packed container.
`SizeOfImage` equals the sum of the section virtual sizes with no appended blob;
there is no overlay after the last section.

### ManagerBrawl.dlp

| Property | Value |
|---|---|
| Machine | `0x8664` (AMD64), PE32+ |
| Characteristics | `0x2022` (EXECUTABLE_IMAGE \| LARGE_ADDRESS_AWARE \| DLL) |
| Subsystem | 2 (GUI), DLL |
| ImageBase | `0x180000000`, SizeOfImage `0x30000` |
| Entry point | RVA `0x1000` |
| Linker | 14.0 (MSVC 2015+ toolset) |
| TimeDateStamp | `0x6AE326BA` = 2026-10-29 10:58:02 UTC |
| Sections | `.text` va `0x1000` vsize `0x7D05`; `.rdata` va `0x9000` vsize `0x1059`; `.data` va `0xB000` vsize `0x241F8` |
| `.reloc` | **absent** — image must load at its preferred base |
| Imports | 17 `kernel32.dll` functions only (see below) |
| Exports | **none** |
| TLS callbacks | none |
| Debug directory / `.buildid` | **none** (debug RVA/size = 0) |
| Rich header | not present |
| Checksum | 0 |

Imports: `CloseHandle, CreateFileA, CreateThread, DisableThreadLibraryCalls,
FlushInstructionCache, GetCurrentProcess, GetLocalTime, GetModuleFileNameA,
GetModuleHandleA, GetPrivateProfileIntA, GetTickCount64, Sleep, VirtualAlloc,
VirtualProtect, VirtualQuery, WriteFile, WritePrivateProfileStringA`.

The 0x24,000-byte `.data` section is nearly all zero: it is the plugin's static
scratch area (path buffers of 0x208/0x231 bytes, a 600-byte log line, the
0xFF-entry character cache, the 8 manager slots).

### NoManagerEject.dlp

| Property | Value |
|---|---|
| Machine | `0x8664` (AMD64), PE32+ |
| Characteristics | `0x2022` (EXECUTABLE_IMAGE \| LARGE_ADDRESS_AWARE \| DLL) |
| Subsystem | 2 (GUI), DLL |
| ImageBase | `0x180000000`, SizeOfImage `0x6000` |
| Entry point | RVA `0x1000` |
| Linker | 14.0 |
| TimeDateStamp | `0x6AD2903E` = 2026-10-16 20:59:42 UTC |
| Sections | `.text` va `0x1000` vsize `0x1E83`; `.rdata` va `0x3000` vsize `0x59B`; `.data` va `0x4000` vsize `0xD54`; `.reloc` va `0x5000` size `0x18` |
| Imports | 16 `kernel32.dll` functions (`ManagerBrawl`'s list plus `GetFileAttributesA`, minus `VirtualAlloc`/`FlushInstructionCache`) |
| Exports | **none** |
| TLS callbacks | none |
| Debug directory / `.buildid` | **none** |
| Rich header | not present |

## 3. How the host loads them

Neither file exports anything, and both entry points are `DllMain`-shaped:
`entry(HMODULE, int reason)` returns 1 immediately unless `reason == 1`
(`DLL_PROCESS_ATTACH`), calls `DisableThreadLibraryCalls`, then `CreateThread`s a
worker and returns TRUE. So the Tribute/CakeHook loader only has to
`LoadLibraryA` the `.dlp`; all work happens on the plugin's own thread, and no
initialisation ordering is exposed to the loader.

That is materially different from the Aurora loader plugin ABI
(`extern "C" bool PluginInit(const secure_dcl::PluginContext&)`), which is an
explicit, ordered call. See `REPORT.md` for the adapter note.

## 4. What the README claims vs what the code does

The README is unusually accurate. Every claim maps to code we found, with two
nuances:

| README claim | Code reality |
|---|---|
| Loader requirement: `dinput8.dll` / CakeHook | Consistent: `DllMain`-only DLLs, no exports. Not verifiable from these two files. |
| "Referees never eject managers … and don't walk over to try" | Confirmed. Two function pointers in the game's referee AI vtable are replaced by stubs that return 0. Nothing is patched in code pages. |
| v14: "targeting rules enforced inside the game's own pick-a-target routine" | Confirmed. ManagerBrawl installs a 14-byte inline `jmp` at the start of a game routine found by AOB signature, with a trampoline that replays the stolen prologue. |
| "Managers can strike and grapple once their wait is over" | Confirmed in structure: the plugin rewrites a per-character role byte (`+0x4CC8`) between the manager role values (2/20) and the fighter role (0). |
| "wait starts at the OPENING BELL" | Confirmed: it derives the address of a global bell byte from the game code that sets it, and reads it per frame in place of a load-time clock. |
| "every 30 seconds … 65% chance", "every minute … 25%" | Confirmed: `GetPrivateProfileIntA` defaults are exactly 30 / 65 / 60 / 25 / 30 / 15. |
| "Managers start with 3 finishers" | `StartFinishers` default 3 confirmed. The write path is not fully identified (see below). |
| "a team of their own so the referee keeps refereeing" | `ManagerTeam` default 47, `Advanced` section. Team value written through game code; exact call site not identified. |
| "ManagerBrawl.log names them for every match" | Confirmed: log path is the plugin's own directory, one line per event, `[HH:MM:SS] …`. |
| "settings (Plugins\ManagerBrawl.ini, [Settings])" | Partly: the plugin also uses an unpublished `[Advanced]` section (`ManagerRole1=2`, `ManagerRole2=20`, `FighterRole=0`, `ManagerTeam=47`). The README does not document these. |
| "Both plugins are always on and show no notifications" | No UI code, no overlay, no hotkeys. Confirmed. |
| "Offline / single-player only" | No network imports at all (kernel32 only). Consistent. |

Two dead-code observations:

* `NoManagerEject` reads `[Settings] PopupSeconds` (default 6) and then never uses
  the value. Leftover from a version that showed an on-screen popup.
* `ManagerBrawl` contains nine AOB signature strings but only eight are used.
  The orphan is the 52-byte character-table accessor pattern at `.rdata:0x987B`
  (`45 33 C9 4C 8D 05 …`); the live character-table derivation uses the pattern
  at `.rdata:0x9821` instead.

## 5. No DRM / payment / anti-cheat component

Both plugins only touch the running game image and their own log/INI files. There
is no licence check, no telemetry, no file protection, no anti-tamper and no
network code. Nothing here falls under the "document and stop" rule.

## 6. Evidence (not committed)

`.local/addons-analysis/managerplugin-v14/`

* `export-brawl/`, `export-eject/` — Ghidra 12.2 `decompiled.c`, `functions.txt`,
  `strings.txt`, `sections.txt` per binary (`export/` is the last Ghidra run and
  duplicates `export-eject/`).
* `pe-facts.txt` — `pefile` dump of both PEs.
* `brawl-dis.txt`, `brawl-annot.txt`, `eject-annot.txt` — capstone disassembly,
  with RIP-relative operands annotated with the referenced string/global.
* `dsdump.py`, `annot.py`, `pefacts.py`, `rstrings.py` — analysis helpers.
