# RECON — `realistic-tables`

**Item:** Realistic Tables (prop replacement pack, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\Realistic Tables\BakeMe_NewTable\Props\0005_table\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files and hashes

SHA-256 from the files; full list in
`.local/addons-analysis/realistic-tables/input-hashes.txt`.

| File | Bytes | SHA-256 (first 16) | vs stock v116 |
|---|---:|---|---|
| `0005_PropConfig.jsfb` | 3 504 | `C9A993F08D138364` | **different** (stock 3 392, +112) |
| `0005_table.mcd` | 3 940 336 | `E0AFDC3B760E1FE5` | **different** (stock 1 673 380) |
| `0005_table.mtls` | 768 | `0B3D238FD3B11BED` | identical |
| `0005_table.ycl` | 368 | `7BAD0CA8861ED7FE` | identical |
| `havok\Table_01.hkt` | 14 548 | `1AEBB5D643C3463B` | identical |
| `havok\Table_02.hkt` | 14 548 | `28330C2BAA79EA22` | identical |
| `havok\Table_03.hkt` | 91 048 | `E9FE7C45A9AED41C` | **different** (stock 44 316) |
| `Textures\design_color.dds` | 1 398 256 | `E908FC58E944915F` | identical |
| `Textures\design_nrm.dds` | 1 398 276 | `D203D6F7A423D4F0` | identical |

Stock reference: `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Props\0005_table`
(same nine filenames).

## 2. Classification

* **Prop replacement package:** one folder, `Props\0005_table`, replacing stock
  prop id **5** (`TABLE` / "0005_table").
* No code, no SDB, no plugin. The DDS/mtls/ycl are the stock files; only the
  model, the prop config and one collision file are new.

## 3. Existing Aurora capability used

| Need | Module |
|---|---|
| PropAssetMap record + field names | `animation/tools/aurora-formats/propmaps.js` (`Asse`, fields prop_id/name/mdl/mtls/prop_config/ycl/textures/havok) |
| Path-hash → path dictionary | `cak-foundry/app/data/cak-known-paths.json` (393 431 entries) |
| PropConfig JSFB header/root | `animation/tools/aurora-formats/jsfb.js` |
| MTLS materials/properties | `animation/tools/aurora-formats/mtls.js` |
| DDS header | `animation/tools/aurora-formats/dds-meta.js` |
| MCD header/parts | `animation/tools/mcd-2k26.js` |
| HKT tag-file map | `animation/tools/hkt-2k26.js` (same framing documented in `addons/havok-blender-addon-v3-0-9/SPEC.md`) |
| Existing prop checks | `animation/tools/prop-dependency-check.js` (filename-prefix presence only) |

## 4. Measured chain (evidence)

`PropsData_AssetMap.jsfb` record for prop id 5, name `0005_table`, has six 64-bit
path-hash links that resolve in the known-path dictionary:

| Field | Hash | Resolves to |
|---|---|---|
| 4 `mdl` | `0x313B631B517FDC39` | `Props/0005_table/0005_table.mcd` |
| 5 `mtls` | `0x823C9E6B1E3B175F` | `Props/0005_table/0005_table.mtls` |
| 6 `prop_config` | `0xFAEEB4256B8B74FF` | `Props/0005_table/0005_PropConfig.jsfb` |
| 7 `ycl` | `0xDE78BF1BB39F54D5` | `Props/0005_table/0005_table.ycl` |
| 8 `textures` | `0x632966EBEF6B3363` | `Props/0005_table/Textures` (**directory**) |
| 9 `havok` | `0xCBB911E8C04DB9B4` | `Props/0005_table/havok` (**directory**) |
| 11 `render_hash1` | `0xB9DCE436B1494781` | `UI/Assets/CommonUI/Icons/Weapons/table/Table_table_0005_preview.dds` |
| 12 `render_hash2` | `0xA17960C10C694406` | `UI/Assets/CommonUI/Icons/Weapons/table/Table_table_0005_wheel.dds` |

MTLS: one material `design` (shader `t_BRDF`) with texture stems
`design_color` and `g_nrmMap` `design_nrm`; their `@ref` hashes resolve to
`Props/0005_table/Textures/design_color.dds` and `.../design_nrm.dds`.
MCD: `MCD!` version 4, two `MDL!` chunks, part `design:skinned` (matches the
MTLS material).
PropConfig: identifier `Conf`, 15 root fields; strings include `RB_root`,
`RB_bone02..07` (stock) / `RB_bone06..15` (pack) and five `Play_sfx_table_*`
sound events.
HKT: SDK `20250100` tag files; stock and pack have three files, only `Table_03`
changes (`DATA` 29 364 → 69 156 B, `TBDY` 2 768 → 3 452 B, sdk same).

## 5. Files produced

`src/prop_package_check.js`, `tests/prop_package_check.test.js`, and the four
documents. Evidence: `check-report.json`, `node-test.txt`, `input-hashes.txt`
under `.local/addons-analysis/realistic-tables/`.
