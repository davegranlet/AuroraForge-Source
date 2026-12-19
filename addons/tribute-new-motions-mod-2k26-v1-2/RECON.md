# RECON — `tribute-new-motions-mod-2k26-v1-2`

**Item:** TRIBUTE New Motions Mod 2K26 v1.2 (animation content pack, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE New Motions Mod 2K26 v1.2\TRIBUTE New Motions Mod 2K26 v1.2\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Contents and hashes

86 files, all under `BakeMe\`; full SHA-256 list in
`.local/addons-analysis/tribute-new-motions-mod-2k26-v1-2/input-hashes.txt`.

| Group | Count | Notes |
|---|---:|---|
| `Animation\CaeAdvanced\<id>.adefs` | 25 | Oodle `_rev` v6 wrapper, sequential v1 payload |
| `Animation\CaeAdvanced\<id>.clips` | 25 | one paired file per id |
| `Cutscene\CaeAdvanced\<id>.jsfb` | 25 | per-motion registration table |
| `Cutscene\CutsceneAssembly\<motion>.jsfb` | 5 | `1472`..`1476` |
| `Cutscene\CsaDatabase.jsfb`, `CdefDatabase.jsfb`, `CutsceneNoRegistry.jsfb` | 3 | shared databases |
| `Particle\Superstar\<id>.jsfb` | 3 | `1107`, `1475`, `1476` |

Motion ids: five camera variants (`10`, `11`, `12`, `13`, `14`) for each of five
motions **1472–1476**, e.g. `1001472`, `1101472`, … `1401476`.

## 2. Sample `.adefs`

`1001472.adefs`: Oodle wrapper, payload 27 874 B, **sequential v1** (`epyt` v1),
1 636 arguments, 11 definitions, 41 events. Each definition has exactly one
state; state names are `1472_<n>_...`; each state carries two clip names
(e.g. `1388_a_00_wm`) and a node end frame. This is the grammar
`animation/tools/adefs-payload.js` supports; the project variant from the
previous item (`epyt` v0/`jorp`) is **not** used here.

## 3. Sample `.clips`

`1001472.clips`: 63 624 B, 8 records, ids are FNV-1a64 of the lowercased clip
name (`clips-layout.clipNameId`, e.g. `273_a_00_M_facial` →
`0xC93E7DDB8B7141E1`), 60 fps, frame values 401 for that sample. Across the pack:
229 unique clip ids, frame values 1–1 425.

## 4. Registration

* Per-motion `Cutscene\CaeAdvanced\<id>.jsfb` (`Tabl`, 22 records) maps state
  names to clip paths (`Animation/Entrance/1388_.../...animdef`, `.yma`) and
  carries the animation name.
* `Cutscene\CutsceneAssembly\<motion>.jsfb` (`Scen`, 5 records) lists
  `Cutscene/CaeAdvanced/{10..14}<motion>.xcdef` plus stage names
  (`RingIn`, `Ring`, `Ramp`, `Stage`, `Intro`).
* Databases vs v116 stock:
  * `CsaDatabase.jsfb` 3 631 → 3 636 records, **5 added, 0 changed**;
  * `CutsceneNoRegistry.jsfb` 2 353 → 2 363, **10 rows inserted at index 768**,
    existing rows preserved in order (index shift only);
  * `CdefDatabase.jsfb` +500 B, 0 record-vector rows (nested structure).
* No id collisions: the v116 tree has 8 448 `CaeAdvanced` adefs ids and none of
  the pack ids. The pack is **append-only** by id.

## 5. Measured anomalies (validator output)

* 5 state clip references resolve to no record in the paired `.clips`:
  `1403_00_o5009_1`, `1403_05_o5009_1`, `1403_10_o5009_1`, `1403_15_o5009_1`,
  `1403_20_o5009_1` (one per `*1476` variant).
* 3 shared clip ids differ in content between neighbouring camera variants
  (`1101472`/`1101473`, `1201472`/`1201473`).

## 6. Tooling reused

`animation/tools/adefs-file.js` + `adefs-payload.js` (decode/parse),
`clips-layout.js` + `clips-tool.js` (parse/rebuild/FNV ids),
`diff-jsfb-tables.js` + `jsfb-field-editor.js` (JSFB census/diff).

Evidence under `.local/addons-analysis/tribute-new-motions-mod-2k26-v1-2/`:
`validate.json`, `pairs.json`, `adefs-1001472*.json`, `node-test.txt`,
`diff-*.json`, round-trip rebuilds.
