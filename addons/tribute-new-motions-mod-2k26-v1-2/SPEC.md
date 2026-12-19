# SPEC — motion pack import contract

**Item:** `tribute-new-motions-mod-2k26-v1-2`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `validate.json`, round-trip commands in `REPORT.md`.

---

## 1. Pack model

A motion pack is a `BakeMe\` overlay with three parts:

```
Animation\CaeAdvanced\<id>.adefs     animation definition DB (sequential v1, Oodle wrapper)
Animation\CaeAdvanced\<id>.clips     clip records (FNV-1a64 ids, 60 fps)
Cutscene\CaeAdvanced\<id>.jsfb       per-motion registration table
Cutscene\CutsceneAssembly\<motion>.jsfb  camera/stage assembly rows
Cutscene\CsaDatabase.jsfb            shared: one row per motion
Cutscene\CutsceneNoRegistry.jsfb     shared: registry rows (two per motion here)
Cutscene\CdefDatabase.jsfb           shared: nested definition data
Particle\Superstar\<id>.jsfb         optional per-motion particle registration
```

One **motion** is a group of camera variants: `10<id>`, `11<id>`, `12<id>`,
`13<id>`, `14<id>`. This pack covers motions `1472`–`1476`.

## 2. Linkage rules

| Link | Expression |
|---|---|
| `.adefs` state → clip | state node holds the clip **name**; the `.clips` record id is **FNV-1a64 of the lowercased name** (`clips-layout.clipNameId`). A name must have exactly one record in the paired `.clips`. |
| `.adefs` state → frame range | node end-frame field (`2027243719`) and clip `frameValue` are both present; they are **not** required to be equal (a state can mix body and shorter facial clips). Reported as information, not an error. |
| `.adefs` id → registration | `Cutscene\CaeAdvanced\<id>.jsfb` must exist for every animation id. |
| motion → assembly | `Cutscene\CutsceneAssembly\<motion>.jsfb` references `Cutscene/CaeAdvanced/{10..14}<motion>.xcdef`; all five variants must exist. |
| shared DB rows | `CsaDatabase` gets one row per motion (append); `CutsceneNoRegistry` gets two rows per motion (insert); `CdefDatabase` gets nested data. |
| append-only | a pack id must not already exist in the reference `Animation\CaeAdvanced` tree; existing rows in shared databases must be preserved (no changed records, only added). |

## 3. Validator contract

`src/motion_pack_validate.js validate <BakeMe folder> [--reference <extract \Root>] [--oodle <oo2core dll>]`

Checks and codes:

| Code | Check |
|---|---|
| `E001` | missing `Animation` folder |
| `E002` | `.adefs` without paired `.clips` |
| `E003` | ADefs decode/parse failure |
| `E004` | `.clips` parse failure |
| `E005` | duplicate record id inside a `.clips` |
| `E006` | missing `Cutscene/CaeAdvanced/<id>.jsfb` |
| `E007` | reference `Animation/CaeAdvanced` missing |
| `E008` | pack id already exists in the reference tree (not append-only) |
| `W001` | same clip id with **different content** across variants |
| `W002` | state name does not carry the motion id |
| `W003` | clip name referenced by a state is absent from the paired `.clips` |
| `W004` | incomplete camera-variant group |
| `W005` | (informational) |

Output is JSON: per-motion rows (states, clip refs, missing names, frame summary),
clip census (`files`, `uniqueIds`, `missingClipRefs`), registration counts,
id collisions, warnings/errors. Fail-closed: any `E*` makes `ok:false`.
The tool never writes an `.adefs`, `.clips` or `.jsfb`.

## 4. Round-trip results (unchanged bytes survive)

| Format | Operation | Result |
|---|---|---|
| `.adefs` payload | `parsePayload` → `serializePayload` (existing modules) | **27 874 → 27 874 B, byte-identical** (sample `1001472`) |
| `.clips` | `clips-tool.js rebuild` | **63 624 B in/out, SHA-256 identical** (`B13FA62835F4E1DC…`) |
| `.jsfb` | `jsfb-field-editor` zero-change write | **3 012 B in/out, byte-identical** (`1001472.jsfb`) |

The validator performs no writes; these round-trips prove the readers used by
the checks do not reinterpret bytes.

## 5. Known limits

* `.clips` group90/group78 payloads are counted, not decoded (existing
  `clips-tool` boundary); motion quality cannot be validated here.
* The frame relation between a state and its clips is not asserted as equality;
  no timing rewrite is performed.
* `CdefDatabase` has no record vector in the existing reader; the pack's +500 B
  is detected only as a file-level delta, not row-level.
* Registration rows themselves are not field-decoded: the validator proves the
  files exist, the ids are append-only and the database deltas are additions;
  it does not prove the engine will show the motion.
* Particle `Superstar` rows are counted only.
