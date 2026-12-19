# SPEC — hotfix delta classification and validation

**Item:** `remastered-hotfixes`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `report.json`, round-trip results in `REPORT.md`.

---

## 1. What a hotfix pack is (here)

Seven files under `BakeMe\`; five are stock copies, two carry the change:

| File | Change |
|---|---|
| `AnimSystem\wwe\wwe.adefs` | project-variant ADefs, +13 492 679 payload bytes, +54 names (AEW/DEADEYE pin sequences), 0 removed |
| `Gameplay\GameplayGroup.jsfb` | +8 bytes: one extra 4-byte vector slot (`0x5F6`) plus count/size +4; 0 record changes |

The five stock JSFBs duplicate the earlier match-editor fix pack exactly.

## 2. Delta rules (durable capability)

For every file in a pack, classify against a reference tree:

1. hash equal to reference → **stock**;
2. else hash equal to a named peer pack → **same-as:<peer>`;
3. else **changed** (or **new** when absent from the reference).

For changed files, the report must state whether the change is **additive**:

* `.jsfb`: no removed records; changed records are reported but not treated as
  additive; root-reference bands must be ≥ 0 (an insertion, not a rewrite).
  Files above 120 000 B are reported by byte/root bands only (the record walk is
  quadratic in the existing reader and would stall); their earlier full diff, if
  already recorded, is cited instead.
* `.adefs`: decoded with the existing Oodle helper; the project/sequential
  variant is identified; payload delta, new/removed names and first difference
  are reported. Removed names fail closed.
* other files: a negative byte delta fails closed.

The output is a JSON report; the tool never writes a pack file.

## 3. Report contract

```
node addons/remastered-hotfixes/src/hotfix_report.js <BakeMe folder> \
  --reference <extract Root> [--peer label=<BakeMe folder> ...] \
  [--oodle <oo2core dll>] [--work <dir>]
```

Output (`aurora-forge/hotfix-report/v1`):

* `files[]`: rel path, bytes, sha256, stock bytes/sha, `classification`,
  optional `delta` (adefs summary or jsfb bytes/bands/record counts);
* `adefs`: codec, expanded sizes, payload delta, variant, new/removed name
  counts and a 12-name sample;
* `ok`, `errors[]` (`E101` negative JSFB band, `E102` removed records,
  `E103` removed ADefs names, `E104` ADefs analysis failure, `E105` file shrank),
  `warnings[]` (`W100` no reference, `W101` record-count change, `W102` changed
  records, `W103` diff failure, `W104` no-reference hint, `W105` large-file
  record diff skipped).

## 4. Measured result on this pack

* `ok:true`; five `stock`, two `changed`; one `W105` (GameplayGroup > 120 KB).
* `.adefs`: project variant, Oodle, 131 497 953 → 144 990 632, +54 names, 0
  removed, sample `AEW_65212_Pin_*`, `DEADEYE_65232_Pin_*`.
* `GameplayGroup`: +8 B, bands `[0, +4]` from target 286 836; earlier full diff
  (recorded in `diff-gameplay-stock.json`) reports 0 changed/added/removed.
* Peer comparison: `GameplayGroup` is **not** the match-editor fix (−56 B, no
  changed records); the five stock JSFBs match both stock and that pack.

## 5. Limits

* Project-variant ADefs grammar below `jorp` remains unmapped (no writer, no
  per-entry index); only names/payload delta are proven.
* `GameplayGroup` semantics of `0x5F6` / the vector slot are not established.
* No engine-acceptance claim; offline only.
* The 120 KB JSFB record-diff cutoff is a practical limit of the existing walker.
