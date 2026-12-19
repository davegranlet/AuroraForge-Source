# RECON — `tribute-infinite-finishers-2k26-v4`

Date: 2026-11-09 (America/New_York). Tier **T1**. Owner W4. Input read-only.

## 1. File

| File | Size | SHA-256 |
|---|---|---|
| `TRIBUTE INFINITE FINISHER 2K26.exe` | 34,304 B | `BCCD512C9400507285F6BFBC4DBC9CD5BA5AF05D20A8E37F14A0DFF19018F12D` |

Path: `D:\Addons-Torip\decompile\TRIBUTE INFINITE FINISHERS 2K26 V4\TRIBUTE INFINITE FINISHERS 2K26 V4\`
One file. No config, no readme, no loader, no payload. Last written 2026-04-01.

## 2. PE facts

| Property | Value |
|---|---|
| Format | PE32+ (x64) **console application** (subsystem 3), `IMAGE_FILE_EXECUTABLE_IMAGE` |
| Machine | `0x8664` |
| TimeDateStamp | `0x69CD46EC` (2026-04-01) |
| Entry point | RVA `0x1C10` (CRT `main` thunk) |
| ImageBase / SizeOfImage | `0x140000000` / `0xD000` |
| DllCharacteristics | `0x8160` (NX, dynamic base, high entropy, terminal-server aware) |
| Sections | `.text` 0x1959, `.rdata` 0x1C2E, `.data` 0x720, `.pdata` 0x21C, `.rsrc` 0x41D0, `.reloc` 0x58 |
| Resources | 4 icons + group icon + manifest (ordinary GUI branding) |
| Debug | CodeView with PDB path `C:\Users\rober\source\repos\WWE_MemEditing_Tests\x64\Release\WWE_MemEditing_Tests.pdb` |
| Functions | 61 (Ghidra) |

## 3. Imports — and what they rule out

| DLL | Imports |
|---|---|
| `KERNEL32.dll` | `OpenProcess`, `ReadProcessMemory`, `WriteProcessMemory`, `CreateToolhelp32Snapshot`, `Process32FirstW/NextW`, `Module32FirstW/NextW`, `GetExitCodeProcess`, `Sleep`, `CloseHandle`, `GetAsyncKeyState` (USER32), CRT tail |
| `USER32.dll` | `GetAsyncKeyState` |
| `MSVCP140` / `VCRUNTIME140` / `api-ms-win-crt-*` | C++ iostreams and the standard CRT |

**There is no file API at all** — no `CreateFile`, no `WriteFile`, no `MoveFile`, no `CreateProcess`,
no `LoadLibrary`, no `VirtualAllocEx`, no `CreateRemoteThread`. Combined with `OpenProcess` +
`ReadProcessMemory` + `WriteProcessMemory` of a **running** process, that answers the first question
outright:

> This is **not** a disk patcher, **not** an injector/launcher, **not** a plug-in dropper.
> It is a **live external memory writer** that attaches to an already-running game process.

It also cannot be "a GUI front-end for an existing flag": it writes to the game's memory and never
reads or writes any settings file.

## 4. Strings (all of them; the program's entire user-facing text)

```
=== WWE 2K26 - Infinite P1 Finishers ===
This app will keep Player 1 finishers locked at 3.0
Press ESC anytime to exit
Waiting for WWE 2K26...
Exiting...
Failed to open process! Retrying...
Failed to get module base! Retrying...
=== ATTACHED SUCCESSFULLY ===
Infinite P1 Finishers ACTIVE (locking to 3.0)
Game closed - Returning to wait mode...
[P1 FINISHERS LOCKED] Value forced to 3.0
Exiting... All changes released.
```

Plus one wide literal, `WWE2K26_x64.exe`, the process it looks for.

## 5. What it does, exactly

Recovered from `FUN_140001180` (the only function with real logic):

1. Print the banner.
2. Snapshot processes (`CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS)`), compare `szExeFile`
   case-insensitively with `WWE2K26_x64.exe`; `OpenProcess(PROCESS_ALL_ACCESS = 0x1FFFFF)`.
3. Snapshot modules of that process, find the module whose name matches `WWE2K26_x64.exe`, take its
   `modBaseAddr`.
4. Seed the pointer chain with `moduleBase + 0x4998360`, then, for each of seven offsets, do
   `p = *(u64*)p; p += offset`. The offsets are built on the stack as
   `{0x10, 0x368, 0xA0, 0x2F8, 0x1D8, 0x130, 0x8}`.
5. `WriteProcessMemory(process, p, &3.0f, 4, NULL)`.
6. `Sleep(1000)`; repeat while the process is alive (`GetExitCodeProcess == STILL_ACTIVE 0x103`)
   and ESC (`VK_ESCAPE 0x1B`) has not been pressed.
7. On exit it prints "All changes released" — but it **never read the original value**, so it
   cannot restore anything. The string means "I stopped writing".

There is no anchor verification, no plausibility check on any pointer, no check that the final
address is inside a data section, and no logging when a hop fails (a failed `ReadProcessMemory`
silently skips that second's write).

## 6. Cross-check against the installed game build

`moduleBase + 0x4998360` on the installed `WWE2K26_x64.exe`
(1,027,510,048 B, 2026-10-28) falls inside `.rodata` (VA `0x461B000`, size `0x7EA000`), whose on-disk
content at that offset is a dense table of 8-byte values (`0xa458a450a448a440`, `0xa478a470a468a460`,
…), not a pointer. A first hop reading that value yields a non-canonical address, so
`ReadProcessMemory` fails and the tool silently does nothing. The tool was built 2026-04-01, before
the installed build, so this is the expected stale-RVA outcome — but it is important evidence:
**on the current build this tool is inert, not destructive.**

## 7. Relationship to the existing queue entry

`animation/tools/runtime-signatures/wwe2k26.json` → `infinite-finishers` (`status: unresolved`,
evidence "no statement of whether it patches save data, profile data, or runtime memory").

This binary **is** that reference tool, and it resolves the open question: it is **runtime memory
only**, live and external. It does **not** provide a working anchor for the current build. The
entry's `hints` say "static inspection is needed"; that is now done. The entry should move from
"unresolved" to "mechanism known, anchor stale" — see `REPORT.md` for the exact proposed diff.

## 8. Evidence layout (not committed)

```
.local/addons-analysis/tribute-infinite-finishers-2k26-v4/
  recon_pe.py  strings.py  scan_constants.py  scan_wide.py  check_rva.py
  export/{decompiled.c,functions.txt,strings.txt,sections.txt}
  build/{test_finisher.exe, finisher-tool.exe}
```
