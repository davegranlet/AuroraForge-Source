# SPEC — `.arenaprofile` text sidecar (Tribute arena slots)

**Written by:** W4, 2026-11-09, from measured files and read-only evidence.
**Scope:** the 38-file pack in this item, plus the format facts needed to read,
edit and write any file of the same family without loss.
**Cleanroom note:** field order below is interoperability knowledge derived from
observed files and the repository's own decompilation evidence. No source,
strings or data from the add-on set are copied into this repository.

## 1. Grammar

```
file        := record                         (one record; no header, no BOM)
record      := "ProfileStart," field ("," field)* ";" EOL?
field       := "" | token                     (token has no comma and no ';')
EOL         := "\n" | "\r\n"
```

Measured properties:

* Plain ASCII; no NUL; no quoting or escaping mechanism. A comma inside a display
  name is therefore not representable, and no observed name contains one.
* One data record per file. The file may or may not end with a newline; both
  forms occur in this pack and both must round-trip unchanged.
* File size 423–510 B in this pack; the reader's 32 MiB ceiling is irrelevant to
  normal files.
* Decoded as UTF-8 by the existing reader. BOM and CRLF/LF are preserved as
  document properties (this pack has no BOM).

The Tribute arena manager can also write `ProfileStart_Manager,...` when it
saves its own manager-extended slot. That prefix is **not** accepted by Aurora's
`arenaprofile` rule today (see §5); this pack contains only plain
`ProfileStart,`.

## 2. Field order

Index is the position in the record's field array (CSV element index minus the
`ProfileStart` element). All 57 known positions, in order:

| # | Field | Type | Observed domain / notes |
|---:|---|---|---|
| 0 | `arenaId` | decimal integer | 1–418 in this pack; slot id in the owning arena table |
| 1 | `templateType` | enum text | `SMALL VENUE`, `NXT`, `DEFAULT`, `GM METLIFE`, `OPEN AIR` |
| 2 | `arenaName` | free text | display name; unique per file here |
| 3 | `logoHash` | u64 path hash | logo texture |
| 4 | `thumbnailHash` | u64 path hash | arena-select thumbnail |
| 5 | `universeBgHash` | u64 or empty | Universe background; empty in 36/38 |
| 6 | `replayHash` | u64 path hash | replay background |
| 7 | `resultHash` | u64 path hash | result screen background |
| 8 | `arenaDefHash` | u64 path hash | arena definition JSFB |
| 9 | `postProcessHash` | u64 path hash | post-process JSFB; one of 3 values here |
| 10 | `titantronId` | integer or empty | empty in 9/38 |
| 11 | `titantronBk2Hash` | u64 path hash | BK2 video |
| 12 | `bannerBk2Hash` | u64 or empty | empty in 38/38 |
| 13 | `bannerId` | integer or empty | empty in 38/38 |
| 14 | `apronBk2Hash` | u64 or empty | empty in 38/38 |
| 15 | `apronId` | integer or empty | empty in 38/38 |
| 16 | `stageBk2Hash` | u64 or empty | empty in 19/38 |
| 17 | `stageId` | integer or empty | empty in 19/38 |
| 18 | `barricadeBk2Hash` | u64 or empty | empty in 38/38 |
| 19 | `barricadeId` | integer or empty | empty in 38/38 |
| 20 | `transitionBk2Hash` | u64 path hash | transition video |
| 21 | `transitionId` | integer | 12005–16418 here |
| 22 | `nameplateHash` | u64 path hash | nameplate set |
| 23 | `matchupHash` | u64 path hash | matchup screen assets |
| 24 | `locatorHash` | u64 path hash | prop/locator set |
| 25 | `stageGeometry` | small integer | 1, 6, 12 here; template geometry selector |
| 26 | `announcer` | enum text | `DISABLED`, `MIKE ROME`, `ALICIA TAYLOR` |
| 27 | `universePlayable` | boolean | `true` in all 38 |
| 28 | `removeCommentators` | boolean | `false` in all 38 |
| 29 | `removeAnnouncers` | boolean | varies |
| 30 | `removeTimekeeper` | boolean | `false` in all 38 |
| 31 | `enableClassicSpotlight` | boolean | varies |
| 32 | `watermark` | enum text | `NONE`, `CLASSIC WWE LOGO`, `ATTITUDE ERA SCRATCH LOGO`, `CURRENT WWE LOGO` |
| 33 | `arenaCommentary` | enum text | `WRESTLEMANIA`, `SMACKDOWN`, `RAW`, `PPV`, `NXT`, `NXT 2`, `WCW`, `MAIN EVENT` |
| 34 | `crowdAudio` | enum text | `NORMAL`, `WCW PPV`, `LARGE VENUE`, `90s`, `BACKSTAGE`, `JAPAN HALL`, `MEXICO PLAZA`, `JAPAN DOME` |
| 35 | `oldSchoolFilter` | enum text | `NONE`, `ATTITUDE ERA`, `GOLDEN ERA`, `RUTHLESS AGGRESSION` |
| 36 | `enableSocialMediaHandle` | boolean | `false` in all 38 |
| 37 | `liveWatermark` | enum text | `NONE`, `BOTTOM`, `TOP RIGHT` |
| 38 | `removeCrowd` | boolean | `false` in all 38 |
| 39 | `disableEntrances` | boolean | `false` in all 38 |
| 40 | `enableCrowdFighting` | boolean | varies |
| 41 | `vanillaGfxId` | decimal integer | `0` when unset (all 38) |
| 42 | `particleSetHash` | u64 or empty | empty in all 38 |
| 43 | `disabledMenuSelection` | boolean | `false` in all 38 |
| 44 | `disableRing` | boolean | `false` in all 38 |
| 45 | `templateId` | integer or empty | empty in 37/38; one file uses 730 |
| 46 | `enableElimChamber` | boolean | `false` in all 38 |
| 47 | `gameAreaCollision` | u64/text or empty | empty in all 38 |
| 48 | `overrideEntrancePostProcess` | boolean | `false` in all 38 |
| 49 | `crowdStanding` | boolean | `false` in all 38 |
| 50 | `disableRampCam` | boolean | `false` in all 38 |
| 51 | `disableGuestRef` | boolean | `false` in all 38 |
| 52 | `disableUnderground` | boolean | `false` in all 38 |
| 53 | `enableCrowdFightingProps` | boolean | varies |
| 54 | `enableWarGames` | boolean | `false` in all 38 |
| 55 | `refereeId` | integer, optional | 46 or 47; absent in the 2 AAA files |
| 56 | `enableRoyalRumble` | boolean, optional | present in the 4 widest files; varies |

Enum domains are the editor's option lists; they are the labels the values must
match. Numerical ids are decimal **without** zero padding.

### 2.1 Optional trailing fields

Widths 55, 56 and 57 are all valid and all occur:

* 55 fields → ends at `enableWarGames`;
* 56 fields → adds `refereeId`;
* 57 fields → adds `enableRoyalRumble`.

Tribute's own importer accepts a record with **43–58 comma-separated elements**
(42–57 fields after the record type) and clears the controls for fields it does
not find. This is why truncating trailing fields is tolerated, and why an editor
must not invent values for absent fields.

### 2.2 Path hashes

Fields marked `u64 path hash` are FNV-1a 64-bit over the **lowercased,
game-relative path** with forward slashes. Verified exactly:

```
fnv1a64("environment/postprocess/postprocess_00726.jsfb")
  == 13308747070854480829   (postProcessHash of MF_RAW 1997_407)
```

No other numeric field uses that convention (`arenaId`, `*Id`,
`stageGeometry`, `vanillaGfxId`, `templateId`, `refereeId` are small decimal ids).

## 3. Pack behaviour (what the 38 records are)

* The pack is a **complete record set for a slot id space**, not a delta file:
  each file is a whole arena slot definition (asset bindings + presentation
  profile + match/crowd/camera toggles).
* The fields carry **no lighting, camera transform or prop placement numbers**.
  “Lighting” here is only indirect, through `postProcessHash`; camera behaviour is
  limited to the boolean `disableRampCam`; props are referenced by
  `locatorHash`/`stageGeometry`, not positioned.
* MF family (36): Attitude-Era arenas, ids 382–405 + 407–418.
  AAA family (2): Lucha Libre AAA 2026 shows, ids 1 and 13.
* Across the pack, 31 of 57 positions vary; 30 positions differ between the two
  families. Exact per-value tables:
  `.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/field-report.md`.

## 4. Relationship to stock 2K26 data (measured)

* The reference extract contains **no** `.arenaprofile` anywhere under `Root`
  (file search returned zero). Stock arenas are stored in binary JSFBs, so a
  literal “stock profile” to diff against does not exist for this format.
* `Arena/ArenaData.jsfb` (v116, SHA-256
  `807FBA894DCD314D75AECDA5E18AC7E5E0EDAF2C362B49975AA819AA8573E0C0`)
  holds 200 records with ids 23–983. **None** of the pack ids (1, 13, 382–418)
  are present. The stock id list jumps from 381 to 421, i.e. 382–420 is an empty
  block; the pack's 36 MF ids sit inside it.
* `Arena/Main/<id>/` has 194 directories; none matches a pack id.
* Of the pack's path hashes, only `postProcessHash` resolves in the 393 431-entry
  known-path list (37/38 to two stock `Environment/PostProcess/*.jsfb`). The
  remaining hashes refer to assets that are not in the reference extract — the
  records are self-contained bindings to mod/earlier-title assets, not stock
  references we can verify.
* Consequence: the pack cannot be validated field-by-field against stock 2K26
  rows offline. It is consistent with a **re-add of the dropped 2K25-era arena
  slot block**, but the owning 2K25 table is not in this repository or the
  extract, so that provenance stays **unresolved** rather than asserted.

## 5. Aurora implementation contract (current code)

Existing module `animation/tools/aurora-formats/profile-text.js`:

* `parse`/`parseFile` → document with `format: 'arenaprofile'`, BOM/EOL/final
  newline, per-record `fields` and `raw`;
* `validate` → record type must be `ProfileStart`, one or more fields, semicolon
  required (warning only), columns must be consistent across records;
* `encode` → returns the original text when nothing changed, otherwise rebuilds
  only changed records and preserves EOL/final newline/BOM;
* `setField(doc, recordIndex, fieldIndex, value)` → edits one token;
* `summary` → format, byte size, record/field counts, EOL, BOM, dirty flag,
  validation result.

Existing product route `umbrella-app/electron/services/profile-text-editor-service.js`:
`inspect(file)` and `saveCopy(source, target, { edits })`, which refuses to
overwrite the source and refuses an existing target, validates after editing, and
writes with the module above.

Guarantees the tests must hold for any file in this pack:

1. unmodified `parse` → `encode` is byte-identical;
2. a one-field edit changes exactly that token and no other byte;
3. width, EOL style and final-newline state are preserved;
4. the edited copy reopens and validates.

### 5.1 Known limits (reported, not changed here)

`animation/tools/**` is outside this worker's write scope. The following are
recorded for the lead, not implemented:

* `setField` rejects an index equal to the current width, so a user cannot add
  `refereeId`/`enableRoyalRumble` to a 55-field file; the save service also blocks
  record appends for `arenaprofile`. Widening a file is therefore not supported,
  only in-place edits of existing positions.
* `FORMAT_RULES.arenaprofile.recordType` is exactly `ProfileStart`, so a
  `ProfileStart_Manager` file written by the Tribute manager is rejected as an
  unknown format. Accepting both prefixes would be a one-line rule change.
* The UI presents numbered fields, not the labels in §2; labels are documentation
  here, deliberately not hardcoded into the schema-agnostic reader.
