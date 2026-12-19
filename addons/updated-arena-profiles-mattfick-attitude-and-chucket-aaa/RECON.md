# RECON — `updated-arena-profiles-mattfick-attitude-and-chucket-aaa`

**Item:** Updated Arena Profiles - MattFick Attitude And Chucket AAA (T0, format/assets)
**Input (read-only):** `D:\Addons-Torip\decompile\Updated Arena Profiles - MattFick Attitude And Chucket AAA\Arena Profiles\`
**Worker:** W4
**Date:** 2026-11-09 (America/New_York)
**Decision:** `integrate-existing` — Aurora already reads, edits and writes this format
losslessly; this item supplies the proof and the schema.

## 1. Files and hashes

38 `.arenaprofile` files, one flat folder, no readme, no binaries, no code.
Total 17 902 bytes; individual sizes 423–510 B (the earlier brief said
435–493 B — the actual range is wider).

SHA-256 for every file: `.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/input-hashes.txt`.
Two representative hashes:

| File | Bytes | SHA-256 (first 16) |
|---|---:|---|
| `AAA_2026_CC64.arenaprofile` | 488 | `85E546614185F47D` |
| `MF_WRESTLEMANIA 2000_383.arenaprofile` | 510 | see hash list |

All files were hashed before any parse; nothing under the input path was
written, renamed or moved.

## 2. Classification

* **T0 content/format pack, not a tool.** No PE, `.dlp`, `.asi`, script or
  archive in the folder.
* The files are **TRIBUTE text sidecars**: a single `ProfileStart,...;` line per
  file, plain ASCII, comma-separated, semicolon terminated.
* Two author families, confirmed by filename prefix and by content:
  * **`MF_` — MattFick, 36 files.** Arena ids 382–405 and 407–418 (id 406 is
    absent). Attitude-Era WWF/WWE events (RAW '97…'01, Royal Rumble, WrestleMania
    14–18/'00, etc.).
  * **`AAA_` — Chucket, 2 files.** Arena ids **1** (`AAA 2026`) and **13**
    (`AAA REY DE REYES`); Lucha Libre AAA 2026 shows.

The folder name therefore describes exactly the two families present; it is not
a single set with a subset of arenas.

## 3. Measured shape

| Property | Value |
|---|---|
| Records per file | 1 (`ProfileStart`), always semicolon terminated |
| Field widths | **55** (2 AAA files), **56** (32 files), **57** (4 files) |
| Line endings | **LF, no final newline** in 32 files; **CRLF + final newline** in 6 (both AAA files, Insurrextion, Royal Rumble '98/'01/'02) |
| BOM | none |
| Encoding | ASCII subset of UTF-8; no NUL, no non-ASCII bytes |
| Trailing optional fields | field 55 `refereeId` (present in 36), field 56 `enableRoyalRumble` (present in 4) |
| Distinct ids | 38 of 38; ids unique, names unique |

An earlier code review recorded 45 supplied `.arenaprofile` samples in total
(38 here + 7 in the "6th" resource set); this item's 38 are the `tools` group.
The 7-file group is outside this item and was not used.

## 4. Actual values (evidence summary)

* `arenaId` ranges 1–418; `templateType` only `DEFAULT` (33), `NXT` (3),
  `SMALL VENUE` (2).
* `announcer` is `MIKE ROME` in all 38. Every other presentation field varies or
  is a constant default (see `field-report.md`).
* 31 of the 57 positions take more than one value across the pack; 26 are
  identical in every file that carries them.
* 30 positions differ between the MF and AAA families (list in
  `.local/.../field-report.md` §Family differences).
* Path-hash values are **FNV-1a64 over lowercased game-relative paths**, proven
  by resolving `postProcessHash` against
  `cak-foundry/app/data/cak-known-paths.json`; e.g. one value maps exactly to
  `Environment/PostProcess/PostProcess_00726.jsfb`.
  `logoHash`, `thumbnailHash`, `arenaDefHash`, all BK2 hashes, `nameplateHash`,
  `matchupHash` and `locatorHash` do **not** resolve in the 393k-entry path list
  of the reference extract (37 of 38 post-process hashes do).

## 5. Existing Aurora capability found (before writing anything)

| Need | Module | Status |
|---|---|---|
| Lossless parse/encode/validate/edit | `animation/tools/aurora-formats/profile-text.js` | already shipped (`FORMAT_RULES.arenaprofile`) |
| Format detection | `animation/tools/aurora-formats/detect.js` | extension + `ProfileStart,` signature |
| User-facing open/edit/save-as-copy | `umbrella-app/electron/services/profile-text-editor-service.js`, `umbrella-app/app/profile-text-editor.html` | already shipped |
| Inspect facade | `umbrella-app/electron/services/format-inspector-service.js` (`arenaprofile` reader) | already shipped |
| Field semantics | `tool-forensics/2026-10-30/zipd/decompiled-tribute-components/AddArenaSlot.cs` (evidence only) | read, not integrated |

Prior project record: `CODE-REVIEW-2026-11-04/tool-forensics-full-read.md`
§7 and `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-IMPLEMENTATION-PLAN.md`
§7 describe the same text sidecar and record a 57/57 round-trip of all supplied
samples. That establishes the parser, not the field meanings or the stock
relationship, which are new here.

## 6. Files produced by this item

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`,
`tests/arena_profile_roundtrip.test.js`.
Evidence: `.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/`
(`profiles.json`, `fields-labelled.json`, `field-matrix.md`, `field-report.md`,
`hash-resolution.json`, `input-hashes.txt`, `node-test.txt`, analysis scripts).
No `.arenaprofile` and no input asset is copied into the repository.
