# SPEC — `the-moveset-gigapack-v1`

**Written by:** W2, 2026-11-09, from the 216-file corpus and the repository's own importer.
**Cleanroom:** the JSON files are read in place; no file, string table or asset is copied. The slot
vocabulary in `src/slot-table.js` is format structure (like a schema), not content.

---

## 1. The file

```
{
  "<SlotName>": <integer>,          // 403 of these
  "MoveAI":       [ {priority,timing,repetition} x 314 ],
  "ComboEnderAI_LSAway":  [ ... x 16 ],
  "ComboEnderAI_LSMiddle": [ ... x 16 ],
  "ComboEnderAI_LSTowards":[ ... x 16 ],
  "AISequences":  [ {moves:[int x 10], priority,timing,repetition} x 10 ]
}
```

No character, team, slot index, version or creation metadata exists in the file. **Identity is the
file name and folder** (`<Wrestler>_moveset_<Team>.json` inside `<Creator>\`), which is why the pack
is a library rather than a set of character overrides.

## 2. Schema, measured across all 216 files

### 2.1 Keys

408 distinct keys in the union: **403 move slots** and **5 AI arrays**.

### 2.2 Coverage classes (the format's own versioning)

| Files containing the key | Keys | Which |
|---:|---:|---|
| 216 | 308 | the base move slots |
| 205 | 6 | `Unknown__17` … `Unknown__22` |
| 204 | 87 | `WeightDetection_*` and its `__n` variants |
| 203 | 5 | the five AI arrays |
| 11 | 2 | `Unlisted_Waiting_for_Opponent`, `Unlisted_Waiting_for_Opponent_1` |

A per-file object typically holds 406 keys (401 move + 5 AI). The five classes look like exports from
different tool versions rather than deliberate per-wrestler choices: the `WeightDetection_*` block
and the AI arrays appear together in the same 203–204 files.

### 2.3 Values

| Measure | Value |
|---|---|
| Scalar slots in the corpus | 85,528 |
| `0` ("not set") | 15,832 (18.5%) |
| Distinct move ids ≤ 0xFFFF | 5,089 |
| Distinct values > 0xFFFF | 109 |

**Two id dialects:**

1. **Move ids, `1…65535`.** 5,089 distinct values; **97.9 % of them occur as a `u32` in the game's
   own `Root\MoveData\CAMMoveData.jsfb`**. Absence from that table is meaningful (it is the game's
   move table); presence is strong but not conclusive, because the scan matches any aligned word.
   Observed ranges are slot-specific (`Kneeling_Front_X` never leaves `11600…11604`; grapples live in
   `33000…34999`; running attacks in `40000…42999`; rear grapples in `51000…52999`).
2. **An unknown id space, `> 65535`,** only ever in `ComboChain_LSAway`, `ComboChain_LSMiddle` and
   `ComboChain_LSTowards`: exactly three per file in 204 of 216 files, 109 distinct values, **none of
   them in the move table**. They are not a packed pair of u16s (tested: the low halves mostly miss
   the table too). Most likely a hash or a foreign tool's handle. **Recorded as unknown**, and
   reported as a warning rather than an error.

### 2.4 AI arrays

| Slot | Entries | Element shape |
|---|---:|---|
| `MoveAI` | 314 | `priority, repetition, timing` |
| `ComboEnderAI_LSAway` / `LSMiddle` / `LSTowards` | 16 | `priority, repetition, timing` |
| `AISequences` | 10 | `moves[10], priority, repetition, timing` |

All three fields are small integers (0–255 observed); `moves` entries are move ids. Note that
`MoveAI` entries never carry `moves` in this corpus — the sequence lives in `AISequences`.

## 3. Where the JSON goes

The repository already has the consumer:

**`animation/tools/moveset-json-2k26.js` → `applyNamed(current, input, {mode})`**

* accepts **401 named slots** (from `moveset-2k26-names.json`) plus the five AI arrays;
* maps each slot onto a graph binding — `unk_1` (move-id table), `unk_3`, `unk_4` (combo/extra data),
  `unk_4new` (sequences), with the AI triplets in `Tbl2` / `INNEWTBL1`;
* supports `mode: 'merge'` (only supplied keys change) and `mode: 'replace'` (omitted slots become 0,
  omitted AI/sequence members reset to reference defaults: 0 and 357);
* validates every value against a per-binding maximum and rejects unknown keys, wrong array lengths
  and mixed naming layouts;
* knows that the reference exporter and parser disagree on 13 opaque slot labels and refuses a file
  that mixes the two vocabularies.

**Mapping is lossless for the fields the importer knows**, because `encodeNamed` re-exports exactly
the same 401 slots + AI arrays from the document. It is **not lossless for this corpus as shipped**:
two slots are missing from the vocabulary (below).

## 4. Corpus vs importer vocabulary

| | Count |
|---|---:|
| Move slots in the corpus | 403 |
| Move slots the importer accepts | 401 |
| Slots in the corpus but not the importer | **2** (`Unlisted_Waiting_for_Opponent`, `_1`) |
| Slots in the importer but not the corpus | 0 |
| **Files importable as they stand** | **205 / 216** |
| Files blocked | 11 — exactly those that carry the two `Unlisted_*` slots |

Any of the 11 throws `Unsupported moveset JSON key: Unlisted_Waiting_for_Opponent`. This is the one
concrete gap between the pack and Aurora's importer, and it is a one-line vocabulary addition (owned
by the importer's own item, not this one).

## 5. Binary form

The game does not read JSON, and this pack ships none of the binary form. The 2K25 sample that exists
elsewhere is 5,700 bytes; the corpus's per-file scalar payload is 403 × 4 = 1,612 bytes plus AI
arrays, and 18.5 % of slots are unset against 54.7 % zero bytes in that sample — consistent with a
slot table, but **not proof**.

No `.moveset25`/`.moveset26` exists in the game extract (`Root\MoveData` is six `.jsfb` tables), so
**no (binary, JSON) pair is available** and no emitter is implemented. See REPORT §6.

## 6. Validator contract

```
validate(data, {allowUnknownSlots?}) -> { ok, issues[], summary }
issue = { severity: error|warning|note, code, slot?, index?, message }
```

| Severity | Codes |
|---|---|
| **error** | `not-an-object`, `unknown-slot`, `not-an-integer`, `negative-id`, `ai-not-array`, `ai-element`, `ai-element-shape`, `ai-field-type`, `ai-moves-type`, `ai-move-range` |
| **warning** | `unknown-id-space` (an id > 0xFFFF), `ai-length` (array not the corpus length), `id-not-in-table` (referential check) |
| **note** | `missing-slot` (absent slots read as 0), `no-ai` |

Plus two helpers that reuse the repository's importer vocabulary rather than duplicating it:
`importerVocabulary()` and `importerCoverage(data)` → the exact keys that would make `applyNamed`
throw.

## 7. Failure modes

| Condition | Behaviour |
|---|---|
| Not a JSON object | `not-an-object`, file rejected |
| Unknown key | `unknown-slot`, file rejected (an importer would throw the same way) |
| Value not an integer | `not-an-integer` |
| Negative id | `negative-id` |
| id > 0xFFFF outside `ComboChain_*` | accepted structurally, flagged `unknown-id-space` |
| id > 0xFFFF inside `ComboChain_*` | the documented dialect; flagged, not rejected |
| AI array of the wrong length | warning, not an error (lengths are corpus-observed) |
| AI element missing a field or carrying an extra one | `ai-element-shape` |
| Sequence move outside `0…65535` | `ai-move-range` |
| File without AI arrays | accepted with a `no-ai` note (13 of 216 are like this) |
