# RECON — `thumbtacklimit`

**Item:** `ThumbtackLimit` (T1, native plugin, `.asi`)
**Worker:** W2
**Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\ThumbtackLimit\ThumbtackLimit\`
**Evidence (not committed):** `.local/addons-analysis/thumbtacklimit/`

---

## 1. Files in the input folder

| File | Size (B) | SHA-256 |
|---|---:|---|
| `ThumbtackLimit.asi` | 93,184 | `6277B8B68AE25AEF969B9FE85279717D657682FA5170BEE235BF415489197D33` |
| `ThumbtackLimit.ini` | 600 | `6C7994BD289F2E1A4D6E9FAA84CA8B5D302FBDAA120A94F1F71D8A968F1DA784` |

Both hashes were taken with `Get-FileHash -Algorithm SHA256` before any analysis. The
folder contains nothing else: no licence, no readme, no source, no PDB.

## 2. Binary classification

| Property | Value |
|---|---|
| Format | PE32+ (PE32+ magic `0x20B`), DLL, x64 (`Machine 0x8664`) |
| Subsystem | `IMAGE_SUBSYSTEM_WINDOWS_GUI` (2) |
| Image base | `0x180000000` |
| Entry point | RVA `0x55B0` |
| SizeOfImage | `0x25000` |
| Sections | `.text .rdata .buildid .data .pdata .tls .reloc` (7) |
| `.text` | RVA `0x1000`, vsize `0x11246`, raw `0x11400` |
| `.rdata` | RVA `0x13000`, vsize `0x4698` |
| `.data` | RVA `0x19000`, vsize `0x8E48`, **raw only `0x200`** (mostly uninitialised) |
| CLR / .NET | none (no `COM_DESCRIPTOR` directory) |
| DllCharacteristics | `0x160` = `HIGH_ENTROPY_VA | DYNAMIC_BASE | NX_COMPAT` |
| Imports | 20 from `KERNEL32.dll`, 11 from the UCRT API sets |
| Exports | 4 (see below) |
| TLS callbacks | 2 (`0x180005740`, `0x1800057C0`) |

**Toolchain fingerprint:** MinGW-w64 / LLVM-MinGW. Evidence: export
`__mingw_module_is_dll`, the `Mingw-w64 runtime failure:` and
`  Unknown pseudo relocation ...` strings, `runtime error %d`, and the two
TLS callbacks produced by `mingw`'s CRT startup. Linker version 14.0, OS/subsystem
version 6.0. No Rich header (MinGW does not emit one).

**Build signature:** `IMAGE_DIRECTORY_ENTRY_DEBUG` points at the `.buildid` section
(RVA `0x18000`) containing a single `IMAGE_DEBUG_DIRECTORY` with
`Type = 16 (IMAGE_DEBUG_TYPE_REPRO)`, `SizeOfData = 0`, `AddressOfRawData = 0`,
`PointerToRawData = 0`. That is the deterministic-build marker; it also explains the
implausible `TimeDateStamp 0x1C09B0D5` (1984-11-27) — it is a `/Brepro` hash, not a
date. Section name `.buildid` and the `x86_64`/`x86-64` strings confirm LLVM-MinGW.

## 3. Exports

| Ordinal | Name | RVA |
|---:|---|---:|
| 1 | `_CRT_INIT` | `0x53C0` |
| 2 | `__mingw_module_is_dll` | `0x19020` |
| 3 | `atexit` | `0x5720` |
| 4 | `g_pollStop` | `0x19040` |

There is **no** `PluginInit`/`Initialize` style export and no `DirectInput8Create`
proxy export. Load mechanism is therefore not ASI-style `DllMain`-only: see
`0024`/`0x1000` — `FUN_180001000` is the `DllMain` body and it calls the initialiser on
`DLL_PROCESS_ATTACH` (`param_2 == 1`). `g_pollStop` is an exported stop flag for the
poll thread. Note for our integration: Aurora's loader plugins export `PluginInit`
instead (see REPORT.md).

## 4. Imports that define the behaviour

| Import | Why it matters |
|---|---|
| `GetPrivateProfileIntA`, `GetPrivateProfileStringA` | configuration is read from an INI file next to the DLL |
| `strtod` | float values are parsed with the CRT, not the profile API |
| `GetModuleHandleA(0)`, `GetModuleFileNameA` | identifies and sizes the host process image |
| `GetPrivateProfile*` + `VirtualQuery`, `VirtualProtect`, `ReadProcessMemory`, `WriteProcessMemory` | self/in-process memory inspection and writes |
| `CreateThread`, `Sleep`, `GetTickCount` | a background poll loop |
| `InitializeCriticalSection`, `EnterCriticalSection`, `LeaveCriticalSection`, `TlsGetValue` | CRT/thread plumbing |

`ReadProcessMemory`/`WriteProcessMemory` are used against `GetCurrentProcess()`; this is
not a cross-process tool.

## 5. Configuration file (summary, not reproduced)

`ThumbtackLimit.ini` is 600 bytes, plain ASCII, `[Section]` + `Key=Value` with `;`
comments. It declares two sections and sets **five** of the **eighteen** keys the binary
understands:

* `[ThumbtackLimit]` — `MaxThumbtacks=196608`, `KeepOldPours=1`.
* `[Pour]` — `Enabled=1`, `AreaScale=2.0`, `TacksMultiplier=1.0`.
* Its comments state the game's own on-screen tack limit is **8192** and warn that very
  high values can crash match loading.

The full key set and the exact defaults compiled into the binary are listed in
`SPEC.md` §5; every default was recovered from the `.rdata` constant block at RVA
`0x13000`, not from the shipped INI.

## 6. Size and shape

55 functions, `0x11246` bytes of `.text`. Only ~10 of them are the actual feature; the
rest are MinGW CRT, the SEH/pseudo-relocation runtime and libstdc++/libgcc helpers
(`runtime error %d`, `Mingw-w64 runtime failure:`, `%d bit pseudo relocation ...`).
The feature-bearing code is RVA `0x1000`–`0x52F0` plus the diagnostics block
`0x7640`–`0x11E00`.

## 7. Dependencies

None beyond the Windows system DLLs. No third-party runtime is bundled. The tool does
not load or depend on any other modding tool.

## 8. What it is (one line, evidence-backed)

A single-purpose in-process patcher for **WWE 2K26 x64** that (a) validates one exact
game build, (b) rewrites the thumbtack pour tuning floats of a live manager object, and
(c) hooks the game's D3D11 buffer-wrapper objects so the tack instance arrays can hold
more than the stock 8192 entries. Detail and proof in `SPEC.md`.
