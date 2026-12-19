# SPEC — `cae-entrance-lights-pyro-unlocker`

**Written by:** W2, 2026-11-09, from the data alone, against the stock v116 control.
**Input:** `EntranceListData.jsfb`, 469,208 B, SHA-256 `A657A094…AB2B83`.
**Stock:** 416,144 B, SHA-256 `FE5704DF…37697`.
**Cleanroom:** no file from the input set is copied anywhere; the diff below is expressed as
field facts, not as data we ship.

---

## 1. What "unlocked" means  *(question 1)*

It is **not** a flag flip and not a slot change. The shipped file is a **rebuilt
`EntranceListData.jsfb`** that:

1. **extends three lists by appending records** — section 4 by 204, section 5 by 10, section 6
   by 1,080 — keeping every stock record byte-identical and in order at the front;
2. **rewrites a fourth list** (section 8) from 754 to 770 records: 753 stock records survive,
   the ordering changes from record 52 onward, one stock record is replaced, and 17 records are
   added;
3. leaves the four large per-entrance lists (sections 1, 2, 3) and section 7 untouched.

So the effect is "more entries available in the entrance light / pyro lists", delivered by
*adding entries*, not by enabling an existing flag. Nothing in the diff is a boolean going
`0 → 1`; the change is in the **cardinality** of four lists.

## 2. The diff, precisely

### 2.1 Record shapes

| Section | Stock count | Input count | Record shapes (vsize × osize) |
|---|---:|---:|---|
| 4 | 76 | 280 | one shape: `20 × 28` |
| 5 | 9 | 19 | one shape: `18 × 16` |
| 6 | 88 | 1,168 | **four shapes**: `18 × 24` (majority), `20 × 38`, `20 × 36`, `20 × 32` |
| 8 | 754 | 770 | `28 × 48` |

Section 6 being heterogeneous is a real constraint: a clone-and-append of "the last record" is
not representative, so a template must be chosen explicitly.

### 2.2 Primary-key continuity

| Section | Stock ids | Input ids | Added range |
|---|---|---|---|
| 5 | 0 … 8 (9 values, contiguous; `0` is stored as the FlatBuffers default and therefore absent on the first record) | 0 … 18 | **9 … 18**, contiguous |
| 6 | `1`, then `101 … 223` | `1`, then `101 … 1303` | **224 … 1303**, contiguous (1,080 values) |
| 4 | sparse: `102, 103, 106, 107, 108 … 500, 809` | sparse, ending `1874, 1876, 1882` | 204 values, **not** contiguous (`989, 988, 987, 986, 981, …`) |

Sections 5 and 6 therefore follow the simple rule "continue the sequence". Section 4 does not:
its ids are a sparse selection, so an append there needs an explicit id list, not a rule.

### 2.3 Records carry no file offsets (for sections 4, 5, 6)

The same record appears **byte-identical** in two files whose layouts differ completely (every
table at a different offset). If any field were a file offset it would have to differ. Verified
per record by signature comparison for sections 4, 5 and 6 — and the tests assert it.

Consequence: appending a clone to those lists needs no uoffset re-basing, which removes the
main corruption risk of this format.

### 2.4 Section 8 is a rewrite, not an append

| Measure | Value |
|---|---:|
| stock records | 754 |
| input records | 770 |
| stock signatures still present in the input | 753 |
| stock signatures missing from the input | 1 |
| first index where the ordered lists diverge | 52 |

This is the one part of the artefact we cannot express as "stock + N appended records". It is
either a re-sort with new entries, or a re-generation by the author's tool. **Not reproduced
by us**; recorded as the delta to study if section 8 turns out to matter in game.

## 3. Reversibility  *(question 3)*

| Question | Answer |
|---|---|
| Does the file replace or extend? | It **replaces** the stock file entirely (every offset differs) while semantically **extending** four lists. |
| Can Aurora reproduce it as an in-place patch? | For sections 4, 5 and 6, **structurally yes**: stock records are a byte-identical prefix, so the operation is "append N records to vector X", which is exactly what our splice appender does. For section 8, **no** as shipped. |
| Do we ship the file? | **No.** It is another author's binary artefact. |
| Do we reproduce its exact added records? | **No, and we should not need to.** The added records' scalar contents (ids/hashes) can only come from that file; they are not derivable from a rule (checked: the 64-bit column is not FNV-1a64 of any obvious name pattern). What we ship is the *operation*, so a user can add the entries they want. |

## 4. Aurora capability  *(question 4)*

| Need | Existing | Verdict |
|---|---|---|
| Read JSFB headers/tables/vectors | `animation/tools/jsfb-append-lib.js`, `aurora-formats/jsfb.js` | **reuse** |
| Structural diff | `animation/tools/diff-jsfb-tables.js` | reuse for small files; too slow at 469 KB (full graph walk) — the section/record diff in §2 was computed with the same library primitives |
| Append a record | `spliceAppend` / `spliceAppendAt` in `jsfb-append-lib` | reuse the primitive |
| Decide *what* to append and verify the result | **missing** | **implemented here** (`src/unlock-plan.js`: `planAppend`, `verifyAppend`, `sectionSummary`, `appendRecord`) |

### 4.1 Round-trip result

* **Parse:** both files parse completely; every table, vector and record resolves.
* **Re-emit:** our tooling has **no whole-file re-emitter**. The shipped model is
  splice-based, whose contract is "everything except the spliced region stays byte-identical",
  not "rebuild any JSFB". A byte-exact `parse → emit` comparison is therefore **not available**
  — reported as a finding, not hidden. Its practical consequence is small here because the
  records we care about carry no offsets, so the spliced output is lossless by construction.
* **Append:** **works.** `appendRecord` appends one record to a section using
  `spliceAppend` (chunk at EOF, slot inserted before the tail) and the repaired
  `collectRefs`. Verified against the stock v116 file: +1 record to section 5 and +1 to
  section 6 both give the exact expected counts, **7471 of 7471 stock records byte-identical
  and in order**, and every rewritten reference resolves (`verifyRefs` runs inside the
  append). Ten sequential appends to section 5 give 9 → 19 with the same 7471/7471 result.

## 5. The planner contract

```
planAppend(buf, { section, add: N })                 // or { section, ids: [...] }
   -> { section, templateIndex, templateShape, idField,
        recordCountBefore, recordCountAfter, ids[], notes[] }
   throws on: missing section, empty section, non-positive add,
              an id that already exists, duplicate ids in the request,
              a template index outside the section

appendRecord(buf, { vectorOffset, templateIndex, patches })
   -> { buffer, rowAt, vtableAt, delta, insertAt }
   clones the template record, appends it, patches scalar fields, and verifies
   every reference with verifyRefs; throws when the reference set is ambiguous

verifyAppend(stockBuf, patchedBuf, plan)
   -> { ok, problems[] }
   checks: identifier unchanged, section count unchanged,
           untouched sections have identical record signatures,
           the touched section keeps its original records in order,
           the touched section ends with exactly the planned ids
```

Configuration surface for a future UI is exactly those three inputs: which list, how many (or
which ids), and which record shape to clone.

## 6. Failure modes

| Condition | Behaviour |
|---|---|
| Not an `Entr` JSFB | `loadSections` throws before anything is written |
| Root/wrapper/vector missing | throws with the section number |
| Section is heterogeneous and no template given | planner picks the last record and **notes** the shape mix rather than guessing silently |
| Requested id already present | refused |
| Duplicate id inside the request | refused |
| `add` ≤ 0 | refused |
| Record contains a file offset | planner notes it; appender refuses to clone blindly |
| A 4-byte field is both a plausible scalar and a plausible pointer | the reference collector reports it as ambiguous and the append is refused |
