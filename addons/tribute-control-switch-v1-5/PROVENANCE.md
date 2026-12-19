# PROVENANCE — `tribute-control-switch-v1-5`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Control Switch v1.5\plugins\`
**Output:** `C:\nt100-codebasemain\addons\tribute-control-switch-v1-5\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| `TRIBUTE_ControlSwitch.ini` | 1 074 | full text | Every config key, default and accepted value; the feature set (slots 1-8, referee, all-AI, back, keyboard/pad, PollNormalize). |
| `TRIBUTE_ControlSwitch.dlp` | 308 736 | PE headers/imports (`pefile`), strings, then Ghidra 12.2 headless decompile; targeted review of 10 functions | That it is an x64 DLL with no CLR; the config parser, the pad-assignment table and field offsets, char-table/referee resolution, mode values, match locks, hook-site installation checks and the named AOB anchors. |

Supporting evidence (not committed): Ghidra export and helper scripts under
`.local/addons-analysis/tribute-control-switch-v1-5/`. Hashes in `RECON.md`.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, PE facts, analysis method, capability split |
| `SPEC.md` | behaviour, table/field offsets, anchors, config semantics, failure modes — our words from the evidence |
| `REPORT.md` | decisions, tests, CLI output, gaps and hand-off |
| `PROVENANCE.md` | this file |
| `src/switch_engine.py` | our own pure engine + config parser + hook-site guard + CLI |
| `tests/test_switch_engine.py` | our own synthetic tests |

## 3. Cleanroom confirmation

* **No code copied.** No function, block or comment from the DLL or its
  decompilation appears in `src/` or `tests/`. The module was written from
  `SPEC.md`; where the spec cites an offset or a field name it is a measured fact
  about the game/plugin interface, not copied source.
* **No strings copied into code.** Diagnostics in the DLL were quoted at most as
  short evidence in SPEC/REPORT (e.g. refusal reasons). `src/` contains no vendor
  message text and no AOB pattern bytes.
* **No assets or binaries redistributed.** The `.dlp` and `.ini` remain outside
  the repository; the item folder contains only `.md` and `.py`.
* **No runtime dependency** on the plugin or on TRIBUTE. The engine has no I/O
  beyond reading the INI/state files given on the command line.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no registry writes, no
  process memory access performed for this item.
* **No git operations.**
* **Authorship.** A free community plugin that changes local control assignment;
  no payment, DRM or anti-cheat bypass is involved.
