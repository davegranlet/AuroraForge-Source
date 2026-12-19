# REPORT — `blender-addon-v2-10-3`

**Worker:** W4
**Date:** 2026-11-09 (America/New_York)
**Overall decision:** `implement` for the CTG vertex-remap codec; `decline` for
the Blender UI; `blocked` (with a specific question) for the 2K26 mesh codec.

---

## 1. What this add-on is

A Blender 2.93–5.1 model import/export suite for the Visual Concepts engine
(`.mcd`/`.mdl`, 2K20+) plus a pure-Python legacy engine for earlier games
(`.yobj`/`.jboy`/`.pac`, SVR06–2K19). 88 Python files, ~2.1 MB, with the actual
2K26 geometry codec in a closed-source `VCModel.dll` (four DLL builds bundled).

Pipeline map and file census: `RECON.md` §1–2. Format spec for the slice:
`SPEC.md`.

## 2. Decision per slice

| Slice | Decision | Why |
|---|---|---|
| **CTG vertex-remap table** (`.ctg` sidecar and `CTG!` sub-stream in MCD) | **implement — delivered** | Pure data, fully measured, sample available, no DLL dependency |
| 2K26 `.mcd` mesh codec (vertex/index/weight/bone/material arrays) | **blocked** | Python only marshals structs into `VCModel.dll`; the wire format is not in the source. Reversing it is a separate project |
| `GtPt` anchors, `HPL` mask, `TEXT` string table | future | Pure Python, but each needs its own sample/round-trip; not the highest-value first slice |
| Legacy YOBJ/JBOY/PAC engine | future | Pure Python and portable, but a different game family and ~200 KB of parser/builder |
| MTLS/JMTL material authoring | future | Aurora already reads `.mtls`; the JMTL schema is a project of its own |
| Blender operators, panels, presets, `_vendor/flatbuffers`, DLLs, `.flat` donor catalog | **decline** | UI, vendored dependency and native/donor assets, not capabilities; must not be shipped |

## 3. Delivered slice — CTG codec

`src/ctg.js` implements:

* parse of a `.ctg` stream and of the `CTG!` sub-stream inside a `.mcd`
  container (single or double `CTG!` header, optional trailing bytes);
* hard structural validation: magic, section order, name bounds/padding,
  count bounds, remap table length, `DUPS` delimiter, `groupCount <= capacity`,
  render/dup indices inside the vertex table;
* soft semantic checks: TOBJ/RCTG inverse on uniquely placed vertices, mesh-name
  consistency, empty/non-ASCII names;
* byte-exact re-emission that preserves header count, name padding, capacities,
  section order and trailing bytes;
* a summary with per-mesh vertex counts, render counts, excluded vertices, dup
  groups/vertices and inverse-match counts;
* a CLI (`inspect`, `validate`, `roundtrip`) that accepts `.ctg` or `.mcd`.

### Round-trip result

Both supplied artifacts re-encode **byte-identically**:

| Artifact | Bytes | Stream bytes | SHA-256 (stream) | Round-trip |
|---|---:|---:|---|---|
| `baseModel_ref_26.ctg` | 82 230 | 82 230 | `AC2E8173653335E8…` | identical |
| `baseModel_ref_26.mcd` (CTG at offset 8) | 6 461 472 | 82 270 | `1C3CF6EAD23FA102…` | identical |

Per-mesh counts:

| Source | `M_Head` verts / render / dups | `M_Body` verts / render / dups |
|---|---|---|
| sidecar | 4 035 / 4 035 / 120 | 12 755 / 12 699 / 1 112 |
| MCD stream | 4 038 / 4 035 / 122 | 12 755 / 12 699 / 1 112 |

The sidecar and the embedded stream are **different tables** (three extra
`M_Head` vertices in the MCD copy), so both were tested rather than assuming
they matched. Full evidence: `.local/addons-analysis/blender-addon-v2-10-3/ctg-evidence.json`.

The embedded stream carries one inverse mismatch on `M_Head`; it is reported as
a warning, not an error, and is recorded here rather than hidden. The sidecar is
fully consistent (16 438/16 438 unique placements match).

## 4. Existing Aurora capability used / not duplicated

* `animation/tools/mcd-2k26.js` still opens the same `.mcd` and reports
  `MCD!`, version 4, two `MDL!` chunks, 201 bone-like names. The test asserts this
  so the two tools are shown to coexist: this item owns the CTG blob, that tool
  owns the container/MDL facts.
* `addons/attirefit-v1-1-7` established the YCL block tree and the rule that MCD
  mesh identity is checked before writing; no second MCD reader was written here.
* `animation/tools/aurora-formats/mtls.js` remains the material reader; not
  duplicated.

## 5. Tests

```
node --test addons/blender-addon-v2-10-3/tests/ctg.test.js
```

Without external inputs (`AURORA_ADDONS_INPUT` unset):

```
tests 9   pass 8   fail 0   skipped 1   (exit 0)
```

With the supplied add-on folder:

```
tests 9   pass 9   fail 0   skipped 0   (exit 0)
```

Coverage: synthetic single-header round-trip with exact summary; double-header
and trailing-pad preservation; MCD envelope location/failure; truncated/unknown
tag/missing `END!`; out-of-range render index; out-of-range dup vertex;
capacity violation; order violation; inverse mismatch as warning; real sidecar
and real embedded stream (byte-identical + exact counts); existing MCD tool
still reads the container; CLI through a temporary file. Test log:
`.local/addons-analysis/blender-addon-v2-10-3/node-test.txt`.

## 6. Gaps and the blocked question

1. **2K26 mesh codec is blocked.** There is no Python wire-format code to port;
   `VCModel.dll` owns it. Question for the lead: *authorise a dedicated
   reverse-engineering project for the 2K26 MCD mesh arrays (or obtain a
   licensed format description), or keep mesh I/O as an external/native bridge
   dependency and grow Aurora through the side streams?*
2. `fieldA`, `fieldB` and `capacity` semantics are not established; only their
   structural role is enforced.
3. CTG carries no positions, so duplicate groups cannot be verified
   geometrically. The add-on claims position-only grouping; we neither confirm
   nor rely on it.
4. No table-editing or identity-generation API; the codec reads, validates and
   preserves. Authoring an edited table is future work.
5. Runtime acceptance of a re-emitted table is unverified (offline item).
6. Legacy Yukes, GtPt, HPL, TEXT and JMTL remain future slices; each is pure
   Python and independently portable, but none was attempted inside this
   time-box.

## 7. Files written

* `addons/blender-addon-v2-10-3/src/ctg.js`
* `addons/blender-addon-v2-10-3/tests/ctg.test.js`
* `addons/blender-addon-v2-10-3/{RECON,SPEC,REPORT,PROVENANCE}.md`
* evidence under `.local/addons-analysis/blender-addon-v2-10-3/`

No input `.py`, `.ctg`, `.mcd`, `.dll`, `.flat` or `.json` was copied into the
repository, and no DLL was loaded or executed. No shared file, queue file, tool
tree or other addon folder was modified.

## 8. Lead hand-off (3-Series only)

* Wire `src/ctg.js` into the 3.0.x format inspector as a **CTG** entry next to
  MCD/MTLS, with the summary above as the panel model. It is dependency-free
  Node and reads a `.mcd` or a `.ctg` directly.
* Keep `mcd-2k26.js` as the MCD container inspector; the new codec deliberately
  does not duplicate it.
* If model editing is on the 3-Series roadmap, decide the mesh-codec question in
  §6.1 before scheduling; the CTG slice does not unblock mesh authoring on its
  own.
* Do not ship the reference `.dll`, `.flat`, `.ctg` or `.mcd`; the tests use
  synthetic fixtures and environment-gated reads only.

**Next step (owner):** none required for this item. The only decision needed is
the §6.1 mesh-codec question when the lead schedules the next model item.
