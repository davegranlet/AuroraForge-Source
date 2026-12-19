# REPORT — Render Previews

**Item:** `render-previews`
**Worker:** W13, 2026-11-10 (America/New_York)
**Decision:** `implement` (contract validator) + `integrate-existing` (binding
and encode tooling already in `animation/tools`).

## 1. What was delivered

| Path | Purpose |
|---|---|
| `addons/render-previews/SPEC.md` | naming/placement/binding/DDS contract |
| `addons/render-previews/src/render-preview-check.js` | validator CLI + library |
| `addons/render-previews/tests/render-preview-check.test.js` | offline tests, synthetic DDS only |
| `addons/render-previews/RECON.md` | input recon and census summary |
| `addons/render-previews/PROVENANCE.md` | cleanroom provenance |

No image, code or string from the add-on set is in the repository. The 713 DDS
files were read, hashed and header-parsed only.

## 2. DDS census (one run)

`census.mjs` → `census.json` / `census.csv` in the evidence folder.

- 713 files, 1 558 712 640 bytes, **0 payload errors**.
- 4 variants: 615 × 1536×1536 DXT5/1 mip; 74 × 1024×1024 DXT5/1 mip;
  20 × 1024×1024 DXT5/11 mips; 4 × 1024×1024 DXT1/1 mip.
- All legacy FourCC, 2D, `depth=1`, `DDSD_MIPMAPCOUNT`/`DDSD_LINEARSIZE` set.

## 3. Naming and binding answer

- **Naming:** `UI/Assets/Roster/TypeA/<ID>_<NAME>.dds` (also `<ID>-<NAME>`,
  plus five special stems) and
  `UI/Assets/Textures/referee_select/<male|female>/referee_<id>_<kit>.dds`.
- **Binding:** the game binds by u64 FNV-1a path hash, not by parsing the
  filename.
  - Character: `Roster/CharProfileTable.jsfb` → Attires field 6 `render_hash`
    = `FNV-1a64("ui/assets/roster/typea/<stem>.tex")`.
    Measured: 746/927 stock rows bind a pack stem (641 unique stems); 137 rows
    have no custom render; 44 non-zero rows are unmatched (43 point at the 43
    stock-only stems, 1 is unresolved).
  - Referee: `Roster/RefereeSelect.jsfb` field 7 (male) / field 8 (female)
    = `FNV-1a64("ui/assets/textures/referee_select/<sex>/referee_<id>_<kit>.tex")`.
    Measured: 37/61 rows carry a hash; all 48 pack referee files are referenced.
- **Stock comparison:** 663/665 TypeA files are byte-identical to stock, 1
  differs (`105800-LILLY.dds`), 1 is mod-only (`143800_BRAY_WYATT_23.dds`),
  43 stock files are not shipped. All 48 referee files are byte-identical.
  The pack is an overlay, not a complete set.

## 4. Can a user generate their own preview?

- **Encode:** yes — the Aurora DDS Converter drives `texconv`
  (`umbrella-app/electron/main.js`), and `jewel-dds.js` documents the same
  bridge. BC1–BC7 and legacy FourCC are supported.
- **Bind:** yes — `animation/tools/resolve-2k26-attire-render.js` computes the
  custom attire render hash; `build-2k26-attire-plan.js`,
  `prepare-2k26-attire.js` and `append-2k26-profile-attire.js` write it into
  `CharProfileTable` field 6. Referee hashes go into `RefereeSelect` field 7/8.
- **Acceptance:** unverified. The converter emits DX10 by default (`texconv`
  is invoked without `-legacy`), while the stock slot uses legacy
  `DXT5`/`DXT1`. No game launch was performed. This is the one open gap.

## 5. Tests

```
node --test addons/render-previews/tests/render-preview-check.test.js
```

| Run | Result |
|---|---|
| synthetic only (no env) | 11 pass, 0 fail, 2 skipped |
| with `AURORA_ADDONS_INPUT` + `AURORA_2K26_EXTRACT` | 13 pass, 0 fail, 0 skipped |

The real-file test validates the actual 713-file input folder and asserts the
measured binding counts (641 TypeA bound, 48 referee bound, 0 referee
unbound, 0 errors). Real-file checks skip cleanly when the environment
variables are unset; no machine path is baked into the code.

Validator CLI on the real input (evidence `validator-run.txt`):

```
node addons/render-previews/src/render-preview-check.js check <input> \
  --profiles <Root>/Roster/CharProfileTable.jsfb \
  --referees  <Root>/Roster/RefereeSelect.jsfb \
  --stock     <Root>
```

Result: `0 errors, 24 warnings`, `binding TypeA: 641 bound, 24 unbound`,
`binding referee: 48 bound, 0 unbound`, `stock: 711 identical, 1 different,
1 missing in stock, 43 stock-only`, exit code 0.

## 6. Remaining gaps

1. **DX10 vs legacy DDS acceptance** for this slot (needs an owner game
   launch; see SPEC §5).
2. **One unresolved stock render hash** (wrestler 823,
   `9977062204822189352`) that matches no TypeA path in either tree.
3. **Pack-only `143800_BRAY_WYATT_23.dds`** is not referenced by any stock
   profile; it is modded-roster content and has no stock binding to validate.
4. The validator does not decode image pixels; it checks headers, payload
   sizes and the binding hash chain only.

## 7. Cleanroom confirmation

Input was opened read-only and hashed. No file from the input set was copied
into the repository. The validator and tests generate their own synthetic DDS
headers and contain no image data. See `PROVENANCE.md`.
