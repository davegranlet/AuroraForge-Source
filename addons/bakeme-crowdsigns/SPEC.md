# SPEC — BakeMe crowd-sign pack contract and validator

**Written by:** W4, 2026-11-10, from the pack, the stock folder and the stock
`Logo/CrowdSigns.jsfb` table. Cleanroom: the input is evidence only; no texture
is copied into this repository.

---

## 1. What the pack is

A replacement set for the crowd-sign textures used by CAS/Universe. Each sign
is one DDS file in a fixed folder shape. The pack does not decode or re-encode
textures; it relies on the game's own path table and the stock DDS layout.

## 2. Path contract

```
Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>/Textures/sign.dds
```

| Element | Rule | Observed |
|---|---|---|
| `<logo-id>` | exactly five decimal digits | `00000`–`01516` |
| `<variant-id>` | exactly five decimal digits | `00001`–`00011`, plus `02000` for logo `00000` |
| `Textures` | one folder, exactly one file | `sign.dds` |
| extra files/dirs | not allowed at any level | none in the pack |

The game table is `Logo/CrowdSigns.jsfb` (identifier `Logo`). Its root vector
holds 1 801 records. Record layout (measured, relative to the record start):

| Offset | Type | Meaning |
|---:|---|---|
| `+0` | u32 | record word (varies; not interpreted) |
| `+4` | u32 | zero |
| `+7` | u8 | type/flags (0 in all observed records) |
| `+8` | u32 | crowd-sign id, normally `<logo-id> × 100000 + <variant-id>` |
| `+12` | u32 | **relative offset** from this field to a length-prefixed string |
| `+16` | u32 | 20 or 28 (not interpreted) |
| `+20` | u32 | relative offset to a small table (not interpreted) |
| `+24` | 8 or 12 bytes | hash-like value; **not** the FNV-1a64 path convention (tested) |

The string at `(+12 field address + value)` is `u32 length` + ASCII bytes + NUL,
and equals `Assets/Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>`. The game
loads `<that path>/Textures/sign.dds`.

**The path string is the binding, not the id.** Seven records alias to another
path and eight folder pairs have no table path (see §5).

## 3. DDS profile (measured, all 1 733 pack files and all 1 802 stock files)

| Field | Offset | Value |
|---|---:|---|
| magic | 0 | `DDS ` |
| header size | 4 | 124 |
| flags | 8 | `0x000A1007` |
| height | 12 | 128 |
| width | 16 | 128 |
| pitchOrLinearSize | 20 | `0x70550000` |
| depth | 24 | 1 |
| mip count | 28 | 8 |
| pixel-format size | 76 | 32 |
| pixel-format flags | 80 | `0x4` (FourCC) |
| FourCC | 84 | `DXT5` |
| RGB bit count | 88 | 0 |
| caps | 108 | `0x70550000` |
| file size | — | 22 000 |

The declared `DXT5` and the 22 000-byte payload do not match a standard DXT5
8-mip chain. This is the game's own stock profile (identical in stock), so the
validator treats the measured field set as the contract and does not derive a
size from the FourCC. The payload is not decoded or interpreted.

## 4. Validator contract

`addons/bakeme-crowdsigns/src/crowdsigns_check.js`

```
node src/crowdsigns_check.js check [--pack <dir>] [--stock <dir>] [--table <file>]
                                  [--require-full-stock] [--json]
```

Defaults come from `AURORA_ADDONS_INPUT` (pack) and `AURORA_2K26_EXTRACT`
(stock folder and table). The tool is read-only.

### Hard errors (`ok: false`)

* pack root missing;
* any file that is not `<logo>/<variant>/Textures/sign.dds`;
* non-five-digit logo or variant ids;
* missing `Textures` folder, or a `Textures` folder without exactly `sign.dds`;
* any extra file or directory at pack root, logo level, variant level or
  `Textures` level;
* DDS header field or file size outside the §3 profile;
* pack pair not present in the stock folder (when `--stock` is given);
* with `--require-full-stock`, any stock pair missing from the pack.

### Warnings (do not fail)

* duplicate content (same SHA-256 in more than one pair);
* stock pairs missing from the pack (without `--require-full-stock`);
* pack pair with no path in `Logo/CrowdSigns.jsfb`;
* pack pair with no id in `Logo/CrowdSigns.jsfb`.

### Output

`{ ok, errors, warnings, counts, duplicateContent, stock, table }`, where
`stock` reports `stockPairs`, `missingFromPack`, `extra`, `identicalToStock`,
`differentFromStock`, `differentPairs`, and `table` reports `records`,
`uniquePaths`, `packPairsWithoutTablePath`, `packPairsWithoutTableId`,
`tablePathIdAliases`.

## 5. Stock quirks the validator knows about

| Quirk | Count | Effect |
|---|---:|---|
| folder pairs with no table path | 8 | warning (`00398/00006`, `01216/00001..4`, `01382/00001..3`) |
| records whose id disagrees with the path | 7 | reported in `tablePathIdAliases`; not a pack error |
| folder pair with no table id | 1 | warning (`00398/00006`) |
| duplicate paths in the table | 2 | `01168/00004` (5 ids), `01381/00004` (4 ids) |

## 6. What the validator does not do

* It does not decode or re-encode DDS pixels.
* It does not author textures or rename files.
* It does not redistribute any texture.
* It does not prove the game accepts a re-packed set; that needs a runtime
  check the owner controls.
