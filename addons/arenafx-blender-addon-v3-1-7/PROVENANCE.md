# PROVENANCE — `arenafx-blender-addon-v3-1-7`

**Worker:** W15, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\ArenaFX_Blender_Addon_v3.1.7\`
**Output:** `addons/arenafx-blender-addon-v3-1-7/`
**Evidence:** `.local/addons-analysis/arenafx-blender-addon-v3-1-7/`

---

## 1. What was read

### Input set (read-only, hashed before use)

The whole tree was censused (`Get-ChildItem -Recurse`, extension histogram,
per-directory sizes). The authored `.py` files were read as evidence: the
registration `__init__.py`; `Engine/Wrapper.py` (ctypes signatures); the lights
`Export.py` / `Import.py` / `attributes_and_helpers.py` / `Light_Config.py`;
the particle, prop-set, show-asset and crowd import/export modules; and
`Utilities/quick_work.py`. `Engine/FXEngine.dll` was hashed and its export
names were taken from `Wrapper.py`; the DLL was **not** copied.

Key hashes are listed in `RECON.md` §4. The input DLL SHA-256
`7FA6923B…B50333EA` matches the DLL recorded by the earlier ArenaFX inventory,
so the input tree and that inventory describe the same build.

### Existing Aurora evidence (not the input set)

* `inventory/6th-tools/arenafx-blender-addon.md` — prior static inventory of
  the same add-on (hash-matched).
* `inventory/6th-tools/arenafx-lights-field-map.json` / `.md` and
  `animation/tools/arenafx-lights-map.js` + `.test.js` — the proven lights
  field map (13,562 checks, 0 mismatches) and its verifier.
* `animation/tools/fixtures/lights/Ceiling_Lighting_Dim_Lighting.jsfb` and its
  oracle dump — Aurora-owned test fixture, already in the repo.
* `animation/tools/jsfb-field-editor.js`, `jsfb-append-lib.js`,
  `aurora-formats/particle-set.js`, `write-particleset-2k26.js`,
  `arenafx-propset-map.js`, `arenafx-showassets-map.js`.
* `animation/workflows/arenafx-lights-20261107/` — superseded prototypes,
  including the hard-coded `demo-named-edit.js`.

## 2. What was learned

* The add-on is a Blender 4.2.6 UI that delegates **all** format work to
  `Engine/FXEngine.dll` (973,312 B) through ctypes; the Python is UI plus a
  JSON mapping layer.
* It authors five families: arena lights, prop sets, particle sets, show
  assets and crowd layouts. The game formats written are `.jsfb` (FlatBuffer)
  for the first four and `.inst` for crowd.
* The lights field map was already derived and verified by Aurora; the missing
  capability is a **named reader/writer** that applies the map without the DLL.
* Real lights files contain duplicate record ids, absent optional fields, and
  FlatBuffer trailing padding that makes a naive field-span read too wide.

## 3. What was written

| Path | What |
|---|---|
| `addons/arenafx-blender-addon-v3-1-7/RECON.md` | census, code map, formats, hashes |
| `addons/arenafx-blender-addon-v3-1-7/SPEC.md` | format + codec contract |
| `addons/arenafx-blender-addon-v3-1-7/PROVENANCE.md` | this file |
| `addons/arenafx-blender-addon-v3-1-7/REPORT.md` | decision, tests, gaps |
| `addons/arenafx-blender-addon-v3-1-7/src/lights-codec.js` | clean-room named codec (read / in-place edit / round-trip) |
| `addons/arenafx-blender-addon-v3-1-7/tests/lights-codec.test.js` | 12 tests, including a gated reference-oracle check |
| `.local/addons-analysis/arenafx-blender-addon-v3-1-7/` | diagnostics only (never committed) |

## 4. Confirmation: nothing copied

* **No source copied.** `src/lights-codec.js` is original Aurora code. It
  contains no function body, string literal, comment or structure from the
  add-on's Python. The add-on's `.py` was read only as evidence.
* **No assets copied.** No `.blend`, `.dll`, `.pyc`, `.pyi`, `.jsfb`, `.dds`,
  `.mcd`, `.pkfx` or `.inst` from the input set was copied into the repo. The
  repo's existing `animation/tools/fixtures/lights/` fixture is Aurora-owned
  evidence from before this item, not an input-set file.
* **No DLL dependency.** The codec never loads, calls, wraps or references
  `FXEngine.dll`; a test asserts this statically. The DLL was used only as an
  independent reference oracle in a gated test, through the pre-existing
  `animation/tools/arenafx-oracle.py`, on a copy in Temp.
* **No redistribution.** The Blender UI, the `.blend` mesh libraries, the
  vendored `attrs` package and the `.pyc` bytecode are declined.
* **No DRM / anti-cheat / payment bypass.** Nothing in this item relates to
  payment, DRM or anti-cheat.
* **No game launch, no game/mods/sound/CAK writes, no git operations.**
* `addons/_tools/verify-cleanroom.mjs` reports **clean** for this slug.

## 5. Provenance of the test oracle

The gated test re-runs the input DLL's `Deserialize_Lights_26` on the
Aurora-owned fixture and on a patched copy. It asserts that the raw DLL node
tree equals the checked-in `nodes` array and that the checked-in
`sourceSha256` equals the fixture's SHA-256. This ties the repo fixture to the
input DLL without shipping either.
