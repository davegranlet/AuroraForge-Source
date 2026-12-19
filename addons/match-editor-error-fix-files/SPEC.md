# SPEC — Match Editor error fix: measured content and limits

**Item:** `match-editor-error-fix-files`
**Spec author:** W1, 2026-11-09
**Evidence:** measurements in `REPORT.md`, `RECON.md`, and the JSON reports under
`.local/addons-analysis/match-editor-error-fix-files/`.

---

## 1. What the pack is

Six JSFB tables under a `BakeMe` overlay. Five are **byte-identical to v116
stock**; one (`Gameplay/GameplayGroup.jsfb`) is stock plus **64 bytes**.

| File | Verdict |
|---|---|
| `Rules/GameTypeData.jsfb` | stock copy, unchanged |
| `Rules/TagRuleData.jsfb` | stock copy, unchanged |
| `MatchCreator/MatchCreatorTables.jsfb` | stock copy, unchanged |
| `SharedGameplay/MatchTypeData.jsfb` | stock copy, unchanged |
| `Gameplay/MatchTypes/MatchTypeGroup.jsfb` | stock copy, unchanged |
| `Gameplay/GameplayGroup.jsfb` | **modified stock table**, +64 B |

So this is **not a replacement pack** in the sense of “six custom tables”; it is
one modified table plus five stock tables, most likely included so the overlay is
self-contained. The portable item is the `GameplayGroup` change.

## 2. The measured change

`GameplayGroup` (identifier `GpGr`, root at `0xA4`, 74 root reference fields,
1 315 records) keeps every record of the root record vector unchanged
(`records 1315 -> 1315, changed 0`). The 64 bytes are three insertions before
referenced objects plus trailing bytes, evidenced by the root-reference shift
bands:

| Band (stock target range) | Offset shift |
|---|---|
| below 5 260 | 0 |
| 5 260 – 6 323 | +4 |
| 6 324 – 8 811 | +32 |
| 8 812 and above | +56 |
| bytes after the last referenced object | +64 total |

Concrete objects that change:

1. **Root field 0 target** — a 28-byte record, six 32-bit words:
   * stock `[1123024896, 17, 544, 520, 48, 4]`
   * fix   `[1123024896, 17, 552, 528, 56, 4]`
   * i.e. words 2, 3 and 4 each grow by exactly 8 — consistent with two
     container sizes/offsets accounting for one added entry plus a new object.
2. **A 12-byte record** — stock `{152, 4}` (vtable `0x460EC`) becomes `{0}`
   (vtable `0x460A8`).
3. **A new 28-byte table at `0x18B8`** — `f0 = 105`, `f1 = 105050`,
   `f2 = 12 bytes {0x5FBA7D84, 0xA6568438, 0}`, `f3 = 0x7039260D`, referenced
   from a vector slot at `0x15C0`.

The three 32-bit words in `f1`/`f3`/`f2` are identifier/hash-shaped, and the
small integer `105` looks like a row/rule id. The shape (one new entry, two
container sizes grown by 8) is consistent with **adding one missing rule/entry
to a gameplay rule group**, but no field names exist in the file and the pack
ships no readme.

## 3. Can the defect class be named?

**No — not with confidence.**

* The change adds an entry and grows two “size/offset” words; the record that
  points at them changes some words. That is consistent with several causes
  (missing rule entry, wrong group size, replaced sentinel).
* There is no README in this pack (unlike the match-types pack), no SDB ids to
  resolve the new entry against, and no field names in `GameplayGroup`.
* Therefore we do **not** claim “the stock row X is invalid because Y”. We report
  the measured delta and stop at that boundary, per the brief.

What can be said with confidence:

* the fix does **not** change any row of the root record vector;
* the fix **adds** at least one new object and grows at least one container by
  one entry;
* the change is **additive** (stock data is preserved; file grows), not a
  rewrite/removal.

## 4. Aurora capability (measured)

| Check | Result |
|---|---|
| Parse all six files | yes (`GpGr`, `GAME`, `Matc`, `Matc`, `Game`, `TagR`) |
| Zero-change write identity | byte-identical for all six |
| Structural diff of `GameplayGroup` | 0 records changed; +64 bytes |
| Same-width patch of the fix | **not applicable** — the change is insertions/vtable edits |
| Structural JSFB writer | not available (repository forbids lossy writers) |

So Aurora can read, validate and describe this pack, and cannot replay it
losslessly. We do not ship an approximation.

## 5. Validator scope

`src/gameplay_fix_report.js` provides two read-only operations:

* `validate <file>` — JSFB header/root parse, root-field resolution, table and
  record counts, truncation flag. It is a **structural** validator, not a
  semantic one: it cannot tell whether a rule id is invalid or a reference is
  semantically wrong.
* `describe <stock> <other>` — identity check, byte delta, common prefix/suffix,
  root-reference delta bands, root-field/record counts. This is the report that
  makes the pack's actual delta auditable without copying the data.

A semantic validator for this defect class would need field names or a known-good
corpus of `GameplayGroup` variants; neither exists in the repository, so it is
**out of scope** and recorded as a gap rather than guessed.

## 6. Recommended user operation

There is no safe Aurora operation for replaying this pack today. The honest
options are:

1. install the author's overlay as-is (their file, their responsibility), or
2. wait for a semantic `GameplayGroup` writer/validator once field semantics or a
   labelled corpus exists.

Aurora should not synthesise `GameplayGroup` entries from this single sample.

## 7. Failure model

| Case | Behaviour |
|---|---|
| unknown/unparseable JSFB | `validate` returns `ok:false` with the parser error |
| root target out of file | `unresolvedRootTargets` > 0, `ok:false` |
| truncated table walk | reported (`truncated`), counts are lower bounds |
| `describe` on identical files | `byteEqual:true`, no further claims |
| structural change | `describe` reports bands/delta; no write API exists |
