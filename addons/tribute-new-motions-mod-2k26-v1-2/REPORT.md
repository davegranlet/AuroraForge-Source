# REPORT — `tribute-new-motions-mod-2k26-v1-2`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — `implement` (import validator); content stays out of the repo.

---

## 1. What the pack contains

86 files under `BakeMe\`:

| Group | Count |
|---|---:|
| `Animation\CaeAdvanced\<id>.adefs` | 25 |
| `Animation\CaeAdvanced\<id>.clips` | 25 |
| `Cutscene\CaeAdvanced\<id>.jsfb` | 25 |
| `Cutscene\CutsceneAssembly\<motion>.jsfb` | 5 |
| shared `CsaDatabase` / `CdefDatabase` / `CutsceneNoRegistry` | 3 |
| `Particle\Superstar\*.jsfb` | 3 |

Motions **1472–1476**, each with five camera variants (`10`–`14`), e.g.
`1001472`…`1401476`.

* `.adefs`: Oodle `_rev` v6 wrapper, **sequential v1** payload (`epyt` v1); the
  sample has 11 definitions / 41 events, one state per definition, state names
  like `1472_0_0_0_0`, clip names like `1388_a_00_wm`.
* `.clips`: 8–19 records per file, 60 fps, frame values 1–1 425; **229 unique
  ids** pack-wide; ids are FNV-1a64 of the lowercased clip name.
* `.jsfb`: per-motion table (`Tabl`), assembly rows (`Scen`) referencing
  `Cutscene/CaeAdvanced/{10..14}<motion>.xcdef`, plus shared DB deltas.

## 2. How registration works / append or replace

* Every motion id has its own `Cutscene\CaeAdvanced\<id>.jsfb`; all 25 present.
* `CutsceneAssembly\<motion>.jsfb` groups the five camera `.xcdef` references.
* Shared databases are **append-only** vs v116 stock:
  * `CsaDatabase` **+5 records, 0 changed** (one per motion);
  * `CutsceneNoRegistry` **+10 rows inserted at index 768**, existing rows
    preserved in order;
  * `CdefDatabase` +500 B nested (no record vector in our reader).
* **No id collisions** with the reference tree (8 448 `CaeAdvanced` adefs ids
  checked) — the pack appends new ids.

## 3. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| ADefs decode/parse | integrate-existing | `adefs-file`, `adefs-payload` |
| Clips parse + FNV ids | integrate-existing | `clips-layout`, `clips-tool` |
| JSFB census/diff | integrate-existing | `diff-jsfb-tables`, `jsfb-field-editor` |
| Import validator (ids, pairs, frames, registration, append-only) | **implement** | `src/motion_pack_validate.js` |
| Motion content ingestion/conversion | **not attempted** — third-party choreography | — |
| Copying any pack file | **decline** | — |

## 4. Validator scope

`validate <BakeMe> [--reference <extract \Root>] [--oodle <dll>]` →

* per motion: `.adefs`/`.clips` pair present, decode+parse, state count, clip
  reference resolution by FNV id, missing clip names, frame summary;
* per `.clips`: duplicate id detection; cross-variant shared ids (warn only when
  content differs);
* registration: per-motion JSFB exists, camera groups complete, DB files present;
* append-only: no id already in the reference tree;
* JSON report, fail-closed (`ok:false` on any `E*`), never writes.

Measured on the supplied pack: **ok:true**, 0 errors, 8 warnings:

* 5 × `W003` — `*1476` variants reference `1403_<nn>_o5009_1` clips not shipped
  in the paired `.clips` (one per variant);
* 3 × `W001` — clip ids `0x9505AF6E…`, `0xF24DF47C…`, `0x30EAB087…` differ
  between `1101472`/`1101473` and `1201472`/`1201473`.

Counts: 25 motions files, 25 clips, 229 unique clip ids, 33 cutscene JSFBs,
0 id collisions, 0 missing per-motion registration.

## 5. Round-trip results

| Format | Operation | Result |
|---|---|---|
| `.adefs` payload | parse → serialize (existing modules) | **27 874 → 27 874 B, identical** |
| `.clips` | `clips-tool.js rebuild` | **63 624 B in/out, identical SHA** |
| `.jsfb` | zero-change field-editor write | **3 012 B in/out, identical** |

The validator itself never writes; these checks prove the readers used by the
validation do not alter bytes.

## 6. Test command and result

```
node --test addons/tribute-new-motions-mod-2k26-v1-2/tests/motion_pack_validate.test.js
```

With `AURORA_ADDONS_INPUT`, `AURORA_2K26_EXTRACT` (ending `\Root`),
`AURORA_OODLE_DLL`:

```
tests 4
pass 4
fail 0
cancelled 0
skipped 0
```

Exit 0 (`…/.local/addons-analysis/tribute-new-motions-mod-2k26-v1-2/node-test.txt`),
real-pack test ≈ 5.6 s. Without env vars the real test skips; pure tests still
cover motion grouping, the FNV id rule and a missing-`Animation` folder
(`pass 3, skipped 1`, exit 0, verified).

## 7. Gaps

1. `.clips` motion payload (group78/group90) is counted, not decoded; quality and
   pose fidelity cannot be validated offline.
2. State↔frame relation is reported, not asserted; no timing normalization.
3. `CdefDatabase` has no record-vector decode in the existing reader — only a
   file delta is measured.
4. Registration rows are not field-decoded; file presence + append-only delta is
   proven, engine visibility is not.
5. The five missing `1403_*_o5009_1` clip references are a real pack anomaly; the
   validator reports them but cannot say whether the game falls back or fails.

## 8. Lead hand-off (3-Series only)

* No shared files touched. Queue note: *“motion pack: adefs+clips pairs, per-motion
  JSFB + assembly, DB rows appended; validator added, no content imported.”*
* Suggested use: run the validator on any user-authored motion pack before
  baking; treat `W003` missing clips and `W001` differing ids as blockers for
  that user, not for the base pack.
* For ingestion, the next real task is a motion-content importer/merger
  (ids/timing/clip wiring) — this item proves the id and pairing contract only.
* 2-Series is bug-fix-only; any app integration is 3-Series.

## 9. Rules compliance

* Input read-only; all 86 files hashed before use.
* No `.adefs`, `.clips`, `.jsfb` or motion content copied into the repository;
  scratch decodes/rebuilds live under `.local/addons-analysis/<slug>/`.
* No game launch, game/mods/sound/CAK writes, or git operations.
* Only this slug's folder and the `.local` evidence folder were written.

**Next step (owner):** none required. Use the validator command in §6 against any
new motion pack; authorise a content importer only if ingestion is wanted.
