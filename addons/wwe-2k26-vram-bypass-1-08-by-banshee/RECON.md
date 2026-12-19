# RECON — `wwe-2k26-vram-bypass-1-08-by-banshee`

**Item:** `WWE 2K26 VRAM Bypass 1.08 (By Banshee)` (T1, native proxy plugin)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\WWE 2K26 VRAM Bypass 1.08 (By Banshee)\`
**Evidence (not committed):** `.local/addons-analysis/wwe-2k26-vram-bypass-1-08-by-banshee\`
**Prior analysis consulted:** `umbrella-app\docs\not-tribute\EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md` §2 (2026-11-02). Cited, not re-derived; corrections listed in `SPEC.md` §9 and `REPORT.md` §2.

---

## 1. Files (measured)

| File | Size (B) | SHA-256 |
|---|---:|---|
| `dinput8.dll` | 11,776 | `99AF3190A0926AF6CD10C4C46BAEBE3009AD685629282031473E9D35E857DFD3` |
| `MinHook.x64.dll` | 16,384 | `033E55AF8995C3B260E56DE73DAF99FF4A7CE2FCBE4B3872DB2270678D8C6585` |
| `Read me!.txt` | 475 | `5EA85AD835FDDAC3B45E1047242102DC04ECA2DA5EFD2E61F821F75917C63FD4` |

`Read me!.txt` is an install note plus the author's social links. It states the mod is
"unauthorized use is strictly forbidden", asks for `dinput.dll` + `MinHook.x64.dll` to be
dropped into the game folder, and mentions CakeView/Tribute/Meta for installation. No
configuration file, no licence file, no source.

**`MinHook.x64.dll` is the author's vendored MinHook build** (exports `MH_Initialize`,
`MH_CreateHook`, `MH_EnableHook`, …). It is not redistributed by us; Aurora already
vendors MinHook at `loaders\Secure-DataCtrlLink-WWE2K26\third_party\minhook`.

## 2. `dinput8.dll` — identity

| Property | Value |
|---|---|
| Format | PE32+ DLL, x64 (`0x8664`), subsystem GUI (2) |
| Image base / SizeOfImage | `0x180000000` / `0x8000` |
| Entry point | RVA `0x16F4` (MSVC CRT `_DllMainCRTStartup`) |
| `TimeDateStamp` | `0x69DFDE7E` |
| Sections | `.text .rdata .data .pdata .rsrc .reloc` |
| CLR | none |
| Debug info | CodeView `RSDS` — **PDB path recorded in the image**: `C:\Users\alexm\source\repos\VRAMBypass\x64\Release\VRAMBypass.pdb` |
| Toolchain | MSVC (VCRUNTIME140 + UCRT, `__C_specific_handler`, `/GS` cookie) — the only MinGW-built file in this addon pair is nothing; both are MSVC |

`.text` is 0x1098 bytes holding exactly six feature functions (confirmed against the
`.pdata` `RUNTIME_FUNCTION` table):

| RVA | Length | Role |
|---|---:|---|
| `0x1000` | 0x39 | hook body A — writes two descriptor fields |
| `0x1040` | 0x32 | hook body A' — writes one descriptor field |
| `0x1080` | 0x3E | hook body B — writes one value through a pointer argument |
| `0x10C0` | 0x70 | NOP writer for a 6-byte instruction |
| `0x1130` | 0x221 | worker thread: init, 3 hooks, rescan loop |
| `0x1360` | 0x46 | `DllMain` — spawns the worker |

## 3. Exports

| Ordinal | Name | Kind |
|---:|---|---|
| 1 | `DirectInput8Create` | **forwarder** → `C:\Windows\System32\dinput8.DirectInput8Create` |
| 2 | `SteamAPI_Init` | forwarder → `steam_api64.SteamAPI_Init` |
| 3 | `SteamAPI_ReleaseCurrentThreadMemory` | forwarder → `steam_api64.SteamAPI_ReleaseCurrentThreadMemory` |
| 4 | `SteamAPI_RestartAppIfNecessary` | forwarder → `steam_api64.*` |
| 5 | `SteamAPI_Shutdown` | forwarder → `steam_api64.*` |
| 6 | `SteamAPI_WriteMiniDump` | forwarder → `steam_api64.*` |
| 7 | `SteamInternal_CreateInterface` | forwarder → `steam_api64.*` |

The export addresses (`0x3920`, `0x395D`, …) all point into `.rdata`/`.edata`, i.e. they are
**forwarder strings, not code**. This is a `dinput8.dll` proxy with a stock "also forward
the Steam stub" export list. Nothing imports `SteamAPI_*` from `dinput8.dll`, and the DLL
has no `GetProcAddress` import, so **there is no Steam code path at all** (see `SPEC.md` §9).

## 4. Imports (complete)

| DLL | Names |
|---|---|
| `MinHook.x64.dll` | `MH_Initialize`, `MH_CreateHook`, `MH_EnableHook` |
| `dxgi.dll` | `CreateDXGIFactory1` |
| `KERNEL32.dll` | `VirtualProtect`, `VirtualQuery`, `Sleep`, `GetModuleHandleW`, `CreateThread`, `CloseHandle`, `DisableThreadLibraryCalls`, plus the CRT's own `GetCurrentProcessId/GetCurrentThreadId/GetSystemTimeAsFileTime/QueryPerformanceCounter/InitializeSListHead` |
| `VCRUNTIME140.dll` | `memcpy`, `__std_type_info_destroy_list`, `__C_specific_handler` |
| UCRT | `_initterm`, `_initterm_e`, `_seh_filter_dll`, `_execute_onexit_table`, … |

`MinHook.x64.dll` is a **load-time dependency**: without that file next to the game the DLL
does not load at all.

## 5. Runtime behaviour observed in the code (summary; detail in SPEC)

1. `DllMain(DLL_PROCESS_ATTACH)` → `DisableThreadLibraryCalls` → `CreateThread(0x1130)`.
2. Worker: `Sleep(5000)` → `MH_Initialize` → `CreateDXGIFactory1(IID_IDXGIFactory4)` →
   `EnumAdapters1(0)` → installs three hooks → `MH_EnableHook(MH_ALL_HOOKS)`.
3. The three hooks raise DXGI's reported VRAM to 8 GiB.
4. Then loops forever: `VirtualQuery`-walk committed pages from the main module up to
   +8 GiB, look for a 10-byte code marker, and NOP every 6-byte `0F 82` (JB rel32) in the
   following 0x64-byte window; `Sleep(8000)` between passes.

## 6. Game image (observation, read-only)

`C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe`, 1,027,510,048 bytes,
SHA-256 `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`,
`TimeDateStamp 0x6AD18546`, `ImageBase 0x140000000`, packed section layout
(`.data2`, `.xpdata`, `.rodata`, `.debug$P`, `CPADinfo`, `.arch`, `.code`, …) — i.e. the
code is delivered packed, which matters for the scanner (SPEC §7).

The 10-byte scan marker does **not** occur in that on-disk image (0 hits).

## 7. Capability inventory check

`animation/tools/runtime-signatures/wwe2k26.json` (schema
`aurora-forge/runtime-signatures/v1`) lists 13 capabilities:
`archive-mount`, `archive-signature`, `archive-phase`, `mod-registry-pointer`,
`qol-skip-intro-movie-anchor`, `qol-skip-intro-load-function`, `qol-skip-boot-movie-patch`,
`qol-skip-news-gate`, `freecam-camera-pose`, `hud-visibility`, `motion-pause`,
`infinite-finishers`, `squash-match`.

**No VRAM / DXGI / adapter / budget capability exists**, and none of the 13 touches dxgi.
The decision is therefore `implement`, as the brief predicted; independently confirmed.

## 8. Tooling

| Tool | Use |
|---|---|
| `pefile` 2024.8.26 | headers, imports, exports (incl. forwarder detection), `.pdata` |
| `capstone` 5.0.7 | full linear disassembly of `.text` |
| MSVC PDB string / `.pdata` | function boundaries |
| `clang++` (LLVM-MinGW 22.1.8) | our plugin and tests |
| Ghidra 12.2 | attempted; the wrapper cannot launch on a path containing `(` `)`, so analysis was done with `capstone` (evidence folder holds a copy so a future run can use Ghidra) |

> Note for the lead: `addons/_tools/ghidra/run-headless.ps1` fails when `-InputFile`
> contains parentheses (`\dinput8.dll was unexpected at this time`), because the path is
> passed unquoted into `analyzeHeadless.bat`. Workaround used here: copy the input into the
> evidence folder first. The wrapper is lead-owned, so no fix was applied.
