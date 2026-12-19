# PROVENANCE — `alt-attire-render-limit-unlocker-v2`

**Worker:** W5 · **Date:** 2026-11-09 (America/New_York)

## 1. What was read

| Source | Access | SHA-256 / notes |
|---|---|---|
| `D:\Addons-Torip\decompile\Alt Attire Render Limit Unlocker v2\Alt Attire Render Limit Unlocker v2\AltAttireRenderLimitUnlocker.dlp` | read-only, hashed before and after analysis | `01E69947692E8A9AA2BB0E6289504E528556576717FCEFCB948E1E4207BB883A`, 406,016 B |
| Same folder | enumerated | exactly one file; no `.ini`, readme or licence |
| `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` | read-only, opened `rb`, never written, game **not** launched | `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5` |
| `loaders\Secure-DataCtrlLink-WWE2K26\src\shared\plugin_interface.hpp`, `src\shared\logging.hpp`, `src\shared\fps_patch.hpp`, `src\plugins\qol_skip\qol_skip.cpp`, `src\core\addon_registry.hpp`, `build.ps1` | reference only | Aurora's own code, used to match the plugin ABI and the anchor-verification style |
| `AGENTS.md`, `docs\private\aug26\HANDOFF-ADDONS-CLEANROOM-2026-11-09.md`, `addons\README.md` | rules | — |

No file under `D:\Addons-Torip\decompile` was written, renamed, moved or deleted. No game file
was modified or executed.

## 2. What was learned

1. `.dlp` here is a plain PE32+ x64 DLL (no CLR, no packed stage, no overlay, `.rsrc` holds only
   an `asInvoker` manifest, no TLS callbacks, no exports). DllMain spawns one worker thread that
   polls for up to 60 s while the game loads.
2. The addon has no configuration file; every value is compiled in. Two IDA-style byte patterns
   with `?` wildcards and a vtable-swap hook (`0xA0` slot) plus a stack-unwind register rewrite
   are the entire mechanism. No game instruction byte is patched.
3. The two patterns sit in one function and encode the same bound twice: a per-attire list index
   is accepted only in `0..9`, then converted to an attire class id `index + 0x14`. Above 9 the
   record silently becomes the primary attire (class id `0x14`). That is the "render limit":
   ten alternate attires.
4. The bound is a single immediate byte `0x09` in each of `cmp al, 9` and `cmp ax, 9`. Both
   instructions take an `imm8`, so raising the bound needs no re-encoding.
5. The comparison immediates are the same value the reference addon enforces dynamically from
   the other side (`index < 0x33`), which independently corroborates 50 as the intended ceiling.
6. The two anchors are unique in the installed build at RVA `0x18F795B` / `0x18F75CD`, with the
   patch bytes at RVA `0x18F7965` / `0x18F75D9`.

## 3. Toolchain

| Tool | Version / use |
|---|---|
| Ghidra (headless) | 12.2 + Temurin 25, via `addons/_tools/ghidra/run-headless.ps1`, project `P_alt_attire_render_limit_unlocker_v2`, 175 functions decompiled |
| Python | 3.13.7 with `pefile` 2024.8.26 (PE facts) and `capstone` 5.0.7 (disassembly, pattern scan) |
| clang++ (LLVM-MinGW) | offline test binaries and a syntax check of the loader entry |
| ripgrep | cleanroom literal check |

Analysis artefacts (decompiler output, disassembly, scan scripts, build outputs) live only in
`.local/addons-analysis/alt-attire-render-limit-unlocker-v2/` and are **not committed**.

## 4. What was written

| File | Origin |
|---|---|
| `RECON.md` | facts measured from the input PE and from `.local` tooling output |
| `SPEC.md` | behaviour derived from the decompiled code, the game disassembly and the pattern scan |
| `REPORT.md` | decisions, test commands, results, gaps |
| `PROVENANCE.md` | this file |
| `src/attire_limit.hpp/.cpp` | written from scratch for this item, from the spec |
| `src/plugin_entry.cpp` | written from scratch; modelled on the *interface* of Aurora's existing plugins (`PluginInit`, `PluginContext`, log field), not on the reference binary |
| `tests/*` | written from scratch; the two anchor byte sequences are facts about the game's own code re-serialised in our text format |

## 5. Cleanroom statement

- **No code copied.** No decompiled function body, pseudocode expression, control-flow skeleton
  or data structure from `AltAttireRenderLimitUnlocker.dlp` appears in `src/` or `tests/`. The
  reference mechanism (vtable swap + unwind) was *not* reimplemented; Aurora uses a different,
  simpler mechanism derived from the same specification.
- **No strings copied.** `rg` for distinctive literals of the original (`PLH::`, `vtable hook`,
  `hook already present`, `map/set too long`, `invalid hash bucket`, …) returns hits only inside
  the reports, where a few words are quoted as evidence. `src/` and `tests/` contain none.
- **No resources, icons, manifests or translations copied.** The input's `.rsrc` was inspected
  and left untouched.
- **No binary added to the repository.** No `.dll`, `.dlp`, `.asi`, `.exe`, `.zip`, `.rar`,
  `.cak`, `.jsfb`, `.sdb`, `.mcd` or `.dds` from the input set exists anywhere under
  `addons/alt-attire-render-limit-unlocker-v2/`. Test executables are built into
  `.local/addons-analysis/alt-attire-render-limit-unlocker-v2/build/`.
- **Authorship respected.** The item only widens a gameplay range check; it bypasses no payment,
  entitlement, DRM or anti-cheat. Nothing was republished.
- **No git operations.** No add, commit, push, tag, or history change.
- **No game launch**, no write to the installed game, `mods`, `sound` or the live CAK slot.
