# PROVENANCE — `tribute-defeat-the-streak-v1-1`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `TRIBUTE Defeat The Streak v1.1` (T1, native `.dlp` plugin + INI)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Defeat The Streak v1.1\plugins\`

---

## 1. What was read

| Path | How | SHA-256 before use |
|---|---|---|
| `TRIBUTE_DefeatTheStreak.dlp` (490,496 B) | `pefile` (headers, imports, exports, sections); Ghidra 12.2 headless (901 functions, 1.6 MB of decompiled C); full `.rdata`/`.data` string inventory | `8D2E09BEC48F5598E1B067DF1659BB4CF2157259C0D44FE6397671A72D6F90B1` |
| `TRIBUTE_DefeatTheStreak.ini` (2,133 B) | read in full, summarised | `3CDCFBB584625BD30C4C021FBEA7C639F9F79CE7F0D259BF8EFF8C522B2031F1` |

Ghidra output and the derived evidence live at
`.local/addons-analysis/tribute-defeat-the-streak-v1-1/` (`export/decompiled.c`,
`functions.txt`, `strings.txt`, plus our test binary and diagnostic plugin under `build/`).
None of it is committed, and none of it is our source.

## 2. What was learned

Written up in `SPEC.md`:

1. The plugin is a **scripted match scenario**, not a stat or slot edit: gate → five-stage
   clock → timed rule overrides → two scripted run-ins → title overlay.
2. It uses **two verified 16-byte code patches** (compare-then-write under a lock, with a
   drift refusal), not inline hooks, and calls game code at absolute VAs.
3. The offsets its own diagnostics name (`+0x4CC8`, `+0x2810`, `+0x16B8`, `+0x12B8`,
   `+0x1274`, `+0x1278`, `+0x861`, `+0x864`, `+0xB0`) and the run-in object states.
4. The full configuration surface: 20 documented keys with defaults, ~45 undocumented keys,
   and every clamp the parser applies.
5. The side-effect envelope: non-Streak matches untouched; run-in records never added in
   no-DQ matches; nothing persistent observed.

## 3. What was written

Our own: `src/streak_model.hpp`, `src/streak_model.cpp`, `src/streak_config.cpp`,
`src/plugin.cpp`, `tests/test_core.cpp`. Documents: `RECON.md`, `SPEC.md`, `REPORT.md`,
`PROVENANCE.md`.

The model is not a transcription: the reference is a 901-function MSVC binary driving live
game objects from a 15 KB hand-written parser loop; ours is a small pure state machine with a
named-reason gate, a testable stage clock, window accounting and a runner, plus a parser that
accepts both the classic `[Section]` form and dotted keys.

## 4. Statement on copying

**No code, strings, resources, icons, translations or assets from the reference were copied
into this repository.**

* No function body, decompiler output or disassembly appears in `src/` or `tests/`.
* No reference log line is reproduced in our code. The diagnostic strings quoted in
  `RECON.md`/`SPEC.md`/`REPORT.md` are short evidence quotes in reports, permitted by the
  brief.
* No binary, archive, asset or INI file from the input set was copied anywhere.
* **Configuration vocabulary.** Our parser necessarily recognises the *key names* the format
  uses (`Enabled`, `UndertakerIds`, `Stage1Seconds`, `RunInId`, …) and the section names
  (`General`, `Stages`, `Guard`, `Signature`, `Paybacks`, `Display`, `RunIn`), because the
  point is to accept the file an existing user already has. Those are an interoperable data
  format's identifiers, not expressive content. Our defaults, validation rules, error
  messages and internal model are our own; the shipped INI's comments and prose are not
  reproduced.
* Roster ids (103, 348, 246, …) are the game's own identifiers. `"DEFEAT THE STREAK"` is the
  product's mode name and is required as the default on-screen title.
* The literal `TRIBUTE_DefeatTheStreak.ini` appears once in `src/plugin.cpp` because that is
  the file an existing user already has; reading it under its own name is the whole point of
  keeping the format compatible. We do not ship a copy of the file.

## 5. Authorship / scope check

The plugin changes match rules in a single-player game and draws an overlay. It contains no
payment check, DRM, licence validation, anti-cheat interaction or network code (imports are
`KERNEL32` + `USER32` only; no `winhttp`/`wininet`/`bcrypt`). In scope; implemented rather
than declined.

We do not ship their `.dlp`, their INI, their fonts or their shaders: our deliverable is a
rule model and our own plugin binary built from our own source.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; the folder still holds
  exactly the two files with unchanged hashes.
* Writes were limited to
  `C:\nt100-codebasemain\addons\tribute-defeat-the-streak-v1-1\` and
  `.local\addons-analysis\tribute-defeat-the-streak-v1-1\`.
* No file in the game installation, `mods`, `sound`, the live CAK slot, the loader tree,
  `inventory/`, `docs/private/` or another addon's folder was modified.
* No git operation was performed.
* No game was launched and no process or window was monitored.
* No secret, token or key was read or printed.
