# RECON — `tribute-control-switch-v1-5`

**Item:** TRIBUTE Control Switch 1.5 (native `.dlp` plugin for TRIBUTE Remastered / WWE 2K26)
**Tier:** T1
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Control Switch v1.5\plugins\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files and hashes

SHA-256 from the actual files (`Get-FileHash -Algorithm SHA256`); copy in
`.local/addons-analysis/tribute-control-switch-v1-5/input-hashes.txt`.

| File | Bytes | SHA-256 | Class |
|---|---:|---|---|
| `TRIBUTE_ControlSwitch.dlp` | 308 736 | `49F75DF287FA28D16048EEB42DF783ECD7D34CEAB50EC9A38FFD876A1D60DF` | PE32+ x64 DLL, no CLR |
| `TRIBUTE_ControlSwitch.ini` | 1 074 | `F20C43F44A4A9C89C8F17DD7739B50FA2B0B049931D7BB319E933A6F937D54B4` | INI config |

The `.dlp` extension is the Tribute loader's naming convention; the file is a normal
Windows DLL (see `addons/README.md`, measured contract). Imported here: `DllMain`
at RVA `0x11cf4`, no export table, imports `KERNEL32.dll` + `USER32.dll` only.

## 2. Binary facts

| Fact | Value |
|---|---|
| Machine | `0x8664` (x64), DLL characteristics `0x162` |
| Sections | `.text` 208 896 B, `.rdata` 82 944 B, `.data`, `.pdata`, `.fptable`, `.rsrc`, `.reloc` |
| Imports used | `GetPrivateProfileIntW/StringW` (INI), `GetAsyncKeyState` (keyboard), `LoadLibraryW`+`GetProcAddress` (XInput), `VirtualProtect`/`VirtualAlloc`/`FlushInstructionCache` (code patching), `GetTickCount64`, `CreateThread`, `GetForegroundWindow` |
| XInput | `xinput1_4.dll` then `xinput9_1_0.dll`, `XInputGetState` |
| Config | INI read with `GetPrivateProfile*`, keys/sections in the supplied file |
| Runtime deps | none beyond system DLLs (CRT is static, UCRT forwarded by the OS) |

## 3. Static analysis performed

* `pefile` classification (sections, imports, entry point) — no decompilation needed
  for that part.
* Ghidra 12.2 headless import + full decompile (728 functions) into
  `.local/addons-analysis/tribute-control-switch-v1-5/export/{decompiled.c,functions.txt,strings.txt,sections.txt}`.
* Targeted review of the functions that carry the plugin's own diagnostics:
  `FUN_1800017b0` (referee slot resolution), `FUN_180003ab0` (pad-holder selection),
  `FUN_180003f20` (one-human normalisation), `FUN_1800094c0` (INI load),
  `FUN_18000e7b0` (input/tick), `FUN_180004500` and `FUN_18000a980` (frame
  update/state machine), `FUN_180008860`/`FUN_180008b80` (hook site verify/apply).
* Read the `.rdata` pattern table at `0x3fb00..0x40670` (named AOB signatures).

Evidence helpers kept in the analysis folder: `find_funcs.py`, `print_funcs.py`,
`ctx.py`, `lines.py`.

## 4. Classification

* **Native plugin:** one DLL that installs two inline hooks in the running game
  (`TickFn`, `FrameUpdate`) and uses game functions it locates by signature.
* **Config:** one INI next to the plugin; all keys are documented in comments by
  the author, and the parser also carries diagnostics for rejected values.
* **No assets, no payload files, no network, no payment/DRM/anti-cheat logic.**
  It changes local player control only.

## 5. What Aurora takes

| Slice | Decision |
|---|---|
| Control model (pad→character binding, referee, all-AI, back, match locks) | **implement** as a pure plan engine |
| INI semantics (keys, defaults, clamps, rejected values) | **implement** as a pure parser |
| Hook-site preconditions (alignment, byte snapshot, foreign jump, atomic write) | **implement** as a pure guard used by the adapter contract |
| Native adapter (pattern scan + inline detour + live game calls) | **not implemented** — needs a live capture; specified, not guessed |
| XInput polling / keyboard polling | **specified only** (adapter concern) |
| One-human normalisation after tag/pause-menu change | **modelled** as a policy flag (`poll_normalize`), not executed |

## 6. Evidence produced

* `.local/addons-analysis/tribute-control-switch-v1-5/export/` — decompiler output
  (evidence only, never committed)
* `.local/addons-analysis/tribute-control-switch-v1-5/unittest-output.txt`
* `.local/addons-analysis/tribute-control-switch-v1-5/input-hashes.txt`
