# Arena scene read-only report

Date: 2026-11-02 (America/New_York)

Scope: the arena scene `.jsfb` files in the v116 reference extraction
(`Arena/Main/<id>/<id>.jsfb` and `Arena/Stadium/CAA_*/CAA_*.jsfb`), read with
`animation/tools/arena-scene/scene-report.js` (+ test). The reference
`DISCOVERY_Arena_Toolkit_4.0` folder in `D:\release-tests\tools\extracted` contains only a README
and a proprietary install ZIP, so its schema is not available; the native game files are the only
oracle.

This is step one of the arena toolkit plan: read-only import and report. Nothing is written, and no
third-party add-on was loaded.

## 1. Invariants established across the corpus

99 candidate files were inspected. **94 match** the arena-scene invariants and **5 are correctly
rejected** (they share the identifier but are different file types, for example `WM41_Logo.jsfb`,
`Petco_Park.jsfb`).

| Invariant | Observed |
| --- | --- |
| Identifier | `Game` in every matching file |
| Root field count | 7 in every matching file |
| Root field 0 | scalar |
| Root fields 1, 4, 5 | absent |
| Root field 2 | vector of tables, count **2..12** — the scene's layer list |
| Root field 3 | vector of **1 or 2** tables (1 in 88 of 94 matching files, 2 in 6) |
| Root field 6 | scalar |
| Every layer table | 7 fields |
| The first wrapper table | 3 fields |

The layer count varies per arena (2 for the smallest, 12 for the largest theater scene), and every
layer table has the same 7-field shape, which is consistent with a fixed layer record schema.

## 2. Sample results

| Scene | Tables | Layers | Strings | Table shapes |
| --- | --- | --- | --- | --- |
| `Main/00031/00031.jsfb` | 1,794 | 7 | 7 | 28 |
| `Main/00032/00032.jsfb` | 2,152 | 7 | 7 | 31 |
| `Main/00043/00043.jsfb` | 359 | 2 | 1 | 22 |
| `Main/00070/00070.jsfb` | 487 | 2 | 0 | 20 |
| `Main/00088/00088.jsfb` | 2,528 | 3 | 9 | 33 |
| `Stadium/CAA_Theater/CAA_Theater.jsfb` | 1,169 | 12 | 5 | — |

## 3. Why the layers cannot be labelled from the corpus

A controlled differential looked possible at first: the MetLife stadium ships several variants of the
same arena (`MetLifeStadium`, `_add_on_roof`, `_Lofi`, `_Japan_Dome`, `_Center_Entrance_2`). Comparing
them shows the layer count changes with the feature set:

| Variant | Layer count (root field 2) | Wrapper count (root field 3) |
| --- | --- | --- |
| `MetLifeStadium` | 10 | 1 |
| `MetLifeStadium_Center_Entrance_2` | 11 | 1 |
| `MetLifeStadium_Lofi` | 12 | 2 |
| `MetLifeStadium_add_on_roof` | 13 | 2 |
| `Raymond_James_Alt` | 16 | 1 |

That is a real signal that root field 2 is an ordered layer list. It is **not** enough to label it,
because the layer at a given index is not stable across arenas. Across all 94 matching scenes, every
position 0–20 uses both nested fields 2 and 3 in different files, and positions 21+ use only field 3:

| Position | Dominant content | Also seen |
| --- | --- | --- |
| 0 | field 3 list (64 scenes) | field 2 list (24), both (5), empty (1) |
| 1 | field 2 list (34) | field 3 list (31), both (9), empty (2) |
| 6 | field 3 list (19) | both (19), field 2 (11) |
| 21+ | field 3 list only | — |

A fixed schema would give each position one meaning. It does not, so layer 0 in one arena is not
layer 0 in another. The scene is a graph of named nodes, and the naming lives in fields this reader
does not interpret.

## 4. What is not established

- **What each layer is.** Seven layers of identical shape could be objects, lights, particles,
  collision, physics, tron, spotlights, and an audience reference in any order. The reference toolkit
  knows the order; Aurora does not, and guessing it would be worse than reporting the count.
- **Field meanings inside a layer.** The report gives raw field kinds, widths, and values only.
- **The audience `.inst` reference.** The scene reports no path-like strings in any sample, so the
  audience link is not a string field. The `.inst` layout itself is separately established
  (`EXTRACTED-TOOLS-*` audio note aside, see `aurora-formats/inst.js`).
- **Light and particle sub-files.** `Arena/Main/<id>/light/lightObjects.jsfb` uses the same `Game`
  identifier but a different root shape (172 tables, one string, `..\Char_Target_01` paths), so it is
  a sibling format rather than a scene.
- **`.hkt`, `.ycl`-in-scene, and collision semantics.** Out of scope for this step.

## 5. Status and next step

`arena-scene/scene-report.js` reports the structure above and validates its own invariants against
the corpus. It is read-only and has no writer.

The next step in the plan's order is a lossless unchanged export, which is not meaningful until the
layer order is known. The gate is one authoritative layer-to-content mapping — either from the
reference toolkit's documented behaviour or from a controlled edit: take one native scene, change one
object's model reference with the reference tool, and diff the result with this reporter. That single
differential would label root field 2's layer order and unlock the rest.
