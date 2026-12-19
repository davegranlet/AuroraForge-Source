# PROVENANCE — `tribute-new-motions-mod-2k26-v1-2`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE New Motions Mod 2K26 v1.2\TRIBUTE New Motions Mod 2K26 v1.2\`
**Output:** `C:\nt100-codebasemain\addons\tribute-new-motions-mod-2k26-v1-2\`

## 1. What was read

| Group | Files | How | What was learned |
|---|---:|---|---|
| `Animation\CaeAdvanced\*.adefs` | 25 | `adefs-file` decode (Oodle via AuroraCakHelper) + `adefs-payload` parse | Sequential v1 payloads; 11–22 definitions; state names/clip names; node end frames. |
| `Animation\CaeAdvanced\*.clips` | 25 | `clips-layout` parse and `clips-tool list/rebuild` | 8–19 records each, 60 fps, 229 unique FNV-1a64 ids, frame values 1–1 425. |
| `Cutscene\CaeAdvanced\*.jsfb` | 25 | `diff-jsfb-tables` summarize | `Tabl` tables mapping state names to clip paths. |
| `Cutscene\CutsceneAssembly\*.jsfb` | 5 | same | `Scen` rows referencing `{10..14}<motion>.xcdef` plus stage names. |
| Shared DBs (`CsaDatabase`, `CdefDatabase`, `CutsceneNoRegistry`) + stock v116 copies | 6 | same, with stock diff | Append/insert deltas; no record changes in `CsaDatabase`; 10 inserted rows in `NoRegistry`. |
| Reference tree `Animation\CaeAdvanced` | 8 448 adefs ids | filename scan | No id collisions; pack ids are new. |

Evidence (`validate.json`, `pairs.json`, diffs, round-trip rebuilds) lives only
under `.local/addons-analysis/tribute-new-motions-mod-2k26-v1-2/`.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | contents, hashes, samples, anomalies |
| `SPEC.md` | pack model, linkage rules, validator contract, limits |
| `REPORT.md` | decisions, exact measurements, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/motion_pack_validate.js` | our own validator over existing readers |
| `tests/motion_pack_validate.test.js` | pure helpers + env-gated real pack |

## 3. Cleanroom confirmation

* **No motion content copied.** No `.adefs`, `.clips`, `.jsfb`, `.xcdef` or
  particle file from the pack or the reference tree exists in this item.
* **No code copied.** The validator imports existing Aurora modules and adds only
  orchestration/checks.
* **No strings or assets redistributed.** Clip/state names appear only as
  evidence in reports (five missing references, shared ids).
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or the
  game extract was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Third-party motion content; we validate a user's own pack and
  do not ingest or rehost theirs.
* **3-Series only.** Any integration note targets the 3-Series app; 2-Series is
  bug-fix-only.
