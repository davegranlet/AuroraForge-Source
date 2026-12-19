# SPEC — CTG vertex-remap tables (`.ctg` and the 2K26 `.mcd` sub-stream)

**Written by:** W4, 2026-11-09, from the two bundled samples, `VCModel.dll`
call sites, and the dormant Python generator used only as evidence.
**Cleanroom:** the reference `.py` is evidence, not source. The layout below is
written from measured bytes and is proven by byte-exact re-emission. No code,
string table or asset is reused.

---

## 1. Where CTG sits in the add-on's pipeline

The add-on has two halves:

* **Geometry** — Blender ↔ `VCModel.dll` (`load_model`, `saveModelToFile`). The
  `.mcd` mesh/vertex/index/weight/material wire format is *inside the DLL*. The
  Python builds `cmesh`/`cskinmodel` structs through `Link/wrapper.py`; it never
  serialises those arrays itself.
* **Side streams** — pure Python: `TEXT`, `GtPt`, `HPL`, `CTG`, materials
  (`.mtls`/`.jmtl`), physics (SPDT). These are the parts a clean-room port can
  own without reversing the mesh codec.

CTG is the render-space vertex remap table. A character model has one entry per
mesh; each entry pairs the render vertex list with the full vertex list and
groups position-coincident duplicates. It is used when a mesh's render order
differs from the stored order (seams/hard edges), so a mesh edit can reorder
and reinterpret the same vertex data.

Two shapes occur:

| Shape | Bytes at 0 | Where |
|---|---|---|
| sidecar `.ctg` | `CTG!` + sections | `baseModel_ref_26.ctg` |
| MCD sub-stream | `<u32 size>` + `CTG!` + `size` bytes, content starts `CTG!` | first sub-stream of `baseModel_ref_26.mcd` (offset 8) |

Both observed artifacts contain **one** `CTG!` header inside the stream. The
reference writer can also emit two consecutive `CTG!` headers (one outer tag,
one inner header when wrapped into an MCD); our reader accepts 1 or 2 and our
writer preserves which was used. This is the only variant flag the codec keeps.

## 2. Stream layout

```
stream      := "CTG!" { stream header again? } section* "END!" trailing?
section     := tag u32:count entry*
tag         := "SOBJ" | "TOBJ" | "RSOB" | "RCTG"
name        := u32:len bytes[len] zero-pad-to-4
entry(SOBJ/RSOB) := name u32:numGroups u32:flags
entry(TOBJ/RCTG) := name u32:subCount sub*
sub          := u32:fieldA u32:fieldB u32:remapCount u16:remap[remapCount]
                "DUPS" u32:capacity u32:groupCount { u32:size u32:index[size] }*
```

Measured properties:

* All integers little-endian. Names are ASCII, NUL-free inside `len`, padded
  with zero bytes to the next 4-byte boundary measured from the start of the
  stream.
* Section order in every observed file is `SOBJ, TOBJ, RSOB, RCTG, END!`.
  No other order is accepted.
* `END!` is a literal 4-byte tag with no count. Bytes after it are preserved
  verbatim (the MCD sub-stream carries four zero bytes; the sidecar carries
  none).
* `SOBJ` and `RSOB` are name/flags lists; in both samples `numGroups = 1` and
  `flags = 0`.
* `fieldA` is 0 in both samples. `fieldB` equals the mesh index in this group
  (0 for `M_Head`, 1 for `M_Body`). Their meaning beyond that is **not
  claimed**.
* `capacity` is 1 in TOBJ entries (which carry no groups) and 363/3366 in the
  RCTG entries, well above the actual group counts (120/1112). Its meaning is
  not established; the codec only requires `groupCount <= capacity` and
  preserves the value.

## 3. Measured sample values

`baseModel_ref_26.ctg` (SHA-256 `AC2E8173653335E8…`, 82 230 B), one header, no
trailing bytes:

| Mesh | RCTG vertices | TOBJ render vertices | Excluded | DUPS groups | DUPS vertices |
|---|---:|---:|---:|---:|---:|
| `M_Head` | 4 035 | 4 035 | 0 | 120 | 242 |
| `M_Body` | 12 755 | 12 699 | 56 | 1 112 | 2 253 |

First MCD sub-stream (offset 8, 82 270 B, four trailing zero bytes):

| Mesh | RCTG vertices | TOBJ render vertices | Excluded | DUPS groups | DUPS vertices |
|---|---:|---:|---:|---:|---:|
| `M_Head` | 4 038 | 4 035 | 3 | 122 | 247 |
| `M_Body` | 12 755 | 12 699 | 56 | 1 112 | 2 253 |

The sidecar and the MCD sub-stream are not byte-identical: the embedded table
has three extra `M_Head` vertices and two extra groups. Both are valid inputs;
the item's tests cover both.

Duplicate groups contain 2, 3 or 4 vertex indices.

## 4. Invariants and validation

Structural rules (hard errors — parsing or re-encoding is unsafe otherwise):

| Rule | Why |
|---|---|
| stream starts with one or two `CTG!` headers | identification |
| sections appear once, in `SOBJ, TOBJ, RSOB, RCTG` order, ended by `END!` | only observed family |
| name length ≤ 4 096 and inside the buffer; padding inside the buffer | bounds |
| section/sub-entry counts read as `u32` and bounded | allocation guard |
| every remap table is exactly `remapCount × u16` | bounds |
| the 4 bytes after a remap table are `DUPS` | section delimiter |
| `groupCount ≤ capacity` | structural consistency |
| every DUPS index is `<` that mesh's RCTG vertex count | index safety |
| every TOBJ index is `<` that mesh's RCTG vertex count | render table safety |

Semantic checks (warnings; not asserted as a universal rule):

| Check | What it means | Sample result |
|---|---|---|
| TOBJ/RCTG inverse on uniquely-placed vertices | for each vertex `v` whose RCTG position occurs once, `TOBJ[RCTG[v]] == v` | sidecar 16 438/16 438; embedded 16 432/16 433 (one exception, reported) |
| mesh names present in every section | `TOBJ`/`RCTG`/`RSOB` should describe the same meshes | true in both |
| non-ASCII or empty names | authoring warning | none |
| duplicate groups smaller than 2 | allow-list | none |

**Not verifiable from the format alone:** whether the grouped vertices really
share a position — CTG carries no coordinates. The add-on's own generator states
position-only matching; we report group structure and sizes, not geometric truth.

## 5. Aurora implementation contract

`addons/blender-addon-v2-10-3/src/ctg.js`:

| Function | Behaviour |
|---|---|
| `parse(buffer)` | detects an MCD envelope and parses its `CTG!` sub-stream, otherwise parses the buffer as a stream; validates structurally and throws on a hard error |
| `parseFile(file)` | size-bounded file entry point |
| `encode(doc)` | re-emits the stream; preserves header count, exactly-sized name padding, `capacity`, section order and trailing bytes |
| `validate(doc)` | `{ ok, errors, warnings }`; hard rules above become `errors`, semantic rules become `warnings` |
| `summary(doc)` | per-mesh vertices/render vertices/excluded/dup counts, inverse match counts, container offset |
| `roundTrip(file)` | parse → encode → byte comparison and SHA-256 |
| `findMcdSubstream(buffer, tag)` | walks only the MCD envelope (`size` + outer tag) to locate a sub-stream; it does **not** parse MDL geometry |

CLI:

```
node src/ctg.js inspect   <file.ctg|file.mcd> [--json]
node src/ctg.js validate  <file.ctg|file.mcd>
node src/ctg.js roundtrip <file.ctg|file.mcd>
```

The MCD envelope walk is deliberately limited to locating the tagged blob; mesh
parsing remains the job of `animation/tools/mcd-2k26.js`, which is unchanged.

### Limits

* No positional/geometric verification of duplicate groups.
* `fieldA`, `fieldB` and `capacity` semantics are not claimed.
* No table-editing API or identity-table generator; only parse/validate/write.
  Building a table for an edited mesh is future work.
* The codec does not decide whether a game build accepts a re-emitted table;
  that needs a runtime check the owner controls.

## 6. Decision per pipeline slice

| Slice | Decision |
|---|---|
| CTG codec (read/validate/round-trip, sidecar + MCD) | **implement — done** |
| 2K26 MCD mesh codec | **blocked** — wire format only inside `VCModel.dll`; no Python parser to port; full reverse engineering is out of scope |
| `GtPt`, `HPL`, `TEXT` sub-streams | future — pure Python, but each needs its own samples/round-trip |
| Legacy YOBJ/JBOY/PAC engine | future — pure Python, different game family |
| MTLS/JMTL writers, materials | future — Aurora reads `.mtls` already; JMTL schema is a project |
| Blender operators/panels, DLLs, `.flat` donor catalog | **decline** — UI/vendor assets, not our capability |
