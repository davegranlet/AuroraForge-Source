# SPEC — Havok collision authoring for `.hkt` tag files

**Item:** `havok-blender-addon-v3-0-9`
**Spec author:** W1, 2026-11-09
**Evidence base:** the nine input files listed in `RECON.md`, plus four real `.hkt`
files already in this repository. Everything below is either (a) read directly from
those files, (b) measured on their bytes with the probe scripts in
`.local/addons-analysis/havok-blender-addon-v3-0-9/`, or (c) marked **unresolved**.
No code from the add-on is reproduced.

This document describes the behaviour we intend to own. `src/` is written from
this document, not from the add-on's source.

---

## 1. What the capability is

The add-on edits the **Havok physics scene** that ships beside a game asset:

* a `.hkt` **tag file** containing `hkRootLevelContainer` variants:
  `Scene Data` (`hkxScene`), `Resource Data` (`hkMemoryResourceContainer`) and
  `Physics Scene Data` (`hknpPhysicsSceneData`);
* inside `hknpPhysicsSceneData` → `hknpPhysicsSystemData`: an array of
  `hknpPhysicsSystemData::ExtendedBodyCinfo` (collision bodies), an array of
  `hknpConstraintCinfo` (joints/ragdoll constraints), a material array, shared
  motion properties and a `boneToBodyMap`;
* optionally one `hkaiNavMesh` at the library level.

Shapes are the `hknp` primitives: convex, sphere, capsule, cylinder, box, mesh,
compound, and a legacy compressed mesh.

The add-on is an **authoring front-end**: import → Blender objects/empties, edit
with Blender tools, export back into the same file. It is not a runtime and it does
not animate anything.

## 2. `.hkt` container (measured)

### 2.1 Header

```
0x00  u32   file size, big-endian; equals the real file length in every sample
0x04  char[4]  "TAG0"
0x08  first record
```

### 2.2 Record framing

```
u16   marker = 0x4000
u16   size, big-endian
char  tag[4]
...   body
```

Two size conventions exist, both verified on Sasha (SDK 2019) and Bat:

| Record | `size` counts from | Worked example (Sasha) |
|---|---|---|
| `DATA`, `TPAD` | `marker + 8` | DATA at `0x18`, size 1944 → next record `0x7b8` |
| `SDKV`, `TST1`, `TNA1`, `FST1`, `TBDY`, `ITEM` | `marker` | TST1 at `0x7b8`, size 2288 → next record `0x10a8` |

The final record ends exactly at EOF in the 2019/2023 samples
(`Sasha`: ITEM `0x26d0` + 440 = `0x2888`; `Bat`: `0x1d44` + 404 = `0x1ed8`).
`Tray` (SDK 2023) and the 2K25 sample follow the same rule.

Because the rule is per-tag and files differ, the reference reader **validates**
each candidate next offset instead of hardcoding: the next 8 bytes must be
`0x4000` + a known tag, or EOF. A file that does not line up is rejected.

Observed record sequences:

| File | SDK | Records |
|---|---|---|
| `SashaBanks_Glasses_v2019.hkt` | 20190200 | SDKV DATA TST1 TNA1 FST1 TBDY TPAD ITEM |
| `Bat.hkt` | 20190200 | same |
| `Tray.hkt` | 20230100 | same |
| `Floor_Mattress.hkt` (2K25) | 20250100 | SDKV DATA **TPTR** TST1 TNA1 FST1 TBDY **THSH** TPAD ITEM **PTCH** |

### 2.3 Record contents we can read without the SDK

| Record | Content | Evidence |
|---|---|---|
| `SDKV` | 8 ASCII bytes, the SDK version (`20190200`, `20230100`, `20250100`) | direct |
| `DATA` | serialized objects; starts with a table of little-endian `u32` slots then the top-level `hkRootLevelContainer::NamedVariant` directory: variant name (`Scene Data`, `Resource Data`, `Physics Scene Data`) and class name (`hkxScene`, `hkMemoryResourceContainer`, `hknpPhysicsSceneData`) | direct ASCII at `0x20..0x120` |
| `TST1` | class-name table (NUL-separated ASCII), e.g. `hkRootLevelContainer`, `hknpBodyCinfo`, `hknpPhysicsSystemData`, `hknpCapsuleShape` | direct |
| `FST1` | member-name table (NUL-separated ASCII): `namedVariants`, `m_data`, `name`, `className`, `modeller`, `asset`, … | direct |
| `TNA1` | binary index/type-name data; **not decoded** | see §7 |
| `TBDY` | binary type-body table (class layouts); **not decoded** | see §7 |
| `TPAD` | padding (8 bytes in every sample) | direct |
| `ITEM` | index table; **not decoded** | see §7 |
| `TPTR`,`THSH`,`PTCH` | present only in the 2K25 sample; not decoded | direct |

`DATA`'s leading slot table is *not* a count and is not constant: Sasha has 10
non-zero slots (`2,6,9,3,7,10,4,8,11,5`), the 2K25 floor has `2` followed by
zeros. We therefore report it verbatim and do not interpret it.

## 3. Type registry (`TBODY.bin`, evidence only)

`TBODY.bin` starts with `HKREG\0`, then `u32 0x170`, then length-prefixed class
records. A class record carries: class name, base class (or self for a root),
class size, member count, flags, and a member list. A member carries its name, its
byte offset inside the class and its declared type (e.g. `hkRefPtr::hknpShape`,
`hknpCollisionFlags`, `hkStringPtr`, `hkVector4`, `hkDouble3`).

Measured examples:

* `hknpPhysicsSystemData::ExtendedBodyCinfo`: size **0x0e0**, base
  `hknpBodyCinfo` (size **0x0d0**), one derived member `attachedBody` at **0x0d0**.
* `hknpBodyCinfo` member offsets: `shape` 0x00, `flags` 0x08,
  `collisionCntrl` 0x0c, `collisionFilterInfo` 0x10, `materialId` 0x14,
  `qualityId` 0x16, `name` 0x18, `userData` 0x20, `motionType` 0x28,
  `position` 0x30 (3 × double), `orientation` 0x50 (quaternion),
  `linearVelocity` 0x60, `angularVelocity` 0x70, `mass` 0x80,
  `massDistribution` 0x88, `dragProperties` 0x90, `motionProperties` 0x98,
  `maxDepenetrationSpeed` 0xa8, `desiredBodyIndex` 0xac, `motionId` 0xb0,
  `collisionLookAheadDistance` 0xb4, `localFrame` 0xb8,
  `activationPriority` 0xc0.
* `hknpShape`: size **0x038**, `type` 0x18, `dispatchType` 0x19, `flags` 0x1a,
  `numShapeKeyBits` 0x1c, `properties` 0x20, `userData` 0x30.
* `hknpSharedMotionProperties`: `isExclusive` 0x00, `timeFactor` 0x04,
  `deactivationSettings` 0x08 (0x18 bytes), `fullCastSettings` 0x20 (0x28 bytes).
* `hknpSharedMotionProperties::DeactivationSettings`: `maxDistSqrd` 0x00,
  `maxRotSqrd` 0x04, `invBlockSize` 0x08, `pathingUpperThreshold` 0x0c,
  `pathingLowerThreshold` 0x0e, then five `hkUint8` at 0x10..0x14.
* `hknpSharedMotionProperties::FullCastSettings`: nine `hkReal` at
  0x00..0x20 then `maxIterations` (int) at 0x24.
* `hknpConstraintAtomStiffness`: `strength` 0x00, `damping` 0x04, `type` 0x08,
  3 padding bytes 0x09..0x0b.

**Important separation.** The add-on's `hkTypeDefs.py` defines *ctypes structs for
the DLL C API* (`CBodyInfo`, `CShapeProperties`, `CConstraintData`, …). Those are
not the on-disk class layouts: `CBodyInfo` inlines a whole material struct and puts
`userData` elsewhere, while the file's `hknpBodyCinfo` has a `materialId` and a
`name` pointer. A reader of the file must use the registry offsets; a caller of the
DLL uses the C API structs. Aurora implements the former.

## 4. Enumerations used by the format

Shape types (`hknpShape::type`, observed in the add-on and consistent with the
registry class list):

| Value | Class |
|---|---|
| 0x00 | `hknpConvexShape` |
| 0x01 | `hknpSphereShape` |
| 0x02 | `hknpCapsuleShape` |
| 0x03 | `hknpCylinderShape` |
| 0x05 | `hknpBoxShape` |
| 0x07 | `hknpMeshShape` |
| 0x09 | `hknpCompoundShape` |
| 0x15 | `hknpLegacyCompressedMeshShape` |

Collision dispatch types: 0 `NONE`, 1 `CONVEX`, 2 `COMPOSITE`,
3 `DISTANCE_FIELD`, 4..11 `USER_0..USER_7`.

Constraint data types handled by the add-on: 0x02 limited hinge, 0x04 ragdoll,
0x07 prismatic, 0x0f wheel, 0x14 breakable. (Not all five have a full UI editor;
the importer/exporter path exists for each.)

Reference semantics copied nowhere but documented because they are visible
behaviour:

* a constraint body reference that does not resolve is written as
  `0xffffffffffffffff` ("world");
* `boneToBodyMap` is a dense `int32` array indexed by bone, value = body index, and
  an unmapped bone is written as `-1`;
* navmesh edges are `(vertexIndex, flags uint8, cost float32)`; faces are
  `(faceData int32)` plus a per-face vertex count.

## 5. Geometry semantics the add-on implements

These are the operations Aurora must own, because they are what a modder actually
does with this add-on. All are pure mesh math; none needs the DLL.

| Operation | Rule (as observed) |
|---|---|
| **Box** | Take the object's vertices in world space, build the world AABB, keep it as a box (identity rotation) and re-express it in the object's local frame. 6 quads. |
| **Convex** | Merge duplicate vertices (default distance 0.001), convex hull, dissolve coplanar faces (default 1°), then reduce until ≤ 255 vertices by increasing the dissolve angle and finally collapsing the shortest edge. |
| **Cylinder** | Axis = the longest extent of the world AABB. Split the cloud at the mid-plane of that axis; cap centre = the extreme plane; cap radius = *mean* radial distance of that half's points. Default 64 side segments (8..128). |
| **Capsule** | Axis = the longest extent. Endpoints = centres of the two extreme faces, pulled inward by the radius; default radius 1.0. Tessellation: hemispherical caps (6 rings) plus one side segment. |
| **Mesh** | Copy mesh geometry. A single shape can hold many sections; the add-on feeds the DLL in chunks of ≤ 256 vertices and ≤ 200 primitives. |
| **Compound** | Empty parent + child instances; each child carries a local matrix and its own shape. |
| **Shape instance** | `flags` (uint8, default 66) + `userData` (uint64, default 0) attached to each compound child. |

Failure behaviour observed in the add-on (and preserved as our error contract):

* no collection selected → refuses to export;
* convex: fewer than 4 points, or fewer than 4 after merging → per-object warning,
  processing continues;
* cylinder: no points on one side of the mid-plane → "could not determine cylinder
  caps", skip that object;
* capsule: zero-length extent → skip;
* navmesh: edge runs not contiguous (`sum(faceCounts) != len(edgeA)`) → assertion,
  export aborts.

## 6. What Aurora does instead (this item)

| Slice | Aurora location | Behaviour |
|---|---|---|
| Container map | `src/hkt_container.py` | Parse header/records, expose SDK version, record offsets, class-name table and the top-level variant directory. Reject malformed files with a specific error. |
| Record codec | `src/hkt_records.py` | Offset-table codec for `ExtendedBodyCinfo` (0x0e0) and the `hknpShape` header (0x038); decode/encode without touching unexplained bytes. |
| Primitive fitting | `src/collision_fit.py` | Box, cylinder, capsule fitting, capsule tessellation, incremental convex hull with a convexity self-check. Pure stdlib. |
| Blender panels, clipboard operators, property plumbing | **declined** | Presentation layer for Blender; no capability outside Blender. |
| `hkLib.dll` at runtime, `hkcdSimdTree` generation, compound/mesh serialisation into tag files | **not implemented** | See §7. |

## 7. Unresolved (explicit)

1. **`DATA` object-graph traversal.** The leading slot table's meaning, the
   alignment of each object, and how `hkArray::m_data` offsets are rebased are not
   proven from the bytes available in the time box. Reading a body therefore
   requires a caller-supplied record offset; we do not scan for one.
2. **`TNA1`, `TBDY`, `ITEM`** are binary and were not decoded. The class/member
   offset table we use was read from the registry (`TBODY.bin`), not from `TBDY`.
3. **Writing a tag file.** Producing a valid `DATA`/`ITEM`/`TBDY` set requires the
   object-graph writer (see 1) and the registry writer. Not attempted.
4. **Mesh/compound serialisation.** `hkcdSimdTree`/`hkcdStaticMeshTree` building is
   Havok SDK work; the add-on delegates it to `hkLib.dll`. We decline to reproduce
   a proprietary acceleration-structure builder without a consumer to validate it.
