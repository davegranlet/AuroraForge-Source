# REPORT — `arenafx-blender-addon-v3-1-7`

**Worker:** W15
**Date:** 2026-11-10 (America/New_York)
**Status:** done — lights `.jsfb` named codec + tests; UI and assets declined.

---

## 1. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| Lights `.jsfb` named read / in-place edit / round-trip | **implement** (missing capability) | `src/lights-codec.js` |
| Lights field map + verifier | **integrate-existing** | `animation/tools/arenafx-lights-map.js`, `inventory/6th-tools/arenafx-lights-field-map.json` |
| Generic JSFB in-place editor / splice primitives | **integrate-existing** | `animation/tools/jsfb-field-editor.js`, `jsfb-append-lib.js` |
| Prop-set `.jsfb` | **integrate-existing** (map + editor exist; named writer not attempted) | `arenafx-propset-map.js`, `jsfb-field-editor.js` |
| ParticleSet `.jsfb` | **integrate-existing** | `aurora-formats/particle-set.js`, `write-particleset-2k26.js` |
| Show-asset `.jsfb` | **defer** (map exists; named writer not attempted) | `arenafx-showassets-map.js` |
| Crowd `.inst` | **defer** (reader exists; writer not attempted) | `aurora-formats/inst.js`, `arena-crowd-layout.js` |
| Blender UI / panels / operators | **decline** — not portable; the capability is the codec | — |
| `.blend` mesh/prop libraries, `.pyc`, vendored `attrs`, `FXEngine.dll` | **decline** — other people's work, no licence to redistribute | — |

## 2. Implementation

`src/lights-codec.js` (clean-room, no DLL dependency):

* `readLights(file, map)` — structurally identifies light records (f0 id + f3
  slot vector + mapped nameIds), resolves every mapped field path and returns
  named values with kind/width/offset. Reports unmapped slots and absent keys.
* `applyEdits(file, out, map, edits)` — writes named edits in place with the
  declared field width, asserts no byte outside the addressed fields changed,
  then re-parses and asserts every edited value re-reads.
* `roundTrip(file, out, map)` — no-edit round-trip; byte-identical.
* `rewriteAll(file, out, map)` — reads every mapped value and writes it back;
  byte-identical.
* CLI: `read`, `edit`, `roundtrip`, `rewrite-all`.

The codec carries an explicit `FIELD_KINDS` table because a FlatBuffer table's
trailing padding makes the inferred field span too wide for three fields in the
fixture (a 6-byte span for a 4-byte scalar). The declared width is validated
against the inferred span on every read and write.

## 3. Test command and result

```
node --test addons/arenafx-blender-addon-v3-1-7/tests/lights-codec.test.js
```

Without `AURORA_ADDONS_INPUT` (CI / no input set):

```
tests 12
pass 10
fail 0
skipped 2   # gated reference-oracle tests
```

With `$env:AURORA_ADDONS_INPUT = 'D:\Addons-Torip\decompile'` (input set present):

```
tests 12
pass 12
fail 0
skipped 0
```

Evidence: `.local/addons-analysis/arenafx-blender-addon-v3-1-7/` (diagnostics).

## 4. Parity evidence

* **Reader vs oracle:** the standalone reader reproduces every mapped oracle
  value for all 200 oracle-aligned records — **> 4,000 key checks, 0
  mismatches** (the same map the existing `arenafx-lights-map.test.js` verifies
  with 13,562 checks across three arenas).
* **Byte-exact round-trip:** `roundTrip` and `rewriteAll` (5,013 values written
  back) both produce a file whose SHA-256 equals the input
  (`2F22F630…F28ADF9`), 0 changed bytes.
* **Targeted edits:** `Tbl_6.brightness` 360 → 123.5 changes only the addressed
  f32 field; `Tbl_5.light_on_ent` 0 → 1 changes exactly one byte;
  `Tbl_8.identifier.type` same-length string replaces in place.
* **Reference deserializer:** with the input DLL, `Deserialize_Lights_26`
  re-reads the patched `Tbl_6.brightness` as `123.5`, and the raw DLL node tree
  equals the checked-in oracle dump.
* **Negative controls:** unknown key, wrong mode, string-length change,
  ambiguous id, non-finite float and u8 overflow all throw; a deliberately
  wrong map is rejected by the existing verifier.

## 5. Gaps

1. **No named writers for prop-set / show-asset / crowd.** The maps and generic
   editor exist; productionizing them is the same pattern as this item.
2. **No FlatBuffer builder.** Adding/removing fields or records and changing a
   string length are out of scope; that needs a builder, not an in-place codec.
3. **Field kinds are empirical** (from the map note, schema snapshot and the v116
   fixture). A future game build with a different layout will fail validation
   loudly rather than write silently.
4. **Engine acceptance unproven.** This is an offline, byte-level codec; only the
   owner can launch the game to confirm playback.
5. **Blender-side authoring surface not ported.** The addon's UI is declined by
   design; the codec is the reusable capability.

## 6. Lead hand-off (3-Series only)

* No shared files touched. Suggested queue note: *"ArenaFX lights `.jsfb` named
  codec: read + byte-exact in-place edit/round-trip, independent of
  FXEngine.dll; UI/assets declined."*
* Wire `lights-codec.js` into the 3-Series app next to the existing
  `jsfb-field-editor.js` operation; it accepts the proven field map and the
  checked-in fixture format.
* Do not propose any 2-Series change: 2-Series is bug-fix-only from 2.2.7.
* If prop-set / show-asset / crowd named writers are wanted, reuse this module's
  structure with their existing field maps.

## 7. Rules compliance

* Input read-only and hashed before use (`RECON.md` §4).
* Clean-room: no source, strings, icons, translations or assets copied; no DLL
  loaded or shipped by the codec.
* No binaries or assets from the input set in the repo;
  `addons/_tools/verify-cleanroom.mjs` reports clean.
* No game launch, no writes to the installed game/mods/sound/CAK slot.
* No git commits or pushes; the lead reviews and commits.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. To validate a real arena lights file
offline, run `node addons/arenafx-blender-addon-v3-1-7/src/lights-codec.js read
<file.jsfb> --map inventory/6th-tools/arenafx-lights-field-map.json`.
