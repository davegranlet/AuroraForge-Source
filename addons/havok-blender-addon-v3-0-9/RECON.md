# RECON — `havok-blender-addon-v3-0-9`

**Item:** Havok Blender Addon v3.0.9 ("Havok Collision", author `Fred`, TributeModding build)
**Tier:** T0 (readable Python; no decompilation needed)
**Input (read-only):** `D:\Addons-Torip\decompile\Havok_Blender_Addon_v3.0.9\Havok_Blender_Addon\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. File inventory and hashes

Hashes were taken from the input files themselves (`Get-FileHash -Algorithm SHA256`,
literal path). Byte-for-byte copy of the list:
`.local/addons-analysis/havok-blender-addon-v3-0-9/input-hashes.txt`.

| Path (relative to `Havok_Blender_Addon\`) | Bytes | SHA-256 | Class |
|---|---:|---|---|
| `__init__.py` | 6 163 | `72AEDB4A1ADAD35E7E3C0AC026D2DDB950CCDD5B0E203F1931FBB01F6FCBD1EC` | Python source |
| `BlenderLink\import_hk.py` | 11 469 | `E8CACA5CB7C9DDF615280ED6C7557327B9736623DE8349A85B0956846546F59A` | Python source |
| `BlenderLink\ui_pannel.py` | 31 307 | `5DBBC5EF5C373F2F92CBD07BCD566CD93FC4963EDCFE1C531E69ADD3A3D33EAF` | Python source (UI) |
| `Library\hkLib.dll` | 591 872 | `41219D222B068FB0E6DD57C2D63E35C3EB07D3A21483B658DFDD75643E2B3CEB` | Native x64 PE, no CLR |
| `Library\hkTypeDefs.py` | 82 020 | `7D25EDE9A4FA44BC0082FB7785C5E90CB832271D4F9E4821F390C1C899CA6B46` | Python source (data model) |
| `Library\TBODY.bin` | 76 728 | `F88464457FC0E294BF5BE8828FE9F15BC3E6DB193068293959C64932C5F6152E` | Binary data (type registry) |
| `Library\Wrapper.py` | 41 786 | `5B2F2F022F49680976A16C4A2ADEC6EB773403F45BEB5116B934D778E597C5C2` | Python source (ctypes) |
| `Serialize\export_hkt.py` | 8 962 | `641D07DC821D74943B288B5BAB640378D31C0DDFD0A4811E1613CD2F265DB2B3` | Python source |
| `Serialize\shapehandler.py` | 27 040 | `61089305CFF02A356C334C3E2D9BCDB0271235F0D8CADBAE3D9D2F3BA08E00F7` | Python source |

Total 0.8 MB, 9 files. No `.pyd`, no ONNX model, no icons, no translations, no config
files, no `blender_manifest.toml` (legacy `bl_info` addon, Blender 4.0+).

## 2. Classification

* **Python source (8 files, 208 KB):** the whole addon logic. It imports `bpy`,
  `bmesh`, `mathutils`, `numpy` (only for two trigonometric helpers) and `ctypes`.
* **Native binary (1 file, 578 KB):** `hkLib.dll` — PE32+ x64, machine `0x8664`,
  time stamp `1781216604`, sections `.text/.rdata/.data/.pdata/.rsrc/.reloc`,
  **76 exported C functions** (`gethkLib`, `WritehkTagFile`, `getExtendedCBodyInfos`,
  `sethknpShapeInfo`, `getNavMeshVerts`, `loadTypeRegistry`, …). No CLR directory:
  it is a C API over the Havok SDK, used through `ctypes.CDLL` in `Wrapper.py`.
* **Binary data (1 file, 76 KB):** `TBODY.bin` — the Havok **type registry**
  (`HKREG\0`, registry version `0x170`) loaded by `hkLib.dll` at add-on start.
  It is a class/member database (member names, types and byte offsets), not a body
  or skeleton table.

### File-format reality check

The item title in the work queue says "Havok packfile (.hkx)". That is not what
this add-on handles. Measured on the source and on real files in this repository:

* The operators are `import_scene.hkt` / `export_scene.hkt`, with
  `filename_ext = ".hkt"`.
* The DLL entry points are `gethkLib` / `WritehkTagFile`; `Wrapper.writeLibraryToFile`
  calls `setAssetName`, `setModellerName` and `WritehkTagFile`.
* Real inputs are **Havok tag files** (`TAG0` + `SDKV` + section records), e.g.
  `animation/tools/fixtures/hkt/SashaBanks_Glasses_v2019.hkt` (SDK `20190200`),
  `Props\9410_ringbell\havok\Tray.hkt` (SDK `20230100`).

So the capability is "author/decode **hknp physics scene data** (collision bodies,
shapes, constraints, navmesh) inside a `.hkt` tag file", not animation `.hkx`
packfile work. No `.hkx` file exists anywhere in this repository.

## 3. Dependency and configuration notes

* `__init__.py` appends `Library`, `Serialize`, `BlenderLink` to `sys.path` and builds
  every operator from those modules. `hkTagFile.Init()` loads `Library\hkLib.dll`
  by absolute path and `loadTypeRegistry()` loads `Library\TBODY.bin`.
* `Wrapper.writeLibraryToFile` rewrites the asset name: any path under the user's
  home directory is replaced by the literal `C:\Temp_Havok` before it is written
  into the file, and the modeller string is set to `Blender <version>`.
* The add-on stores loaded libraries in `bpy.types.Scene.pTagFile` and in a
  `PointerProperty` *string* (`ptr_to_str`/`str_to_ptr`); this is process-lifetime
  state and cannot be serialised into a `.blend` safely.
* Save handlers: `bpy.app.handlers.depsgraph_update_post` → `CleanuphkLibs`, which
  frees libraries whose collection was deleted.
* No network access, no licence check, no DRM/anti-cheat interaction. The add-on is
  a free editor front-end for the Havok SDK; its Patreon link is only a preferences
  button.

## 4. What is source, what is binary, what is data

| Kind | Files | Why it matters |
|---|---|---|
| Source we may study and re-specify | all `.py` | behaviour, enums, geometry heuristics |
| Binary we must not ship or link | `hkLib.dll` | Havok SDK wrapper; Aurora must not depend on it |
| Data we may inspect, not copy | `TBODY.bin` | registry schema (names/offsets) used as layout evidence |
| Data we neither ship nor copy | none | no assets in this item |

`TBODY.bin` was parsed read-only in the analysis workspace to read class sizes and
member offsets. No byte of it is embedded in our code or fixtures.

## 5. Repository-side inputs used for verification

Read-only; hashes taken for the tests we actually run:

| File | Bytes | SHA-256 | Use |
|---|---:|---|---|
| `animation/tools/fixtures/hkt/SashaBanks_Glasses_v2019.hkt` | 10 376 | `6DE56C30F146B52765349115903E30AB7FB3F1AD80B1FA75EF58F8AFE96F88FF` | SDK 2019 layout test |
| `.../Props/9410_ringbell/havok/Tray.hkt` | 9 488 | `0C75BCD74107CB2C8247FB4F888D5664CD16591E2397B7A06AB9EBE5AD0A5CEB` | SDK 2023 layout test |
| `.../Props/9414_Shillelagh/havok/Bat.hkt` | 7 896 | `BF6B344D41BA07396F057499D9ED057F20A9A44F0DE843402B221E1080C77340` | second 2019 file |
| `.local/.../Floor_Mattress.hkt` (optional) | 15 588 | — | SDK 2025 with `TPTR/THSH/PTCH` (test skipped if absent) |

## 6. Existing Aurora capability found before writing code

* `animation/tools/hkt-2k26.js` + `hkt-2k26.test.js` — scans for section tags and
  patches scalars at explicit offsets, with a byte-change guard. No typed records.
* `animation/tools/hkt-inspect.py`, `hkt-inspect-constraints.py` — probe scripts
  that call the vendor DLL directly (hard-coded `D:\release-tests\...\hkLib.dll`)
  to dump body names/matrices. Evidence tooling, not a production reader.

Conclusion recorded in `REPORT.md`: the container level is partially owned; the
typed record level and the authoring geometry are the gaps this item closes.
