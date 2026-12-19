# PROVENANCE — Gorilla Modding - Animations Pack 2

**Item:** `gorilla-modding-animations-pack-2`
**Worker:** W9, 2026-11-10 (America/New_York)

## Sources read (read-only)

| Source | Files | Purpose |
|---|---|---|
| `D:\Addons-Torip\decompile\Gorilla Modding - Animations Pack 2\` | 349 files, 177.08 MB | inventory, hashes, format classification |
| `Data\START HERE.txt`, `Instructions\TRIBUTE SLOT SETUP.txt`, `Manual Install\READ ME FIRST.txt` | 3 text files | declared entrances, ids, install model |
| `Data\entrances.json`, `Data\prop_ids.json`, `Data\payload_checks.json` | 3 JSON files | declarations and the pack's own hash manifest |
| `Data\prop_records.jsfb` | 1 file | prop id donor rows |
| `Data\tribute_copy_installer.ps1`, `Data\entrance_props.cs`, `Data\modern_folder_picker.cs` | 3 source files | installer behaviour only; no code copied |
| `Data\Payload\BakeMe\**` and `Manual Install\BakeMe\**` | 168 files each | ADefs/CLIPS/JSFB/prop analysis |
| Reference `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` | `Animation\CaeAdvanced`, `Cutscene\CaeAdvanced`, `Cutscene\CutsceneNoRegistry.jsfb`, `Entrances\EntranceListData.jsfb`, `Props\PropsData\PropsData_AssetMap.jsfb`, `Sdb\ENG.sdb` | stock collision checks |

Every input file was hashed before use. Full hash list:
`.local/addons-analysis/gorilla-modding-animations-pack-2/file-hashes.json`.

## What was learned

* The pack is a BakeMe payload (25 motion pairs, 25 cutscene registrations, one particle
  bank, 8 props) plus an installer; no CAK/SDB/game binaries.
* The pack's own 168-entry manifest matches the payload; the two shipped payload copies
  are byte-identical.
* Motion ids, particle ids and prop ids are appends against the stock reference.
* The five entrance slot ids collide with existing rows in the stock
  `EntranceListData.jsfb` (MURPHY, NATOLI, PAT, PATRICIA, PATRICK); the installer only
  checks `CutsceneNoRegistry.jsfb`, which does not contain them.
* The ADefs/CLIPS pairs are structurally consistent: 0 missing clip references, 0 body
  clip duration mismatches, 18/18 joint names resolve into the clips track set.
* Anomalies: case-variant clip-name hash collisions, orphaned clip records, and
  camera/facial clips longer than the state end frame. Details in `REPORT.md` §6.

## What was written

| Path | Content |
|---|---|
| `addons/gorilla-modding-animations-pack-2/src/pack_integrity_validate.js` | our validator |
| `addons/gorilla-modding-animations-pack-2/tests/pack_integrity_validate.test.js` | our tests |
| `addons/gorilla-modding-animations-pack-2/RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md` | our documentation |
| `.local/addons-analysis/gorilla-modding-animations-pack-2/` | evidence: hashes, validator report, baseline report, read-only probes |

## Cleanroom confirmation

* **No code, strings, assets or binaries from the input were copied** into `src/` or
  `tests/`. The validator reuses Aurora's existing readers and contains no pack literals.
* **Nothing was ingested, converted, baked or redistributed.** No CAK, SDB, JSFB, MCD,
  DDS or PROP file from the input exists in the repository.
* **The input tree was opened read-only.** No file under `D:\Addons-Torip\decompile` was
  written, moved, renamed or deleted.
* **No game launch.** No writes to the installed game, `mods`, `sound` or the live CAK.
* **No git commit or push.** No secrets printed.
* **3-Series only.** No 2-Series change is proposed; this is analysis tooling.

## Evidence

* `.local/addons-analysis/gorilla-modding-animations-pack-2/pack-integrity-report.json`
* `.local/addons-analysis/gorilla-modding-animations-pack-2/motion-pack-validate.json`
* `.local/addons-analysis/gorilla-modding-animations-pack-2/file-hashes.json`
* `.local/addons-analysis/gorilla-modding-animations-pack-2/probe-all.json`
