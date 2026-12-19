# RECON — `wrestlestudio-v1-1-1`

**Worker:** W12 · **Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\WrestleStudio_v1.1.1\` (hashed before use)
**Output:** `addons/wrestlestudio-v1-1-1/`

## 1. What the item is

**WrestleStudio v1.1.1 is not one application — it is a bundle of five Tribute plugins plus
their Python/ .NET engines.** The hub is a .NET Tribute plugin (`WrestleStudio.TributePlugin.dll`,
entry `WrestleStudio.TributePlugin.StudioPlugin`, `plugin.json` id `wrestlestudio`, api 1) that
provides setup, a tool list, a store and a splash screen. The actual work is done by:

| Tool | Version | Plugin id | Engine | Purpose |
|---|---|---|---|---|
| **Attire Fit** | 1.2.4 (2026-11-05) | `attirefit.bridge` | compiled `.pyd` (Cython) + Python stubs | fit/convert attires and materials between 2K19/2K25/2K26 |
| **Belt Manager** | 0.1.0 | `wrestletool.beltmanager` | readable Python + .NET plugin | championship belts: slots, pictures, title videos, physics |
| **Menu Maker** | 1.0.1 | `menumaker` | readable Python + WebView2 web app + .NET plugin | menu screens, templates, videos, title screen |
| **Media Importer** | 1.3.2 | `musicimporter` | readable Python + .NET plugin + `yt_dlp`/deno/ffmpeg | music and arena music import |
| **Show Tabs** | 1.5.3 | `showtabs` | .NET plugin + `.dlp` | show tabs |

So the "studio" is a **content-creation suite for WWE 2K26** (attires, belts, menus, music), not a
model/entrance/arena editor. The closest thing to a "studio scene export" is Menu Maker's menu
scene/template pipeline.

## 2. Inventory (measured 2026-11-10)

| Subtree | Files | MB | .py | .pyd | .dll | .exe | .onnx | .dlp | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `WrestleStudio\` | 3 | 0.1 | 0 | 0 | 1 | 0 | 0 | 0 | hub plugin + `plugin.json` |
| `tools\AttireFit\` | 164 | 40.7 | 11 | 103 | 4 | 1 | 0 | 0 | compiled engine; 11 `.py` are import stubs |
| `tools\BeltManager\` | 39 | 1.0 | 28 | 0 | 1 | 1 | 0 | 0 | readable Python engine |
| `tools\MenuMaker\` | 80 | 129.6 | 38 | 0 | 4 | 2 | 2 | 0 | includes `The Xeno Pack.zip` (87 MB) and SAM ONNX models (19.5 MB) |
| `tools\MusicImporter\` | 1 888 | 354.7 | 1 526 | 72 | 12 | 6 | 0 | 2 | 1 526 `.py` are the bundled `yt_dlp`/runtime; 354 MB is the deno/ffmpeg runtime |
| `tools\ShowTabs\` | 4 | 0.7 | 0 | 0 | 1 | 0 | 0 | 1 | .NET plugin + `.dlp` |
| **Total** | **2 186** | **527.1** | **1 603** | **175** | **23** | **11** | **2** | **3** | — |

The inventory's `374 files / 506.5 MB` counts the shipped program without the MusicImporter runtime
tree; the full folder is 2 186 files. The 36 binaries / 14 .NET assemblies / 22 native binaries in
the inventory are the shipped executables and libraries.

## 3. Classification and dependencies

* **Readable Python (the only portable source):** BeltManager `program\`, MenuMaker `app\`,
  MusicImporter `program\mi\`. These are plain CPython 3.13 source.
* **Compiled Python:** AttireFit `app\*.pyd` are Cython extension modules (strings show
  `../c\mcd_native.c`, `mcd_native.blocks`, `Model._read_bones`, `Model._read_meshes`,
  `Piece`, `levels`, `masking`). The 11 `.py` files beside them are import stubs that
  `exec_module` the `.pyd` and call `_af_main()`.
* **Closed binary dependency:** `VCModel.dll` (the Blender add-on 2.10.3 model library). BeltManager
  binds it with `ctypes` (`lib\core\vcmodel.py`); AttireFit carries its own compiled equivalent.
* **.NET:** six Tribute plugins (hub, AttireFit bridge, BeltManager, MenuMaker, MusicImporter,
  ShowTabs) plus `ShowTabs.dlp`.
* **Bundled assets (never to be shipped):** `The Xeno Pack.zip`, SAM ONNX models, `blank_intro.bk2`,
  web thumbnails/template JPGs, AttireFit `ref\*.npz` body models, `mtl_hashes.json`,
  `rough_curve.json`, roster/skeleton/slots JSON.

## 4. Key hashes (SHA-256, measured before use)

| File | Bytes | SHA-256 |
|---|---:|---|
| `tools/BeltManager/.../lib/core/mtl26.py` | 9 009 | `5B47ED5B54953127518B519208DBADAFE9204DCB1B4BDEE2816A434BB6EEDC45` |
| `tools/BeltManager/.../lib/core/vcmodel.py` | 19 042 | `AB2B6CF6228072D27C79909047D986A77FE87DFDA69E1A54086BDCBEB266C6AD` |
| `tools/BeltManager/.../lib/core/engine.py` | 6 063 | `FADC05D2D761AE1E52D8DCC1AB3D7A8E332B441F78D157AFD500C49E32849759` |
| `tools/BeltManager/.../lib/data/mtl_hashes.json` | 1 868 | `8074497205B5B7FA6BB20482126A001B4F4A4890A062B31C6B29FAB87E8B52B6` |
| `tools/BeltManager/.../lib/gamefiles/crypto.py` | 13 192 | `32FB48E05E5518F9992B08DE4CF796AE37953B1894E18F76A732FBF7E8385F92` |
| `tools/BeltManager/.../lib/gamefiles/textures.py` | 15 047 | `15CED0C92571651C1674224B21B8198E8F247251ECE4DEAA4E52F6CCCB8B2483` |
| `tools/MenuMaker/MenuMaker/README.txt` | 22 895 | `ACE9C6868C73DE805ACA4AD006E3F3FF0EDAF157BC94006213E770AC82788D3E` |
| `tools/AttireFit/AttireFit/README.md` | 138 304 | `90B91711F8F7BB4BB1A675A9C0105C09E2BF9905043618B1151C7EF0D871C15F` |
| `WrestleStudio/WrestleStudio.TributePlugin.dll` | 137 216 | `DD1F40ECD5A46EB18978A883E0A904C2AD457A296F335FCB15AEB99526C17673` |
| `WrestleStudio/plugin.json` | 205 | `EBAF87B5C17E6082A159C968AD4D2B253CAF570EDE138CD92BBE5CC6BF2C231A` |
| `tools/AttireFit/.../app/mcd_native.pyd` | 220 160 | `40AC4762E19A8C4CF20CB02EC874268325917ADBB9A264C067BF103232A28E55` |
| `tools/AttireFit/.../app/mcd_model.pyd` | 141 312 | `42BED34A3C6D99F3A31048612C4678056E91400E7D7E90AF4CF6FFA6F3DABEFA` |
| `tools/AttireFit/.../app/mcd_patch.pyd` | 155 648 | `CED0EC03F4D26D0AB94C666DC6BCD46EE761AEA1FB8A09855C1602724FAA3181` |
| `tools/AttireFit/.../app/mcd_fix.pyd` | 141 312 | `A059B73A8302A524D537DA432297DDC435C76B2D51C032E96650F1FB44C50151` |
| `tools/AttireFit/.../app/materials.pyd` | 306 688 | `EE0040B0F7E5A43F0CD8FD7144DE389B77B0ED6542FD68F08421D57AA6007357` |
| `tools/AttireFit/.../app/ycl.pyd` | 617 984 | `908EEA9B86A8263CC647D4E20333F379A5B2CE047B5B0FB11C3125E7643CB7E4` |
| `tools/BeltManager/.../BeltManager.TributePlugin.dll` | 378 880 | `FAB1B2C20E81A893506A2BBAD01415F6C67797E645DEDF185AAECE61CC6FFBDE` |
| `tools/MenuMaker/.../MenuMaker.TributePlugin.dll` | 77 824 | `29890B16A00B20B5518FA63C01878B8508B99EDA4D5C2381E7E5CDA9852E8443` |
| `tools/MusicImporter/.../MusicImporter.TributePlugin.dll` | 545 280 | `FAA35928CFBCBCB19923D618F0D3AC21F085E19ACEFDA17F70A201B1979DA971` |
| `tools/ShowTabs/ShowTabs/ShowTabs.TributePlugin.dll` | 598 528 | `FF87F09A1FFC80EB7BA1E9F76B3AD31D4A330A86E02A8B6B9C5B16A22EA70831` |
| `tools/ShowTabs/ShowTabs/ShowTabs.dlp` | 174 592 | `F70650068E91B432CC4E4FD7C3B9971FEE4E679BD05A26F2607EE96FECB56E39` |

## 5. Prior knowledge

* `node scripts/repo-knowledge/aurora-knowledge-query.js "mtls material library"` → 0 hits.
* `node scripts/repo-knowledge/aurora-project-history-search.js "mtls material"` → empty result
  (log at `.local/addons-analysis/wrestlestudio-v1-1-1/export/history-search.txt`).
* Programme items already covering adjacent ground: `addons/attirefit-v1-1-7` (YCL block codec),
  `addons/blender-addon-v2-10-3` (CTG codec; 2K26 MCD mesh arrays **blocked**, §6.1),
  `addons/realistic-tables` (prop package validator; MCD opaque).
* The `Blender Addon_v2.10.3` input carries a readable `WWE2K_MDL/Serialize/mtls_writer.py`
  (20,246 B, SHA-256 `A8AAAA43288D3393A7575CDF4A504268A7307B74027EDF7F092EF8D18B99026B`): a
  reference-based **stub** `.mtls` serializer (36-byte empty `MTL!` blocks, FNV1a-64 path keys).
  `addons/blender-addon-v2-10-3` left MTLS/JMTL authoring as future work, so no Aurora writer
  exists. Our codec covers both the stub and full-block forms.
* Existing Aurora readers: `animation/tools/aurora-formats/mtls.js` (read-only MTLs inspector),
  `animation/tools/mcd-2k26.js` (MCD container inspector), `cak-foundry` (CAK),
  `animation/tools/texture-2k26.js`, `jewel-dds.js`.

## 6. Candidate slices and decision

| Candidate | Evidence | Decision |
|---|---|---|
| **2K26 material library (MTLs v6 / MTL! v4)** | BeltManager `lib/core/mtl26.py` is a complete readable read+write implementation; 200/200 real files round-trip byte-identically | **implement** (this item) |
| 2K26 MCD mesh arrays | AttireFit `mcd_*.pyd` are Cython-compiled; BeltManager binds closed `VCModel.dll` | **decline/blocked** — no readable wire format; matches `blender-addon-v2-10-3` §6.1 |
| CAK / Oodle / texture / DDS codecs | BeltManager `lib/gamefiles/*`, `lib/bcn.py`, `lib/dds.py` | **decline** — Aurora already has `cak-foundry`, `texture-2k26.js`, `jewel-dds.js` |
| YCL physics | AttireFit `ycl.pyd` + `ref/*.ycl` | **decline** — already owned by `addons/attirefit-v1-1-7` |
| Menu scene / templates / video | MenuMaker `app/*.py` + `web/*` | **decline** — GUI/web app, JSFB-based, not a provable offline slice |
| Music / arena music import | MusicImporter `program/mi/*` | **decline** — Aurora already has `build-music-pck.js`, `build-wem.js`, `edit-2k25-music-list.js` |
| Fit solver / Blender geometry | AttireFit `engine/`, `viewer/` | **decline** — Blender-driven, not a slice |
| .NET plugins, installer, WebView2, ONNX, bundled packs, `mtl_hashes.json` | — | **decline** — GUI/installer/assets; never shipped |
