# REPORT — `realistic-tables`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — chain spec + prop package validator; assets not copied.

---

## 1. What the pack is and what it changes

A replacement for stock prop **id 5** (`TABLE`, folder `0005_table`). Nine files,
same names as stock. **Only three differ**:

| File | Stock → pack | Meaning |
|---|---|---|
| `0005_table.mcd` | 1 673 380 → 3 940 336 B | new, heavier table mesh |
| `0005_PropConfig.jsfb` | 3 392 → 3 504 B (+112) | rigid bodies 7 → 11 names: `RB_bone02..05` removed, `RB_bone08..15` added (4 extra × 28 B) |
| `havok\Table_03.hkt` | 44 316 → 91 048 B | more collision (`DATA` 29 364 → 69 156, `TBDY` 2 768 → 3 452) |

`0005_table.mtls`, `0005_table.ycl`, `Table_01/02.hkt` and both DDS are
**byte-identical stock copies**. The "realistic" change is geometry, break-body
layout and collision, not textures/materials.

## 2. Chain map (how each link is expressed)

`PropsData_AssetMap.jsfb` record (prop 5, name `0005_table`) holds six 64-bit
**path hashes** (u64, little-endian):

| Field | Resolves to |
|---|---|
| f4 `mdl` | `Props/0005_table/0005_table.mcd` |
| f5 `mtls` | `Props/0005_table/0005_table.mtls` |
| f6 `prop_config` | `Props/0005_table/0005_PropConfig.jsfb` |
| f7 `ycl` | `Props/0005_table/0005_table.ycl` |
| f8 `textures` | `Props/0005_table/Textures` (**directory**) |
| f9 `havok` | `Props/0005_table/havok` (**directory**) |
| f11/f12 render | UI preview/wheel DDS outside the prop folder |

Resolution was verified against `cak-foundry/app/data/cak-known-paths.json`
(393 431 entries). Inside the package: MTLS `colorMap="design_color"` /
`g_nrmMap="design_nrm"` resolve to `Textures/<stem>.dds` by **name convention**,
and their `@ref` hashes resolve to the same two DDS paths. MCD part
`design:skinned` must cover the MTLS material `design`. PropConfig carries no
file paths — it is the f6 payload (rigid bodies + `Play_sfx_table_*` events).

**What must match stock:** folder and exact filenames (the hashes are path
preimages), prop id/name in the AssetMap, material name, texture stems and DDS
names/format, the three HKT filenames, and rigid-body naming consistent with the
MCD. A folder/file rename silently dangles every hashed link.

## 3. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| Chain evidence / hash resolution | **integrate-existing** | `propmaps.js`, `cak-known-paths.json` |
| MTLS / DDS / MCD / HKT inspection | **integrate-existing** | `mtls.js`, `dds-meta.js`, `mcd-2k26.js`, `hkt-2k26.js` |
| Prop package validator | **implement** (missing capability) | `src/prop_package_check.js` |
| Prop asset copying / repack | **decline** — author's artwork | — |
| MCD/PropConfig authoring | **not attempted** — no writer; out of scope | — |

## 4. Validator scope

`check <propFolder> [--stock <stockFolder>] [--asset-map <file>] [--known-paths <json>]`

* folder/id naming, required files, PropConfig identifier (`Conf`), MCD magic +
  declared size, MTLS parse + material count, texture-stem ↔ DDS existence, DDS
  parse, MCD-part ↔ material match, HKT tag-map parse, AssetMap row + every hash
  resolving inside the prop folder, and optional stock comparison (missing/extra
  files, changed files, rigid-body delta).
* Fail-closed: any `E*` ⇒ `ok:false`; warnings never mask errors; the tool is
  read-only.
* Not claimed: MCD geometry/material semantics, PropConfig numeric field
  meanings, HKT body counts, engine acceptance.

## 5. Test command and result

```
node --test addons/realistic-tables/tests/prop_package_check.test.js
```

Result (`…/.local/addons-analysis/realistic-tables/node-test.txt`):

```
tests 7
pass 7
fail 0
cancelled 0
skipped 0
```

Exit code 0. Synthetic tests build broken packages (bad folder name, missing
files, bad MCD magic, wrong declared size, stock deltas) in a temp directory;
the real-pack test is gated on `AURORA_ADDONS_INPUT` and `AURORA_2K26_EXTRACT`
and runs against the supplied pack + v116 extract. No machine path is baked in.
Without those variables the same command reports `pass 6, skipped 1` (exit 0),
verified.

## 6. Real-pack result (exact)

```
node addons/realistic-tables/src/prop_package_check.js check "<pack>\0005_table" \
  --stock "<extract>\Props\0005_table" \
  --asset-map "<extract>\Props\PropsData\PropsData_AssetMap.jsfb" --prop-id 5
```

`ok: true`, no errors/warnings; counts `mcd 1, mtls 1, ycl 1, propConfig 1,
textures 2, havok 3, materials 1, rigidBodies 11`; materials `["design"]`;
texture stems `["design_color","design_nrm"]`; rigid bodies
`RB_root + RB_bone06..15`; stock has `RB_root + RB_bone02..07` (7);
changed files exactly `0005_PropConfig.jsfb`, `0005_table.mcd`,
`havok/Table_03.hkt`; all six local hashes resolve inside
`Props/0005_table/`.

## 7. Gaps

1. **MCD is opaque** beyond header and part names. No writer; ATEXT is not
   decoded. A user can replace a model but Aurora cannot author one.
2. **PropConfig numeric semantics** are not established (values look like masses
   and friction, but that is not proven). Validator checks names/counts, not
   meaning.
3. **Havok body counts** are not compared; the validator reports the tag-file
   section map only. A deeper check needs the `hkt_container`/`hkt_records`
   knowledge from the Havok addon item (its `TBDY` parsing is still blocked).
4. **Engine acceptance** is unproven without a launch; this item is offline.
5. **UI render hashes** (f11/f12) point outside the prop folder; the pack does
   not replace those icons, so the preview wheel keeps the stock image.

## 8. Lead hand-off (3-Series only)

* No shared files touched. Suggested queue note: *"prop package chain +
  validator; pack changes only MCD, PropConfig (+4 rigid bodies) and
  havok/Table_03; all other files are stock."*
* Wire `prop_package_check.js` into the 3-Series app as a pre-bake check next to
  `cak-foundry`'s BakeMe scan; it already accepts the extracted AssetMap and the
  known-path dictionary.
* Do not propose any 2-Series change: 2-Series is bug-fix-only from 2.2.7.
* If prop **authoring** is wanted later, the prerequisite is an MCD writer /
  proper MCD schema — not this validator.

## 9. Rules compliance

* Input read-only and hashed before use.
* No `.mcd`/`.dds`/`.hkt`/`.mtls`/`.ycl`/`.jsfb` copied into the repository; tests
  use synthetic temp folders and skip when the env vars are absent.
* No game launch, game/mods/sound/CAK writes, or git operations.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. To validate a future prop pack offline,
run the command in §6 with your own pack/extract paths.
