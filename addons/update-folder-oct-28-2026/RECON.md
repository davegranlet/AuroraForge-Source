# RECON — `update-folder-oct-28-2026`

**Item:** Update Folder Oct 28 2026 (broad data set, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\UPDATE FOLDER OCT 28 2026\UPDATE FOLDER\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Inventory

48 files across 21 families: 47 `.jsfb` + 1 `.sdb`. Every file was hashed first;
per-file SHA-256 is in `.local/addons-analysis/update-folder-oct-28-2026/hash-classify.json`.

## 2. Classification (hash vs v116 stock)

| Family | Stock | Changed |
|---|---:|---:|
| Arena | 1 | 0 |
| Audio | 1 | 1 |
| Belts | 2 | 0 |
| Characters | 0 | 2 |
| CreateShow | 11 | 1 |
| Cutscene | 4 | 2 |
| Entrances | 0 | 2 |
| Gameplay | 1 | 1 |
| GMMode | 1 | 1 |
| Logo | 0 | 1 |
| MatchCreator | 1 | 0 |
| MoveData | 0 | 1 |
| Movies | 0 | 1 |
| MSC | 1 | 0 |
| Particle | 1 | 0 |
| Props | 1 | 0 |
| Roster | 1 | 3 |
| Rules | 2 | 0 |
| Sdb | 0 | 1 |
| SharedGameplay | 1 | 0 |
| Stable | 1 | 1 |
| **Total** | **30** | **18** |

No file is new (missing from the reference) and none was unclassified.

## 3. Changed files and change kind

Record-level analysis is done for files ≤120 000 B (existing walker). Larger
files are classified by byte delta + root-reference bands only and are marked
`unverified` — not guessed.

| File | Bytes | Δ B | Kind | Records A→B (add/chg/rm) |
|---|---:|---:|---|---|
| `Audio/MusicList.jsfb` | 68 168 | +1 040 | append+changes | 763→774 (11/1/0) |
| `Characters/CharacterMapping.jsfb` | 69 592 | +1 112 | append+changes | 931→946 (15/25/0) |
| `Characters/CostumesTable.jsfb` | 34 232 | +240 | append+changes | 1983→1998 (15/25/0) |
| `CreateShow/NameplateAnimeData.jsfb` | 7 264 | +184 | **append** | 296→301 (5/0/0) |
| `Cutscene/CdefDatabase.jsfb` | 170 860 | 0 | large-in-place-or-repack | — (unverified) |
| `Cutscene/CutsceneNoRegistry.jsfb` | 104 536 | +1 120 | append+changes | 2353→2378 (25/2206/0) |
| `Entrances/EntranceListData.jsfb` | 421 928 | +5 784 | large-append-or-structural | — (unverified) |
| `Entrances/VictoryListData.jsfb` | 37 336 | +800 | append+changes | 719→735 (16/672/0) |
| `Gameplay/GameplayGroup.jsfb` | 287 512 | +64 | large-append-or-structural | — (unverified) |
| `GMMode/stars.jsfb` | 75 456 | +1 696 | **append** | 601→616 (15/0/0) |
| `Logo/CrowdSigns.jsfb` | 361 120 | +8 040 | large-append-or-structural | — (unverified) |
| `MoveData/CAMMoveData.jsfb` | 3 779 480 | +14 664 | large-append-or-structural | — (unverified) |
| `Movies/MovieDataTable.jsfb` | 181 312 | +2 864 | large-append-or-structural | — (unverified) |
| `Roster/CharMoveSetDataTable.jsfb` | 6 317 792 | +119 616 | large-append-or-structural | — (unverified) |
| `Roster/CharProfileTable.jsfb` | 776 504 | +12 192 | large-in-place-or-repack | — (unverified) |
| `Roster/LocationsData.jsfb` | 25 796 | +32 | append+changes | 801→802 (1/1/0) |
| `Sdb/ENG.sdb` | 7 264 709 | +8 274 | **raw-store** | 113 838→113 992 (+154/−0) |
| `Stable/TeamsTable.jsfb` | 17 984 | +816 | append+changes | 46→48 (2/5/0) |

Kind totals: `append+changes` 7, `large-append-or-structural` 6, `append` 2,
`large-in-place-or-repack` 2, `raw-store` 1.

In the `append+changes` cases the extra “changed” count is consistent with
index-shift artefacts already documented in `match-editor-error-fix-files`
(e.g. LocationsData: +1 row, 1 “changed”), so it is labelled mixed, not treated
as proof of deliberate edits.

## 4. SDB

`Sdb/ENG.sdb`: same raw 2K26 format (version 256), record table 113 838 → 113 992,
**154 added, 0 removed**. The pack copy is 8 274 B larger than stock. Contents
are the offset-keyed ciphertext SDB; the change is purely additive ids. Per
`AGENTS.md` this file is stored raw in an archive and must never be re-encrypted
by hand.

## 5. Tooling used (no new parser)

* `addons/remastered-hotfixes/src/hotfix_report.js` — imported read-only for
  stock/peer classification, JSFB byte/root bands (`jsfbDelta`).
* `animation/tools/diff-jsfb-tables.js` — record diffs for ≤120 KB files.
* `animation/tools/sdb-2k26.js` — SDB index validation and id/text access.

Evidence: `.local/addons-analysis/update-folder-oct-28-2026/manifest.json`,
`manifest.log`, `hash-classify.json`, `node-test.txt`, `node-test-noenv.txt`.
