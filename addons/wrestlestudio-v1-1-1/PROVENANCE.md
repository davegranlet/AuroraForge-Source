# PROVENANCE — `wrestlestudio-v1-1-1`

**Worker:** W12 · **Date:** 2026-11-10 (America/New_York)

## 1. Sources read (read-only, hashed before use)

| Source | SHA-256 (first 16) | Use |
|---|---|---|
| `D:\Addons-Torip\decompile\WrestleStudio_v1.1.1\WrestleStudio_v1.1.1\tools\BeltManager\BeltManager\program\lib\core\mtl26.py` | `5B47ED5B54953127…` | the MTLs v6 / MTL! v4 container layout and parameter types |
| `…\tools\BeltManager\BeltManager\program\lib\core\vcmodel.py` | `AB2B6CF6228072D2…` | confirms MCD IO is a ctypes binding to closed `VCModel.dll` |
| `…\tools\BeltManager\BeltManager\program\lib\core\engine.py` | `FADC05D2D761AE1E…` | confirms the model engine is the Blender add-on 2.10.3 |
| `…\tools\BeltManager\BeltManager\program\README.txt` | — | tool purpose |
| `…\tools\MenuMaker\MenuMaker\README.txt` | `ACE9C6868C73DE80…` | tool purpose |
| `…\tools\AttireFit\AttireFit\README.md` | `90B91711F8F7BB4B…` | tool purpose |
| `…\WrestleStudio\WrestleStudio.TributePlugin.dll` + `plugin.json` | `DD1F40ECD5A46EB1…` / `EBAF87B5C17E6082…` | hub plugin identity |
| `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Serialize\mtls_writer.py` | `A8AAAA43288D3393…` | prior readable stub-form writer; confirms the TOC key rule |
| `…\tools\AttireFit\AttireFit\app\mcd_native.pyd` (strings) | `40AC4762E19A8C4C…` | confirms Cython-compiled MCD reader |
| `…\tools\AttireFit\AttireFit\app\{mcd_model,mcd_patch,mcd_fix,materials,ycl}.pyd` | see RECON §4 | confirm the MCD/material/YCL engines are compiled |
| `…\tools\{BeltManager,MenuMaker,MusicImporter,ShowTabs}\*.TributePlugin.dll`, `ShowTabs.dlp` | see RECON §4 | .NET plugin classification only |
| 200 real `.mtls` files under `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` | see `roundtrip-evidence.json` | parity evidence |

No file under `D:\Addons-Torip\decompile` was written, moved, renamed or deleted.

## 2. What was learned

* WrestleStudio v1.1.1 is a Tribute plugin bundle (attires, belts, menus, music), not a single
  editor; its hub is a .NET plugin and its engines are Python + .NET.
* The 2K26 material library is `"MTLs"` v6 with `"MTL!"` v4 blocks. The layout is fully specified
  in `SPEC.md` and was confirmed by byte-exact round-trip on 200 real game files.
* The reference `mtl26.py` reader+writer and our independent implementation agree on 200/200 files.
* The existing Aurora reader `animation/tools/aurora-formats/mtls.js` agrees on material count and
  names for 200/200 files, but is read-only and does not preserve the file.
* The 2K26 MCD mesh wire format is not present in readable source: AttireFit's `mcd_*.pyd` are
  Cython-compiled and BeltManager binds the closed `VCModel.dll`. This matches the blocker already
  recorded by `addons/blender-addon-v2-10-3` §6.1.

## 3. What was written

* `addons/wrestlestudio-v1-1-1/src/mtl26.js` — our own implementation, written from `SPEC.md`.
* `addons/wrestlestudio-v1-1-1/tests/mtl26.test.js` — synthetic fixtures only; real-file checks are
  gated on `AURORA_2K26_EXTRACT`.
* `addons/wrestlestudio-v1-1-1/{RECON,SPEC,REPORT,PROVENANCE}.md`.
* Evidence under `.local/addons-analysis/wrestlestudio-v1-1-1/export/`.

## 4. Nothing copied

* No source, function body, string table, icon, translation or asset from the input set was
  copied into `src/` or `tests/`. The format rules are facts; the implementation is ours.
* No `.pyd`, `.dll`, `.exe`, `.onnx`, `.zip`, `.mtls`, `.json` data file or bundled model from the
  input set is in the repository. `node addons/_tools/verify-cleanroom.mjs addons/wrestlestudio-v1-1-1`
  reports `clean: no banned artefact found`.
* The reference `mtl26.py` was executed only as a read-only oracle on real files
  (`reference-roundtrip.py`); its output is evidence, not code.

## 5. Rules compliance

* Input read-only; every relied-on file hashed before use (RECON §4).
* Cleanroom: their `.py` treated as evidence; no code or assets copied.
* Spec-first: `SPEC.md` precedes the implementation.
* No game launch; no writes to the installed game, `mods`, `sound` or the live CAK slot.
* No git commits or pushes.
* No secrets printed.
* Only this slug's folder and `.local/addons-analysis/wrestlestudio-v1-1-1/` were written.
* 3-Series only: the integration note targets the 3.0.x app; no 2-Series change is proposed.
