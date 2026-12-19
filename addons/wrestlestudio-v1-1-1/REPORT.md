# REPORT — `wrestlestudio-v1-1-1`

**Decision: `implement` for the 2K26 material-library codec (`.mtls`, MTLs v6 / MTL! v4);
`decline` for the MCD mesh codec, the GUI/installer/.NET plugins and every bundled asset.
Worker:** W12 · **Date:** 2026-11-10 (America/New_York)

---

## 1. What the app is

WrestleStudio v1.1.1 is a **Tribute plugin bundle / content-creation suite for WWE 2K26**, not a
single editor. Its hub (`WrestleStudio.TributePlugin.dll`, entry `StudioPlugin`) provides setup, a
tool list, a store and a splash screen. The five tools are:

| Tool | Version | Engine | What it edits |
|---|---:|---|---|
| Attire Fit | 1.2.4 | compiled Cython `.pyd` | attires/materials between 2K19/2K25/2K26 |
| Belt Manager | 0.1.0 | readable Python + .NET | championship belts |
| Menu Maker | 1.0.1 | readable Python + WebView2 + .NET | menu screens, templates, videos |
| Media Importer | 1.3.2 | readable Python + .NET + yt_dlp/deno/ffmpeg | music / arena music |
| Show Tabs | 1.5.3 | .NET + `.dlp` | show tabs |

So it is a studio for **attires, belts, menus and music** — not models, entrances or arenas. The
only "scene export" is Menu Maker's menu-scene pipeline.

## 2. Module map

| Area | Modules | Readability |
|---|---|---|
| Attire Fit `app\` | `main`, `autofit`, `fit_engine`, `mcd_native`, `mcd_model`, `mcd_patch`, `mcd_fix`, `mcd_uvfix`, `materials`, `cas19`, `game19`, `game25`, `convert25`, `cak25`, `caw`, `caw_render`, `bcn`, `ddsio`, `dds_channels`, `cutout`, `formatter`, `imports`, `layout`, `library`, `links`, `nameplate`, `nrm_engine`, `nrm_templates`, `preview`, `project`, `service`, `slots`, `testslot`, `theme`, `tribute_link`, `ycl`, `viewer`, `engine`, `engine19`, `fixes`, `gamefiles`, `legacy`, `ref` | **compiled** (103 `.pyd`, Cython; 11 `.py` import stubs) |
| Belt Manager `bmgr\` | `service`, `beltfolder`, `render`, `gfx`, `collection`, `archives`, `backup`, `checks`, `zipin`, `view`, `settings`, `paths`, `ddsio` | readable Python |
| Belt Manager `lib\` | `core\mtl26`, `core\vcmodel`, `core\engine`, `gamefiles\{cak,crypto,game,hashes,oodle,textures}`, `bcn`, `dds`, `vfs`, `data\mtl_hashes.json` | readable Python + closed `VCModel.dll` |
| Menu Maker `app\` | `server`, `collection`, `templates`, `presets`, `menuscreens`, `menupacks`, `title`, `fx`, `glow`, `livevideo`, `install`, `pack`, `vfs`, `videokit`, `ytvideo`, `layers`, `layout`, `logo`, `screens`, `catalog`, `anims`, `bcn`, `camera`, `cutout`, `dds`, `fastbinkpipe`, `intros`, `menus`, `navgrid`, `rivals`, `settings` + `web\*` | readable Python + WebView2 web app |
| Media Importer `mi\` | `service`, `app`, `pipeline`, `remix`, `media`, `gfx`, `gfxbuild`, `gfxanim`, `albumart`, `config`, `flatbuf`, `pack`, `songmeta`, `soundtracks`, `spotify`, `tools`, `tribute`, `wwise`, `youtube`, `oldgfx`, `oldlists`, `bink`, `dds`, `aipack` + bundled `yt_dlp`/deno/ffmpeg | readable Python + large runtime |
| .NET | hub `StudioPlugin`, `BeltManagerPlugin`, `MenuMakerPlugin`, `MusicImporterPlugin`, `ShowTabsPlugin`, `AttireFitPlugin` | decompilable (not needed for this slice) |

## 3. Decision per slice

| Slice | Decision | Reason |
|---|---|---|
| **2K26 material library (MTLs v6 / MTL! v4)** | **implement — delivered** | complete readable read+write reference; pure data; 200/200 real files byte-identical |
| 2K26 MCD mesh arrays | **decline / blocked** | AttireFit `mcd_*.pyd` are Cython-compiled; BeltManager binds closed `VCModel.dll`; no readable wire format. Same blocker as `addons/blender-addon-v2-10-3` §6.1 |
| YCL physics | **decline** | already owned by `addons/attirefit-v1-1-7` |
| CAK / Oodle / texture / DDS / BC7 | **decline** | Aurora already has `cak-foundry`, `animation/tools/texture-2k26.js`, `jewel-dds.js` |
| Menu scene / templates / video | **decline** | GUI + WebView2 web app; JSFB-based; not a provable offline slice |
| Music / arena music import | **decline** | Aurora already has `build-music-pck.js`, `build-wem.js`, `edit-2k25-music-list.js` |
| Fit solver / Blender geometry | **decline** | Blender-driven, not a slice |
| .NET plugins, installer, WebView2, ONNX, bundled packs, `mtl_hashes.json` | **decline** | GUI/installer/assets; never shipped |

**Prior implementation noted:** the programme's `Blender Addon_v2.10.3` input also contains a
readable writer, `WWE2K_MDL/Serialize/mtls_writer.py` (20,246 B), but it serialises only the
reference-based **stub** form (36-byte empty `MTL!` blocks, FNV1a-64 path keys) and was left as
future work by `addons/blender-addon-v2-10-3` §2. Our codec is an independent implementation that
covers both the stub form and the full-block form, and is proven against 200 real files of both
kinds.

## 4. Delivered slice

`src/mtl26.js` — dependency-free Node codec:

* `parse(buffer)` → `{ version, names, materials:[{ name, key, shader, technique, head:[a,b,c],
  params:[{ name, type, hash, value }] }] }` with hard bounds/type validation;
* `emit(document, { hashTable })` → `Buffer`, byte-exact, refusing a parameter with no known hash;
* `inspect(buffer)` → JSON-safe summary (parameter type names, hashes, values);
* `roundtrip(buffer)` → `{ bytes, outBytes, identical, out }`;
* `fnv1a64Lower(text)` / `jmtlPathKey(relativeDir, materialName)` → the `u64` TOC key of a
  reference-based material, verified against the real basemodel keys;
* CLI: `node src/mtl26.js inspect <file>` and `roundtrip <in> <out>`.

The name hashes and raw head words are preserved from the parsed file, so **no hash table or other
data from the input set is needed or shipped**. A parsed file re-emits byte-identically. One codec
covers both the full-block form (props/arena/belts/attire) and the 36-byte reference-based stub
form (character basemodels, CAS accessories).

## 5. Test command and result

```
cd C:\nt100-codebasemain
node --test addons/wrestlestudio-v1-1-1/tests/mtl26.test.js
```

Without external inputs (`AURORA_2K26_EXTRACT` unset):

```
tests 9   pass 7   fail 0   skipped 2   (exit 0)
```

With the v116 extract:

```
$env:AURORA_2K26_EXTRACT="D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root"
tests 9   pass 9   fail 0   skipped 0   (exit 0)
```

Coverage: synthetic round-trip (every parameter type, two materials, byte-identical and stable
across a second round-trip); type-name/hash reporting; emit refusal for an unknown hash; the
FNV-1a-64 TOC key rule; parse refusals (bad magic, wrong version, truncation, bad block version,
unknown type); real-file round-trip including reference-based stub libraries and their TOC keys;
agreement with the existing `animation/tools/aurora-formats/mtls.js` reader.

## 6. Parity evidence (offline, real game files)

`LIMIT=400 PER_ROOT=40` over the v116 extract (200 files, 5 subtrees: Arena, Props, Characters,
Belts, CAS):

| Probe | Result |
|---|---|
| Our codec, parse + emit | **200 / 200 byte-identical**, 0 errors |
| Reference `mtl26.py` read + write on the same 200 files | **200 / 200 byte-identical**, 0 errors |
| Existing `animation/tools/aurora-formats/mtls.js` vs our reader (count + names) | **200 / 200 agree** |

Parameter types present: float 3 010, vec2 564, vec3 360, vec4 237, texture 435, texture-hash 423,
int 53. The sample includes reference-based stub libraries (40 CAS accessory files at 76 bytes and
character basemodel stubs such as `100_The_Rock_2017/BaseModel/baseModel.mtls`); our reader
re-emits them byte-identically and their TOC keys match `jmtlPathKey()`. Full evidence:
`.local/addons-analysis/wrestlestudio-v1-1-1/export/roundtrip-evidence.json`,
`reference-roundtrip-evidence.json`, `reader-agreement-evidence.json`.

## 7. Gaps

1. **MCD mesh authoring is still blocked.** This item does not change that; the wire format is in
   compiled `.pyd` / `VCModel.dll`. See `addons/blender-addon-v2-10-3` §6.1.
2. **Parameter semantics** (what each shader parameter means) are not established; only the wire
   types and names are read.
3. **Texture path hash preimages** are not resolved; the `u64` is preserved, not interpreted.
4. **Type 1 (bool)** was not observed; the codec refuses it, matching the reference.
5. **Editing** a value and re-emitting is possible only when the parameter name hash is known
   (parsed first or supplied); there is no hash-derivation algorithm. The material TOC key *is*
   derivable for reference-based stub libraries (`jmtlPathKey`), but not for full-block libraries.
6. **Engine acceptance** of a re-emitted library is unverified; this is an offline item.
7. Menu scene, music, fit solver and the .NET plugins remain untouched.

## 8. Files written

```
addons/wrestlestudio-v1-1-1/
  RECON.md          inventory, hashes, classification, module map, prior knowledge
  SPEC.md           the MTLs/MTL! container, types, alignment, failure modes
  REPORT.md         this file
  PROVENANCE.md     what was read, what was learned, nothing copied
  src/mtl26.js      the codec + CLI
  tests/mtl26.test.js
.local/addons-analysis/wrestlestudio-v1-1-1/export/
  roundtrip-evidence.js / .json
  reference-roundtrip.py / .json
  reader-agreement.js / .json
  history-search.txt
```

No `.pyd`, `.dll`, `.exe`, `.onnx`, `.zip`, `.json` data file, `.mtls` or other asset from the
input set is in the repository. `node addons/_tools/verify-cleanroom.mjs addons/wrestlestudio-v1-1-1`
reports `clean: no banned artefact found`.

## 9. Lead hand-off (3-Series only)

* Wire `src/mtl26.js` into the 3.0.x material surface as an **MTLS** entry beside
  `animation/tools/aurora-formats/mtls.js`. The existing reader stays the inspector; this codec
  adds the writer and byte-exact re-emission.
* The 200-file parity sample is the acceptance evidence for the writer; no runtime launch is
  required for this item.
* Do not propose a 2-Series change: 2-Series is bug-fix-only from 2.2.7 (owner decision
  2026-11-09).
* If model authoring is scheduled, the MCD mesh-codec decision (blocked) must be taken first; this
  item does not unblock it.

**Next step (owner):** none required for this item. The only open decision is the pre-existing MCD
mesh-codec blocker, which belongs to the model-format item, not this one.
