# SPEC — render preview naming/placement contract

**Item:** `render-previews`
**Written by:** W13, 2026-11-10, from measured stock trees and the read-only
add-on set. No image, code or string from the add-on set is copied.
**Evidence:** `.local/addons-analysis/render-previews/` (`census.json`,
`binding-report.json`, `validator-run.txt`).

---

## 1. What a render preview is

Render previews are the roster-select / attire-select portrait textures. They
are **content**, not code: the Aurora capability is the naming/placement
contract plus a validator, not a copy of the images.

Two families exist in the stock tree:

```
UI/Assets/Roster/TypeA/<stem>.dds
UI/Assets/Textures/referee_select/<male|female>/referee_<id>_<kit>.dds
```

The add-on set ships the same two layouts (665 TypeA + 48 referee files).

## 2. Layout and naming contract

### 2.1 Character previews

```
UI/Assets/Roster/TypeA/<stem>.dds
```

`<stem>` is one of:

| Form | Example | Count in pack |
|---|---|---:|
| `<ID>_<NAME>` | `10000_THE_ROCK` | 657 |
| `<ID>-<NAME>` | `105800-LILLY` | 3 |
| special stem | `PLACEHOLDER`, `MysteryOpponent_Men_01`, `MysteryOpponent_Women_01`, `broken_dummy_a_man`, `broken_dummy_a_woman` | 5 |

- `<ID>` is a decimal character identifier. Observed widths are 4–6 digits;
  small IDs are zero-padded (`00001_JOBBER`). The ID is **not** the
  `CharProfileTable` profile id (profile 100 binds `10000_THE_ROCK`), so the
  filename alone does not determine the binding — the hash in §3 does.
- `<NAME>` is an uppercase display name; underscores, digits and hyphens occur.
- The stem is lowercased before hashing (§3).

### 2.2 Referee previews

```
UI/Assets/Textures/referee_select/<male|female>/referee_<id>_<kit>.dds
```

- `<id>` is a decimal referee id.
- `<kit>` is a three-digit kit index (observed: `000`, `010`, `020`, `030`,
  `040`, `060`, `070`, `090`).
- The sex subdirectory is part of the slot identity; the same id/kit may exist
  under both `male/` and `female/`.

### 2.3 Placement rules

- Only `.dds` files belong in these two roots. Anything else is out of
  contract.
- The pack is an **overlay**: it may replace a subset of stock files and add
  new ones. A preview that is not shipped falls back to the stock file (or to
  the default render if stock also lacks it).

## 3. Binding contract

The game does not parse the filename to find a preview. Each preview is bound
by a 64-bit FNV-1a hash of a `.tex` archive path. The `.dds` file is the
source; the hash names the `.tex` path the bake produces.

**Hash function:** FNV-1a 64 over the UTF-8 bytes of the lowercased relative
path (offset basis `0xCBF29CE484222325`, prime `0x100000001B3`). Implemented in
`animation/tools/csa-2k26-id.js` (`fnv1a64Utf8`).

### 3.1 Character previews — `Roster/CharProfileTable.jsfb`

```
CharProfileTable.jsfb
  profile (wrestler id)
    attire vector
      Attires row, field 6  render_hash  u64
        = FNV-1a64("ui/assets/roster/typea/<stem lowercased>.tex")
```

Measured against the v116 stock tree:

| Fact | Value |
|---|---:|
| profiles | 1 044 |
| attire rows | 927 |
| rows whose `render_hash` resolves to a pack stem | 746 |
| unique pack stems bound | 641 |
| rows with `render_hash = 0` (no custom render) | 137 |
| rows with a non-zero hash not in the pack | 44 |

Of the 44 non-zero unmatched rows, 43 resolve to the 43 stock-only stems (so
the pack omits previews that stock profiles still reference) and 1
(wrestler 823, hash `9977062204822189352`) resolves to no TypeA path in
either tree — unresolved, recorded as a gap.

The pack-only stem `143800_BRAY_WYATT_23.dds` is **not** referenced by any
stock profile row; it is content for a modded roster, not a stock binding.

### 3.2 Referee previews — `Roster/RefereeSelect.jsfb`

```
RefereeSelect.jsfb
  root field 0 vector, one row per referee entry
    male rows:  field 3 = referee id, field 7 = u64 preview path hash
    female rows: field 5 = referee id, field 8 = u64 preview path hash
    hash = FNV-1a64("ui/assets/textures/referee_select/<sex>/referee_<id>_<kit>.tex")
```

Measured:

| Fact | Value |
|---|---:|
| rows in the vector | 61 |
| rows carrying a preview hash | 37 (34 in field 7, 15 in field 8; some rows carry both) |
| rows with no preview hash | 24 |
| pack referee files referenced | 48 / 48 |
| pack referee files unreferenced | 0 |

Row schemas vary: male entries use field 3 + field 7, female entries use
field 5 + field 8, and combined rows carry both. A validator must scan fields
7 and 8, not assume one field.

### 3.3 Related binding mechanisms (not this item)

The same u64-path-hash pattern is used elsewhere; do not confuse them:

| Table / field | Binds | Reference |
|---|---|---|
| `PropsData_AssetMap` f11/f12 `render_hash1/2` | prop preview / wheel DDS | `addons/realistic-tables/SPEC.md` |
| `*.arenaprofile` field 4 `thumbnailHash` | arena-select thumbnail | `addons/updated-arena-profiles-.../SPEC.md` |
| `CharProfileTable` Attires field 6 `render_hash` | character / attire render | this item |

## 4. DDS conformance contract

Observed across all 713 files and enforced by the validator:

| Requirement | Observed |
|---|---|
| DDS magic `DDS `, header size 124 | all |
| 2D texture, `depth = 1`, no array, no cubemap | all |
| Legacy FourCC `DXT5` (709) or `DXT1` (4); no DX10 header | all |
| `DDSD_MIPMAPCOUNT` and `DDSD_LINEARSIZE` set | all |
| Dimensions > 0 and a multiple of four | all (1024, 1536) |
| Mip count ≥ 1 and ≤ full chain for the dimensions | all |
| Payload size exactly equals the block-format mip chain | all (0 errors) |

Variants are content choices, not a single required format: 1536×1536 DXT5
(615), 1024×1024 DXT5 (74), 1024×1024 DXT5 full 11-mip chain (20), 1024×1024
DXT1 (4). A user preview may use any block format the bake supports, but the
validator warns on DX10 headers and on dimensions that are not a multiple of
four because the stock slot uses legacy FourCC and 4-aligned sizes.

## 5. Can a user generate their own preview?

Yes for the binding and the encode; acceptance is the open question.

1. **Encode.** The Aurora desktop app ships the DDS Converter, which drives
   Microsoft DirectXTex `texconv` (`umbrella-app/electron/main.js`). It can
   write BC1–BC7 and legacy FourCC formats and can match a reference DDS's
   format/mip settings. `animation/tools/jewel-dds.js` documents the same
   `texconv` bridge for texture authoring.
2. **Place.** Put the DDS at the contract path (§2).
3. **Bind.** For an alternate attire, `animation/tools/resolve-2k26-attire-render.js`
   derives the custom render hash:
   `FNV-1a64("ui/assets/roster/typea/<folder>_attire<slot>.tex")`, and
   `build-2k26-attire-plan.js` / `prepare-2k26-attire.js` /
   `append-2k26-profile-attire.js` write it into `CharProfileTable` field 6.
   For a referee preview, write the hash into `RefereeSelect` field 7/8.
4. **Bake.** The `.dds` is baked into the CAK; the hash names the `.tex` path.

**Gap:** the converter invokes `texconv` without `-legacy`, so it emits a DX10
header by default, while the stock previews use legacy `DXT5`/`DXT1`. Whether
the game accepts a DX10/BC7 render preview in this slot is **unverified
offline**. The validator reports DX10 headers as a warning, not an error, and
this gap must be closed by an owner game launch before claiming parity.

## 6. Validator contract

`src/render-preview-check.js`:

```
render-preview-check.js check <folder>
  [--stock <stockRoot>]          hash-compare same-relative-path files
  [--profiles <CharProfileTable.jsfb>]  TypeA binding coverage
  [--referees <RefereeSelect.jsfb>]     referee binding coverage
  [--json]
```

| Code | Meaning |
|---|---|
| `E000` | folder missing / not a directory |
| `E001` | `.dds` outside the two preview roots, or no `.dds` found |
| `E002` | TypeA stem is not `<id>_<NAME>`, `<id>-<NAME>` or a known special stem |
| `E003` | referee path/stem is not `male|female/referee_<id>_<kit>.dds` |
| `E004` | DDS unreadable, bad magic/header, unsupported format, or payload size mismatch |
| `W001` | TypeA character id has fewer than 4 digits |
| `W002` | block-compressed dimension is not a multiple of four |
| `W003` | DX10 header (stock slot uses a legacy FourCC) |
| `W004` | TypeA `render_hash` not present in the supplied `CharProfileTable` |
| `W005` | referee preview hash not present in the supplied `RefereeSelect` |

Fail-closed: any `E*` makes `ok:false`; warnings never hide an error. The tool
never writes and never copies an image.

## 7. Explicitly not claimed

- That a user-generated DX10/BC7 preview is accepted by the game in this slot
  (no game launch; see §5).
- That the filename ID is a game identifier; it is a content convention. The
  binding is the hash.
- Anything about the image content, quality or provenance of the 713 files.
- The one unresolved stock hash (wrestler 823).
