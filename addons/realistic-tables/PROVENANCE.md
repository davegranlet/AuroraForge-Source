# PROVENANCE — `realistic-tables`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\Realistic Tables\BakeMe_NewTable\Props\0005_table\`
**Output:** `C:\nt100-codebasemain\addons\realistic-tables\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| `0005_PropConfig.jsfb` | 3 504 | `aurora-formats/jsfb.js` + printable-string scan | identifier `Conf`, 15 root fields; rigid-body names `RB_root`/`RB_bone06..15`; five `Play_sfx_table_*` events; +112 B vs stock = 4 extra bodies |
| `0005_table.mcd` | 3 940 336 | `mcd-2k26.js` | `MCD!` v4, two `MDL!` chunks, part `design:skinned`; declared size at +8 = file−28 |
| `0005_table.mtls` | 768 | `aurora-formats/mtls.js` | one material `design` (t_BRDF), texture stems `design_color`/`design_nrm`, two `@ref` path hashes |
| `0005_table.ycl` | 368 | hash compare | byte-identical to stock |
| `havok\Table_01.hkt` | 14 548 | `hkt-2k26.js` | SDK 20250100, section map; identical to stock |
| `havok\Table_02.hkt` | 14 548 | same | identical to stock |
| `havok\Table_03.hkt` | 91 048 | same + stock compare | larger `DATA`/`TBDY` than stock (more collision) |
| `Textures\design_color.dds` | 1 398 256 | `dds-meta.js` + hash | 1024×1024, 11 mips; identical to stock |
| `Textures\design_nrm.dds` | 1 398 276 | same | 1024×1024, 11 mips; identical to stock |
| Stock `Props\0005_table\*` (v116 extract) | — | read-only compare | baseline sizes/hashes, rigid bodies 7 |
| `PropsData_AssetMap.jsfb` (v116) | 79 272 | `aurora-formats/propmaps.js` | row for prop 5 with the six path-hash links |
| `cak-known-paths.json` (project) | — | lookup | resolved all eight hashes (six local + two UI icons) |

No executable, DLL, archive or network access was needed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, chain evidence, changed-file set |
| `SPEC.md` | chain map, must-match rules, validator contract, limits |
| `REPORT.md` | decisions, exact numbers, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/prop_package_check.js` | our own validator built on the existing format modules |
| `tests/prop_package_check.test.js` | synthetic packages + env-gated real pack |

## 3. Cleanroom confirmation

* **No pack assets copied.** No `.mcd`, `.dds`, `.hkt`, `.mtls`, `.ycl` or
  `.jsfb` from the input or the extract exists in the repository. Tests create
  tiny synthetic files in a temp directory; the real-pack test reads the input
  read-only and skips when the env vars are absent.
* **No source or strings copied.** The reports quote only stock names and hashes
  needed to describe the chain.
* **No binary redistribution.** The item contains only `.md` and `.js`.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or the
  game extract was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community prop artwork; we document the schema and provide our
  own validator, not their model/textures.
* **3-Series only.** Integration notes target the 3-Series app; no 2-Series
  change is proposed.
