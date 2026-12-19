# PROVENANCE — `remastered-hotfixes`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\Remastered Hotfixes\Remastered Hotfixes\BakeMe\`
**Output:** `C:\nt100-codebasemain\addons\remastered-hotfixes\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| `AnimSystem\wwe\wwe.adefs` | 15 105 031 | `adefs_variant_report` (imported from the Unique Anim Manager item), Oodle decode via Aurora helper | Project variant (`epyt` v0/`jorp`); +13 492 679 payload bytes; 54 new AEW/DEADEYE pin names; 0 removed. |
| `Gameplay\GameplayGroup.jsfb` | 287 456 | `diff-jsfb-tables` + root-reference band probe | +8 B vs stock; one extra vector slot `0x5F6`, count/size +4; 0 record changes; differs from the match-editor fix (−56 B). |
| Five stock JSFBs | 43 192–73 440 | hash and diff | Byte-identical to stock and to the match-editor fix pack. |
| Stock reference tree | — | read-only hashes | Baseline for all seven files. |
| Prior items | — | read-only import | `tribute-new-match-types-mod`/`match-editor-error-fix-files` classification and `unique-anim-manager` ADefs report. |

Evidence under `.local/addons-analysis/remastered-hotfixes/` (reports, diffs,
test log). Nothing outside it is committed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | seven-file classification, adefs/GameplayGroup measurements |
| `SPEC.md` | delta rules, report contract, limits |
| `REPORT.md` | decisions, exact numbers, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/hotfix_report.js` | our own classification/additivity gate over existing modules |
| `tests/hotfix_report.test.js` | synthetic + env-gated real pack |

## 3. Cleanroom confirmation

* **No `.adefs` or `.jsfb` copied into the repository.** Inputs are read-only;
  decoded ADefs scratch lives under `.local/`.
* **No code copied.** The new module imports existing Aurora modules
  (`adefs_variant_report`, `diff-jsfb-tables`, `jsfb-append-lib`) and adds only
  classification/gating logic.
* **No strings/assets redistributed.** The 54 new names are reported only as
  evidence of the delta.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or the
  game extract was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community hotfix data; we classify and validate, we do not
  rehost the files.
* **3-Series only.** Any integration note targets the 3-Series app.
