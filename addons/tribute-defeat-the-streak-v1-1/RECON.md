# RECON — `tribute-defeat-the-streak-v1-1`

**Item:** `TRIBUTE Defeat The Streak v1.1` (T1, native `.dlp` plugin + INI)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Defeat The Streak v1.1\plugins\`
**Evidence (not committed):** `.local/addons-analysis/tribute-defeat-the-streak-v1-1\`

---

## 1. Files (measured)

| File | Size (B) | SHA-256 |
|---|---:|---|
| `TRIBUTE_DefeatTheStreak.dlp` | 490,496 | `8D2E09BEC48F5598E1B067DF1659BB4CF2157259C0D44FE6397671A72D6F90B1` |
| `TRIBUTE_DefeatTheStreak.ini` | 2,133 | `3CDCFBB584625BD30C4C021FBEA7C639F9F79CE7F0D259BF8EFF8C522B2031F1` |

No readme ships with the plugin folder (the INI refers to one for run-in scenario values).
The parent folder contains only these two files under `plugins\`.

## 2. Binary identity

| Property | Value |
|---|---|
| Format | PE32+ DLL, x64 (`0x8664`), subsystem GUI (2) |
| Image base / SizeOfImage | `0x180000000` / `0x81000` |
| Entry point | RVA `0x24200` (MSVC CRT startup → DllMain) |
| `TimeDateStamp` | `0x6AE75515` |
| Sections | `.text` (0x3DE8E), `.rdata` (0x33108), `.data` (0x7780), `.pdata`, `.fptable` (0x100), `.rsrc`, `.reloc` |
| CLR | none |
| Exports | **none** — loaded by the `.dlp` loader, entry via `DllMain` |
| Imports | `KERNEL32.dll` (file I/O, `VirtualProtect`, `VirtualQuery`, `VirtualAlloc`, `GetProcAddress`, `LoadLibraryExW`, `GetTickCount64`, `CreateThread`, `Sleep`, thread/TLS/CRT), `USER32.dll` (`EnumWindows`, `GetWindowRect`, `GetClassNameA`, `GetDpiForWindow`, `MonitorFromWindow`, …) |
| Toolchain | MSVC (static CRT; `__security_check_cookie`, `RtlUnwindEx`, `FlsAlloc`, …) |
| Function count | 901 (Ghidra), of which one function is 15,179 bytes — the INI parser/validator |

`.fptable` is **not** a plugin hook table: it is the MSVC CRT's delayed-API resolver
table (filled by `LoadLibraryExW` on `api-ms-win-*` names). Recorded so nobody mistakes it
for a hook list.

## 3. What the plugin is, in one line

A match-scenario driver: it recognises a WrestleMania match against the Undertaker, runs a
five-stage clock over the match, applies timed rule overrides (health, signature, paybacks,
finisher count), spawns two scripted run-ins, and draws a title overlay.

## 4. Evidence used

| Source | What it gave |
|---|---|
| Ghidra 12.2 (901 functions, 1.6 MB C) | `FUN_1800182f0`/`FUN_1800183c0` — the verified 16-byte patch engine and its refusal paths; `FUN_180002fc0` — the 15 KB INI parser/validator |
| `.rdata` string scan | the complete key list (60+ dotted keys), the diagnostic messages that name every struct offset, the run-in scenario labels, the HLSL/D3D11 overlay strings |
| `pefile` | imports/exports/sections; the absence of exports confirms the `.dlp`-loader contract |
| Shipped `TRIBUTE_DefeatTheStreak.ini` | documented keys, values and defaults |

## 5. Diagnostics that contain offsets (evidence, quoted minimally)

The plugin's own log strings name the fields it touches. These are the plugin's labels, not
our names: `+0x4CC8` (a byte flag described as "held back"), `+0x2810`, `+0x16B8`, `+0x12B8`,
`+0x1274`, `+0x1278` (two floats), `+0x861`/`+0x864` (an object it calls `MIDL`), and
`root+0xB0`. A `MSRM2` object and a "char table" (per-slot `char[%d] id %u session roster %u`)
are the two structures it reads most.

## 6. Capability inventory check

Nothing in `animation/tools` or the loader covers match rules, scripted run-ins, health /
signature / payback overrides or an in-game title overlay. There is no existing Aurora
capability to integrate with, so the decision is `implement` on the verifiable portion.
