# RECON — Render Previews

**Item:** `render-previews` (tier T0, content pack)
**Worker:** W13, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Render Previews\`
**Evidence:** `.local/addons-analysis/render-previews/`

## 1. Actual input path

The add-on folder contains a single nested folder of the same name:

```
D:\Addons-Torip\decompile\Render Previews\
  Render Previews\          <- the real payload root
    UI\Assets\Roster\TypeA\              665 .dds
    UI\Assets\Textures\referee_select\
      female\                              15 .dds
      male\                                33 .dds
```

713 `.dds` files, 1 558 712 640 bytes total. No other file type, no manifest,
no `.ini`, no code. It is a pure texture override set.

## 2. One census run

`census.mjs` walked the payload once, parsed every DDS header with the existing
`animation/tools/aurora-formats/dds-meta.js` reader, hashed every file
(SHA-256), and checked the payload size against the declared format/mip chain.

| Variant | Files | Bytes |
|---|---:|---:|
| 1536×1536, DXT5, 1 mip | 615 | 1 451 045 760 |
| 1024×1024, DXT5, 1 mip | 74 | 77 604 096 |
| 1024×1024, DXT5, 11 mips | 20 | 27 965 120 |
| 1024×1024, DXT1, 1 mip | 4 | 2 097 664 |

`errors=0`: every payload matches its declared block format and mip chain. All
files are 2D (`depth=1`), legacy FourCC (no DX10 header), `DDSD_MIPMAPCOUNT`
set, `DDSD_LINEARSIZE` set. Evidence: `census.json`, `census.csv`.

## 3. Stock comparison

Stock tree: `AURORA_2K26_EXTRACT\UI\Assets\...` (v116 reference extraction).

| Family | Mod | Stock | Identical | Different | Mod-only | Stock-only |
|---|---:|---:|---:|---:|---:|---:|
| TypeA | 665 | 707 | 663 | 1 | 1 | 43 |
| referee_select | 48 | 48 | 48 | 0 | 0 | 0 |

- Different: `105800-LILLY.dds` (same header/size, different pixels).
- Mod-only: `143800_BRAY_WYATT_23.dds`.
- The 43 stock-only TypeA files are all referenced by stock profile rows (see
  SPEC §4), so this pack is an **overlay**, not a complete replacement set.

## 4. Naming observed

- TypeA: `<ID>_<NAME>.dds` (657 files), `<ID>-<NAME>.dds` (3: `105800-LILLY`,
  `112800-VICTORIA`, `115700-TOY_ROCK`), plus five special stems
  (`PLACEHOLDER`, `MysteryOpponent_Men_01`, `MysteryOpponent_Women_01`,
  `broken_dummy_a_man`, `broken_dummy_a_woman`). One four-digit ID
  (`1165_ULTIMATE_WARRIOR_NO_PAINT`); the rest are 5–6 digits.
- Referee: `referee_<id>_<kit>.dds` under `male/` or `female/`; `<kit>` is a
  three-digit index (000, 010, …, 090).

## 5. Dependencies

- Existing DDS reader: `animation/tools/aurora-formats/dds-meta.js`.
- Existing hash: `animation/tools/csa-2k26-id.js` (`fnv1a64Utf8`).
- Existing profile reader: `animation/tools/append-2k26-profile-attire.js`.
- Existing FlatBuffer primitives: `animation/tools/jsfb-append-lib.js`.
- Existing DDS encoder: bundled DirectXTex `texconv` used by the desktop app
  (`umbrella-app/electron/main.js`, `jewel-dds.js`).

## 6. Classification

Content pack, no decompilation. The capability Aurora needs is the
naming/placement contract plus a validator; the images themselves are other
people's work and are not copied.
