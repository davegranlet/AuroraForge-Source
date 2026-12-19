# REPORT — `tribute-new-match-types-mod`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — `integrate-existing` for the format operations, plus our own
planner/classifier. **Key finding:** the pack's changes are structural; Aurora's
lossless JSFB write path cannot re-emit them, so we refuse rather than approximate.

---

## 1. What the mod changes (table + rows)

Two variants, both rewriting **existing** match-type rows (no rows added, no SDB
payload shipped):

| Variant | Row | Stock | After |
|---|---:|---|---|
| A and B | `Rules/GameTypeData` 18 | `ONE ON ONE` + `FIRST BLOOD` (`FIRST BLOOD MATCH`) | `ONE ON ONE` + `HELL IN A CELL` |
| B only | `Rules/GameTypeData` 106 | `HANDICAP` + `UNDERGROUND` | `ONE ON ONE` + `UNDERGROUND` |

`GameTypeData` carries the enabling name/composition change. Supporting edits:

* `MatchCreator/MatchCreatorTables` row 18 (nested vector shape → creator entry);
* `Rules/TagRuleData` row 18 plus rule-sharing neighbours (A: 17 rows; B: 17
  including 106) — rule flags;
* `SharedGameplay/MatchTypeData` records 5, 10, 11, 13 — nested rule-reference
  vectors (A: 3 vectors changed, 1 removed; B: 3 changed, 1 removed).

Names resolved from `ENG.sdb` with `sdb-2k26.js`: `0x5F6164C0`=ONE ON ONE,
`0xE380861F`=FIRST BLOOD, `0xACEFD412`=FIRST BLOOD MATCH, `0xE98601CA`=HANDICAP,
`0x2308727F`=UNDERGROUND, `0xDD97ADD3`=HELL IN A CELL.

Variant B is A plus the row-106 rewrite. A-vs-B diff: `GameTypeData` 106 only;
`TagRuleData` 18/96/106; `MatchTypeData` 5/11; `MatchCreatorTables` content
identical (40-byte layout difference only). **The difference is data-only.**

## 2. Delta or replacement?

**Replacement files with a small content delta.** Every shipped file is a complete
156/156/156/36-row table, with a layout different from stock and from the other
variant (sizes and table counts differ). We do not redistribute them. The
portable description is the row patch in §1, and the supported Aurora operation
is the existing **append** (new row) rather than overwriting a stock mode.

## 3. Decision per slice

| Slice | Decision | Module |
|---|---|---|
| Read/validate JSFB tables, vectors, fields | **integrate-existing** | `animation/tools/aurora-formats/jsfb.js`, `jsfb-append-lib.js`, `diff-jsfb-tables.js` |
| Same-width scalar edit with byte guard | **integrate-existing** | `animation/tools/jsfb-field-editor.js` |
| Additive new match type (3 tables + SDB) | **integrate-existing** (already proven) | `animation/tools/append-2k26-matchtype-entry.js` |
| Classify a mod-vs-stock diff into a safe patch plan | **implement** (small) | `src/matchtype_plan.js` |
| Structural JSFB writer (vtable/vector resize) | **decline** | would be a new lossy writer; repo forbids |
| Ship/copy the pack's tables | **decline** | not our data; redistribution |

## 4. Round-trip and parse results (exact)

All twelve files (4 stock + 8 modded) parse with the existing reader. A
zero-change write through the existing field editor is **byte-identical** for
every file:

| File | Bytes | Rows | Tables | Fields | Zero-change write identical |
|---|---:|---:|---:|---:|---|
| stock GameTypeData | 27 928 | 156 | 1 405 | 5 580 | yes |
| stock TagRuleData | 56 028 | 156 | 157 | 10 272 | yes |
| stock MatchCreatorTables | 73 440 | 156 | 6 418 | 7 880 | yes |
| stock MatchTypeData | 3 456 | 36 | 166 | 438 | yes |
| A GameTypeData | 27 856 | 156 | 1 405 | 5 581 | yes |
| A TagRuleData | 56 060 | 156 | 157 | 10 284 | yes |
| A MatchCreatorTables | 73 312 | 156 | 6 410 | 7 884 | yes |
| A MatchTypeData | 3 536 | 36 | 171 | 448 | yes |
| B GameTypeData | 27 784 | 156 | 1 405 | 5 581 | yes |
| B TagRuleData | 56 016 | 156 | 157 | 10 241 | yes |
| B MatchCreatorTables | 73 352 | 156 | 6 410 | 7 905 | yes |
| B MatchTypeData | 3 520 | 36 | 170 | 446 | yes |

**This is not a decode→encode round-trip.** Aurora has no JSFB serializer; the
only writer is same-width patching, and the identity above proves it touches no
unchanged byte. That distinction is the item's central finding.

Diff classification (stock → mod), by our planner:

| Variant A | Changed records | Same-width writes | Structural changes |
|---|---|---:|---:|
| GameTypeData | 18 | 6 | 5 |
| TagRuleData | 17 rows | 1 | 54 |
| MatchCreatorTables | 18 | 0 | 6 |
| MatchTypeData | 5,10,11,13 | 0 | 10 |

| Variant B | Changed records | Same-width writes | Structural changes |
|---|---|---:|---:|
| GameTypeData | 18,106 | 11 | 14 |
| TagRuleData | 17 rows incl. 106 | 2 | 105 |
| MatchCreatorTables | 18 | 0 | 6 |
| MatchTypeData | 5,10,11,13 | 0 | 9 |

`applicable` is **false for all eight** mod files: each contains at least one
field-presence, nested-vector or record-count change that a same-width writer
cannot express. No lossy writer was added.

## 5. Tests — exact command and result

Command (repository root):

```
node --test addons/tribute-new-match-types-mod/tests/matchtype_plan.test.js
```

Result (log `.local/addons-analysis/tribute-new-match-types-mod/node-test.txt`):

```
tests 8
pass 8
fail 0
cancelled 0
skipped 0
```

Exit code 0. Tests use repository fixtures; the three tests that need the
supplied pack (and the stock `MatchTypeData` from the game extract) skip cleanly
when those paths are absent. Covered:

* inspect counts on a stock fixture;
* zero-patch byte identity;
* synthetic value-only change → plan → apply, with a byte-level assertion that
  only the patched field's bytes differ and the new value is in place;
* refusal of a structural plan;
* refusal when the stock hash changed;
* the real pack: GameTypeData / TagRuleData / MatchCreator / MatchTypeData all
  classified non-applicable with the expected changed records.

## 6. CLI evidence

```
node addons/tribute-new-match-types-mod/src/matchtype_plan.js plan \
  <stock>\Rules\GameTypeData.jsfb \
  <pack>\I QUIT HIAC ONLY...\BakeMe\Rules\GameTypeData.jsfb \
  --out plan-A-gametype.json
```

Exit code `3` (documented: 0 = applicable patch, 3 = structural/refused).
`plan-A-gametype.json` reports `applicable:false`, 6 same-width writes for fields
5,7,10,12,13,14 and 5 field-presence changes for record 18.

## 7. Gaps / what remains impossible

1. **No structural JSFB writer.** Adding/removing vtable fields or resizing
   nested vectors would need a FlatBuffer rebuild. Not implemented; this pack
   cannot be replayed losslessly on stock tables.
2. **Flag semantics remain unproven.** `GameTypeData`/`TagRuleData` packed flag
   fields (`0x0101...`) change, but what each byte means is not established. A
   patch planner cannot author them safely; only clone-and-append can.
3. **Engine enumeration** (row count vs id field) is still unverified; the
   existing additive tool covers the "append" hypothesis and needs a runtime test
   before it can be called complete.
4. **`MatchTypeData` semantics** (kind+id rule references) are only structurally
   known; we do not synthesise entries.

## 8. Lead hand-off

* No shared files touched. Suggested queue note: *"JSFB data pack; replaces two
  stock match rows. Use append-only matchtype op; do not replay structural edits."*
* If the app exposes match types, wire the existing
  `append-2k26-matchtype-entry.js` path; expose `matchtype_plan.js plan` only as a
  read-only "what does this pack change" inspector.
* Do not promise this pack's exact behaviour as an Aurora feature: overwriting a
  stock mode is against the add-never-replace rule, and the structural write path
  does not exist.

## 9. Rules compliance

* Input read-only and hashed before use; no files written under the input root.
* No `.jsfb`, `.sdb` or other pack asset copied into the repository; tests use
  repository fixtures or synthetic copies in a temp folder.
* No game launch, no writes to game/mods/sound/CAK, no git operations.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. If an additive match-type release is
wanted, the existing append tool already produces it; the only open question is a
runtime check that an appended row appears in the match-type list.
