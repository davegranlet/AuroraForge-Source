# PROVENANCE — `thumbtacklimit`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `ThumbtackLimit` (T1, native plugin)
**Input (read-only):** `D:\Addons-Torip\decompile\ThumbtackLimit\ThumbtackLimit\`

---

## 1. What was read

| Path | How | SHA-256 before use |
|---|---|---|
| `ThumbtackLimit.asi` (93,184 B) | `pefile` header/import/export dump; `capstone` disassembly of the compare and write sites; Ghidra 12.2 headless decompilation (55 functions) | `6277B8B68AE25AEF969B9FE85279717D657682FA5170BEE235BF415489197D33` |
| `ThumbtackLimit.ini` (600 B) | read only, summarised in RECON.md §5 | `6C7994BD289F2E1A4D6E9FAA84CA8B5D302FBDAA120A94F1F71D8A968F1DA784` |

Nothing else in the input folder exists. Both files were hashed before analysis and the
hashes were re-checked against the brief: they match.

Ghidra output is stored as evidence at
`.local/addons-analysis/thumbtacklimit/export/` (`decompiled.c`, `functions.txt`,
`strings.txt`, `sections.txt`) and is **not** part of the deliverable and **not**
committed.

## 2. What was learned

Recorded in `SPEC.md`, in summary:

1. The tool is a MinGW/LLVM-MinGW PE32+ DLL targeting one exact WWE 2K26 build, gated on
   `TimeDateStamp 0x6AB5B298` and `SizeOfImage >= 0x4A47048`.
2. It never rewrites game instructions. It (a) writes float fields into a heap object
   reached through a game global, and (b) swaps function pointers in the game's D3D11
   buffer-wrapper objects.
3. Five exact code anchors and one vtable pointer anchor, with the exact bytes.
4. The tack-manager layout: capacity at `+0xA4`, mirror at `+0xE4`, instance array size
   at `+0x393C = capacity × 0xD0`, nine pour floats per record, three records at stride
   `0xE30`.
5. The capacity transform and all 18 configuration keys, defaults and clamps.
6. The reference's INI parsing uses `strtod`, which accepts `nan`/`inf` — a defect we
   deliberately do not reproduce.

## 3. What was written

Our own source: `src/tack_layout.hpp`, `src/tack_config.{hpp,cpp}`,
`src/tack_engine.{hpp,cpp}`, `src/plugin.cpp`, `tests/test_engine.cpp`.
Our own documents: `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`.

The engine was written from `SPEC.md` as a pure function of a byte buffer. No part of it
is a transcription of the reference: the reference dispatches through tables of function
pointers and validates buffers by SIMD compares in a single 5 KiB function, while ours is
a table-driven verify/plan/apply with an explicit fault enum, an optional unique
relocation scan, a locale-free configuration parser, and a documented refusal to raise
the limit above the stock value.

## 4. Statement on copying

**No code, strings, resources, icons, translations, menus, help text or assets from the
reference were copied into this repository.**

Specifically:

* No function body, no decompiler output and no disassembly listing appears in `src/` or
  `tests/`. Decompiler output is evidence and stays in `.local/`.
* No diagnostic message string from the reference appears in our code. The strings
  quoted in `RECON.md`/`SPEC.md` (`manager vptr %p ...`, `%s wrapper %p: size %u ...`,
  `Mingw-w64 runtime failure:`) are short evidence quotes in a report to prove the
  analysis, which the programme brief permits.
* No binary, library, archive, image or data file from the input set was copied anywhere.
  The diagnostic `.ftrib` we built ourselves lives only in
  `.local/addons-analysis/thumbtacklimit/build/` and is **not** committed.
* **Configuration key names.** Our configuration file uses identifiers such as
  `MaxThumbtacks`, `KeepOldPours`, `SpreadHorizontal`, `BounceMin`, `SettleSpeed`,
  `AreaScale`, `TacksMultiplier` and `PourSeconds`. These are the names of the tunable
  physical parameters the capability exposes; they are functional identifiers, not
  expressive content, and keeping them makes the capability understandable to anyone who
  has used the original. They appear only as keys in *our* flat dotted-key format
  (`Limit.` / `Pour.` prefixes); the reference's `[Section]` layout, its `GetPrivateProfile*`
  + `strtod` parser, its `8192`-overriding default, and its INI commentary are not
  reproduced. All 18 defaults and clamps were derived independently from the binary's
  `.rdata` constant block and comparison instructions; three of them differ from the
  reference on purpose (see SPEC §10, §13).

## 5. Authorship / scope check

The reference is a single-purpose performance/gameplay tuner. It contains no payment
check, no DRM, no anti-cheat bypass, no licence validation and no network code (see the
import table in RECON.md §4 — no `wininet`/`winhttp`/`bcrypt`, no licence strings). Its
purpose is not to bypass payment, DRM or anti-cheat, so the item is in scope and is
implemented rather than declined.

Its work is not republished: we ship our own source, our own configuration format and our
own build, and we do not redistribute any byte of the original binary or of its
configuration file.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only. Nothing was written,
  moved, renamed or deleted.
* Writes were limited to `C:\nt100-codebasemain\addons\thumbtacklimit\` and
  `C:\nt100-codebasemain\.local\addons-analysis\thumbtacklimit\`.
* No file in the game installation, `mods`, `sound`, the live CAK slot, the loader tree,
  `inventory/`, `docs/private/` or another addon's folder was modified.
* No git operation was performed.
* No game was launched, and no process or window was monitored.
* No secrets, tokens or keys were read or printed.
