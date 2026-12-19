# REPORT — `match-editor-error-fix-files`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — read-only report and structural validator; defect class **not
provable**, so no semantic validator or patch was invented.

---

## 1. The actual finding

Five of the six files are **byte-identical to v116 stock**. Only
`Gameplay/GameplayGroup.jsfb` differs: stock 287 448 B → fix 287 512 B (**+64 B**).
There is no defect visible in the other five files — they are stock copies.

Inside `GameplayGroup`:

* root table: 74 reference fields, root at `0xA4`;
* record vector: 1 315 entries in both files, **0 changed records**;
* byte growth is three insertions before referenced objects (root-reference shift
  bands **0 / +4 / +32 / +56**, plus trailing bytes → +64 total);
* root field 0 points at a 28-byte record whose words change from
  `[1123024896, 17, 544, 520, 48, 4]` to `[1123024896, 17, 552, 528, 56, 4]`
  (three size/offset words each +8);
* a 12-byte record changes from `{152, 4}` to `{0}`;
* a **new 28-byte table** appears at `0x18B8` (`f0=105`, `f1=105050`,
  `f2={0x5FBA7D84, 0xA6568438, 0}`, `f3=0x7039260D`), referenced from a vector
  slot at `0x15C0`.

**Can we name the defect? No.** The change is additive and consistent with a
missing rule/entry plus two container sizes growing, but without field names, an
SDB id, or an author readme we cannot say “stock row X is invalid because Y”.
That is recorded as the honest boundary, not papered over.

## 2. Delta vs replacement

* **Not a replacement pack in the usual sense:** five files are stock, one is a
  modified stock table.
* The modified file is a **full table with a small additive delta** (+64 B,
  0 record changes), not a diff file.
* We must not redistribute it; the report describes the delta and stops.

## 3. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| Parse/validate JSFB structure | **integrate-existing** | `aurora-formats/jsfb.js`, `jsfb-append-lib.js`, `diff-jsfb-tables.js` |
| Compare stock vs fix, report delta | **implement** (small, read-only) | `src/gameplay_fix_report.js` |
| Same-width patch replay | **not applicable** — change is structural | — |
| Structural writer | **decline** (no lossy writer) | — |
| Semantic defect validator | **decline** — defect class unproven | recorded as gap |

## 4. Round-trip and parse results (exact)

All six files parse with the existing reader. Zero-change write through the
existing field editor is byte-identical for all six:

| File | Bytes | Identifier | Tables | Records | Truncated | Zero-change identical |
|---|---:|---|---:|---:|---|---|
| `Gameplay/GameplayGroup.jsfb` | 287 512 | `GpGr` | 10 000 (cap) | 1 315 | yes (cap) | yes |
| `Gameplay/MatchTypes/MatchTypeGroup.jsfb` | 43 192 | `GAME` | 2 251 | 156 | no | yes |
| `MatchCreator/MatchCreatorTables.jsfb` | 73 440 | `Matc` | 6 418 | 156 | no | yes |
| `Rules/GameTypeData.jsfb` | 27 928 | `Game` | 1 405 | 156 | no | yes |
| `Rules/TagRuleData.jsfb` | 56 028 | `TagR` | 157 | 156 | no | yes |
| `SharedGameplay/MatchTypeData.jsfb` | 3 456 | `Matc` | 166 | 36 | no | yes |

(The 10 000-table walk is a report cap, not a file limit; record counts are
complete. Evidence: `parse-report.json`.)

Stock vs fix `GameplayGroup` diff: tables 10 000→10 000 at cap, records
1 315→1 315, **changed 0, added 0, removed 0**, bytes +64. Root-reference bands
and the changed objects are in `SPEC.md` §2 and `diff-gameplaygroup.json`.

## 5. Tests — exact command and result

```
node --test addons/match-editor-error-fix-files/tests/gameplay_fix_report.test.js
```

```
tests 4
pass 4
fail 0
cancelled 0
skipped 0
```

Exit code 0 (`…/.local/addons-analysis/match-editor-error-fix-files/node-test.txt`).
Coverage: `validate` on a repository fixture; `describe` identity on identical
copies; `describe` on a synthetic same-size value edit (delta 0, bands all 0,
record counts equal); and the real pack — five files byte-identical to stock, the
sixth +64 B with bands `[0,4,32,56]` and equal record counts. The pack test skips
cleanly when the input or extract is absent. (That test takes ~4.6 min because
the 287 KB table walk is capped at 10 000 tables; the other tests are < 100 ms.)

CLI evidence:

```
node src/gameplay_fix_report.js describe <stock GameplayGroup> <pack GameplayGroup>
→ bytesDelta 64, insertionBands [0,4,32,56], records 1315/1315
node src/gameplay_fix_report.js validate <pack GameplayGroup>
→ ok true, identifier GpGr, rootFields 74
```

## 6. Validator scope (what we actually deliver)

`src/gameplay_fix_report.js`:

* `validate <file>` — structural: header/root parse, root-field resolution,
  root/table/record counts, truncation. Fails closed on parse errors and
  unresolved root targets.
* `describe <stock> <other>` — identity, byte delta, prefix/suffix, root-reference
  delta bands, record counts. This makes the pack auditable without copying data.

It does **not** claim to validate rule semantics, references between tables, or
the match-editor behaviour. That would require field names or a labelled corpus.

## 7. Gaps

1. **Defect class unknown.** No readme, no field names, no SDB id in the diff.
   We cannot build a semantic validator (out-of-range id, dangling reference,
   duplicate key) from one sample.
2. **`GameplayGroup` graph exceeds our report cap.** The file has >10 000
   reachable tables; a full walk needs a faster/iterative walker before a writer
   could be considered. This is now a concrete follow-up task.
3. **No structural writer.** Even with the defect known, replaying this fix
   needs a FlatBuffer rebuild (insert table + grow container + rebase), which the
   repository forbids doing lossily.
4. **No field-name/authoritative schema** for `GameplayGroup`; recorded as a
   research item rather than invented.

## 8. Lead hand-off

* No shared files touched. Suggested queue note: *“one-file GameplayGroup fix
  over stock; five other tables are stock copies; defect class unproven; report
  + structural validator only.”*
* Do not expose a “fix match editor” button that copies their file. If the
  feature is wanted, the prerequisite is a `GameplayGroup` schema or a labelled
  good/bad corpus; without it, only the report is honest.
* The new >10 000-table walk limit is a reusable finding for the JSFB writer work
  already on the ledger.

## 9. Rules compliance

* Input read-only and hashed before use.
* No `.jsfb`/`.sdb` copied into the repository; tests use repository fixtures,
  synthetic copies in a temp folder, or skip cleanly.
* No game launch, game/mods/sound/CAK writes, or git operations.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. If the match-editor fix is to become an
Aurora feature, commission the `GameplayGroup` schema/labelled-corpus task first;
without it, replaying the pack remains the author's file, not ours.
