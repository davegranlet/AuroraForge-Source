# REPORT — `bakeme-crowdsigns`

**Worker:** W4
**Date:** 2026-11-10 (America/New_York)
**Decision:** `implement` — the missing capability is a pack validator for the
crowd-sign naming contract, the stock DDS profile and stock completeness.

---

## 1. What the pack is

1 733 DDS files, all `sign.dds`, all 22 000 bytes, arranged as
`Logo/CAS/Logo_CrowdSigns/<logo-id>/<variant-id>/Textures/sign.dds`.
496 logo ids (0–1516), 1–11 variants each, plus the default `00000/02000`.
Full census: `RECON.md` §1–2.

## 2. DDS variant census

One-pass census of all 1 733 headers with the existing `dds-meta.js` reader:
**one variant**. 128×128, depth 1, 8 mips, FourCC `DXT5`, 22 000 bytes,
flags `0x000A1007`, pitch/linear size and caps both `0x70550000`,
pixel-format size 32 / flags 4 / RGB bits 0. No header errors, no path
deviations.

The declared `DXT5` does not match a standard DXT5 8-mip size, but the same
header and size appear in all 1 802 stock files. This is the game's own stock
profile, so the validator checks the measured field set and does not interpret
the payload.

## 3. Path convention answer

`<logo-id>` = five-digit CAS logo slot id (0–1519); `<variant-id>` = five-digit
crowd-sign variant id (1–11, plus `02000` for logo 0). The game binds them in
**`Logo/CrowdSigns.jsfb`**: record `+8` u32 id, record `+12` u32 relative offset
to a length-prefixed string `Assets/Logo/CAS/Logo_CrowdSigns/<logo>/<variant>`;
the on-disk payload is that path plus `/Textures/sign.dds`.

The id is normally `<logo> × 100000 + <variant>`, but it is **not** a reliable
formula: 7 records alias to another path and 8 folder pairs have no table path.
The path string is the binding.

## 4. Pack vs stock

| Metric | Count |
|---|---:|
| pack pairs | 1 733 |
| stock pairs | 1 802 |
| byte-identical to stock | 1 730 |
| different from stock | 3 |
| stock pairs missing from the pack | 69 |
| pack pairs not in stock | 0 |

The three changed files are `00585/00001`, `00585/00003`, `00585/00004`. The
pack is therefore a **subset re-host of stock with three updated signs**, not a
full replacement set. It also contains 6 duplicate-content groups (5 pairs + 1
triple), all present in stock.

Stock table quirks (warnings, not pack errors): 8 folder pairs have no table
path (`00398/00006`, `01216/00001..4`, `01382/00001..3`); 7 records alias to
another path; `00398/00006` has no table id. The pack includes all 8 orphan
pairs because they are stock copies.

## 5. Delivered validator

`src/crowdsigns_check.js` — read-only, reuses `dds-meta.js` for DDS headers and
`jsfb-append-lib.js` for the stock table. CLI:

```
node src/crowdsigns_check.js check [--pack <dir>] [--stock <dir>] [--table <file>]
                                  [--require-full-stock] [--json]
```

Hard errors: path-convention violations, extra/missing files, non-five-digit
ids, DDS profile deviations, pack pairs absent from stock, and (optionally)
missing stock pairs. Warnings: duplicate content, stock coverage gaps, table
orphans/id mismatches.

### Real-pack result

```
ok: true
pairs: 1733; logos: 496; duplicate content groups: 6
stock pairs: 1802; identical: 1730; different: 3; missing: 69; extra: 0
table records: 1801; unique paths: 1794; pack pairs without path: 8;
without id: 1; path/id aliases: 7
```

The validator also verifies it does not modify the pack (SHA-256 before/after).
Evidence: `.local/addons-analysis/bakeme-crowdsigns/check-report.json`.

## 6. Tests

```
node --test addons/bakeme-crowdsigns/tests/crowdsigns_check.test.js
```

Without external inputs:

```
tests 8   pass 6   fail 0   skipped 2   (exit 0)
```

With `AURORA_ADDONS_INPUT` and `AURORA_2K26_EXTRACT`:

```
tests 8   pass 8   fail 0   skipped 0   (exit 0)
```

Coverage: synthetic valid pack; each DDS profile field enforced; wrong size;
path violations; duplicate content; stock missing/extra/identical/changed;
`--require-full-stock`; real pack counts and read-only behaviour; real table
path binding and the stock quirks. Test log:
`.local/addons-analysis/bakeme-crowdsigns/node-test.txt`.

## 7. Files written

* `addons/bakeme-crowdsigns/src/crowdsigns_check.js`
* `addons/bakeme-crowdsigns/tests/crowdsigns_check.test.js`
* `addons/bakeme-crowdsigns/{RECON,SPEC,REPORT,PROVENANCE}.md`
* evidence under `.local/addons-analysis/bakeme-crowdsigns/`

No `.dds`, binary or other input asset is copied into the repository. No shared
file, queue file, tool tree or other addon folder was modified.

## 8. Gaps

1. The validator does not decode or verify DDS pixel content; it checks the
   measured stock profile only.
2. The 22 000-byte payload's internal layout (DXT5 tag vs size) is not
   explained; it is identical in stock, so it is treated as the game's format.
3. The 69 missing stock pairs may be intentional (the pack covers only the logos
   it replaces); `--require-full-stock` turns that into an error if the lead
   wants full coverage.
4. Runtime acceptance of a re-packed set is untested (offline item).
5. The 8 orphan pairs and 7 id/path aliases are stock data quirks; the
   validator reports them but does not repair them.

## 9. Lead hand-off (3-Series only)

* Wire `src/crowdsigns_check.js` into the 3.0.x pack/intake flow as a
  crowd-sign pre-check next to the prop package validator. It accepts a pack
  root, a stock root and the stock table, and fails closed.
* The pack's actual new content is only 3 signs (`00585/00001`, `00585/00003`,
  `00585/00004`); the rest is stock. If the lead expected a full 1 733-sign
  replacement, the missing 69 stock pairs and the 1 730 stock copies are the
  first thing to review.
* Do not ship any texture; the validator and tests use synthetic headers and
  environment-gated reads only.

**Next step (owner):** none required. The validator is delivered and proven
offline; the only decision is whether the pack's stock-copy subset is the
intended scope.
