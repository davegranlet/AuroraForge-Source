# PROVENANCE — `attire-parts-removal-2k26-v9-7`

**Worker:** W8 · 2026-11-10 (America/New_York)

## 1. Input set (read-only, never written)

Folder: `D:\Addons-Torip\decompile\Attire Parts Removal 2K26 V9.7\` — 12 files,
129 700 100 B. Hashes in `RECON.md`. Nothing under this path was written, moved,
renamed or deleted.

## 2. Reference controls (read-only)

`AURORA_2K26_EXTRACT` = `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root`
(v116 stock tree). Files read: `Characters\246_Mankind\246_Default_Attire\246_Attire.mcd`,
`AnimSystem\wwe\wwe.adefs`, `Gameplay\GameplayGroup.jsfb`. Hashes in `RECON.md`.

## 3. Cross-item evidence read (read-only, another item's input folder)

To learn the HPL semantics we read the Blender add-on item's input folder:

* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Serialize\hpl_roundtrip.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Blender\Extras\masking_hpl.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Serialize\companion_upgrade.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Serialize\model_serialize.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Link\wrapper.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Link\interface.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\vcskinmodel_import.py`
* `D:\Addons-Torip\decompile\Blender Addon_v2.10.3\WWE2K_MDL\Link\VCModel.dll` (bytes only;
  capstone disassembly around the `HPL!` immediate sites, no code copied)

This is interoperability research on a community tool. Only behavioural facts were
taken; no function body, string table, constant list or asset was copied into
`src/`. Our `src/attire-parts-removal-plan.js` was written from the measured bytes
and is structurally independent of the reference Python.

## 4. What was learned

* The 2K26 `.mcd` is a small sub-stream container: `MCD!` + entries
  `[u32 tagLen][u32 contentSize][tag][content]` + `END!`.
* The `HPL!` sub-stream is a per-LOD × per-scene (Ring=0, Entrance=1) vertex mask
  on named meshes (`M_Body`, `M_Head`, optionally attire meshes).
* The pack changes only the `HPL!` content; every other sub-stream is byte-identical.
* Removing mask entries reveals the baseModel where an attire part used to be —
  no geometry is edited.
* The reference add-on's canonical empty HPL is `HPL!` + `END!` + `u32 0`; the pack
  keeps 0-vertex `MESH` markers instead.

## 5. What was written

| Path | Kind |
|---|---|
| `addons/attire-parts-removal-2k26-v9-7/SPEC.md` | spec |
| `addons/attire-parts-removal-2k26-v9-7/RECON.md` | inventory + hashes |
| `addons/attire-parts-removal-2k26-v9-7/REPORT.md` | decision + tests |
| `addons/attire-parts-removal-2k26-v9-7/PROVENANCE.md` | this file |
| `addons/attire-parts-removal-2k26-v9-7/src/attire-parts-removal-plan.js` | our code |
| `addons/attire-parts-removal-2k26-v9-7/tests/attire-parts-removal-plan.test.js` | our tests |
| `.local/addons-analysis/attire-parts-removal-2k26-v9-7/*` | evidence scripts/output |

No binary, `.mcd`, `.dds`, `.jsfb`, `.sdb`, `.cak`, `.dll`, `.py` or asset from the
input set was copied into the repository. `addons/_tools/verify-cleanroom.mjs`
reports `clean: no banned artefact found`. A literal scan of the item tree for
`HPL_Ring`, `HPL_Entrance`, `masking_hpl`, `getBinaryHPL`, `vcmodel_vertex_remap`,
`hpl_roundtrip`, `Generate Empty HPL`, `VCModel` and both absolute input roots
returned no matches.

## 6. Confirmation

* Input read-only: **yes** — no write, move, rename or delete under
  `D:\Addons-Torip\decompile`.
* Cleanroom: **yes** — no copied code, strings, icons, translations or assets.
* Spec-first: **yes** — `SPEC.md` precedes `src/`.
* No binaries/assets in the repo: **yes**.
* No game launch, no writes to the installed game/mods/sound/CAK: **yes**.
* No git commit/push: **yes** (lead reviews and commits).
* No secrets printed: **yes**.
* 3-Series only: **yes**.
