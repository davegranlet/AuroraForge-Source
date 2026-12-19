# SPEC — `wrestlestudio-v1-1-1` · 2K26 material library (`.mtls`)

**Written by:** W12, 2026-11-10, from the readable reference module
`tools/BeltManager/BeltManager/program/lib/core/mtl26.py` (SHA-256 `5B47ED5B…EDC45`) and from
200 real game `.mtls` files under the v116 extract.
**Cleanroom:** the reference `.py` is evidence. The layout below is written from the container and
proven by byte-exact round-trip; no function body or string table is reproduced in `src/`.

---

## 1. Scope

* Container: `"MTLs"` version **6**; material block `"MTL!"` version **4**. This is the 2K26
  material library used by props, arena pieces, belts and character attires.
* The codec reads and writes the whole file: global name table, table of contents, every material
  block, every parameter value and every name hash.
* Out of scope: the meaning of individual parameter names (they are game shader parameters), the
  texture path hashes' preimages, and any MCD/CAK container.

## 2. File layout

| Offset | Size | Field |
|---:|---:|---|
| `0x00` | 4 | magic `"MTLs"` (`0x734C544D`) |
| `0x04` | 4 | `u32` version, **6** |
| `0x08` | 4 | `u32` `nameBytes` |
| `0x0C` | `nameBytes` | global name table: NUL-terminated material names |
| — | pad to 4 | |
| — | 4 | `u32` `materialCount` |
| — | `8 × count` | `u64` key per material (all zero in the prop files measured) |
| — | `2 × count` | `u16` offset of each material name in the global table |
| — | pad to 4 | |
| — | `count × block` | one `MTL!` block per material, in table order |

The reader validates that the blocks consume the file and that the table of contents stays in
bounds. `count > 100000` is refused as implausible.

## 3. `MTL!` block

| Offset (from block start) | Size | Field |
|---:|---:|---|
| `0x00` | 4 | magic `"MTL!"` (`0x214C544D`) |
| `0x04` | 4 | `u32` block version, **4** |
| `0x08` | 4 | `u32` `stringBytes` |
| `0x0C` | `stringBytes` | local string table |
| — | pad to 4 | `headAt` |
| `headAt` | 20 | five `u32`: `a`, `b`, `c`, `paramCount`, `dataBytes` |
| `headAt + 20` (`base`) | `4n` | `n × u32` parameter-name offsets into the local string table |
| `base + 4n` | `4n` | `n × u32` parameter-name hashes |
| `base + 8n` | `n` | `n × u8` parameter types |
| `base + 9n` | pad | data area starts at `base + align16(9n)` |
| data area | — | grouped parameter payloads (§5) |
| block end − `4n` | `4n` | `n × u32` value words (§6) |
| — | pad to 4 | next block |

`dataBytes` is the distance from `base` to the block end, so
`dataBytes = align16(9n) + dataAreaBytes + 4n`.

### 3.1 The degenerate stub block

A block with `n = 0`, an empty shader and no technique collapses to a 36-byte stub:

```
"MTL!" | u32 4 | u32 1 | 24 zero bytes
```

`stringBytes = 1` (one NUL for the empty shader), the head is five zero words, and there are no
descriptors, no data and no value run. This is the **reference-based** character/CAS form: the
`.mtls` is a lookup table and the real material data lives in per-material `.jmtl` FlatBuffers
under `Materials/`. The same codec reads and writes both forms; the stub is simply the `n = 0`
case. The 200-file sample includes both (for example
`Characters/100_The_Rock_2017/BaseModel/baseModel.mtls`, 444 bytes, 8 stubs, and
`CAS/A_Acce/00000/A_Acce_00000_L.mtls`, 76 bytes, 1 stub).

## 4. String tables

* **Local:** `shader`, `technique`, then every parameter name in parameter order, then each
  texture name once (the values of type-6 parameters, in first-appearance order). Every string is
  NUL-terminated; offsets are bytes from the start of the local table.
* **Global:** material names only, NUL-terminated; the table of contents points into it with
  `u16` offsets.
* The writer must reproduce this order exactly; a different order changes the bytes even though the
  document is semantically identical.

## 5. Data area

The data area holds the payloads of types 5, 7, 4 and 3, in that group order, and within a group in
parameter order:

| Group | Type | Payload |
|---:|---:|---|
| 1 | 5 | 4 × `f32` (vec4) |
| 2 | 7 | `u64` texture path hash |
| 3 | 4 | 3 × `f32` (vec3) |
| 4 | 3 | 2 × `f32` (vec2) |

Types 0, 2 and 6 have their value inline in the value word and contribute nothing to the data area.
Each payload's offset from `base` is recorded in the parameter's value word.

## 6. Value words

One `u32` per parameter, at the end of the block:

| Type | Value word |
|---:|---|
| 0 | the integer itself (inline) |
| 2 | the IEEE-754 bit pattern of the float (inline) |
| 3, 4, 5, 7 | offset from `base` into the data area |
| 6 | offset into the local string table (the texture's name) |

## 7. Parameter types

| Type | Meaning | Observed in the 200-file sample |
|---:|---|---|
| 0 | int / switch | yes (53) |
| 1 | bool | **not observed**; the reference raises on it |
| 2 | float | yes (3 010) |
| 3 | vec2 | yes (564) |
| 4 | vec3 | yes (360) |
| 5 | vec4 | yes (237) |
| 6 | texture name | yes (435) |
| 7 | texture path hash (`u64`) | yes (423) |

A type-6 parameter and its matching type-7 parameter form a map slot pair (for example
`colorMap` / `colorMap@ref`).

## 8. Name hashes and table-of-contents keys

Each parameter carries a `u32` name hash that is **not** a plain FNV-1a or CRC of the name; the
reference learns them from the game's own files. The reader stores the hash from the file and the
writer writes it back, so a parsed library re-emits byte-identically with no external table. A
parameter added to a new document must supply its hash explicitly; the writer refuses to guess one.

The per-material `u64` TOC key **is** derivable for the reference-based (stub) form: it is the
FNV-1a-64 hash of the lowercased virtual material path
`<game root>/<...>/Materials/<material name>.jmtl` (offset basis `0xCBF29CE484222325`, prime
`0x100000001B3`, modulo 2^64). Verified on the real basemodel: `body` → `0x64f2df76b2eef622`,
`eye_l` → `0xffd642cc30752436`. `fnv1a64Lower()` and `jmtlPathKey()` implement this. Attire stub
libraries can use a different virtual path, so only the base-model case is asserted in the tests.

## 9. The 20-byte head

The five `u32` are preserved raw by this codec:

* `a`, `b`, `c` — opaque. The existing Aurora reader `animation/tools/aurora-formats/mtls.js`
  interprets `a` as `u16` shader offset + `u16` alpha flags and `b` as lighting flags; the reference
  module treats them as opaque head words. Both readings parse the same files.
* `paramCount` — number of parameters.
* `dataBytes` — bytes from `base` to the block end.

## 10. Failure modes

| Condition | Behaviour |
|---|---|
| File shorter than 12 bytes | refused |
| Magic is not `"MTLs"` | refused |
| File version ≠ 6 | refused |
| Global name table exceeds the file | refused |
| `materialCount > 100000` or TOC exceeds the file | refused |
| Block magic missing / version ≠ 4 | refused |
| Local string table exceeds the file | refused |
| `paramCount > 65536` | refused |
| `base + dataBytes` exceeds the file | refused |
| Descriptor run or value run truncated | refused |
| Unknown parameter type | refused |
| Vector / texture payload offset out of range | refused |
| Name offset outside its string table | refused |
| Emit with a parameter that has no known hash | refused |
| Emitted length ≠ original length on round-trip | reported as a mismatch |

## 11. What we own and do not own

| Part | Decision |
|---|---|
| MTLs v6 / MTL! v4 parse + emit, byte-exact | **implement** (done) |
| Parameter type meanings beyond the wire types | not claimed |
| Texture path hash preimages | not claimed |
| MCD mesh arrays | **blocked** — compiled `.pyd` / closed `VCModel.dll` |
| YCL, CAK, Oodle, DDS, BC7, menu scene, music import | owned elsewhere or declined (RECON §6) |
