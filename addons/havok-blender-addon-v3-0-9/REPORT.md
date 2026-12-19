# REPORT — `havok-blender-addon-v3-0-9`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done (two slices implemented, two declined, object-graph writer left
explicitly blocked with a written question)

---

## 1. Correction to the queue brief (important)

The brief describes this add-on as importing/exporting **Havok packfile `.hkx`**.
Measured against the source and against real files: it reads/writes **`.hkt` Havok
tag files** carrying `hknp` collision data. Operators are
`import_scene.hkt` / `export_scene.hkt`; the DLL exports are `gethkLib` /
`WritehkTagFile`; every sample file starts `TAG0` + `SDKV`. There is no `.hkx`
anywhere in this repository. The lead should record the corrected description in
`WORK-QUEUE.json` (proposed snippet in §7).

## 2. Decision per capability slice

| # | Slice | Decision | Why |
|---|---|---|---|
| 1 | `.hkt` container map (header, records, SDK version, class-name table, top-level variant directory) | **integrate-existing + extend** | `animation/tools/hkt-2k26.js` already scans sections and patches scalars. We did not modify it (lead-owned area); instead `src/hkt_container.py` implements the proven framing including the per-record size convention, and validates the chain. Reuse/extend this module from the animation tool when the lead wires it. |
| 2 | Typed on-disk records (`ExtendedBodyCinfo`, `hknpShape` header) | **implement** | Offset tables read from the vendor type registry; our own codec, no DLL, gaps preserved byte-for-byte. |
| 3 | Mesh → collision primitive authoring (box, convex hull, cylinder, capsule + capsule tessellation) | **implement** | This is the actual modding capability; pure geometry, fully testable offline. |
| 4 | Blender panels, clipboard copy/paste operators, property groups, save handlers | **decline** | Pure Blender presentation/plumbing. There is no equivalent capability to own outside Blender; porting it would be a UI clone. |
| 5 | `hkLib.dll` at runtime, `hkcdSimdTree`/mesh/compound serialisation, full `.hkt` writer | **decline for runtime dependency, blocked for writer** | Owner rule: never depend on or ship their DLL. Building the acceleration tree and the tag-file object-graph writer needs the object-graph layout that is not proven in the time box — see §6 question. |

## 3. Implementation summary

```
addons/havok-blender-addon-v3-0-9/
  src/hkt_container.py   container reader + CLI (inspect | sections | strings)
  src/hkt_records.py     offset-table codec for ExtendedBodyCinfo / hknpShape
  src/collision_fit.py   box, cylinder, capsule, capsule mesh, convex hull
  tests/test_hkt_container.py
  tests/test_hkt_records.py
  tests/test_collision_fit.py
```

* `hkt_container.walk()` parses `bytes`, verifies the big-endian file size against
  the real length, requires `TAG0`, and walks records whose 8-byte headers are
  `0x4000 | size | tag`. Because `DATA`/`TPAD` measure `size` from the marker while
  the other records measure it from the header, the walker accepts only an offset
  that is followed by another valid header (`0x4000` + uppercase tag) or EOF, and
  raises `HktError` otherwise.
* `hkt_records` is schema-driven: a `Record` validates that fields are inside the
  class and do not overlap, exposes `gaps()`, decodes at any base offset and
  re-encodes into a template so unexplained bytes are preserved.
* `collision_fit` is dependency-free (stdlib only) and returns plain tuples so it
  can be consumed by the app, a CLI or Blender without a framework.

## 4. Tests — exact commands and real output

### 4.1 Full suite

Command (from the repository root):

```
python -m unittest discover -s addons/havok-blender-addon-v3-0-9/tests -v
```

Result (full log: `.local/addons-analysis/havok-blender-addon-v3-0-9/unittest-output.txt`):

```
Ran 43 tests in 0.048s

OK
```

Exit code `0`. All tests are offline and non-interactive; they read three
repository `.hkt` fixtures read-only and generate all other data in memory. The
2K25 fixture test is skipped when the optional `.local` file is absent.

### 4.2 CLI smoke test

```
python src/hkt_container.py sections animation/tools/fixtures/hkt/SashaBanks_Glasses_v2019.hkt
```

Real output:

```
SDKV marker=0x000008 payload=0x000010..0x000018 bytes=8 size=16
DATA marker=0x000018 payload=0x000020..0x0007b8 bytes=1944 size=1944
TST1 marker=0x0007b8 payload=0x0007c0..0x0010a8 bytes=2280 size=2288
TNA1 marker=0x0010a8 payload=0x0010b0..0x00133c bytes=652 size=660
FST1 marker=0x00133c payload=0x001344..0x001cf0 bytes=2476 size=2484
TBDY marker=0x001cf0 payload=0x001cf8..0x0026c0 bytes=2504 size=2512
TPAD marker=0x0026c0 payload=0x0026c8..0x0026d0 bytes=8 size=8
ITEM marker=0x0026d0 payload=0x0026d8..0x002888 bytes=432 size=440
```

`inspect` additionally returns `sdkVersion: "20230100"` for `Tray.hkt` and the
class-name table (`hkRootLevelContainer`, `hknpBodyCinfo`, …), proving the reader
is not tuned to one SDK.

### 4.3 What the tests cover

* container: header/size check, record order, adjacency (`record.end == next.marker`),
  last record lands on EOF, SDK version differs per file, class names parse,
  variant directory parses, malformed signature/size/tag are rejected.
* records: declared sizes, field offsets match the registry evidence, gaps are
  explicit, encode→decode round trip, encode preserves untouched bytes,
  out-of-range decode and wrong template length raise.
* geometry: box bounds, cylinder axis/radius/taper, collinear cloud, capsule
  trimming and mesh closure (every edge used twice), hull of tetra/cube/sphere
  cloud, interior points dropped, collinear/coplanar/duplicate rejection,
  `max_vertices` bound, convexity self-check.

## 5. Independent verification performed

* All nine input files were hashed (RECON §1) and the two registry facts used by
  the codec were re-read from `TBODY.bin` bytes at the exact class records
  (`ExtendedBodyCinfo` size `0x0e0`, base `hknpBodyCinfo` `0x0d0`, `attachedBody`
  at `0x0d0`).
* Container framing was re-checked on three repository fixtures with different SDK
  versions (2019, 2023) and on the optional 2025 file.
* No runtime import of `hkLib.dll`; no DLL path appears in `src/` or `tests/`.
* No distinctive literal from the add-on is reproduced. `rg` of the enum strings
  in our code finds only Havok class/field identifiers, which are format names.

## 6. Remaining gaps and the precise question

**Blocked (writer):** the `DATA` object-graph layout. The open question is:

> In a `.hkt` `DATA` body, after the leading `u32` slot table and the
> `hkRootLevelContainer::NamedVariant` directory, how are the referenced objects
> laid out — is every object aligned to 16 bytes, and is an `hkArray::m_data`
> field stored as a byte offset from the start of the `DATA` payload (or from the
> object, or from the file)?

Answering that needs either (a) a documented Havok 2019+ tag-file layout, or
(b) a corpus where the same asset is saved by two independent writers so offsets
can be diffed. With that, the writer and automatic body enumeration become
mechanical: the registry already supplies every class size and member offset.

**Not attempted by design:** `hkcdSimdTree` (mesh collision acceleration) and
`hknpCompoundShape` child serialisation. Reproducing them without a consumer that
validates the tree is guesswork.

## 7. Lead hand-off / proposed shared-file changes (not applied)

`inventory/addons-decompile/WORK-QUEUE.json` — proposed description edit for this
slug:

```json
"description": "Blender 4.x add-on for authoring Havok .hkt tag-file collision data (hknp bodies, shapes, constraints, navmesh). Not .hkx animation packfiles."
```

Wiring proposal (lead-owned files, not touched by W1):

1. `animation/tools/hkt-2k26.js`: import the record/section logic from this
   item's `src/` (or move `src/*.py` behind the existing Python inspector) instead
   of maintaining a second section scanner.
2. Surface `inspect` in the desktop app as a read-only "Havok collision" inspector.
3. When the writer question in §6 is answered, add `--emit` to the same module.

## 8. Rules compliance

* Input folder untouched (read-only); hashes taken before use.
* No binary, data file or asset from the input set in the repository.
* No game launch, no writes to game/mods/sound/CAK, no git commands.
* One owner per item; only this slug's folder and `.local/addons-analysis/<slug>/`
  were written.

**Next step (owner):** none required from the owner. The lead should (a) accept the
corrected item description, (b) decide whether to wire `src/hkt_container.py` into
`animation/tools`, and (c) if a `.hkt` writer is wanted, supply a second
independent writer sample or authorise the question in §6 to be resolved from the
Havok SDK documentation.
