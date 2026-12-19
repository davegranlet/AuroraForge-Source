# PROVENANCE — Render Previews

**Item:** `render-previews`
**Worker:** W13, 2026-11-10 (America/New_York)

## Inputs read (read-only)

| Path | How | Purpose |
|---|---|---|
| `D:\Addons-Torip\decompile\Render Previews\Render Previews\` | recursive list, DDS header parse, SHA-256 | census, naming, stock comparison |
| `AURORA_2K26_EXTRACT\UI\Assets\Roster\TypeA\` | recursive list, SHA-256 | stock baseline |
| `AURORA_2K26_EXTRACT\UI\Assets\Textures\referee_select\` | recursive list, SHA-256 | stock baseline |
| `AURORA_2K26_EXTRACT\Roster\CharProfileTable.jsfb` | read via `animation/tools/append-2k26-profile-attire.js` | render_hash binding |
| `AURORA_2K26_EXTRACT\Roster\RefereeSelect.jsfb` | read via `animation/tools/jsfb-append-lib.js` | referee preview binding |

No file under the add-on input was written, moved, renamed or deleted.

## What was learned

- The pack is 713 DDS files in two stock layouts (665 character + 48 referee).
- Four DDS variants; all payload sizes internally consistent.
- Previews are bound by FNV-1a64 `.tex` path hashes in
  `CharProfileTable` Attires field 6 and `RefereeSelect` fields 7/8.
- The pack is an overlay: 663 TypeA files are byte-identical to stock, 43
  stock previews are not shipped, 1 is modified, 1 is new.
- Full measurements: `SPEC.md`, evidence `census.json`, `binding-report.json`.

## What was written

| Path | Contents |
|---|---|
| `addons/render-previews/SPEC.md` | contract written from the measurements |
| `addons/render-previews/RECON.md` | recon notes |
| `addons/render-previews/REPORT.md` | decision, tests, gaps |
| `addons/render-previews/PROVENANCE.md` | this file |
| `addons/render-previews/src/render-preview-check.js` | validator (our code) |
| `addons/render-previews/tests/render-preview-check.test.js` | tests with synthetic DDS headers |
| `.local/addons-analysis/render-previews/` | evidence (census, binding, validator output) |

## Nothing copied

- No `.dds`, `.png`, `.zip`, `.cak`, `.jsfb`, `.sdb`, `.mcd` or any other
  binary/asset from the input set is in the repository.
- No source code, strings, icons or translations were copied: the input set
  contains no code. The only literals taken from it are the observed path
  conventions and hash values, which are interoperability facts.
- The validator and tests synthesize their own DDS headers; they contain no
  image data.
- `addons/_tools/verify-cleanroom.mjs` passes for this slug.

## Secrets

No tokens, keys, passwords or webhook URLs were read or recorded.
