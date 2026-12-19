# SPEC — pack integrity validator

**Status:** implemented (`src/pack_integrity_validate.js`)
**Scope:** provenance + integrity analysis of a third-party animation pack. This is
**not** an ingestion, conversion or baking tool, and it does not copy pack content.

## 1. Inputs

| Name | Meaning |
|---|---|
| `<pack-root>` | Folder containing `Data\payload_checks.json` (the validator also descends through one nested folder) |
| `AURORA_2K26_EXTRACT` | Stock reference tree (`...\Root`) |
| `AURORA_OODLE_DLL` | `oo2core_9_win64.dll` for Oodle-compressed ADefs |
| `--reference`, `--oodle`, `--work`, `--json` | Explicit overrides |

The input tree is opened read-only. The validator writes only the `--json` report and
the Oodle helper scratch directory.

## 2. Pack model

```
<pack-root>/
  Data/payload_checks.json      manifest: [{path, sha256}] (168 entries)
  Data/entrances.json           [{name, id, characters, actor}]
  Data/prop_ids.json            [id]
  Data/prop_records.jsfb        FlatBuffer, root vector rows, field 0 = prop id
  Data/Payload/BakeMe/
    Animation/CaeAdvanced/<phase><entrance>.adefs
    Animation/CaeAdvanced/<phase><entrance>.clips
    Cutscene/CaeAdvanced/<phase><entrance>.jsfb
    Particle/Superstar/<entrance>.jsfb
    Props/<propid>_<name>/*.{mcd,mtls,dds}
  Manual Install/BakeMe/        byte-identical copy of Data/Payload/BakeMe
```

Motion id = two-digit camera phase (`10`..`14`) + five-digit zero-padded entrance id.
Entrance ids in this pack are `856, 864, 905, 907, 908`.

## 3. Format facts reused from existing Aurora tools

No format is re-derived here.

* `.adefs` — `_rev` version-6 wrapper, Oodle or zlib; payload is the sequential
  animation-definition graph parsed by `animation/tools/adefs-payload.js`.
* `.clips` — `animation/tools/clips-layout.js`. Record id is FNV-1a 64 of the
  **lowercased** clip name; `frameValue` is at `0x44`, `fps` at `0x0C`, track
  identifiers at `0xA0`.
* `.jsfb` — FlatBuffer; tables are resolved with `animation/tools/jsfb-append-lib.js`.
  Cutscene root scalars carry the motion id; vector rows carry prop ids.
* `.mcd`, `.mtls`, `.dds` — prop geometry/material/texture assets; presence and hashes
  only, no parsing.
* `EntranceListData.jsfb` — `animation/tools/entrance-list-inspect.js`; section 1 rows
  carry an entrance id in field 0 and an SDB name id in field 2.
* `ENG.sdb` — `animation/tools/sdb-read.js`.

## 4. Validation rules

| Code | Severity | Rule |
|---|---|---|
| E001..E002 | error | payload / Animation tree missing |
| E003..E005 | error | manifest missing, hash mismatch, unlisted payload file |
| E006..E008 | error | the two payload copies differ or are not tree-identical |
| E009..E010 | error | entrances.json ↔ motion bases mismatch |
| E011..E012 | error | prop id ↔ prop directory / prop_records row mismatch |
| E013..E014 | error | ADefs decode failure, clip name not in paired `.clips` |
| E015..E016 | error | missing / unparseable Cutscene registration |
| E017..E020 | error | motion / prop / particle id collision with stock |
| W001..W002 | warning | extra prop directory / prop_records row |
| W003 | warning | a referenced clip is longer than its state end frame (informational) |
| W004 | warning | clip record not referenced by the paired ADefs |
| W005 | warning | ADefs joint name absent from the clips track set |
| W006 | warning | state name does not carry the entrance id |
| W007 | warning | shared clip id differs between variants |
| W008 | warning | camera phase set incomplete |
| W009..W010 | warning | cutscene jsfb motion id / unknown prop reference |
| W011 | warning | entrance slot id already present in stock `EntranceListData.jsfb` |
| W012 | warning | entrance slot id present in stock `CutsceneNoRegistry.jsfb` |
| W013..W014 | warning | baseline validator error / failure |
| W015 | warning | body clip (`*_m`) does not equal state end + 1 |
| W016 | warning | two clip names hash to the same record id (case variants) |

`ok = errors == 0`. Warnings are reported anomalies; they do not fail the pack.

## 5. Cross-checks performed per motion

1. Decode the ADefs and parse the payload; independently decode the wrapper with
   `adefs_variant_report.decodeEnvelope` and compare payload hashes.
2. Parse the paired `.clips`; resolve every ADefs clip name to a record id.
3. Duration: body clips (`*_m`) must equal the state end frame + 1. Camera/facial
   clips are reported when they differ, because they are not duration-invariant.
4. Bone set: the 18 `J_*` joint names in the ADefs are hashed with FNV-1a 64 as written
   and must appear in the clips track-identifier set.
5. State names must carry the entrance id.
6. Group the five camera phases per entrance and check completeness and shared-record
   identity.

## 6. Append vs replace classification

* A stock reference tree is required for this classification.
* Motion ids, particle ids and prop ids are **appends** when absent from the reference.
* Prop asset-map rows are **appends**; the installer merges new rows and refuses
  conflicts.
* Entrance slot ids are **collisions** when the id already exists in the stock
  `EntranceListData.jsfb`, regardless of the `CutsceneNoRegistry.jsfb` result.
* Same-name file copies are overwrite-with-backup, but a stock tree has no same-name
  motion/prop files for this pack.

## 7. Output

JSON report with: inventory, manifest, copies, entrances, props, motions, variants,
cutscene, collisions, baseline. `--json <path>` writes the same report to disk.
