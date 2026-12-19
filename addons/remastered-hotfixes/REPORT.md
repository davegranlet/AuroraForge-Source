# REPORT — `remastered-hotfixes`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — `integrate-existing` + small classification/delta report; no new parser or writer.

---

## 1. Seven-file classification

| File | Bytes | Class |
|---|---:|---|
| `AnimSystem\wwe\wwe.adefs` | 15 105 031 | **changed** (stock 14 309 652) |
| `Gameplay\GameplayGroup.jsfb` | 287 456 | **changed** (stock 287 448; fix pack 287 512) |
| `Gameplay\MatchTypes\MatchTypeGroup.jsfb` | 43 192 | stock (also identical to fix pack) |
| `MatchCreator\MatchCreatorTables.jsfb` | 73 440 | stock (also identical to fix pack) |
| `Rules\GameTypeData.jsfb` | 27 928 | stock (also identical to fix pack) |
| `Rules\TagRuleData.jsfb` | 56 028 | stock (also identical to fix pack) |
| `SharedGameplay\MatchTypeData.jsfb` | 3 456 | stock (also identical to fix pack) |

**Five of seven are stock copies; only two files change.** None of the seven is
unique to this pack relative to the match-editor item.

## 2. `.adefs` variant and delta

* Wrapper `_rev` v6, **Oodle**; payload is the **project variant**
  (`epyt` v0 + `jorp`), same family as the Unique Anim Manager `wwe.adefs`.
* Expanded payload **131 497 953 → 144 990 632 B (+13 492 679)**.
* First difference at payload 618 952; **54 new names, 0 removed**:
  `AEW_65212_Pin_Cancel/Elimination/Kickout/Loop/Victory`,
  `AEW_65224_…`, `AEW_65230_…`, `DEADEYE_65232_Pin_…`.
* Conclusion: a large additive catalog extension (AEW/DEADEYE pin sequences),
  not a small scalar hotfix. Reused `adefs_variant_report` from
  `addons/unique-anim-manager-required-file` read-only; no new ADefs reader.

## 3. `GameplayGroup.jsfb` delta

* vs stock: **+8 B**, root-reference band `+4` from target 286 836; full diff
  **0 changed / 0 added / 0 removed**. Byte detail: one extra vector slot
  `0x000005F6`, count `0x12`→`0x13`, size words +4.
* vs match-editor fix pack: **−56 B**, no changed records — a different fix, not
  a superset. The earlier fix added three objects (+4/+32/+56).

## 4. JSFB duplication

The five stock JSFBs are byte-identical to `match-editor-error-fix-files`
(hashes in `RECON.md`). That part is `integrate-existing`; this item does not
re-derive the earlier diff.

## 5. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| ADefs delta/variant | integrate-existing | `addons/unique-anim-manager-required-file/src/adefs_variant_report.js` (imported read-only) |
| JSFB diff/bands | integrate-existing | `animation/tools/diff-jsfb-tables`, `jsfb-append-lib` |
| Seven-file classification + additivity gate | **implement** | `src/hotfix_report.js` |
| Repackaging / replacement | **decline** | hotfix is a delta, not a file set to rehost |
| ADefs project writer | **not attempted** | grammar unmapped |

## 6. Validator/report scope

`hotfix_report.js` classifies each file (stock / same-as-peer / changed / new),
computes ADefs payload delta + name diff, JSFB byte delta + root bands + record
diffs (files ≤120 KB), and fails closed on removed records/names or shrinking
files. Never writes.

Measured attributes: `ok:true`; 0 errors; 1 warning `W105` (GameplayGroup above
the record-diff cutoff, reported by bands only).

## 7. Tests — exact command and result

```
node --test addons/remastered-hotfixes/tests/hotfix_report.test.js
```

With `AURORA_ADDONS_INPUT`, `AURORA_2K26_EXTRACT` (`\Root`), `AURORA_OODLE_DLL`:

```
tests 5
pass 5
fail 0
cancelled 0
skipped 0
```

Exit 0 (`…/.local/addons-analysis/remastered-hotfixes/node-test.txt`), real-pack
test ≈ 26 s. Without env vars the real test skips (`pass 4, skipped 1`, exit 0,
verified). Synthetic tests cover classification precedence, stock/changed
reporting, the shrink gate, and a JSFB band/record-change report built from the
repository fixture.

## 8. Gaps

1. `jorp` project grammar below the top level stays unmapped; the ADefs delta is
   measured at payload/name level only, with no per-entry index or writer.
2. `0x5F6` / vector-slot semantics in `GameplayGroup` are unknown.
3. GameplayGroup record diff is cited from an earlier full run, not recomputed
   here (existing walker is quadratic above 120 KB).
4. No engine-acceptance claim.

## 9. Lead hand-off (3-Series only)

* No shared edits; modules from the Unique Anim Manager and match-editor items
  were imported read-only.
* Queue note: *“hotfix pack: five stock copies; ADefs project catalog +13.5 MB
  (54 AEW/DEADEYE pin names), GameplayGroup +8 B; report tool added.”*
* Useful follow-up only if wanted: a `jorp` grammar mapping to turn the ADefs
  delta into per-entry operations; until then, treat the file as the author’s
  replacement, not an Aurora-authored patch.
* 2-Series is bug-fix-only; integration is 3-Series.

## 10. Rules compliance

* Input read-only and hashed before use; no `.adefs`/`.jsfb` copied into the repo.
* No game launch, game/mods/sound/CAK writes, or git operations.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. Use the report command in §7 against any
hotfix pack to see which files are stock and whether the change is additive.
