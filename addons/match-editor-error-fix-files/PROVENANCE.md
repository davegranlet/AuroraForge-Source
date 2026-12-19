# PROVENANCE — `match-editor-error-fix-files`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\Match Editor Error Fix Files\BakeMe\`
**Output:** `C:\nt100-codebasemain\addons\match-editor-error-fix-files\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| `Gameplay\GameplayGroup.jsfb` | 287 512 | parsed with existing JSFB tools; diffed against v116 stock; root references and object records decoded | It is stock +64 bytes; the added/changed objects are three insertions and one new 28-byte entry; no record-vector changes. |
| `Gameplay\MatchTypes\MatchTypeGroup.jsfb` | 43 192 | parse + hash | Byte-identical to stock. |
| `MatchCreator\MatchCreatorTables.jsfb` | 73 440 | parse + hash | Byte-identical to stock. |
| `Rules\GameTypeData.jsfb` | 27 928 | parse + hash | Byte-identical to stock. |
| `Rules\TagRuleData.jsfb` | 56 028 | parse + hash | Byte-identical to stock. |
| `SharedGameplay\MatchTypeData.jsfb` | 3 456 | parse + hash | Byte-identical to stock. |
| Stock v116 extract (same six paths) | 287 448 + … | read-only parse/hash | Baseline; `GameplayGroup` stock hash `47512D84…` |
| Repository fixtures `animation/tools/fixtures/matchtype/**` | — | parsed | Test fixture for the validator; our own repo data. |

No executable, plugin, archive or SDB was needed; no code was decompiled.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, stock comparison, measured facts |
| `SPEC.md` | the delta, limits, validator scope, refusal to guess the defect |
| `REPORT.md` | decisions, exact numbers, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/gameplay_fix_report.js` | our own read-only `describe`/`validate` built on the existing reader and diff |
| `tests/gameplay_fix_report.test.js` | our own tests; repository fixture + synthetic copies + skip guards |

## 3. Cleanroom confirmation

* **No `.jsfb` copied into the repository.** The pack and extract are read only;
  tests use a repository fixture and synthetic temp copies.
* **No source, strings or assets copied.** The report quotes only numeric offsets
  and words needed to describe the delta; no pack data is embedded.
* **No binary redistribution.** Only `.md` and `.js` files exist in the item.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community data fix; no DRM/anti-cheat/payment bypass. We do not
  ship or reconstruct their table; the report is our own description.
* **No fabricated cause.** The defect class is explicitly marked unproven in
  `SPEC.md` and `REPORT.md`.
