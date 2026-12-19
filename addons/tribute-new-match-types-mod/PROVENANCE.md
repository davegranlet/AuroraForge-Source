# PROVENANCE — `tribute-new-match-types-mod`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE - New Match Types Mod\TRIBUTE - New Match Types Mod\`
**Output:** `C:\nt100-codebasemain\addons\tribute-new-match-types-mod\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| `README.txt` | 610 | full text | Two variants, the two new modes, hidden-mode note, install = overwrite four tables and rebake. |
| `I QUIT HIAC ONLY…\BakeMe\*\*.jsfb` (4 files) | 160 764 | parsed with the existing JSFB tools | 156/156/156/36 rows; envelope and diff against stock; which rows change. |
| `IQUIT HIAC AND I QUIT UNDERGROUND…\BakeMe\*\*.jsfb` (4 files) | 160 672 | same | Same plus row 106; variant difference is data-only. |
| Stock v116 extract tables (4 files) | 160 852 | same, read-only | Baselines for the diff; fixtures in `animation/tools/fixtures/matchtype` are identical to three of them. |
| `animation/tools/fixtures/matchtype/**` | 157 396 | parsed | Test fixtures (our own repository data), not copied from the pack. |
| `inventory/matchtype-work/ENG.sdb` | 7 256 435 | read-only lookup with `sdb-2k26.js` | Resolved the name ids in rows 18/106 (`ONE ON ONE`, `FIRST BLOOD`, `HANDICAP`, `UNDERGROUND`, `HELL IN A CELL`). |
| Prior notes `inventory/6th-tools/tribute-new-match-types.md`, `matchtype-additive-implementation.md` | — | read | Earlier conclusions; re-measured here rather than trusted. |

No executable, no plugin, no network, no payment/DRM/anti-cheat content.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, classification, tool inventory, stock baselines |
| `SPEC.md` | the row patch, delta-vs-replacement answer, variant difference, capability limits, planner contract, user operation |
| `REPORT.md` | decisions, measured counts/diffs, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/matchtype_plan.js` | our own planner/classifier built on the existing diff and field-editor modules |
| `tests/matchtype_plan.test.js` | our own tests; repository fixtures plus synthetic temp copies |

## 3. Cleanroom confirmation

* **No JSFB, SDB or other pack file copied into the repository.** The pack lives
  only under the read-only input path; tests that use it skip when it is absent.
  Synthetic "mod" files are generated at test time from the repository's own
  stock fixtures in a temp directory.
* **No code copied.** The planner uses the existing modules through their public
  exports; no vendor/decompiler output is involved in this item (no decompilation
  was needed).
* **No strings or assets copied.** Mode names quoted in the reports are read from
  the game's SDB and are facts about the game data, not pack assets.
* **No redistribution.** The reports describe the patch; they do not embed the
  tables or the SDB.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** A free community data mod; no payment, DRM or anti-cheat
  bypass. We document the change and provide our own additive path instead of
  copying the files.
