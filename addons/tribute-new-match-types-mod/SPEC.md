# SPEC — TRIBUTE New Match Types pack: content, delta and Aurora operation

**Item:** `tribute-new-match-types-mod`
**Spec author:** W1, 2026-11-09
**Evidence:** measurements in `REPORT.md` and
`.local/addons-analysis/tribute-new-match-types-mod/evidence.json`; hashes in
`RECON.md`. Describes the data patch, not the authors' files.

---

## 1. What the mod adds

Two named exhibition modes are exposed by **rewriting existing match-type rows**;
no row is added and no SDB string is added.

| Mode | Row rewritten | Stock names (SDB ids) | Mod names |
|---|---:|---|---|
| I Quit Hell in a Cell | 18 | `ONE ON ONE` + `FIRST BLOOD` (rules `FIRST BLOOD MATCH`) | `ONE ON ONE` + `HELL IN A CELL` |
| I Quit Underground (variant B only) | 106 | `HANDICAP` + `UNDERGROUND` | `ONE ON ONE` + `UNDERGROUND` |

Name ids were resolved read-only from the project's `ENG.sdb`
(`animation/tools/sdb-2k26.js`, 113 838 records in the reference copy):
`0x5F6164C0` = `ONE ON ONE`, `0xE380861F` = `FIRST BLOOD`, `0xACEFD412` =
`FIRST BLOOD MATCH`, `0xE98601CA` = `HANDICAP`, `0x2308727F` = `UNDERGROUND`,
`0x7D7F7B9D` = `" "`, `0xDD97ADD3` = `HELL IN A CELL`.

The README additionally mentions previously hidden **Underground Triple Threat**,
**Underground Fatal Four-Way** and **Underground Handicap**. Rows 18 and 106 are
the only mode rows the pack changes; the other hidden modes are already present in
stock tables and are exposed by other means (not part of this pack's diff).

### Which file carries the enabling change

| File (all 156 rows) | Role |
|---|---|
| `Rules/GameTypeData.jsfb` | **enabling change.** Row 18 (and 106 for variant B) carries the 1-byte id and the composition/rule name ids. Row 18's stock id byte is `0x12`; the composition/rule words are rewritten. |
| `MatchCreator/MatchCreatorTables.jsfb` | supporting. Row 18's nested vector changes shape so the match creator offers the mode; no id field. |
| `Rules/TagRuleData.jsfb` | supporting. Row 18 plus 16 rule-sharing neighbours carry rule flags; the pack flips them so the new ruleset is legal. |
| `SharedGameplay/MatchTypeData.jsfb` | supporting. Nested rule-reference vectors for records 5, 10, 11, 13 are added/removed; no new record. |

Measured change sets (variant A, stock → mod):

| File | Records changed | Same-width field writes | Structural changes |
|---|---:|---:|---:|
| `GameTypeData` | 18 | 6 | 5 (fields present/absent — vtable) |
| `TagRuleData` | 3,8,9,18,40,65,78,86,96,142,144,145,146,148,152,153,154 | 1 | 54 (field presence / count) |
| `MatchCreatorTables` | 18 | 0 | 6 (nested vector shape) |
| `MatchTypeData` | 5,10,11,13 | 0 | 10 (vector add/remove/count) |

Variant B also changes `GameTypeData` and `TagRuleData` record 106; its
`GameTypeData` diff is 11 same-width + 14 structural.

## 2. Delta or replacement?

**Replacement tables whose content delta is small.**

* Each shipped file is a complete table (156/156/156/36 rows), not a diff, and is
  not byte-identical to stock: layout and padding differ
  (`GameTypeData` 27 856 vs 27 928 B; `MatchCreatorTables` 73 312 vs 73 440 B;
  `MatchTypeData` 3 536 vs 3 456 B), and table counts differ where the nested
  vectors changed (`MatchCreator` 6 418 → 6 410 tables).
* The *content* change is small and local (1–17 rows per file).
* Therefore we must **not** redistribute these files. The portable equivalent is
  "apply this row change to the user's own stock tables", not "copy this file".

## 3. Variant difference

Variant A (`I QUIT HIAC ONLY — KEEP UNDERGROUND HANDICAP`) touches row 18 only.
Variant B (`IQUIT HIAC AND I QUIT UNDERGROUND — REPLACES I QUIT HANDICAP`) does
the same plus row 106, turning Underground Handicap into a one-on-one Underground
mode.

A vs B, measured with the same diff tool:

| File | Changed records | Notes |
|---|---|---|
| `GameTypeData` | 106 | composition `HANDICAP` → `ONE ON ONE` |
| `TagRuleData` | 18, 96, 106 | rule flags follow the two rows |
| `MatchCreatorTables` | none | 40-byte layout difference only; content identical |
| `MatchTypeData` | 5, 11 | nested rule vectors differ |

**The difference is data-only**: same row model, no code and no schema change.
Variant B is a strict superset of A's edits plus the row-106 edit.

## 4. Aurora capability — measured

Using the existing tools (no new parser):

| File | Bytes | Rows | Tables | Reachable fields |
|---|---:|---:|---:|---:|
| stock GameTypeData | 27 928 | 156 | 1 405 | 5 580 |
| stock TagRuleData | 56 028 | 156 | 157 | 10 272 |
| stock MatchCreatorTables | 73 440 | 156 | 6 418 | 7 880 |
| stock MatchTypeData | 3 456 | 36 | 166 | 438 |
| mod A GameTypeData | 27 856 | 156 | 1 405 | 5 581 |
| mod A TagRuleData | 56 060 | 156 | 157 | 10 284 |
| mod A MatchCreatorTables | 73 312 | 156 | 6 410 | 7 884 |
| mod A MatchTypeData | 3 536 | 36 | 171 | 448 |
| mod B GameTypeData | 27 784 | 156 | 1 405 | 5 581 |
| mod B TagRuleData | 56 016 | 156 | 157 | 10 241 |
| mod B MatchCreatorTables | 73 352 | 156 | 6 410 | 7 905 |
| mod B MatchTypeData | 3 520 | 36 | 170 | 446 |

**Zero-change write identity:** all twelve files were parsed and written back
through `jsfb-field-editor.applyPatches(..., [])`; the SHA-256 was unchanged in
every case. The writer never rewrites unchanged bytes, by design.

**Important limit (the finding):** Aurora has **no decode→encode JSFB writer**.
The only write operation is same-width in-place field patching; every structural
change in this pack (field presence/vtable edits, nested-vector resizing,
record-count/layout changes) is outside that operation. Therefore we cannot
reproduce these files from stock losslessly, and this item does **not** ship an
approximation.

The existing additive operation (`append-2k26-matchtype-entry.js`) is the
sanctioned Aurora equivalent for "new match type": it appends a cloned row to
`GameTypeData`, `TagRuleData` and `MatchCreatorTables`, preserving every existing
row, and writes the new name to the shared `ENG.sdb`. That is a different
feature from this pack's in-place repurposing, and it is already proven in this
repository (156 → 157 rows, existing rows identical).

## 5. The planner (this item)

`src/matchtype_plan.js` wraps the existing diff and field editor:

* `plan <stock.jsfb> <mod.jsfb>` returns
  `aurora-forge/matchtype-row-patch/v1` with, per changed record:
  * `writes`: same-width value changes (record index, table offset on the stock
    side, field id, byte offset, width, before/after);
  * `structural`: every change that cannot be expressed as a same-width write
    (field presence, field count, vectors, records added/removed, widths other
    than 1/2/4).
* `applicable` is true only when **all** changes are same-width writes.
* `apply <stock> --plan plan.json --out out.jsfb` re-checks the stock SHA-256,
  refuses any structural plan, applies the writes through the existing field
  editor, and relies on its byte-identity guard (no byte outside the requested
  fields may change).
* `inspect <file>` reports the counts in §4 via the existing reader.

Measured outcome for the real pack: **`applicable` is false for all eight mod
files** (see REPORT). The planner's job is therefore to prove and communicate
the boundary, and to be usable for genuinely value-only edits.

## 6. What a user does instead

1. **Add a new match type** (Aurora-owned, additive):
   `node animation/tools/append-2k26-matchtype-entry.js --workdir <bake tree> --outdir <out> --template <n> --id <new> --composition "<name>" --rule "<name>" --sdb <ENG.sdb>`
   → three merged tables (existing rows byte-identical) + one appended SDB name.
2. **Change a scalar field** (e.g. tune one rule value): `jsfb-field-editor.js
   patch` with table offset + field id from `inspect`; same-width only.
3. **Reproduce this pack's repurposing** is **not** supported; the honest route is
   to append a new row rather than overwrite an existing mode, which also follows
   the project rule "add, never replace".

## 7. Failure / refusal model

| Case | Behaviour |
|---|---|
| structural change in the diff | `applicable:false`; `apply` refuses |
| stock file hash differs from plan | `apply` refuses (`hash mismatch`) |
| plan schema mismatch | `apply` refuses |
| write targets an unmapped table/field | existing field editor throws; no output written |
| byte outside requested fields would change | field editor throws; no output written |
| record count differs (added/removed rows) | classified structural; refused |
| 8-byte field value | classified structural (the diff carries only the low 32 bits) |
