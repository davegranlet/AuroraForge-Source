# REPORT — `updated-arena-profiles-mattfick-attitude-and-chucket-aaa`

**Worker:** W4
**Date:** 2026-11-09 (America/New_York)
**Decision:** **`integrate-existing`** — no new parser or writer was needed; the
existing Aurora module is proven lossless on all 38 files and through the
product save route.

---

## 1. What the pack is

38 Tribute text sidecars, one `ProfileStart,...;` record each, describing complete
arena slots: asset path hashes, presentation/audio profile selections, and
match/crowd/camera toggles. Two author families, verified from the content:

| Family | Files | Arena ids | Content |
|---|---:|---|---|
| `MF_` (MattFick) | 36 | 382–405, 407–418 | Attitude-Era shows (RAW, Royal Rumble, WrestleMania, In Your House, …) |
| `AAA_` (Chucket) | 2 | 1, 13 | Lucha Libre AAA 2026 shows |

Field set and per-value tables: `SPEC.md` §2 and
`.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/field-report.md`.

## 2. Round-trip result — all 38

Read with `animation/tools/aurora-formats/profile-text.js`, re-encoded in memory,
byte-compared:

* **38 / 38 byte-identical**, no field dropped, no reordering, no whitespace or
  EOL change.
* 32 files are LF with no final newline; 6 are CRLF with a final newline. Both
  forms round-trip.
* Widths: 55 (2), 56 (32), 57 (4). Width is preserved.
* `detect.js` classifies every file as `arenaprofile` by extension and by the
  `ProfileStart,` signature.
* A one-field edit was also exercised on every file: exactly the edited token
  changes; all other bytes are identical; the edited copy reopens and validates.
  This is the "no lossy writer" requirement: the writer reuses the original line
  verbatim and only reserialises a record whose fields actually changed.

Evidence: `.local/.../profiles.json` (per-file hash, width, EOL, round-trip flag,
full field arrays) and `.local/.../node-test.txt`.

## 3. Field set and what varies

57 known positions (full table in `SPEC.md` §2). Types: path hashes (FNV-1a64
over lowercased game-relative paths), small decimal ids, three booleans/enums
families, and free-text display name.

* 31 of 57 positions vary across the pack; 26 are constant in every file that
  carries them.
* `announcer` = `MIKE ROME` in all 38; `universePlayable` = true in all 38.
* Varying presentation fields: `templateType` (DEFAULT 33, NXT 3, SMALL VENUE 2),
  `watermark` (NONE 6, CLASSIC WWE LOGO 32), `arenaCommentary`
  (PPV 25, RAW 6, WRESTLEMANIA 5, MAIN EVENT 1, SMACKDOWN 1), `crowdAudio`
  (NORMAL 34, LARGE VENUE 2, MEXICO PLAZA 2), `oldSchoolFilter`
  (ATTITUDE ERA 35, NONE 3), `stageGeometry` (1 ×16, 12 ×21, 6 ×1), and five
  booleans.
* 30 positions differ between the MF and AAA families; the AAA files are the only
  ones without `refereeId`, and one of them carries `templateId` 730.
* Hash convention proven exactly: `postProcessHash` 13308747070854480829 equals
  FNV-1a64 of `environment/postprocess/postprocess_00726.jsfb`. 37/38 of these
  hashes resolve in the 393 431-entry known-path dictionary (two stock
  post-process JSFBs); every other hash family is absent from it.

## 4. Behavioural diff against stock

Measured, not assumed:

* The v116 reference extract contains **no `.arenaprofile` at all** (file search
  over `Root` returned zero), so a literal stock-profile diff is not possible;
  stock arena data is binary.
* `Arena/ArenaData.jsfb` has 200 ids, 23–983. **None** of the pack ids exist; the
  stock list skips 382–420, and the 36 MF ids fill that gap. `Arena/Main/<id>/`
  likewise has no matching directory.
* Therefore: **the change is not expressible as an in-place patch of a stock
  profile, because no stock profile exists for these ids in the reference
  extract.** At the text level every value *is* positionally patchable (that is
  what `setField` does), but the pack is a complete replacement record set for a
  slot id space, not a delta against a stock file.
* The only stock-verifiable link is the post-process effect. All other hashes
  point outside the reference extract, so their targets are unresolved here.
* Provenance hypothesis (explicitly **unresolved**): the ids match a dropped
  2K25-era Attitude block and the pack re-adds it. No 2K25 arena table is
  available in the repo or the extract, so this is not claimed as fact.

## 5. Capability statement

**Yes.** A user can open any of these 38 files in Aurora, edit a field, and save a
separate copy with zero loss today — with the ordinary format inspector/editor and
no code change from this item.

Proof chain:

1. `inspect()` through `umbrella-app/electron/services/profile-text-editor-service.js`
   returns `format: 'arenaprofile'`, one record and the full field list.
2. `saveCopy()` with one edit writes a new file whose only difference from the
   source is that token.
3. The saved copy reopens, validates, and has the same width and EOL style.
4. The source file is never modified; saving over the source and overwriting an
   existing target are both refused by the service.

Limits stated honestly (details in `SPEC.md` §5.1):

* in-place edits only — Aurora cannot add the two optional trailing fields to a
  55-field file;
* `ProfileStart_Manager` files written by Tribute's manager are not accepted by
  the current `arenaprofile` rule;
* the UI shows numbered fields, not the labels in `SPEC.md`;
* playback/engine acceptance is not tested (no game launch, offline item).

## 6. Test command and result

```
node --test addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/tests/arena_profile_roundtrip.test.js
```

Without external inputs (`AURORA_ADDONS_INPUT` / `AURORA_2K26_EXTRACT` unset):

```
tests 7   pass 5   fail 0   skipped 2   (exit 0)
```

With the supplied pack and the v116 extract:

```
tests 7   pass 7   fail 0   skipped 0   (exit 0)
```

The 7 tests cover: synthetic 55/56/57-field round-trip over both EOL styles and
both final-newline states, detection by signature and extension, one-field edit
byte-equivalence, no-op resave identity, the product `saveCopy` route, all 38
real files (round-trip + per-file edit), and the stock cross-check (no stock text
profile; no id collision with `ArenaData`). Real-file evidence:
`.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/node-test.txt`.

Existing reader regression check: `node --test animation/tools/aurora-formats/profile-text.test.js`
→ 9/9 pass (module untouched).

## 7. Files written

* `addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/RECON.md`
* `addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/SPEC.md`
* `addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/REPORT.md`
* `addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/PROVENANCE.md`
* `addons/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/tests/arena_profile_roundtrip.test.js`
* evidence under `.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/`

No `.arenaprofile`, binary or other input asset is in the repository. No shared
file, queue file, app source or tool tree was modified.

## 8. Gaps

1. No stock text profile exists to diff against; the 2K25 provenance of the id
   block is unresolved.
2. All asset hashes except the post-process effect are unresolved against the
   current extract's path list; the records may reference mod-supplied or
   earlier-title assets.
3. Trailing-field widening is unsupported (edit-only).
4. `ProfileStart_Manager` records are rejected by the current rule.
5. Runtime acceptance is untested (offline item, no launch).

## 9. Lead hand-off (3-Series only)

* Queue note suggestion: *"integrate-existing: `.arenaprofile` reader/writer is
  lossless on all 38; two families (MF ids 382–418, AAA ids 1/13); pack ids fill
  the stock 2K26 gap 382–420; only the post-process hash is stock-resolvable."*
* For 3.0.x, if wider support is wanted, the only code change required is in
  `animation/tools/aurora-formats/profile-text.js`:
  (a) accept `ProfileStart_Manager` as an `arenaprofile` record type, and
  (b) allow `setField` at index `fields.length` to append a trailing field, with
  the save service permitting that one case for arena profiles. Both need lead
  approval because that tree is out of scope for this worker. No 2-Series change
  is proposed.
* Do not wire the field labels into the schema-agnostic reader; they belong in
  documentation until a versioned schema is requested.

**Next step (owner):** none required. The capability is already shipped and
proven offline; the remaining items are optional 3-Series enhancements listed in
§9.
