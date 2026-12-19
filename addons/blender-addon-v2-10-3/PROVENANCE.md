# PROVENANCE — `blender-addon-v2-10-3`

**Worker:** W4 — 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\`
**Confirmation:** no source, string table, resource or asset from the input set
was copied into this repository. The reference `.py` was read as evidence only.
No `.dll` was loaded or executed, and no `.ctg`, `.mcd`, `.flat`, `.json` or
binary was copied.

## 1. Sources read

| Source | Read | Purpose |
|---|---|---|
| `__init__.py` | headers/registration | add-on scope, version, 2K26/legacy split |
| `vcskinmodel_import.py`, `vcskinmodel_export.py` | full | operator behaviour, export targets, CTG option |
| `Link/interface.py` | import path | where the DLL boundary is |
| `Link/wrapper.py` | function inventory + header | DLL exports, vertex-remap and CTG flags |
| `Serialize/model_serialize.py` | CTG envelope + sub-stream walk + GtPt sections | container envelope facts |
| `Serialize/_disabled/ctg_generator.py` | parser/builder and header notes | CTG structure (evidence only) |
| `Serialize/_disabled/README.md` | full | confirms CTG generator is dormant and reference data is bundled |
| `Yukes/__init__.py` | header | legacy engine scope (SVR06–2K19) |
| `SkinModel/*` (names only) | listing | wrapper layer over DLL structs |
| `Serialize/baseModel_ref_26.ctg` | full bytes, hashed | format measurement and round-trip |
| `Serialize/baseModel_ref_26.mcd` | container envelope + embedded CTG, hashed | embedded variant measurement |
| `Link/ctg_donor_catalog.flat` | header/hash only | identified as FlatBuffers DLL-side catalog; not parsed |
| `Link/VCModel.dll` | hash only | identified as the closed geometry codec; not executed |
| repo `animation/notes/2026-09-12-wwe2k-mdl-source-audit.md` | full | prior audit of this same tree (file classification only) |
| repo `CODE-REVIEW-2026-11-04/tool-forensics-full-read.md` | relevant sections | prior project record |
| repo `animation/tools/mcd-2k26.js` | full | existing MCD facts, reused and not duplicated |
| repo `addons/attirefit-v1-1-7/SPEC.md`, `addons/realistic-tables/REPORT.md` | relevant sections | prior MCD/mesh conclusions |

Census, hashes and every measurement: `.local/addons-analysis/blender-addon-v2-10-3/`
(`census.json`, `ctg-evidence.json`, prototype scripts, test log).

## 2. What was learned

* The 2K26 mesh wire format is inside `VCModel.dll`; the Python only marshals
  structs and handles side streams. That boundary is why the mesh codec is
  blocked rather than attemptable from the source.
* CTG is a flat, tag-based table (`SOBJ/TOBJ/RSOB/RCTG/DUPS/END!`) of
  render-space and full vertex lists with duplicate groups, carried as a `.ctg`
  sidecar or as a `CTG!` MCD sub-stream at offset 8 of the reference baseModel.
* The two bundled CTG artifacts are not identical (the MCD copy has three extra
  `M_Head` vertices), so both had to be tested.
* The format is fully re-emittable: structure, name padding, capacities and
  trailing bytes are preserved byte-for-byte, proven on both artifacts.
* The add-on's Python CTG generator is dormant; the bundled samples are its only
  remaining consumers. Our codec is therefore new capability, not a port of live
  code.

## 3. What was written

* `src/ctg.js` — our reader/validator/writer/CLI
* `tests/ctg.test.js` — synthetic fixtures + environment-gated real-file checks
* `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`
* evidence under `.local/addons-analysis/blender-addon-v2-10-3/`

The code was written from the measured bytes and our own tests; no function body
or string table from the reference was reproduced. The tag names and numeric
layout are format facts required for interoperability.

## 4. Handling of external inputs and protected areas

* Real-file tests read the add-on folder only through `AURORA_ADDONS_INPUT`;
  with it unset the suite passes 8/9 with one clean skip (verified).
* No machine path is baked into shipped code or the committed test.
* Input was hashed before use; nothing under the input path was written, moved or
  renamed.
* No game launch, no game/`mods`/`sound`/CAK writes, no git operations.
* Only this slug's folder and `.local/addons-analysis/blender-addon-v2-10-3/`
  were written.
