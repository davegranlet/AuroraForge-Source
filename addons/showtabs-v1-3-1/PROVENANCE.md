# PROVENANCE — `showtabs-v1-3-1`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `ShowTabs v1.3.1` (T1, `dotnet`: native host + .NET payload)
**Input (read-only):** `D:\Addons-Torip\decompile\ShowTabs_v1.3.1\ShowTabs_v1.3.1\`

---

## 1. What was read

| Path | How | SHA-256 before use |
|---|---|---|
| `ShowTabs\ShowTabs.dlp` (175,104 B) | `pefile` facts; Ghidra 12.2 headless (78 functions, 797 KB of decompiled C); `capstone` spot checks of the patch sites | `448E0D319FBC3EF596FC696664652BF0897BB296171A4CB61884D9A69BD94A4A` |
| `ShowTabs\ShowTabs.TributePlugin.dll` (416,256 B) | `ilspycmd` 7.2.1 — per-type decompilation for five types plus a full project export (30 files) | `0449E895F517BB80C7FFC0C4BFB77D1F7BED7EC576F2D2954FE39B655361BB12` |
| `ShowTabs\plugin.json` | read | `A53E2308639BE3202FE41AFEC3981FC684B4F7F5331CC9B125A15163487C6BB1` |
| `ShowTabs\ShowTabs.TributePlugin.deps.json` | read | `959DC387DDC3052DC8B6505239C15F4A2A6BB6A5808A2F5A3E331EB46BFB173C` |
| `install.ps1` | read, summarised | `86EAF291239DC2B944606D8ABC021A1B58B80E0DEE06E2EAE4E8E5EF7AF38498` |
| `INSTALL.txt` | read, summarised | `6A790C3FFF5475342D694927E7B669CC508A68AA135C45D872A37603CFC8412F` |
| `Install Show Tabs.bat` | read | `888B2A3D6F99EC33BB9B54A7BEB808243864BF964E0CA1164097B499A27C001F` |

Both hashes quoted in the task brief were re-verified and match. Every hash above was
taken before the file was opened for analysis.

Evidence retained at `.local/addons-analysis/showtabs-v1-3-1/`:
`export/` (Ghidra: `decompiled.c`, `functions.txt`, `strings.txt`, `sections.txt`),
`ilspy/` (per-type C# and a full project export), `pe_facts.py`, `build/` (our own test
binary and diagnostic plugin). None of it is committed, and none of it is our source.

## 2. What was learned

Written up in `SPEC.md`; in summary:

1. The product is **two independent programs joined by a file**, not a host/plugin pair:
   a TRIBUTE-hosted .NET 9 WPF authoring UI and a standalone MinGW C++ in-game patch
   plugin. The native half provably hosts no .NET (import/export analysis).
2. The in-game change is five in-memory things: nine roster-select tab places, the
   roster-filter behaviour, the tab names, the `"(MYSTERY …)"` row captions, and the
   LB/RB tab cycle (two patched bytes). Session-only; nothing baked, nothing written to
   the game except its own log directory.
3. Two supported game builds, keyed by PE `TimeDateStamp`, each with four RVAs.
4. The exact anchors (two 12-byte prologues, one 14-byte cycle window) and the exact
   patch (`+2`: `0x7F`→`0x79`; `+0xC`: `0x4D`→`0x4F`).
5. The `tabs.ini` grammar and the nine-record `0x1C6C` in-memory layout with every field
   offset.
6. The hook installation method: scan read/execute sections for 8-byte-aligned qwords
   equal to the target function address and replace them.
7. The TRIBUTE plugin contract (`plugin.json`, `api 1`, `ITributePlugin.Load/Unload`,
   `ITributeHost` surface, `netcoreapp9.0` + WPF + x64, `Tribute.DevKit` supplied by the
   host).

## 3. What was written

Our own: `src/build_table.hpp`, `src/tabs_model.{hpp,cpp}`, `src/patch_engine.{hpp,cpp}`,
`src/plugin.cpp`, `tests/test_core.cpp`. Documents: `RECON.md`, `SPEC.md`, `REPORT.md`,
`PROVENANCE.md`.

The engine is a pure function of a byte buffer with a named fault enum; the parser is a
reimplementation of a documented file grammar; the encoder reproduces a documented record
layout. None of it is a transcription of the reference: the reference is a single 2.4 KiB
thread function driving five globals through a hand-rolled `fgets` loop and an aligned
qword scan; ours is a layered library with tests.

## 4. Statement on copying

**No code, strings, resources, icons, translations, help text or assets from either
reference binary were copied into this repository.**

* No method body, decompiler listing or IL appears in `src/` or `tests/`. Decompiled C#
  and Ghidra output are evidence and stay in `.local/`.
* No diagnostic message from the reference appears in our code. The handful of lines
  quoted in `RECON.md`/`SPEC.md` (stamp mismatch, `"(MYSTERY …)"`, the cycle warning) are
  short evidence quotes in a report, permitted by the brief.
* No binary, library, archive, image or data file was copied anywhere. The diagnostic
  `.ftrib` we built ourselves lives only in `.local/addons-analysis/.../build/`.
* **File-format vocabulary.** Our source necessarily uses the words the *data contract*
  uses: `[Tab]`, `Name`, `Stock`, `Wrestlers`, the eleven stock tab names, and the
  `"(MYSTERY %s)"` label shape. These are an interoperable file format and an in-game text
  pattern, i.e. functional identifiers, not expressive content. They appear only as parser
  keys, constants and produced strings; the reference's parser, its log strings, its
  comments and its UI text are not reproduced. Writing `tabs.ini` any other way would
  break the stated goal of letting a user keep the tabs they already made.
* The eleven stock tab names (`All`, `Male`, `Female`, …) are the game's own roster
  categories — facts about the game, not about the reference.

## 5. Authorship / scope check

Both binaries are game-mod content helpers for a single-player game: a tab-list patcher
for the roster-select screen and a roster/profile authoring tool. Neither contains a
payment check, DRM, licence validation, anti-cheat bypass or any network client in the
native half; the managed half's network use is read-only scraping of public roster and
profile sites (TheSmackDownHotel, Wikipedia, Wikidata, Fandom) for user-requested lookups.
There is no entitlement or protection circumvention, so the item is in scope and is
implemented rather than declined.

Nothing is republished: we ship our own source, our own options file format and our own
build. `SPEC.md` §10 documents the third-party plugin contract as interoperability
knowledge; no part of TRIBUTE's SDK, assemblies or assets is included or redistributed.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only. Nothing was written,
  moved, renamed or deleted; the folder still contains exactly the seven files listed
  above with unchanged hashes.
* Writes were limited to `C:\nt100-codebasemain\addons\showtabs-v1-3-1\` and
  `C:\nt100-codebasemain\.local\addons-analysis\showtabs-v1-3-1\`.
* No file in the game installation, `mods`, `sound`, the live CAK slot, the loader tree,
  `inventory/`, `docs/private/` or another addon's folder was modified.
* No git operation was performed.
* No game was launched and no process or window was monitored.
* No secret, token or key was read or printed. The managed assembly's network behaviour
  was noted only as a feature list; no URL, credential or webhook was extracted or written
  into any deliverable.
