# PROVENANCE — `managerplugin-v14`

Worker W3, 2026-11-09 (America/New_York).

## Inputs read (read-only, hashed before use)

| Path | SHA-256 | What it is |
|---|---|---|
| `D:\Addons-Torip\decompile\ManagerPlugin_v14\README.txt` | `D68C7C62C01FBA15A3806D943657363A2732BDA016C5B504D2149723770ACB59` | author's documentation, used only to learn intent and the config surface |
| `...\Plugins\ManagerBrawl.dlp` | `97C518056159892881A208BB67CBC20B5A4413ED892311B9C46F2BD5310EB593` | manager-fight plugin |
| `...\Plugins\NoManagerEject.dlp` | `A09ED4D7CAD767420E0AA073924454CDCE44F73DE850E0409F1CEB93C959A32B` | referee-eject plugin |

Nothing under `D:\Addons-Torip\decompile` was written, moved, renamed or deleted.
Both hashes were verified again at the end of the session against the values in
the work brief.

## How the binaries were examined

1. `pefile` 2024.8.26 — headers, sections, imports, exports, CLR directory, TLS,
   debug directory, relocations.
2. Ghidra 12.2 headless (via `addons/_tools/ghidra/run-headless.ps1`) — one
   import per binary, separate projects (`-ProjectSuffix brawl` / `eject`), into
   a throw-away project directory outside the repo. Exports:
   `.local/addons-analysis/managerplugin-v14/export-brawl/` and `export-eject/`.
3. `capstone` 5.0.7 — our own disassembly of the regions Ghidra did not turn
   into functions (worker threads, hook bodies), plus a RIP-relative annotator
   that resolves referenced strings and globals. Output:
   `brawl-dis.txt`, `brawl-annot.txt`, `eject-annot.txt`.
4. Our own string extractor (`rstrings.py`) to get the exact NUL-terminated
   `.rdata` bytes, because Ghidra split two pattern strings at an overlapping
   boundary (`48 8` + `9 5C …` in `NoManagerEject`).

All analysis output lives under `.local/addons-analysis/managerplugin-v14/` and
is **not committed**.

## Cleanroom statement

**No code, strings, resources, icons or assets from the input set were copied
into this repository.**

Specifically:

* `src/` contains only our own C++ written from `SPEC.md`. No function body from
  the decompiled output appears anywhere in it. The reference binaries' log
  messages, ini-writing behaviour, 3-minute retry loop structure and hex-dump
  logger were *described*, then replaced with our own logging through
  `PluginContext::log` and a read-only config path.
* The AOB signature strings in `src/*_table.hpp` are **measurements of the game
  image** — the byte shape of `WWE2K26_x64.exe` routines that both the reference
  plugin and we need to locate. They are technical facts about the game, not the
  author's creative content, and they cannot be expressed any other way. They
  were re-typed from our own evidence files, not pasted from a source tree.
* Config key names (`DelaySeconds`, `BlockEjection`, …) are kept because they are
  the published user-facing interface of the plugin pair (they appear in the
  author's `README.txt` and in users' existing ini files). Keeping them is
  interoperability, not code reuse. Our code never writes those keys.
* No `.dll`, `.dlp`, `.asi`, `.exe`, `.zip`, `.rar`, `.cak`, `.jsfb`, `.sdb`,
  `.mcd`, `.dds` was placed in the repo. The only build outputs are `.exe`/`.o`
  under `.local/addons-analysis/managerplugin-v14/build/`.
* No game file was read, written or launched. No git operation was performed.

## What was learned (and where it went)

| Finding | Written up in |
|---|---|
| `.dlp` is a plain PE32+ DLL, not a container; both are `DllMain`-only with no exports | `RECON.md` §2–3 |
| `NoManagerEject` = two vtable function pointers swapped for `xor eax,eax; ret` | `RECON.md`, `SPEC.md` Part A |
| `ManagerBrawl` = vtable slot detours + a 14-byte inline jump with a relocated trampoline | `SPEC.md` Part B.4 |
| Anchor derivation arithmetic (vtable base, bell byte, meter displacements) | `SPEC.md` B.2, `src/manager_brawl_table.hpp` |
| Character-object offsets (`+0xA0`, `+0x1798`, `+0x1C58`, `+0x4CC8`, …) | `SPEC.md` B.3 |
| Undocumented `[Advanced]` config section and the dead `PopupSeconds` key | `RECON.md` §4, `SPEC.md` A.4 / B.5 |
| The two plugins are functionally coupled (fighting managers trigger eject) | `SPEC.md` Part C |
| One orphan signature string inside `ManagerBrawl` | `RECON.md` §4, `SPEC.md` B.2.5 |

## Third-party tools

Ghidra 12.2, Temurin JDK 25, `pefile` 2024.8.26, `capstone` 5.0.7, LLVM-MinGW
`clang++`. Versions as installed in the repo's local tool area; none were
installed into the input folder.
