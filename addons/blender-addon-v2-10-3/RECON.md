# RECON — `blender-addon-v2-10-3`

**Item:** Visual Concepts | WWE (.MDL/.MCD) Blender Import/Export Add-On v2.10.3 (T0, port-from-source)
**Input (read-only):** `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\`
**Worker:** W4
**Date:** 2026-11-09 (America/New_York)
**Decision:** `implement` for the CTG vertex-remap codec; `decline` the Blender UI;
`blocked` on the 2K26 mesh codec, which is native-DLL-only.

## 1. Inventory

104 files, 3.67 MB of Python plus one large FlatBuffers catalog and the native
bridge.

| Group | Files | Bytes | What it is |
|---|---:|---:|---|
| `Blender/` | 37 | 814 620 | Blender scene/mesh/save helpers, UI panels, extras |
| `Link/` | 13 | 40 334 028 | native bridge, materials presets, donor catalog, DLLs |
| `Serialize/` | 23 | 7 378 518 | export-side model/material/physics logic, samples |
| `SkinModel/` | 9 | 29 219 | thin wrappers over the DLL's model/skin structs |
| `Yukes/` | 19 | 376 908 | legacy YOBJ/JBOY/PAC engine (SVR06–2K19) |
| root | 3 | 39 266 | add-on registration + two operators |

Extensions: `.py` 88 (2 105 504 B), `.json` 3, `.md` 3, `.flat` 1 (33 881 088 B),
`.dll` 4 (4 022 784 B), `.bak` 1, `.ctgv2bak` 1, `.ctg` 1 (82 230 B),
`.mcd` 1 (6 461 472 B).

Full census and every hash: `.local/addons-analysis/blender-addon-v2-10-3/census.json`.

### Key hashes (SHA-256, first 16)

| File | Bytes | SHA-256 (first 16) |
|---|---:|---|
| `__init__.py` | 22 910 | `46B0BBD83005A310` |
| `vcskinmodel_import.py` | 4 861 | `6C9565A35A1B352E` |
| `vcskinmodel_export.py` | 11 495 | `4AF3BA989FD3D4C3` |
| `Link/wrapper.py` | 54 518 | `B1A5C0A7EABED25F` |
| `Link/VCModel.dll` | 1 438 208 | `759040354997059F` |
| `Serialize/model_serialize.py` | 56 830 | `ACC8F71276DC8282` |
| `Serialize/_disabled/ctg_generator.py` | 37 425 | `51051569A06F1D4C` |
| `Serialize/baseModel_ref_26.mcd` | 6 461 472 | `BEC496F5A1065621` |
| `Serialize/baseModel_ref_26.ctg` | 82 230 | `AC2E8173653335E8` |
| `Link/ctg_donor_catalog.flat` | 33 881 088 | `40F888935D29C925` |

(The `.mcd` hash matches `animation/tools/mcd-2k26.js`'s own output for the same
file: magic `MCD!`, version 4, two `MDL!` chunks, 201 bone-like names, 8 part
names.)

## 2. Classification and pipeline map

This is a **Blender add-on with a closed-source native engine**, not a pure
Python codec.

```
Blender 2.93–5.1
  vcskinmodel_import / vcskinmodel_export        UI operators + file dialog
        │
  Link/interface.py, interface_save.py           orchestration; MCD version detect
        │
  Link/wrapper.py ── ctypes ── VCModel.dll       load_model / saveModelToFile
        │                                       (mesh, weights, materials, LODs)
  SkinModel/*.py                                 Python views of the DLL structs
        │
  Blender/blender_scene.py, blender_mesh.py,     construct/edit the Blender scene
  blender_save.py, blender_utils.py, perf.py
        │
  Serialize/*.py                                 pure-Python side streams:
                                                 CTG, GtPt, HPL, TEXT, MTLS/JMTL,
                                                 physics (SPDT), skeleton remap
  Yukes/*.py                                     separate legacy path: YOBJ/JBOY/PAC
                                                 for SVR06–2K19 (pure Python)
```

Formats involved:

| Format | Direction | Owner |
|---|---|---|
| VC `.mcd` / `.mdl` (2K26) | import/export | **VCModel.dll** defines the wire format; Python has no mesh parser |
| `.ctg` / embedded CTG substream | read/write in dormant Python | pure data table (this item's slice) |
| `GtPt` sub-stream | transfer-only | Python copies/corrects records; positions come from the DLL |
| `HPL` masking | read/write | pure Python, in `Serialize/hpl_roundtrip.py` |
| `TEXT` string table | read | pure Python |
| `.mtls` / `.jmtl` | write | pure Python material writers |
| `.yobj` / `.jboy` / `.pac` | read/write | pure Python legacy engine |
| `.flat` donor catalog | consumed by DLL | FlatBuffers, not parsed by Python |
| `skeleton_ref_26.json` | data | bundled reference skeleton |

The `.mcd` sample is a 2K26 baseModel (version 4) with at least `CTG!`, `MDL!`,
`TEXT` and `GtPt` sub-streams; `Link/ctg_donor_catalog.flat` is a DLL-side donor
catalog, and `baseModel_ref_26.ctg` is the CTG sidecar for that model.

## 3. What is ours to own

| Slice | Decision | Reason |
|---|---|---|
| **CTG vertex-remap table** (sidecar + MCD sub-stream) | **implement** (this item) | Pure data, fully described by bytes, sample available, no DLL needed |
| 2K26 `.mcd` mesh codec (vertices/indices/weights/bones/materials) | **blocked** | The wire format lives in `VCModel.dll`; the Python only builds structs to hand it. No source, and reverse-engineering a full mesh codec is a project, not a slice |
| Legacy Yukes YOBJ/JBOY/PAC import/export | future | Pure Python, ~200 KB, different game family (not 2K26); valuable but out of this item's time-box |
| `GtPt` anchor records | future | Python handles only transfer/correction; record layout is 4 × i16 and partly documented, but needs the DLL's ordering |
| `HPL` mask stream | future | Pure Python container work; no sample in this folder |
| MTLS/JMTL material writers | future | Aurora already reads `.mtls`; the JMTL schema is a separate project |
| Blender operators, panels, presets, `_vendor/flatbuffers`, DLLs, `.flat` | **decline** | UI/vendor/native assets, not capabilities; must not ship |

## 4. Where Aurora stands

| Need | Existing in repo | Status |
|---|---|---|
| `.mcd` container facts (magic, version, `MDL!` chunks, bone/part names) | `animation/tools/mcd-2k26.js` | reuse; no geometry |
| `.mtls` reader | `animation/tools/aurora-formats/mtls.js` | reuse |
| YCL physics codec + mesh/bone assumptions | `addons/attirefit-v1-1-7/` (`ycl-blocks.js`, SPEC) | reuse for attire work |
| HKT/Havok mesh collision | `addons/havok-blender-addon-v3-0-9/` | reuse |
| CTG vertex-remap table | **none** | this item |
| Full MCD mesh codec | **none** (explicitly listed as opaque in `realistic-tables` and `attirefit`) | future/blocked |

Prior project knowledge: `animation/notes/2026-09-12-wwe2k-mdl-source-audit.md`
audited this same source tree for animation extraction and classified all 88
files; it did not analyse CTG. `CODE-REVIEW-2026-11-04/tool-forensics-full-read.md`
records the same. No prior CTG work exists.

## 5. Files produced

`src/ctg.js`, `tests/ctg.test.js`, `RECON.md`, `SPEC.md`, `REPORT.md`,
`PROVENANCE.md`; evidence in `.local/addons-analysis/blender-addon-v2-10-3/`
(`census.json`, `ctg-evidence.json`, `node-test.txt`, prototype scripts).
No `.ctg`, `.mcd`, `.dll`, `.flat`, `.py` or other input file was copied.
