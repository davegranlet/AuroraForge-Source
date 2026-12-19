# REPORT — `update-folder-oct-28-2026`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — classification complete for all 48 files; manifest + validator added.

---

## 1. Decision

One classifier, no 47 special cases:

* hash-compare every file against the v116 stock reference;
* for changed JSFBs, reuse the existing band/record tooling to derive a generic
  change kind and patchability;
* for the SDB, index it with the shared 2K26 reader and report id-level additivity;
* emit a single `aurora-forge/update-manifest/v1` JSON consumable by a bake step.

No new JSFB parser, no SDB re-encryption, no per-file logic.

## 2. Classification counts

| Result | Count |
|---|---:|
| Files | 48 |
| Stock | 30 |
| Changed | 18 |
| New | 0 |
| Unclassified | 0 |

| Family | Stock | Changed | | Family | Stock | Changed |
|---|---:|---:|---|---|---:|---:|
| Arena | 1 | 0 | | MatchCreator | 1 | 0 |
| Audio | 1 | 1 | | MoveData | 0 | 1 |
| Belts | 2 | 0 | | Movies | 0 | 1 |
| Characters | 0 | 2 | | MSC | 1 | 0 |
| CreateShow | 11 | 1 | | Particle | 1 | 0 |
| Cutscene | 4 | 2 | | Props | 1 | 0 |
| Entrances | 0 | 2 | | Roster | 1 | 3 |
| Gameplay | 1 | 1 | | Rules | 2 | 0 |
| GMMode | 1 | 1 | | Sdb | 0 | 1 |
| Logo | 0 | 1 | | SharedGameplay | 1 | 0 |
| | | | | Stable | 1 | 1 |

## 3. Change kinds

| Kind | Count | Patchable |
|---|---:|---|
| `append+changes` | 7 | no |
| `large-append-or-structural` | 6 | unverified |
| `append` | 2 | append-tool-unverified |
| `large-in-place-or-repack` | 2 | unverified |
| `raw-store` | 1 | raw-only |

Notable changed tables:

* **Roster** — 3 of 4 files changed, including `CharMoveSetDataTable` (+119 616 B)
  and `CharProfileTable` (+12 192 B); largest surface in the pack.
* **Entrances** — both `EntranceListData` (+5 784 B) and `VictoryListData`
  (+800 B) changed.
* **Cutscene** — `CdefDatabase` changes at identical byte length (in-place or
  repack) and `CutsceneNoRegistry` grows by 1 120 B.
* **CreateShow** — 11 stock copies, only `NameplateAnimeData` changed; it is a
  clean append (5 rows, 0 changed) but append semantics are per-table unproven.
* `GMMode/stars` is the other clean append (15 rows, 0 changed).

`append+changes` files are labelled mixed because record “changes” there can be
index-shift artefacts after insertion (same pattern documented in
`match-editor-error-fix-files`), so none is claimed patchable.

## 4. SDB finding

`Sdb/ENG.sdb` (7 264 709 B; stock 7 256 435 B) — raw 2K26 SDB, version 256 on
both sides, **113 838 → 113 992 records (+154 added, 0 removed)**. Purely
additive id set; stored raw, patchability `raw-only`. Never re-encrypt.

## 5. Manifest schema

`aurora-forge/update-manifest/v1` — top level `pack`, `reference`, `totals`,
`families`, `files[]`, `errors[]`. Each file carries `rel`, `family`, `bytes`,
`sha256`, `stockBytes`, `stockSha256`, `class`, `changeKind`, `patchable`, and
an optional `delta` (JSFB bands/record counts, or SDB version/counts/added
sample). Full field list in `SPEC.md` §4.

## 6. Files written

| File | Purpose |
|---|---|
| `src/update_manifest.js` | classifier + manifest builder + CLI |
| `tests/update_manifest.test.js` | synthetic JSFB/SDB/other tests + env-gated real pack |
| `RECON.md` | inventory, per-family counts, changed-file table, SDB notes |
| `SPEC.md` | rules, schema, CLI, limits |
| `REPORT.md` | this file |
| `PROVENANCE.md` | cleanroom/authorship record |

No pack file was copied; the addon folder contains no `.jsfb`/`.sdb`.

## 7. Tests — exact command and result

```
node --test addons/update-folder-oct-28-2026/tests/update_manifest.test.js
```

With `AURORA_ADDONS_INPUT` and `AURORA_2K26_EXTRACT` (already the `\Root`):

```
tests 4
pass 4
fail 0
cancelled 0
skipped 0
```

Exit 0 (`…/.local/addons-analysis/update-folder-oct-28-2026/node-test.txt`),
real-pack test ≈ 54 s. Without env vars the real test skips
(`pass 3, skipped 1`, exit 0, verified). Synthetic coverage: stock vs in-place
field edit, SDB added-id detection with raw-store handling, non-JSFB `other`
classification, and the real 48-file totals/SDB counts.

## 8. Gaps

1. Eight large JSFBs (6 append-or-structural, 2 in-place-or-repack) are
   byte/band-only; their record semantics remain unverified because the shared
   walker is quadratic above 120 KB. Not guessed.
2. `append+changes` files cannot be auto-patched; proving which rows are real
   edits needs a faster/streaming record diff.
3. SDB is classified by id counts only; no per-record semantic diff.
4. No engine-acceptance claim.

## 9. Lead hand-off (3-Series only)

* No shared edits: `hotfix_report.js`, `diff-jsfb-tables.js` and `sdb-2k26.js`
  were imported read-only.
* Queue note: *“broad update pack: 48 files → 30 stock / 18 changed; 2 clean
  appends, 7 mixed, 8 large unverified, 1 raw SDB (+154 ids); manifest+bake
  validator added.”*
* Follow-up worth queueing: a streaming JSFB record diff to classify the eight
  large files; that would upgrade `unverified` to a real kind for the biggest
  tables (MoveData, Roster, Logo, Movies, Entrances).
* 2-Series is bug-fix-only; integration is 3-Series.

## 10. Rules compliance

* Input read-only, hashed before use; no `.jsfb`/`.sdb` copied into the repo.
* No game launch, no game/mods/sound/CAK writes, no git operations.
* Writes limited to this slug's folder and `.local/addons-analysis/<slug>/`.

**Next step (owner):** none required. Run the command in §7 to regenerate the
manifest for a pack, or point `update_manifest.js --out` at a bake input.
