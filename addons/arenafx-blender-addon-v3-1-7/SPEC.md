# SPEC — ArenaFX lights `.jsfb` named-parameter codec

**Item:** `arenafx-blender-addon-v3-1-7`
**Spec author:** W15, 2026-11-10
**Status:** implemented (`src/lights-codec.js`), tests green

---

## 1. Behaviour

The add-on's lights workflow is: import a lights `.jsfb` → DLL deserializes it
to JSON → edit in Blender → DLL serializes the JSON back to `.jsfb`. The DLL is
proprietary and unshippable. This spec covers the **named codec** that replaces
the deserialize/serialize pair for lights, using the field map that Aurora
already derived and verified independently.

Operations:

| Operation | Meaning |
|---|---|
| `readLights(file, map)` | parse a lights `.jsfb` into named parameters, no DLL, no oracle |
| `applyEdits(file, out, map, edits)` | write named parameter edits back in place |
| `roundTrip(file, out, map)` | read + write with no edits; output is byte-identical |
| `rewriteAll(file, out, map)` | read every mapped value and write it back; output is byte-identical |

## 2. Container format

A lights `.jsfb` is a FlatBuffer:

* bytes `0..4` — u32 root table offset;
* bytes `4..8` — ASCII identifier, `Game` for lights;
* tables are `i32` soffset to a vtable (`vtable = table - soffset`), vtable =
  `u16 vtable_size`, `u16 object_size`, then `u16` field offsets (0 = absent);
* fields are inline; a `uoffset` is a u32 relative forward offset
  (`target = field_pos + u`);
* vectors are `u32 count` followed by elements; strings are `u32 length` +
  bytes + NUL.

## 3. Record / slot model (proven by `arenafx-lights-map.js`)

```
root …
  record table:  f0 = u32 id hash, f3 = uoffset -> slot vector
  slot vector:   u32 count, then count × u32 uoffsets
  slot wrapper:  f1 = u16 property name id, f2 = uoffset -> payload table
  payload table: scalar fields and uoffset child tables
```

The oracle emits one entry per slot in slot order, so slot *i* ↔ entry *i*.
A record is identified structurally: a table with `f0` (u32) and `f3` (uoffset
to a slot vector) whose slots carry at least one mapped property name id. This
needs no oracle; the oracle-driven map verifier remains the independent check.

Duplicate record ids exist in real files (the fixture has 5 ids shared by 2–6
tables). The codec therefore addresses records by **record table offset**, or by
`id` + `occurrence` when the id is ambiguous.

## 4. Field map

`inventory/6th-tools/arenafx-lights-field-map.json` (schema
`aurora-arenafx-lights-field-map/1`, generated 2026-11-07, verified 2026-11-08).
Path syntax: `fN` scalar; `fN.fM` follows `fN` as a uoffset to a child table;
`#str` marks a length-prefixed string.

| Type | nameId | Keys → paths |
|---|---|---|
| `Location_table` | 1 | `location.x/y/z` → `f0.f0/f0.f1/f0.f2`; `rotation.x/y/z` → `f1.f0/f1.f1/f1.f2`; `scale.x/y/z` → `f2.f0/f2.f1/f2.f2` |
| `Tbl_5` | 17 | `surface_projection`→`f0`, `light_on_ent`→`f1`, `unk_1`→`f2`, `beam_on_match`→`f4`, `beam_on_entrance`→`f5`, `moving_spot`→`f6`, `moving_spot_1`→`f7` |
| `Tbl_6` | 18 | `color.r/g/b`→`f0.f0/f0.f1/f0.f2`, `brightness`→`f3`, `color_group`→`f4`, `unk_3`→`f5`, `unk_2`→`f2`, `unk_1`→`f1` |
| `Tbl_9` | 21 | `unk_1..unk_5` → `f0..f4` |
| `Tbl_12` | 27 | `anim`→`f1`, `spot_1`→`f3`, `unk_6`→`f8`, `unk_7.x/y/z`→`f9.f0/f9.f1/f9.f2`, `unk_8`→`f10` |
| `Tbl_8` | 31 | `identifier.type`→`f0.f0#str`, `unk_1`→`f1` |
| `Tbl_2` | 20 | `unk_1.x/y/z`→`f0.f0/f0.f1/f0.f2`, `identifier.type`→`f2.f0#str` |
| `Tbl_4` | 24 | `unk_1`→`f0#str` |
| `Tbl_13` | 25 | `lense_flare`→`f0` |
| `Area_Light` | 26 | `unk_3`→`f2` |
| `Tbl_Spot` | 22 | `param1`→`f0`, `param2`→`f1` |
| `Spot_Light` | 16 | `type`→`f0` (map JSON has `null`; the note and reference file use 16) |

Not in the map (reported as `unmapped` slots): nameIds 2, 3, 32, 59, 60, 67 —
the `Location_table_1` / `OBJ` / `Tron` / `Groups` / `Tbl_3` records and the
root's auxiliary entries. `Tbl_12.unk_5` (a 20-element vector) is also uncovered.

## 5. Field kinds

The map JSON carries paths but not widths. A FlatBuffer table's trailing padding
can make the inferred field span wider than the real scalar: in the checked-in
fixture three fields report a 6-byte span for a 4-byte scalar
(`Location_table.rotation.x`, `Tbl_6.brightness`, `Tbl_8.unk_1`). The codec
therefore carries an explicit `FIELD_KINDS` table, derived from the field-map
note, the oracle schema snapshot and a measurement of the fixture, and validates
the declared width against the inferred span on every read and write.

| Kind | Width | Write mode |
|---|---:|---|
| `u8` | 1 | int |
| `u16` | 2 | int |
| `u32` | 4 | int |
| `u64` | 8 | int |
| `f32` | 4 | float |
| `string` | length-prefixed | same-length string |

## 6. Codec contract

`readLights` reports, per record, per entry, per key:
`{ path, kind, at, size, int|flt|text }`. `missing: true` marks a mapped key
whose field is absent in that record (FlatBuffer default omission); the codec
never invents a default.

`applyEdits` accepts `{ table | id(+occurrence), type, key, value, mode? }`.
The mode defaults to the field kind. It:

1. resolves the field path against the record's payload table;
2. writes the value with the declared width (same-width, so no FlatBuffer
   offset ever moves);
3. asserts that **no byte outside the addressed fields changed**;
4. re-parses the output and asserts every edited value re-reads correctly.

String edits must be the same byte length. Changing a string length, adding or
removing a field, or appending a record is out of scope: that needs a FlatBuffer
builder, not an in-place codec.

## 7. Edge cases

* **Duplicate ids** — `id` alone is rejected as ambiguous; use `table` or
  `id` + `occurrence`.
* **Absent fields** — read as `missing`; a write to an absent field is rejected
  (it would require growing the table).
* **Unmapped slots** — reported in `unmapped`, never guessed.
* **Padding** — declared width is validated against the inferred span; a
  mismatch throws instead of writing a wrong width.
* **Identifier** — a file whose identifier is not `Game` is reported invalid.
* **Oracle disagreement** — the map is empirical; a future game build with a
  different layout will fail the codec's validation loudly, not write silently.

## 8. Explicitly not covered by this slice

* Prop-set, particle-set, show-asset and crowd named writers (maps/readers
  exist; writers are a separate gap).
* Adding/removing fields or records; changing string lengths.
* The Blender UI, the `.blend` mesh libraries, the `.pyc` bytecode, the
  vendored `attrs` package and `FXEngine.dll`.
* Engine acceptance: this is an offline, byte-level codec. Only the owner can
  launch the game to confirm playback.
