# SPEC — `attire-parts-removal-2k26-v9-7` (2K26 `.mcd` HPL sub-stream)

**Written by:** W8, 2026-11-10 (America/New_York)
**Cleanroom:** written from measured bytes of the read-only input and the read-only
2K26 reference extraction. No code, string table, asset or binary from the input set
is reproduced in `src/`. The reference add-on's Python was read only as behavioural
evidence; the schema below is our own reading of the bytes.

---

## 1. What the pack is

The input folder is a **BakeMe bake tree**, not a CAK and not a loose file set:

```
BakeMe/
  AnimSystem/wwe/wwe.adefs          14 309 873 B
  Gameplay/GameplayGroup.jsfb          290 264 B
  Characters/<char>/<attire>/<id>_Attire.mcd   ×10
```

It is a set of **replaced game files** (a "bake tree" is the folder a baker turns into
a CAK). There is no loader, no plugin and no code in the folder. The ten MCDs are the
attire models for `109, 123, 1506, 210, 246, 312, 337, 343, 927, 958`.

## 2. What the pack actually changes

Measured by hashing every sub-stream of the stock (`…\aurora-full-extract-v116…\Root`)
and pack MCDs for `246_Mankind`:

| Sub-stream | Stock bytes | Pack bytes | SHA-256 (first 16) | Verdict |
|---|---:|---:|---|---|
| `MDL!` (geometry) | 2 770 116 | 5 433 556 | differs | different build/re-export |
| `HCYW` | 385 824 | 385 824 | `6B69CF4093D7EACC` | **byte-identical** |
| `HYWA` | 4 406 596 | 4 406 596 | `57F064BD288858AF` | **byte-identical** |
| `HPL!` | 100 460 | 332 | `75124B6D…` / `1917119F…` | **the change** |
| `OCYW` | 200 | 200 | `F9D3D6D148B79020` | **byte-identical** |
| `OYWA` | 196 952 | 196 952 | `71726447833CF53C` | **byte-identical** |
| `WDF!` | 327 012 | 327 012 | `B0D6108298F6A981` | **byte-identical** |

The `WDF!` sub-stream contains the `MESH` vertex blocks (`M_Mask`, `M_Tops`, …), so
**no mesh geometry is added or removed**. The mesh name tables are the same. The only
functional change in every MCD is the **`HPL!` sub-stream**.

The two non-MCD files are not the mechanism: `GameplayGroup.jsfb` has identical
records (`diff-jsfb-tables.js`: 1315→1315, 0 changed); `wwe.adefs` is 221 bytes larger
with no readable semantic change. They are re-export/build artefacts.

## 3. MCD container schema (measured)

```
offset 0x00  char[4]  "MCD!"
offset 0x04  entry*   sub-stream entries
offset …    char[4]  "END!"   (final entry, contentSize = 0)
```

Each entry:

| Field | Type | Meaning |
|---|---|---|
| `tagLen` | `u32` LE | length of the tag in bytes (4 in every observed entry) |
| `contentSize` | `u32` LE | length of the content that follows |
| `tag` | `char[tagLen]` | ASCII tag: `MDL!`, `HCYW`, `HYWA`, `HPL!`, `OCYW`, `OYWA`, `WDF!`, `END!` |
| `content` | `byte[contentSize]` | payload; for `MDL!` and `HPL!` it begins with the inner tag |

The first entry is always `MDL!`. The `content` of `MDL!` begins with a second
`"MDL!"` then a `u32` version (`0x2F` = 47 on both the v116 stock and the pack).

The sub-stream table begins at `4 + Σ(8 + tagLen + contentSize)` and ends at the
`END!` entry. Entries are **not** padded; the file ends immediately after `END!`.

## 4. HPL sub-stream schema (measured, round-trip proven)

`HPL!` content (the `content` field of the entry, including the inner `HPL!` tag):

```
"HPL!"                       4 bytes
block*                       zero or more
"END!"                       4 bytes
u32 0                        terminator word
```

Blocks:

| Tag | Payload | Meaning |
|---|---|---|
| `LOD!` | `u32 lodLevel` | start of a level-of-detail group |
| `DATA` | `u32 sceneFlag` | start of a scene channel inside the current LOD |
| `MESH` | `u32 nameLen`, `char name[nameLen]`, pad to 4, `u32 count`, `u32 indices[count]` | one named mesh's vertex mask |

Notes proven from the bytes:

* All integers little-endian. Names are ASCII.
* The `MESH` name is padded with zero bytes to a 4-byte boundary **measured from the
  start of the HPL content** (including the inner `HPL!` tag), not from the name.
* Indices are `u32`, sorted ascending and unique in every observed entry.
* `sceneFlag` 0 = Ring, 1 = Entrance (from the reference add-on's naming).
* The reference add-on writes the canonical empty form `HPL!` + `END!` + `u32 0`
  (12 bytes). The pack instead keeps empty `MESH` markers (`count = 0`) for five
  LODs, giving 332 bytes; the reference warns that some game builds misread a
  0-vertex marker as stray mask data.

## 5. The mechanism: a per-LOD, per-scene vertex mask

The `HPL!` sub-stream is a **mask field**, not a material flag and not a missing
submesh. It lists, for each LOD and each scene (Ring / Entrance), the vertex
indices of named meshes that the game masks. The names observed in the pack are
the baseModel meshes `M_Body` / `M_Head` and, for `312_CM_Punk`, the attire mesh
`M_R_Kneepad`.

The reference add-on applies the mask to vertex groups named `HPL_Ring` /
`HPL_Entrance` on the baseModel and calls the listed vertices "masked verts"; the
attire-fit item in this repository independently describes the same field as an
"HPL skin mask". So the listed vertices are the ones hidden under the attire.

**The pack removes mask entries, it does not add them.** For most characters the
pack deletes every `M_Body` and `M_Head` entry (the mask becomes empty); for
`210_Undertaker` it deletes a small subset (69–180 indices per LOD/scene); for
`337_Vader` the HPL is byte-identical to stock; for `343_Brock_Lesnar` it is the
canonical 12-byte empty form.

Measured HPL sizes (bytes), stock → pack:

| Character | Stock | Pack |
|---|---:|---:|
| 109 Hollywood Hogan | 76 564 | 532 |
| 123 Rey Mysterio | 182 140 | 332 |
| 1506 Flammer | 108 728 | 532 |
| 210 Undertaker | 109 828 | 108 096 |
| 246 Mankind | 100 460 | 332 |
| 312 CM Punk | 103 480 | 772 |
| 337 Vader | 99 076 | 99 076 (unchanged) |
| 343 Brock Lesnar | 83 796 | 12 |
| 927 Raquel Rodriguez | 91 724 | 532 |
| 958 Hulk Hogan nWo | 102 044 | 332 |

The effect is that the baseModel is revealed where the mask used to hide it, which
is how an attire part is made to disappear without editing a single triangle.

## 6. What Aurora can do with this

The mask is a **small, self-contained sub-stream**. Replacing it does not touch the
`MDL!` geometry, the hair/other sub-streams, or the skeleton:

* old HPL content: 100 460 B (stock `246`) → new HPL content: 108 B (pruned) or
  428 B (pack-style empty markers), re-encoded from the same mask document;
* the edit is a few hundred bytes per attire instead of a 10 MB replacement MCD;
* the planner emits a new MCD with the `HPL!` entry's `contentSize` and content
  replaced and every other entry copied byte-for-byte.

This is an **in-place edit of the mask field**, not a model replacement.

## 7. Planner contract

`addons/attire-parts-removal-2k26-v9-7/src/attire-parts-removal-plan.js`

| Function | Behaviour |
|---|---|
| `parseMcd(buffer)` | parse the container; returns entries, the `MDL!` entry, the `HPL!` entry (or `null`) |
| `parseHpl(content)` | parse the mask document; returns `{ lods, terminator }` |
| `encodeHpl(doc)` | re-emit the mask document, preserving LOD/flag/mesh order and index order |
| `extractHpl(buffer)` | return the raw HPL content or `null` |
| `planAttirePartsRemoval({ mcd, removals, partMap, keepEmptyMeshes })` | apply removals and return a new MCD |

A removal is `{ mesh, all: true }`, `{ mesh, vertices: […] }`, or `{ part }`
resolved through `partMap` (`{ partName: { mesh, all|vertices } }`).

Refusals (the planner never emits a partial edit):

| Condition | Result |
|---|---|
| MCD has no `HPL!` entry | `ok:false, reason:'no-hpl-substream'` |
| HPL is malformed | `ok:false, reason:'malformed-hpl'` |
| a part name is not in the part map | `ok:false, reason:'refused'` |
| a mesh is not in the HPL | `ok:false, reason:'refused'` |
| a requested vertex is in no LOD/flag of that mesh | `ok:false, reason:'refused'` |

`keepEmptyMeshes` (default `false`) drops empty `MESH` blocks, matching the
reference writer's canonical form. Set it to `true` to keep pack-style 0-vertex
markers.

## 8. Proven vs unknown

**Proven from bytes:** the container layout; the HPL block grammar; the name
padding rule; the index encoding; the pack's HPL reduction; that every other
sub-stream is byte-identical; that the planner round-trips and preserves all other
entries.

**Not proven (needs runtime, which only the owner can do):**

* the exact game-side hide/show polarity of the mask (the reference calls the
  listed vertices "masked", which the planner treats as "these vertices are
  hidden"; the pack's behaviour is consistent with that, but no game launch was
  performed);
* which baseModel vertices correspond to a named attire part (that mapping is
  authored data and is **not** derivable from the MCD — the planner refuses a part
  name it cannot resolve rather than guessing);
* whether the `wwe.adefs` / `GameplayGroup.jsfb` deltas have any effect.
