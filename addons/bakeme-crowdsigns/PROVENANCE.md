# PROVENANCE — `bakeme-crowdsigns`

**Worker:** W4 — 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\BakeMe_CrowdSigns\BakeMe_CrowdSigns\Logo\CAS\Logo_CrowdSigns\`
**Confirmation:** no texture, binary, source or asset from the input set was
copied into this repository. The pack was read and hashed only; nothing under
the input path was written, moved or renamed.

## 1. Sources read

| Source | Read | Purpose |
|---|---|---|
| 1 733 `sign.dds` files | header (148 B) each; full file for SHA-256 of duplicates and stock comparison | census, profile, duplicate detection, stock diff |
| stock `Logo/CAS/Logo_CrowdSigns` (1 802 files) | header census; full file for comparison of common pairs | stock profile and completeness baseline |
| stock `Logo/CrowdSigns.jsfb` (353 080 B) | structural read with `animation/tools/jsfb-append-lib.js` | record layout, id/path binding, stock quirks |
| `animation/tools/aurora-formats/dds-meta.js` | full | reused DDS header reader |
| `animation/tools/jsfb-append-lib.js` | full | reused JSFB structure reader |
| `addons/update-folder-oct-28-2026/RECON.md` | relevant line | prior project record of the stock table |

Evidence files: `.local/addons-analysis/bakeme-crowdsigns/`
(`census.json`, `stock-census.json`, `pack-vs-stock.json`, `check-report.json`,
`crowdsigns-graph.json`, test logs, prototype scripts).

## 2. What was learned

* The pack is a naming contract: `<logo-id>/<variant-id>/Textures/sign.dds`,
  with 496 logos and 1 733 variants, all 22 000-byte DDS files.
* All pack and stock headers share one profile; the declared `DXT5` and the
  22 000-byte size do not match a standard DXT5 chain, so the measured profile
  is the contract.
* The game binds signs in `Logo/CrowdSigns.jsfb` by a path string, not by a
  reproducible id formula; the table has 8 folder pairs with no path, 7
  id/path aliases and 1 pair with no id.
* The pack is a subset re-host of stock: 1 730 files byte-identical, 3 changed
  (`00585/00001`, `00585/00003`, `00585/00004`), 69 stock pairs absent, 0
  extra. Six duplicate-content groups exist in stock and are carried through.

## 3. What was written

* `src/crowdsigns_check.js` — our validator (path convention, DDS profile,
  duplicates, stock and table completeness)
* `tests/crowdsigns_check.test.js` — synthetic fixtures plus environment-gated
  real-file checks
* `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`
* evidence under `.local/addons-analysis/bakeme-crowdsigns/`

The DDS profile numbers and the table record offsets are format facts required
for interoperability; no texture bytes, source code or string table from the
input set were reproduced. The validator reads the stock table with the
existing Aurora JSFB reader and the DDS headers with the existing Aurora DDS
reader; it adds no second parser.

## 4. Handling of external inputs and protected areas

* Real-file tests read the pack and the reference extract only through
  `AURORA_ADDONS_INPUT` and `AURORA_2K26_EXTRACT`; with either unset the suite
  passes 6/8 with two clean skips (verified).
* No machine path is baked into shipped code or the committed test.
* Input was hashed before use; the validator verifies it does not modify a
  sample file (SHA-256 before/after).
* No game launch, no game/`mods`/`sound`/CAK writes, no git operations.
* Only this slug's folder and `.local/addons-analysis/bakeme-crowdsigns/` were
  written.
