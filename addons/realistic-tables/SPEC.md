# SPEC — prop replacement chain and package validator

**Item:** `realistic-tables`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `check-report.json`, measurements in `REPORT.md`.

---

## 1. What this pack is

A replacement for prop **id 5** (`TABLE`, folder `0005_table`). It ships the
prop folder the game already expects:

```
Props\0005_table\
  0005_PropConfig.jsfb      prop gameplay/rigid-body config   (MODIFIED)
  0005_table.mcd            model container                    (MODIFIED)
  0005_table.mtls           material list                      (stock copy)
  0005_table.ycl            cloth/collision helper             (stock copy)
  havok\Table_01.hkt        collision                        (stock copy)
  havok\Table_02.hkt        collision                        (stock copy)
  havok\Table_03.hkt        collision                        (MODIFIED)
  Textures\design_color.dds diffuse                          (stock copy)
  Textures\design_nrm.dds   normal                             (stock copy)
```

It is not a new prop, not a prop-set row and not an SDB change: the stock
`PropsData_AssetMap` entry for id 5 already points at these names.

## 2. The chain and how each link is expressed

```
PropsData_AssetMap.jsfb  record (prop_id=5, prop_name="0005_table")
  f4  mdl          u64 path-hash ──► Props/0005_table/0005_table.mcd
  f5  mtls         u64 path-hash ──► Props/0005_table/0005_table.mtls
  f6  prop_config  u64 path-hash ──► Props/0005_table/0005_PropConfig.jsfb
  f7  ycl          u64 path-hash ──► Props/0005_table/0005_table.ycl
  f8  textures     u64 path-hash ──► Props/0005_table/Textures/   (directory)
  f9  havok        u64 path-hash ──► Props/0005_table/havok/      (directory)
  f11 render_hash1 u64 path-hash ──► UI/.../Table_table_0005_preview.dds
  f12 render_hash2 u64 path-hash ──► UI/.../Table_table_0005_wheel.dds

0005_table.mtls
  material "design"  colorMap="design_color"  ──► Textures/design_color.dds
                     g_nrmMap="design_nrm"    ──► Textures/design_nrm.dds
                     @ref hashes              ──► the same two DDS paths

0005_table.mcd
  part "design:skinned" ── must exist for MTLS material "design"

0005_PropConfig.jsfb
  RB_root / RB_boneNN  ── rigid-body names used by the prop's break behaviour
  Play_sfx_table_*     ── sound events (names, not paths)
```

* **By 64-bit path hash:** the eight AssetMap links and the MTLS `@ref`
  texture links. Hashes are stored little-endian; they resolve through the
  project's `cak-known-paths.json`.
* **By string + filename convention:** MTLS `colorMap`/`g_nrmMap` values are
  texture *stems* resolved inside the prop's `Textures` directory.
* **By directory membership:** the AssetMap points at the `Textures` and
  `havok` **directories**, so the individual DDS/HKT names inside are not in the
  hash chain. The engine finds them by the filenames/indices it expects.
* **By object graph:** PropConfig itself carries no file paths; it is the
  payload referenced by f6 and describes rigid bodies and sound events.

## 3. What must match stock for a replacement to load

| Must match | Why | Failure if wrong |
|---|---|---|
| Folder `Props\0005_table\` | the AssetMap hashes are **path preimages**; a folder rename changes every hash | all six links dangle; prop is invisible or replaced by the default |
| Exact filenames `0005_table.mcd/.mtls/.ycl`, `0005_PropConfig.jsfb` | same reason (hash preimages) | link dangles |
| Prop id 5 / name `0005_table` in the AssetMap row | the row selects the prop; the pack does not ship the AssetMap | row continues to point at old paths |
| MTLS material name set (`design`) | MCD part names must cover them | model renders untextured / fallback material |
| Texture stems `design_color`, `design_nrm` and their `.dds` names | MTLS strings and `@ref` hashes | missing texture, default checker/black |
| DDS format/dimensions compatible (1024×1024, 11 mips here) | engine/sampler assumptions | texture load failure or wrong appearance |
| `havok` directory with the expected file set (`Table_01..03.hkt`) | collision is referenced per directory; filenames/index order are engine expectations | missing/extra collision may be ignored or fail the prop |
| PropConfig rigid-body names consistent with the MCD | break behaviour binds bodies to bones/parts | pieces do not break, or break bodies fall back |

### What this pack actually changes

Only three files differ from stock:

| File | Stock | Pack | Meaning |
|---|---|---|---|
| `0005_table.mcd` | 1 673 380 B | 3 940 336 B | new table mesh (more geometry) |
| `0005_PropConfig.jsfb` | 3 392 B | 3 504 B (+112) | rigid bodies 7 → 11 names: removes `RB_bone02..05`, adds `RB_bone08..15` (net +4; 4 × 28 B = +112) |
| `havok\Table_03.hkt` | 44 316 B | 91 048 B | more collision (`DATA` +39 792 B, `TBDY` +684 B) |

The DDS and MTLS are the **stock** artwork/materials; the "realistic" change is
geometry + break-body layout + collision.

## 4. Aurora capability

| Capability | State |
|---|---|
| Read PropAssetMap, resolve path hashes | exists (`propmaps.js`, `cak-known-paths.json`) |
| Read MTLS materials/texture properties | exists (`mtls.js`) |
| Read DDS header | exists (`dds-meta.js`) |
| Read MCD header/parts | exists (`mcd-2k26.js`, header/parts only) |
| Read HKT tag map | exists (`hkt-2k26.js`; framing in `havok-blender-addon-v3-0-9/SPEC.md`) |
| Prop **package** validation | **missing until this item** (`prop-dependency-check.js` is filename-prefix presence only) |
| Build/merge a prop into a BakeMe | only via `cak-foundry` bake of an already-correct folder; no prop writer |
| Author/edit MCD geometry | **missing** — no writer; that remains the real gap for original props |

So a user **can** ship their own prop today by copying a correctly named folder
into `BakeMe\Props\...` and baking it — but until now nothing checked the chain.
This item adds that check.

## 5. Validator contract

`src/prop_package_check.js`:

* `check <propFolder> [--stock <stockFolder>] [--asset-map <PropsData_AssetMap.jsfb>] [--known-paths <json>]`
* Reports `ok`, `errors[]`, `warnings[]`, `info[]`, file categories/counts,
  resolved links, materials, texture stems, rigid bodies, HKT section map and
  optional stock comparison.

| Code | Meaning |
|---|---|
| `E001` | folder not `<4-digit id>_<name>` |
| `E002` | missing required file (`<stem>.mcd/.mtls/.ycl`, `<id>_PropConfig.jsfb`) |
| `E003` | PropConfig unparseable or identifier ≠ `Conf` |
| `E004` | MCD unparseable / bad `MCD!` |
| `E005` | MTLS unparseable / zero materials |
| `E006` | DDS unparseable |
| `E007` | MTLS texture stem has no matching `Textures/<stem>.dds` |
| `E008` | HKT unparseable |
| `E009` | MCD has no part for an MTLS material |
| `E010` | AssetMap row missing for the prop id |
| `E011` | an AssetMap link resolves outside `Props/<folder>/` |
| `E012` | AssetMap name ≠ folder name |
| `E013` | AssetMap check failed |
| `E014` | stock folder missing |
| `E015` | candidate is missing a file that stock has |
| `W010–W015` | no textures/havok, DDS size unreadable, MCD header size mismatch, unknown hash, extra file vs stock |

Fail-closed: any `E*` makes `ok:false`; warnings never hide an error. The tool
never writes to the package.

## 6. Explicitly not claimed

* MCD internal geometry/material binding beyond header and part names (no MCD
  writer, ATEXT not decoded — `mcd-2k26.js` documents this).
* PropConfig field semantics beyond rigid-body names and sound-event strings; the
  numeric property meanings are not established.
* Engine acceptance: a passing report proves the chain is internally consistent
  with stock naming and the extracted AssetMap, not that the game loads it.
* HKT body counts: the validator reports the tag-file section map; it does not
  compare collision body counts inside `TBDY` (Havok class semantics are outside
  this item).
