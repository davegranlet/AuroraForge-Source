# PROVENANCE — `update-folder-oct-28-2026`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\UPDATE FOLDER OCT 28 2026\UPDATE FOLDER\`
**Output:** `C:\nt100-codebasemain\addons\update-folder-oct-28-2026\`

## 1. What was read

| Source | How | What was learned |
|---|---|---|
| 48 pack files (47 JSFB + 1 SDB) | SHA-256, then existing tools | 30 stock, 18 changed, 0 new |
| Stock reference tree (`…\aurora-full-extract-v116-20260903-221507\Root`) | hashes, byte/band comparison | Baseline classification and deltas |
| `addons/remastered-hotfixes/src/hotfix_report.js` | imported read-only | `jsfbDelta` byte/root-band reporting |
| `animation/tools/diff-jsfb-tables.js` | imported read-only | record diffs for ≤120 KB files |
| `animation/tools/sdb-2k26.js` | imported read-only | SDB index validation and id/text access |

Evidence under `.local/addons-analysis/update-folder-oct-28-2026/`:
`hash-classify.json`, `manifest.json`, `manifest.log`, `node-test.txt`,
`node-test-noenv.txt`.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | our classification counts and changed-file table |
| `SPEC.md` | our delta rules, schema, CLI, limits |
| `REPORT.md` | our decisions, measurements, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/update_manifest.js` | our own classifier/manifest composition over existing modules |
| `tests/update_manifest.test.js` | synthetic + env-gated real pack |

## 3. Cleanroom confirmation

* **No `.jsfb` or `.sdb` copied into the repository.** Inputs are read-only; the
  addon folder contains only Markdown, JS and tests.
* **No code copied.** The new module composes existing Aurora modules and adds
  only classification/patchability logic.
* **No strings/assets redistributed.** SDB sample strings stay in local
  evidence and are summarised as counts in repo docs; no pack text is quoted.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or
  the game extract was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community update pack; we classify and validate, we do not
  rehost the files.
* **3-Series only.** All integration notes target the 3-Series app.
