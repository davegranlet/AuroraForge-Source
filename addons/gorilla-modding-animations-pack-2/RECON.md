# RECON — Gorilla Modding - Animations Pack 2

**Item:** `gorilla-modding-animations-pack-2` (queue tier T0, `format-or-assets`)
**Worker:** W9, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Gorilla Modding - Animations Pack 2\`
**Evidence:** `.local/addons-analysis/gorilla-modding-animations-pack-2/`

## 1. Inventory

The input root contains one nested pack folder. Measured with `Get-ChildItem -Recurse -File -Force`:

| Measure | Value |
|---|---|
| Files | 349 |
| Total size | 177.08 MB |
| Unique SHA-256 hashes | 160 |
| Payload files (`Data\Payload\BakeMe`) | 168 |
| Second payload copy (`Manual Install\BakeMe`) | 168 (byte-identical) |
| Installer / top-level files | 13 |

| Extension | Files | Bytes |
|---|---:|---:|
| `.dds` | 152 | 117,643,080 |
| `.jsfb` | 53 | 184,110 |
| `.clips` | 50 | 59,081,072 |
| `.adefs` | 50 | 153,558 |
| `.mcd` | 16 | 8,479,968 |
| `.mtls` | 16 | 85,336 |
| `.cmd` | 3 | 3,334 |
| `.json` | 3 | 27,001 |
| `.txt` | 3 | 2,957 |
| `.cs` | 2 | 6,834 |
| `.ps1` | 1 | 12,878 |

No `.cak`, `.sdb`, game executables or CAK containers are present. The pack is pure BakeMe
payload plus an installer.

## 2. Pack layout

```
Gorilla Modding - Animations Pack 2/
  START HERE.txt
  Data/
    entrances.json          5 entrance declarations
    prop_ids.json           8 prop ids
    payload_checks.json     168-entry SHA-256 manifest
    prop_records.jsfb       8 prop rows for the shared asset map
    tribute_copy_installer.ps1
    entrance_props.cs       prop-DB merge helper (evidence only)
    modern_folder_picker.cs folder picker helper (evidence only)
    Payload/BakeMe/         168 files (the reviewed payload)
  Manual Install/BakeMe/    168 files (byte-identical copy)
  Easy Install/INSTALL ENTRANCES.cmd
  Manual Install/REGISTER PROPS IN GAME.cmd, READ ME FIRST.txt
  Instructions/TRIBUTE SLOT SETUP.txt
  Restore Backup/RESTORE BACKUP.cmd
```

`Data\Payload\BakeMe` and `Manual Install\BakeMe` are byte-identical tree-for-tree
(168/168 files, same SHA-256). The installer consumes `Data\Payload\BakeMe`.

## 3. Motion content

* 25 `.adefs` + 25 `.clips` pairs in `Animation\CaeAdvanced`.
* 25 `.jsfb` registration files in `Cutscene\CaeAdvanced`.
* 1 particle bank `Particle\Superstar\0864.jsfb`.
* 5 declared entrances × 5 camera phases (`10`..`14`) = 25 motion ids:

| Entrance id | Name | Characters | Actor | Motion ids |
|---:|---|---:|---|---|
| 856 | Shawn Michaels - Zip Line | 1 | Single | 1000856, 1100856, 1200856, 1300856, 1400856 |
| 864 | Alberto Del Rio - WWE 13 Car | 1 | Single | 1000864, 1100864, 1200864, 1300864, 1400864 |
| 905 | Team Xtreme | 3 | Trio | 1000905, 1100905, 1200905, 1300905, 1400905 |
| 907 | JBI - Falling Entrance | 1 | Single | 1000907, 1100907, 1200907, 1300907, 1400907 |
| 908 | John Cena - Military Jeep | 1 | Single | 1000908, 1100908, 1200908, 1300908, 1400908 |

## 4. Props

`prop_ids.json` lists 8 ids: `9475, 9476, 9477, 9478, 9492, 9493, 9494, 9496`.
Each has a `Props\<id>_<name>\` directory with `.mcd`, `.mtls` and texture `.dds` files.
`prop_records.jsfb` contains 8 rows whose field 0 ids match `prop_ids.json` exactly.

## 5. Installer behaviour (read-only analysis of the supplied `.ps1`)

* Verifies the 168-entry `payload_checks.json` manifest (count + SHA-256) before copying.
* Allows only individually numbered motion, particle and per-prop asset paths; a raw
  `Props\PropsData\PropsData_AssetMap.jsfb` in the payload is rejected.
* Merges `prop_records.jsfb` into the destination `Props\PropsData\PropsData_AssetMap.jsfb`:
  new ids are appended, conflicting ids abort, existing rows are preserved byte-identically.
* Checks `Cutscene\CutsceneNoRegistry.jsfb` for the five entrance ids; a slot used by
  different files aborts the install. It does **not** check `Entrances\EntranceListData.jsfb`.
* Backs up replaced files under `Gorilla Backups\<timestamp>-<guid>\originals`, writes a
  receipt, and supports restore. Identical files are skipped; every copy is hash-verified.

## 6. Dependencies

* TRIBUTE 1.7.1 or newer, a BakeMe folder, and SDB for entrance names (per the pack's own
  instructions). No game launch, no CAK, no SDB file is shipped in this pack.

## 7. Evidence

* `file-hashes.json` — all 349 files with size and SHA-256.
* `pack-integrity-report.json` — full validator output.
* `motion-pack-validate.json` — baseline output of the existing motion pack validator.
* `probe-*.js`, `probe-all.json` — read-only analysis probes.
