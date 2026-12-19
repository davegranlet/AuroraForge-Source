# RECON — `arenafx-blender-addon-v3-1-7`

**Item:** `arenafx-blender-addon-v3-1-7` — tier T0 (`port-from-source`)
**Worker:** W15, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\ArenaFX_Blender_Addon_v3.1.7\`
**Output:** `addons/arenafx-blender-addon-v3-1-7/`
**Evidence:** `.local/addons-analysis/arenafx-blender-addon-v3-1-7/`

---

## 1. Census (code first, asset bulk ignored)

117 files, 2,698,835,386 bytes. The payload is 99.93 % Blender asset bulk:

| Ext | Count | Bytes | Note |
|---|---:|---:|---|
| `.blend` | 4 | 2,697,003,925 | 99.93 % of the item; declined |
| `.dll` | 1 | 973,312 | `Engine\FXEngine.dll` — the actual codec, declined |
| `.py` | 58 | 455,583 | 39 authored files / 5,868 LOC excluding `Vendor/` |
| `.pyc` | 38 | 362,972 | CPython 3.10 + 3.11 bytecode; declined |
| `.pyi` | 10 | 24,835 | vendored attrs stubs |
| misc | 4 | 14,759 | `RECORD`, `WHEEL`, `py.typed` ×2 |

Per directory: `Arena_PropsSets` 8 files / 2,562.08 MB · `Arena_Lights` 10 / 9.03 ·
`Arena_Crowd` 10 / 1.13 · `Engine` 2 / 0.95 · `Vendor` 73 / 0.56 ·
`Arena_Show_Assets` 7 / 0.03 · `Arena_ParticleSet` 5 / 0.01 · `Utilities` 1 / 0.01.

The four `.blend` files are `Arena_PropsSets/Prop.blend` (2,600,515,884),
`Arena_PropsSets/EnvBase.blend` (85,990,045), `Arena_Lights/Mesh.blend` (9,331,540)
and `Arena_Crowd/Chair_Mesh.blend` (1,166,456). They are mesh/prop libraries,
not code. **Declined.**

## 2. Code map (`.py`, authored only — `Vendor/` excluded)

| Family | Files (size KB) | Role |
|---|---|---|
| `Arena_Lights` | `Export.py` 23.2 · `Import.py` 27.9 · `Light_Config.py` 18.2 · `Light_Panel.py` 22.2 · `Animation_Handler.py` 7.8 · `Auto_Pather.py` 8.1 · `Beam_Conversion.py` 3.4 · `Create.py` 3.3 · `attributes_and_helpers.py` 15.1 | arena light shows / beams / sections |
| `Arena_PropsSets` | `Import_Prop.py` 9.4 · `Export_Prop.py` 8.8 · `Add_Props.py` 3.2 · `Create_Prop.py` 4.0 · `Prop_Config.py` 2.1 · `Prop_Panel.py` 4.2 | prop-set placements |
| `Arena_ParticleSet` | `Import_Particle.py` 5.4 · `Export_Particle.py` 3.8 · `Create_Particle.py` 2.5 · `Particle_Config.py` 0.7 · `Particle_Panel.py` 1.8 | particle effect placements |
| `Arena_Show_Assets` | `Import_ShowAsset.py` 11.0 · `Export.py` 9.7 · `Import_Asset.py` 3.8 · `Prepare_Scene.py` 3.3 · `ShowAsset_Panel.py` 2.1 · `File_Selector.py` 1.4 · `ShowAsset_Config.py` 1.2 | 2D screen/tron layouts |
| `Arena_Crowd` | `WWE2K_Crowd_Export.py` 4.8 · `WWE2K_Crowd_Import.py` 3.3 · `Madden_Importer.py` 2.5 · `Direct_Convert.py` 2.3 · `Rotate_Crowd.py` 1.1 · `Create_Crowd_Group.py` 1.4 · `Crowd_Panel.py` 1.5 · `Madden_Config.py` 0.3 · `WWE2K_Config.py` 0.6 | crowd instance layouts |
| `Engine` | `Wrapper.py` 24.4 | ctypes bindings to `FXEngine.dll` |
| `Utilities` | `quick_work.py` 12.2 | copy/paste helpers |
| `Vendor` | `attr`/`attrs` 25.3.0, 73 files | third-party, declined |

`__init__.py` (7.5 KB) registers 52 `bl_idname` operators/panels and 10
scene/object property groups. All binary encoding/decoding is delegated to
`Engine\FXEngine.dll` through `Engine\Wrapper.py`; the Python side is Blender UI
plus a JSON↔Blender mapping layer and contains **no format code of its own**.

## 3. What it authors and which game formats it writes

| Family | Reads | Writes |
|---|---|---|
| Lights | `.jsfb` (`Deserialize_Lights_20/22/23/24/25/26`) | `.jsfb` (`Serialize_Lights_24/25/26`); animation templates JSON in `%APPDATA%\ArenaFX` |
| Prop sets | `.jsfb` (`Deserialize_propset/_25/_26`) | `.jsfb` (`Serialize_propset/_25/_26`) |
| Particle sets | `.jsfb` (`Deserialize_ParticleSet`) | `.jsfb` (`Serialize_ParticleSet`) |
| Show assets | `.jsfb` (`Deserialize_ShowAssets_22/24/25/26`) | `.jsfb` (`Serialize_ShowAsset_24/25/26`) |
| Crowd | `.inst` (`parse_inst_file`), Madden `.xml` (`parse_madden_crowd`) | `.inst` (`write_inst_file`), 2K crowd (`.inst` via `convert_to_2k`) |

Referenced game assets: `.mcd`/`.mdl` models, `.mtls` materials, `.ycl`,
`.hkt`, `.bdy`+`.idx` collision pairs, `.dds`, `.bk2`, `.fntpck`, `.pkfx`.
No `.cak`, `.sdb`, registry or manifest handling; no hardcoded game-install path.

`.jsfb` is a FlatBuffer; the DLL strings include `Failed to parse FlatBuffer
data.` and the lights deserializer requires the identifier `Game`.

## 4. Key input hashes (SHA-256, measured 2026-11-10)

| File | Hash |
|---|---|
| `__init__.py` | `4499A3B074F326CAA67167513F17C50270ABC56A5B59FF8B3B38A64347E03A25` |
| `Engine/Wrapper.py` | `62E584B15EF9CF4657D6AD61F7EEFA2187600754FBDD1E57659D663C8E7CD998` |
| `Engine/FXEngine.dll` | `7FA6923BFF133EF9BA28E21FC01FC75354B5227C05AD4C3FD79109F6B50333EA` |
| `Arena_Lights/Export.py` | `24949F3DB5808033B342C716C299E97E68F936C2B7A76180C8A5D92C8E342B36` |
| `Arena_Lights/Import.py` | `59C5C6F6929CBCFBF02992794050BE4E5BFB8D9EE86F6BA915C6C30445A8F8A1` |
| `Arena_Lights/attributes_and_helpers.py` | `59D6340845BF9FE4F15EBAF31C29730D3649DE40BAAC92FEF4AB103D4057AAAF` |
| `Arena_ParticleSet/Export_Particle.py` | `23D1CB993A56BAEAC7B77A49419DC895BE7E038F90B95302087F23E9304443D1` |
| `Arena_ParticleSet/Import_Particle.py` | `31AA570B2DFA3B66C7163ED1DED6B7EBE89F30374F01C39EFAF73E0AFC69A805` |
| `Arena_PropsSets/Export_Prop.py` | `617F178A13475C4770A959F216A72FAD9829FA63AA121F22F2C46A0F66B107B5` |
| `Arena_PropsSets/Import_Prop.py` | `1497CE648F3022B99B9898A0DDF1F8652373390123133DF9E72F4986AB342395` |
| `Arena_Show_Assets/Export.py` | `B387C1FA53B18F9B51A226BA19690BA2A8EC83E3AD9EC02D80A43D4F07BEDCEA` |
| `Arena_Show_Assets/Import_ShowAsset.py` | `7B2667D6E072C6F9CB585F97599CF2EAA52E6F6BDD1B998BCC8D39E062F58533` |
| `Arena_Crowd/WWE2K_Crowd_Export.py` | `9291CBE9A7C4FDA2ABF517FB2A106AE7E41596F294F3DC9469F36CE6E535600A` |
| `Arena_Crowd/WWE2K_Crowd_Import.py` | `DB0A196B1A0DD60B5B452B1B5C918EDE6A8F2A49A38F08222FA1834DD1C3D2E4` |

The input DLL hash matches the DLL recorded by the earlier ArenaFX inventory
(`inventory/6th-tools/arenafx-blender-addon.md`), so the two sources are the
same build.

## 5. Existing Aurora capability (cited before choosing a slice)

| Capability | Where |
|---|---|
| Lights field map + verifier | `animation/tools/arenafx-lights-map.js`, `inventory/6th-tools/arenafx-lights-field-map.json` (13,562 checks, 0 mismatches) |
| Prop-set field map + verifier | `animation/tools/arenafx-propset-map.js` |
| Show-asset field map + verifier | `animation/tools/arenafx-showassets-map.js` |
| Generic in-place JSFB field editor | `animation/tools/jsfb-field-editor.js` |
| ParticleSet reader / writer | `animation/tools/aurora-formats/particle-set.js`, `animation/tools/write-particleset-2k26.js` |
| Crowd `.inst` reader | `animation/tools/aurora-formats/inst.js`, `animation/tools/arena-crowd-layout.js` |
| FlatBuffer splice primitives | `animation/tools/jsfb-append-lib.js` |
| Reference oracle wrapper | `animation/tools/arenafx-oracle.py` (read-only, never shipped) |

The gap: **no named lights writer/editor**. The map is proven but only feeds
ad-hoc patches; `animation/workflows/arenafx-lights-20261107/demo-named-edit.js`
is a hard-coded prototype. This item productionizes that slice.
