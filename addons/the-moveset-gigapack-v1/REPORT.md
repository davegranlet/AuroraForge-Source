# REPORT — `the-moveset-gigapack-v1`

**Decision: `integrate-existing` for the import path (the repository already has it),
`implement` for the validator, `blocked` for a binary emitter (no pair).**
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)

---

## 1. What was built

```
addons/the-moveset-gigapack-v1/
  RECON.md                 inventory, prior knowledge, pairing search
  SPEC.md                  schema, coverage, id semantics, importer mapping
  REPORT.md                this file
  PROVENANCE.md            what was read, what was learned, nothing copied
  src/slot-table.js        the 403-slot + 5-array vocabulary (generated from the corpus)
  src/moveset-schema.js    validator, id-space rules, importer-coverage check
  tests/moveset-schema.test.js  20 checks (synthetic + corpus + move-table + importer)
```

## 2. The schema (answer to spec §1)

A file is a flat object of **403 move slots + 5 AI arrays** (408 keys in the union). A slot is an
integer: `0` = not set (18.5 % of 85,528 scalar slots), otherwise a move id. The five AI arrays are
`MoveAI` (314 × `{priority,timing,repetition}`), three `ComboEnderAI_*` (16 each, same shape) and
`AISequences` (10 × `{moves[10], priority, timing, repetition}`). **No identity field exists** — the
file name and folder say who it is for.

Coverage classes across the 216 files (the format's own versioning):

| files | keys | which |
|---:|---:|---|
| 216 | 308 | base slots |
| 205 | 6 | `Unknown__17…22` |
| 204 | 87 | `WeightDetection_*` |
| 203 | 5 | AI arrays |
| 11 | 2 | `Unlisted_Waiting_for_Opponent*` |

Id semantics: 5,089 distinct ids in `1…65535`, of which **97.9 % are words in the game's own
`CAMMoveData.jsfb`**; plus 109 distinct values above 0xFFFF that appear only in the three
`ComboChain_*` slots (3 per file, 204 files) and exist nowhere in the move table — an unknown id
space, flagged but not rejected.

## 3. Where the JSON goes (answer to §2)

Into **`animation/tools/moveset-json-2k26.js`**, which already maps these slots onto the 2K26 moveset
document (`unk_1` move table, `unk_4` combo/extra data, `unk_4new` sequences, `Tbl2`/`INNEWTBL1` for
the AI triplets), with `merge`/`replace` modes and per-binding range checks. The mapping is lossless
for the fields it knows.

**But the pack is two slots ahead of it:** the importer accepts 401 named slots; the corpus has 403.
Result: **205 of 216 files import as they stand**, and the 11 that fail do so with
`Unsupported moveset JSON key: Unlisted_Waiting_for_Opponent`. That is a one-line vocabulary
addition in a file this item does not own.

## 4. Binary pairing (answer to §3)

**Not provable, and no emitter written.** The game extract has no `.moveset25`/`.moveset26`
(`Root\MoveData` is six `.jsfb` tables), and the one binary sample that exists elsewhere has no JSON
partner. This pack supplies the JSON side only, so it does **not** close the `.moveset25` gap: what it
does is make the JSON side fully specified, which is the half a future decoder would be tested
against.

## 5. Test command and result

```
cd addons/the-moveset-gigapack-v1
node tests/moveset-schema.test.js
```

**Result: `20 checks, 0 failures`, exit 0.**

| Group | Assertions |
|---|---|
| synthetic | a well-formed file passes with no errors; unknown slot, non-integer, negative id, AI-not-array, wrong element shape, out-of-range sequence move are errors; `0` is accepted; an id > 0xFFFF is a **warning** only; AI length and missing slots are warnings/notes; a non-object is refused |
| vocabulary | 403 move slots + 5 AI arrays, and the sample names are present |
| corpus (216 files) | **all validate with zero structural errors**; the key set is exactly 408 and every key falls in one of the five coverage classes; `ComboChain_*` is the only id space above 0xFFFF, in exactly 204 files |
| importer | **205/216 importable**; the 11 blocked files are blocked *only* by the two `Unlisted_*` slots |
| move table | ≥ 97 % of distinct move ids resolve in `CAMMoveData.jsfb`; `checkReferences` flags only missing ids |

Both external inputs are read from `AURORA_ADDONS_INPUT` / `AURORA_2K26_EXTRACT` with the current
absolute paths as fallbacks, and each block prints `SKIP:` when the path is absent.

## 6. Remaining gaps

**G1 — no binary emitter.** Needs one (`.moveset25|26`, JSON) pair or two binaries differing by one
known change. Nothing was guessed.

**G2 — the `Unlisted_*` slots.** 11 files cannot be imported until the vocabulary gains those two
names. Also worth deciding whether they map to real slots at all.

**G3 — the `ComboChain_*` id space is unknown.** 109 distinct values, none in the move table, exactly
three per file. A consumer that treats them as move ids would misread them.

**G4 — no in-game verification**, per the rules.

## 7. Lead hand-off

1. **Add `Unlisted_Waiting_for_Opponent` and `Unlisted_Waiting_for_Opponent_1`** to
   `animation/tools/moveset-2k26-names.json` (the importer's own item owns that file). That is the
   whole difference between 205/216 and 216/216 for this pack.
2. **The `.moveset25` blocker stands** but its shape has changed: the JSON half is now specified, so
   one binary sample plus the JSON the reference tool produced from it would be enough to test a
   decoder — the exact list of what that sample must contain is in
   `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` §4.
3. **3-Series only** for any UI (pack browser / import dialog). No 2-Series feature work.
4. No shared file was modified by this item.

## 8. Files written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`, `src/slot-table.js`, `src/moveset-schema.js`,
`tests/moveset-schema.test.js`, plus the probes and generated reports under
`.local/addons-analysis/the-moveset-gigapack-v1/`. No corpus JSON and no `.moveset*` binary is in the
repository.
