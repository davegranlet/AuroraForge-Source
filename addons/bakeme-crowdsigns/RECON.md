# RECON — `bakeme-crowdsigns`

**Item:** BakeMe CrowdSigns (T0, format-or-assets: 1 733 DDS textures)
**Input (read-only):** `D:\Addons-Torip\decompile\BakeMe_CrowdSigns\BakeMe_CrowdSigns\Logo\CAS\Logo_CrowdSigns\`
**Worker:** W4
**Date:** 2026-11-10 (America/New_York)
**Decision:** `implement` — a pack validator that enforces the naming contract, the
stock DDS profile, duplicate/content checks and completeness against the stock
folder and the stock `Logo/CrowdSigns.jsfb` table.

## 1. Inventory

1 733 files, all `sign.dds`, all **22 000 bytes**, arranged as
`<logo-id>/<variant-id>/Textures/sign.dds`.

| Property | Value |
|---|---|
| Files | 1 733 |
| Distinct logo ids | 496 |
| Distinct `<logo>/<variant>` pairs | 1 733 |
| Variants per logo | 1–11 |
| Logo id range | 00000–01516 |
| Variant id values | 00001–00011, plus 02000 for `00000` |
| Total bytes | 38 126 000 |

Full census: `.local/addons-analysis/bakeme-crowdsigns/census.json`.

## 2. One-pass DDS census

Every file was opened once and its 148-byte header parsed with the existing
`animation/tools/aurora-formats/dds-meta.js` reader (no second parser). Result:
**one single variant across all 1 733 files**.

| Field | Value |
|---|---|
| File size | 22 000 B (all) |
| Width × height | 128 × 128 |
| Depth | 1 |
| Mip count | 8 (declared) |
| FourCC | `DXT5` |
| DDS flags | `0x000A1007` |
| pitchOrLinearSize | `0x70550000` |
| caps | `0x70550000` |
| pixel-format size / flags | 32 / `0x4` (FourCC) |
| RGB bit count | 0 |
| Header errors | 0 |
| Path deviations | 0 |

The declared `DXT5` and the 22 000-byte payload do **not** match a standard DXT5
8-mip chain (≈11 KB). The same header and size appear in **all 1 802 stock
files**, so this is the game's own profile, not a pack defect. The validator
checks the measured profile and does not interpret the payload.

## 3. The path convention (measured)

```
Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>/Textures/sign.dds
```

* `<logo-id>` — five-digit CAS logo slot id, 0–1519.
* `<variant-id>` — five-digit crowd-sign variant id, 1–11 (plus `02000`, the
  default sign under logo `00000`).
* The game table is **`Logo/CrowdSigns.jsfb`**. Its root vector has 1 801
  records. Each record:
  * `+8` u32 — crowd-sign id, normally `<logo-id> × 100000 + <variant-id>`;
  * `+12` u32 — **relative offset** from that field to a length-prefixed string;
  * the string is `Assets/Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>`.
* The on-disk payload is that table path plus `/Textures/sign.dds`.

The id is **not** a reliable formula: 7 records alias to a different path and
8 folder pairs have no table path (see §5). The path string is the binding.

## 4. Pack vs stock

Stock reference: `AURORA_2K26_EXTRACT\Logo\CAS\Logo_CrowdSigns` (1 802 files,
513 logos) and `Logo\CrowdSigns.jsfb` (1 801 records).

| Comparison | Count |
|---|---:|
| Pack pairs | 1 733 |
| Stock pairs | 1 802 |
| Pack files byte-identical to stock | **1 730** |
| Pack files different from stock | **3** |
| Stock pairs missing from the pack | **69** |
| Pack pairs not in stock | **0** |

The three changed files are `00585/00001`, `00585/00003`, `00585/00004`. The
pack is therefore mostly a **subset re-host of stock**: only three signs carry
new artwork, and 69 stock signs are not included. Full evidence:
`.local/addons-analysis/bakeme-crowdsigns/pack-vs-stock.json`.

Duplicate content inside the pack: 6 SHA-256 groups (5 pairs + 1 triple), e.g.
`00611/00005` = `00845/00005`. These are stock duplicates, reported as
warnings.

## 5. Stock table quirks (measured, not pack errors)

* 8 stock folder pairs have **no path** in `Logo/CrowdSigns.jsfb`:
  `00398/00006`, `01216/00001..4`, `01382/00001..3`.
* 7 records have an id that disagrees with their path string:
  `121600001..4` → `01168/00004`; `138200001..3` → `01381/00004`.
* `00398/00006` has no id in the table at all.
* The pack includes all 8 orphan pairs (they are stock copies), so the
  validator reports them as warnings, not errors.

## 6. Existing Aurora capability used

| Need | Module | Status |
|---|---|---|
| DDS header parse | `animation/tools/aurora-formats/dds-meta.js` | reused; no second parser |
| JSFB structure / vectors | `animation/tools/jsfb-append-lib.js` | reused for `Logo/CrowdSigns.jsfb` |
| Crowd-sign pack validation | **none** | this item (`src/crowdsigns_check.js`) |

Prior project knowledge: `addons/update-folder-oct-28-2026/RECON.md` records the
stock `Logo/CrowdSigns.jsfb` as a large-append candidate but did not analyse the
path convention. No prior crowd-sign validator exists.

## 7. Files produced

`src/crowdsigns_check.js`, `tests/crowdsigns_check.test.js`, `RECON.md`,
`SPEC.md`, `REPORT.md`, `PROVENANCE.md`; evidence in
`.local/addons-analysis/bakeme-crowdsigns/`. No `.dds` is copied into the
repository.
