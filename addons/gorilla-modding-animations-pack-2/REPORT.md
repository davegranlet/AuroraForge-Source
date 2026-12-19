# REPORT — Gorilla Modding - Animations Pack 2

**Worker:** W9, 2026-11-10 (America/New_York)
**Decision:** `implement` — a provenance + integrity validator. No ingestion, no content
copy, no game launch, no writes to the input, game, mods, sound or CAK.

## 1. What was built

| Path | Purpose |
|---|---|
| `src/pack_integrity_validate.js` | Read-only pack validator (inventory, manifest, copy equality, ADefs/CLIPS agreement, variants, stock collisions) |
| `tests/pack_integrity_validate.test.js` | Synthetic offline tests + real-pack integration test |
| `RECON.md`, `SPEC.md`, `PROVENANCE.md` | Evidence, spec and provenance |

The validator reuses Aurora's existing readers and the two existing add-on validators
read-only: `animation/tools/{adefs-file,adefs-payload,clips-layout,jsfb-append-lib,entrance-list-inspect,sdb-read}.js`,
`addons/tribute-new-motions-mod-2k26-v1-2/src/motion_pack_validate.js` and
`addons/unique-anim-manager-required-file/src/adefs_variant_report.js`. No format is
re-derived and no pack code, strings or assets are copied.

## 2. Test command and result

```
node --test addons/gorilla-modding-animations-pack-2/tests/pack_integrity_validate.test.js
```

Without external inputs: **7 pass, 1 skip, 0 fail**.
With `AURORA_ADDONS_INPUT`, `AURORA_2K26_EXTRACT`, `AURORA_OODLE_DLL` set:
**8 pass, 0 fail** (real-pack test 56 s).

Validator run:

```
node addons/gorilla-modding-animations-pack-2/src/pack_integrity_validate.js validate \
  "D:\Addons-Torip\decompile\Gorilla Modding - Animations Pack 2" \
  --reference "D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root" \
  --oodle "C:\nt100-codebasemain\umbrella-app\app\tools\cak-v93\oo2core_9_win64.dll" \
  --json ".local/addons-analysis/gorilla-modding-animations-pack-2/pack-integrity-report.json"
```

Result: exit 0, `ok=true`, **0 errors, 25 warnings**. Report:
`.local/addons-analysis/gorilla-modding-animations-pack-2/pack-integrity-report.json`.

## 3. Format breakdown

| Format | Count | Notes |
|---|---:|---|
| `.adefs` | 50 | 25 motion pairs; Oodle-compressed `_rev` v6 wrapper, sequential payload |
| `.clips` | 50 | 25 paired clip containers |
| `.jsfb` | 53 | 25 cutscene registration, 1 particle bank, 1 prop_records donor, 26 duplicate payload copies |
| `.mcd` / `.mtls` | 16 / 16 | 8 prop models and materials |
| `.dds` | 152 | prop textures (many shared duplicates) |
| `.json` / `.txt` / `.cmd` / `.cs` / `.ps1` | 3 / 3 / 3 / 2 / 1 | manifests, instructions, installer helpers |

No CAK, no SDB, no game binaries.

## 4. Append vs replace

| Content | Classification | Evidence |
|---|---|---|
| 25 motion ids (`1000856`..`1400908`) | **Append** | absent from reference `Animation\CaeAdvanced` and `Cutscene\CaeAdvanced` |
| 1 particle id (`0864`) | **Append** | absent from reference `Particle\Superstar` |
| 8 prop ids (`9475`..`9496`) | **Append** | no reference `Props\<id>_*` directory; no id in stock `PropsData_AssetMap.jsfb` |
| Prop asset-map rows | **Append (merged)** | installer merges new rows; conflicts abort; existing rows preserved |
| 5 entrance slot ids | **Collision / replace risk** | present in stock `Entrances\EntranceListData.jsfb` (see §5) |

The installer copies individual files with backup and hash verification; it refuses a
slot only when `Cutscene\CutsceneNoRegistry.jsfb` already holds different files for that
id. It does not inspect `Entrances\EntranceListData.jsfb`.

## 5. ID collisions

| Id set | Stock reference | Result |
|---|---|---|
| Motion file ids | `Animation\CaeAdvanced`, `Cutscene\CaeAdvanced` | **0 collisions** |
| Particle id `0864` | `Particle\Superstar\0864.jsfb` | **0 collisions** |
| Prop ids | `Props\<id>_*`, `PropsData_AssetMap.jsfb` | **0 collisions** |
| Entrance slots | `Cutscene\CutsceneNoRegistry.jsfb` | **0 collisions** |
| Entrance slots | `Entrances\EntranceListData.jsfb` | **5 collisions** |

The five entrance ids are existing rows in the stock entrance list (sections 1–3, an
alphabetically sorted 2080-entry table). Their stock names are:

| Id | Stock name |
|---:|---|
| 856 | MURPHY |
| 864 | NATOLI |
| 905 | PAT |
| 907 | PATRICIA |
| 908 | PATRICK |

The pack's own instructions tell the user to check that these ids are free, but the
installer does not check this table. This is a replace/collision risk, not an append.

## 6. Anomalies found

1. **Entrance slot collisions (W011).** Above. The ids are positional indices into an
   alphabetically sorted stock list, not stable unique ids.
2. **Case-variant clip name collisions (W016).** 15 motions reference both
   `<name>_m_facial` and `<name>_M_facial`; both hash to the same record id. The ADefs
   therefore references one record twice and leaves another record unreferenced.
3. **Unreferenced clip records (W004).** 1000908 (1), 1100908 (1), 1200908 (1),
   1300908 (2), 1400908 (1). Their frame values equal the body duration (e.g. 321 for a
   320-frame state), so they look like orphaned duplicate body clips. None is referenced
   by any other variant.
4. **Clip longer than state end (W003).** 1000864 (1), 1000908 (4), 1200908 (4),
   1400908 (6). All are camera (`_c0`) or facial clips; the body clip always matches
   end + 1. This is reported as an observation, not a proven defect.
5. **Baseline validator false positive.** `motion_pack_validate.js` emits W004 for all
   five entrances because it groups 7-digit ids by a two-digit prefix and then compares
   against `prefix + entranceId` (e.g. `10856`). This validator groups by entrance id
   and confirms all five phases are complete.
6. **Packaging duplication.** The same 168-file payload is shipped twice
   (`Data\Payload\BakeMe` and `Manual Install\BakeMe`), doubling the download size. The
   two trees are byte-identical, so this is not an integrity failure.

What is clean: manifest 168/168 hashes match; two payload copies identical; 5/5
entrances declared and complete; 8/8 prop ids have directories and prop_records rows;
25/25 cutscene files carry the correct motion id and only known prop ids; 0 missing
clip references; 0 body-clip duration mismatches; 18/18 ADefs joint names resolve into
the clips track set.

## 7. Gaps / limitations

* The validator does not parse `.mcd`, `.mtls` or `.dds` content; it hashes and counts
  them. Prop geometry/material validity is out of scope.
* The duration check treats camera/facial clips as informational; only body clips are
  required to equal state end + 1.
* Bone-set resolution uses the ADefs' own joint-name strings; track identifiers that do
  not appear in the ADefs are reported as unresolved, not as invalid.
* No game launch, no runtime acceptance, no CAK bake. Runtime behaviour is untested.
* The stock reference is the v116 extraction; a different game build could shift the
  entrance list and the collision result.

## 8. 3-Series note

This item is analysis tooling only. No 2-Series or 3-Series runtime feature, updater or
game integration is proposed, and no 2-Series patch is affected.

## 9. Hand-off

**Next step (owner):** none required for this item. The lead can review the validator,
tests and this report, then mark the queue item `done`. No runtime test is requested.
