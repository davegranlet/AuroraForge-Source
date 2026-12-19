# RECON — `tribute-jiggleforce-v1-2`

Date: 2026-11-09 (America/New_York). Tier **T1** (native plug-in, reverse behaviour + offsets).
Owner: W4. Input is **read-only**; nothing under `D:\Addons-Torip` was written.

## 1. Files

The package folder contains exactly two files.

| File | Size | SHA-256 |
|---|---|---|
| `plugins\TRIBUTE_JiggleForce.dlp` | 224,256 B | `AD0D0B436357ED1BB84F19F8CA10832E47CB570B8A98CC9556291A244148F278` |
| `plugins\TRIBUTE_JiggleForce.ini` | 4,285 B | `845FC9C86A8585C90F899D79C0F2BEC081E6277CD16A27793D03E0C229E5C4AA` |

Path: `D:\Addons-Torip\decompile\Tribute Jiggle Force v1.2\Tribute JiggleForce v1.2\plugins\`
(hashes re-computed on 2026-11-09 with `Get-FileHash -Algorithm SHA256`).

**Version mismatch (observed):** the folder is named `v1.2`, but both the shipped INI header and
the INI template embedded in the binary identify the build as **1.5**. Treat the artefact as a 1.5
build shipped inside a 1.2-named package. Recorded, not resolved.

No `.mcd`, `.dds`, `.cak` or other content file is present, required or referenced (see §6).

## 2. PE facts

Measured with `pefile` 2024.8.26 and Ghidra 12.2 (evidence:
`.local/addons-analysis/tribute-jiggleforce-v1-2/recon_pe.py`, `export/sections.txt`).

| Property | Value |
|---|---|
| Format | PE32+ (`0x20B`), `MZ` / `PE\0\0`, DLL (`IMAGE_FILE_DLL`) |
| Machine | `0x8664` x86-64 |
| TimeDateStamp | `0x6AE1C812` |
| ImageBase | `0x180000000` |
| SizeOfImage | `0x3C000` |
| Entry point | RVA `0x9624` (CRT `_DllMainCRTStartup` → plug-in DllMain) |
| Subsystem | `2` (Windows GUI) |
| DllCharacteristics | `0x160` = `NX_COMPAT \| DYNAMIC_BASE \| HIGH_ENTROPY_VA` (no CFG) |
| CLR directory | absent (not managed) |
| Export directory | **absent** (zero RVA/size) |
| Delay-import directory | absent |
| Load config | present, 320 B, security cookie `0x180035040` |
| Relocations | 12 blocks, 1,000 entries |
| Debug directory | type 13 (`POGO`) 740 B + one empty type 14 record; no PDB path |
| Rich header | present (`mask 0x87887b27`, 10 records) — normal MSVC toolchain artefact |
| Compiler evidence | MSVC/UCRT (`__security_check_cookie`, `_invoke_watson`, `api-ms-win-*`, `minkernel\crts\ucrt\...`) |

### Sections

| Name | RVA | Virtual size | Raw ptr | Raw size | Chars |
|---|---|---|---|---|---|
| `.text` | `0x1000` | `0x2268D` | `0x400` | `0x22800` | code, execute/read |
| `.rdata` | `0x24000` | `0x10AF6` | `0x22C00` | `0x10C00` | read |
| `.data` | `0x35000` | `0x2B40` | `0x33800` | `0xC00` | read/write |
| `.pdata` | `0x38000` | `0x1A70` | `0x34400` | `0x1C00` | read |
| `.fptable` | `0x3A000` | `0x100` | `0x36000` | `0x200` | read/write, initialised |
| `.reloc` | `0x3B000` | `0x858` | `0x36200` | `0xA00` | read |

603 functions were recovered by Ghidra.

## 3. `.fptable` — what it actually is

This was the open question for the whole `.dlp` family. Measured answer:

1. **Geometry.** Exactly `0x100` bytes of virtual size, `0x200` bytes of raw size, `RW`
   initialised data, in every file that has it. It is **entirely zero on disk**.
2. **No relocations target it.** Zero of the 1,000 base relocations point into `0x3A000..0x3A100`,
   so the loader never needs to fix anything up inside it.
3. **Only the image's own code addresses it**, at five sites (`0x1B16B`, `0x1B222`, `0x1B27C`,
   `0x1B2DC`, `0x1B30C`, `0x1B3F6`, `0x1B463`, `0x1B484`), which are MSVC CRT one-time-init /
   delay-load helper routines: they compare a qword slot against `-1` ("lookup failed") and `0`
   ("not resolved yet"), resolve on demand, and cache. Slot offsets touched: `+0x00`, `+0x18`,
   `+0x90`, `+0xA0`, `+0xD0` — i.e. a plain array of 8-byte slots.
4. **The string `.fptable` is not an ABI constant here.** Its only occurrence in the binary is
   inside a *section-name lookup table* (`.text`, `.rdata`, `.data`, `.pdata`, `.arch`,
   `.rdata$voltmd`, `.fptable`) used by a PE self-inspection/report routine that emits lines such
   as `"%s (characteristics 0x%08lX%s)"`, `", read-only"`, `", WRITABLE"`, `"other exec section"`.
5. **Cross-item measurement.** Across all 14 `.dlp`/`.plgn` files in the input set, `.fptable`
   appears in **6**: `cakehook.dlp`, `mod_menu.dlp`, `DirectorHub.dlp`, `Tribute_ControlSwitch.dlp`,
   `Tribute_DefeatTheStreak.dlp`, `TRIBUTE_JiggleForce.dlp` — every one of them an MSVC build of
   this author's plug-in family, always with identical `0x100/0x200` geometry. It is **absent** from
   `AltAttireRenderLimitUnlocker.dlp` and `WEngine.DataCtrl.Link.dlp` (also MSVC, so it is not a
   toolchain requirement) and from all MinGW builds (`ShowTabs.dlp`, `ArenaMusic.dlp`,
   `ArenaViz.dlp`, which instead carry `.buildid`).

**Conclusion.** `.fptable` is a reserved, zero-filled, writable scratch table that the author's
framework library allocates for lazily-resolved function pointers. It is **not** part of the host
loader contract, carries no data a loader or a consumer must read, and is not required for a `.dlp`
to load or execute. Do not spend further time on it in later items; the only loader-relevant
property is "PE section list", which our existing `dlp_inventory` already reports.

## 4. Imports and what they prove

| DLL | Notable imports |
|---|---|
| `KERNEL32.dll` | `GetPrivateProfileStringW`, `GetModuleHandleExW`, `GetModuleHandleW`, `GetModuleFileNameW`, `GetFileAttributesExW`, `CreateFileW`/`WriteFile`, `CreateThread`, `DisableThreadLibraryCalls`, `VirtualAlloc`, `VirtualProtect`, `VirtualQuery`, `ReadProcessMemory`, `GetCurrentProcess`, `LoadLibraryExW`, `GetProcAddress`, `WideCharToMultiByte`, `WriteConsoleW`/`GetStdHandle`/`GetConsoleMode`, `Sleep`, `GetTickCount`, `Acquire/ReleaseSRWLockExclusive`, `SetThreadPriority`, plus the UCRT/CRT tail |
| `USER32.dll` | `GetAsyncKeyState`, `GetForegroundWindow`, `GetWindowThreadProcessId` |
| — | no `LoadLibraryW` of a game DLL, no networking, no crypto, no DRM/payment API |

Reading: the plug-in is a **self-contained in-process injector-style DLL**. It finds the host
process's game module itself (`GetModuleHandleW(NULL)` + `GetModuleFileNameW`), reads its own INI
with the Win32 profile API, scans game code by byte signature, and (optionally) writes a private
console log. It never needs a host-provided API surface.

## 5. Configuration keys

Recovered from the INI reader (`FUN_1800020d0` → `GetPrivateProfileStringW`) and each parse site.
Values are re-read **once**, when the worker thread starts.

| Section | Key | Type | Default | Semantics |
|---|---|---|---|---|
| `[JiggleForce]` | `Enabled` | int | `1` | `0` = install nothing (no scan, no swap, hotkey inactive) |
| | `Mask` | int, base 0/16 | `0x1FF` | bit *n* = force bone *n* ON; clear bit = force that bone OFF; masked to `0x1FF` |
| | `Hotkey` | token | `F7` | `F1..F24`, `Insert`, `Home`, `End`, `PageUp`, `PageDown`, `Pause`, `ScrollLock`, `none`, numeric `0xNN`/decimal → VK code |
| | `Scale` | float | 1.0 | master multiplier, clamped `0..5` |
| | `GutScale` | float | 1.0 | area multiplier for `Gut_C/L/R`, clamped `0..5` |
| | `LatScale` | float | 1.0 | area multiplier for `Lat_L/R`, clamped `0..5` |
| | `PecScale` | float | 1.0 | area multiplier for `Pec_L/R`, clamped `0..5` |
| | `QuadScale` | float | 1.0 | area multiplier for `Quad_L/R`, clamped `0..5` |
| | `GutCScale` … `QuadRScale` | float 1.0 | optional per-bone multiplier, clamped `0..5` |
| | `MinBlend` | float | 0.0 | floor applied to a forced bone's blend, clamped `0..1` |
| | `RequireKnownBuild` | int | `0` | `1` = refuse unless the exe matches TimeDateStamp `0x6AB5B298` and size `986,790,176` B |
| | `LegacyRvas` | int | `0` | `1` = fall back to hard-coded 1.4 addresses if the signature scan fails |
| | `GenderDetect` | int | `1` | `0` = always use the shared profile |
| `[Male]` / `[Female]` | `Scale`, area keys, per-bone keys, `MinBlend` | float | *inherited from shared* | missing key inherits the `[JiggleForce]` value, **not** 1.0 |

Parsing details that matter:

- A value is truncated at the first `;` **or** `#`, then trimmed — inline comments are legal even
  though `GetPrivateProfileStringW` itself would return them.
- Numeric parsing is strict (`strtol`/`strtod` with "whole token consumed"); a malformed value
  silently keeps the default or the inherited value.
- The INI is located next to the plug-in file; the literal file name `TRIBUTE_JiggleForce.ini`
  appears in the binary. If the file is missing, a built-in default document is written first.

## 6. Content files (`.mcd`)

The pack `D:\Addons-Torip\decompile\TRIBUTE JiggleForce Required Files\` holds 268 `.mcd` files.
**This plug-in does not consume them.** There is no `.mcd` literal anywhere in the binary, no
content-directory enumeration, and no file read other than the INI, the exe attributes and the
plug-in's own path. The feature operates entirely on the live game's in-memory simulated-parameter
records. What the `.mcd` pack provides (re-weighted meshes whose chest/back skinning is bound to
the `Jig` bones) is a *prerequisite for visible effect*, not a runtime dependency of the plug-in.
That pack remains a separate queue item; it is not owned here.

## 7. Evidence layout (not committed)

```
.local/addons-analysis/tribute-jiggleforce-v1-2/
  recon_pe.py recon_fptable.py anchor_table_dump.py tables.py charset.py
  capstone_refs.py dis_range.py aob_tables.py scan_all_dlp.py verify_aob_on_game.py
  export/{decompiled.c,functions.txt,strings.txt,sections.txt}
  build/{test_jiggle.exe,jiggle-tool.exe}
  validate-reference-ini.txt
  scan-game-2026-10-28.txt
```
