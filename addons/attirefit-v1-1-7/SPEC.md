# SPEC — `attirefit-v1-1-7`

**Written by:** W2, 2026-11-09, from the reference's own source (`app\ycl.py`,
`app\autofit.py`, `engine\*`) and its three shipped reference physics files.
**Cleanroom:** the `.py` is evidence. No function body, string table or asset is reproduced in
`src/`; the format rules below are written from the container behaviour and proven by round-trip.

---

## 1. The pipeline

```
character folder
  BaseModel\<...>.mcd        game model: meshes, vertices, materials, HPL skin mask
  <attire>\<...>.mcd         the garment, made for some body
  <attire>\Materials\*.jmtl  material: texture names are hashes of their game paths
  <attire>\*.ycl             hair / cloth physics: joints, meshes, points, links, collision shapes
  <attire>\*.dds             textures
        │
        │  fit  (engine\fit_engine.py + geom.py + skin_transfer.py, executed by Blender)
        │    • each vertex is carried to the same UV position on the target skin, same distance out
        │    • pushed outside the skin; stretched edges repaired; iterated (Gap / Passes / Spread)
        │    • vertex counts preserved so the .ycl still matches; bone weights kept, bones moved
        │    • HPL masking carried over or generated; physics .ycl fitted to the new shape
        ▼
  <attire>\<...>.mcd         rewritten in place, only if the mesh list, order, vertex counts and
                              materials are unchanged (the .ycl and .mtls index into them)
  <attire>\Materials\*.jmtl  written from four vanilla presets, textures copied in
  <attire>\*.ycl             converted to the 2K26 block layout
  _work\autofit_backup\<time>  every replaced .mcd, for Undo
```

The physics conversion is independent of the fit and is a pure data transform; that is the part we
own here.

## 2. YCL container (established, round-trip proven)

### 2.1 Header — 32 bytes

| Offset | Type | Meaning |
|---:|---|---|
| `0x00` | `u32` | zero |
| `0x04` | `u32` | header size, **32** |
| `0x08` | `u32` | file size (must equal the buffer length) |
| `0x0C` | `u32` | number of top-level blocks |
| `0x10` | `u16` `u16` | version words (see §2.4) |
| `0x14` | `u16` `u16` | `0xFFFF, 0xFFFF` in every reference file |
| `0x18` | 8 bytes | zero in every reference file |
| `0x20` | — | first block |

### 2.2 Block — 12-byte header, recursive

| Offset | Type | Meaning |
|---:|---|---|
| `+0x00` | `u32` | **kind** |
| `+0x04` | `u32` | **own size**: bytes from the block start to the end of its own part (`≥ 12`, multiple of 4) |
| `+0x08` | `u32` | **whole size**: own part plus everything inside (`≥ 12`, multiple of 4) |
| `+0x0C` | … | own part (`own size − 12` bytes) |

What follows the own part fills `whole size − own size` bytes and is **either another run of blocks
that tiles it exactly, or plain data**. The rule is recursive: a run is blocks iff every one of its
members parses and the final cursor lands exactly on the end.

**The odd case:** if `whole < own size`, the reference keeps the block's bytes verbatim and does not
look inside. Our codec does the same (`asIs`), which is what makes the round-trip exact on files
that contain one.

Evidence for the nesting: the three reference files hold kind 1 → 2 children, kind 23 → 26 children,
kind 25 → 20 children, and every one of the 26 kind-36 blocks is a 48-byte leaf. Nesting depth is 3,
105 blocks total per file.

### 2.3 Kinds that matter

| Kind | Role |
|---:|---|
| 3 | collision shape |
| 8 | list |
| 18 | simulated object (pre-2K26 layout) |
| 21 | points |
| 23 | name list (container) |
| 24 | name (one string, plain data, NUL padded) |
| 25 | links (chain) |
| 62 | group |
| 63 | simulated object (2K26 layout) |

Names are `J_…` (joints), `H_…`, `M_…`, `S_…` (meshes), `Hair…`, `Ct_…`. They appear **only** in
kind-24 blocks; a byte scan also finds look-alikes inside number data, which is why the tree is the
authoritative source. 46 names per reference file.

### 2.4 Which game a file is for

| Header words | Rule | Result |
|---|---|---|
| `(0, 1)` | the pre-2K25 layout | `pre-2k25` |
| any, second word `25` | 2K25, **unless** the file holds only kind-63 simulated objects | `2k25` / `2k26` |
| second word `26` | 2K26 | `2k26` |

The override matters: many of 2K26's own CAS files still say 25 or the older words in the header
while their content is already 2K26, so the tree decides.

### 2.5 What this is not

The own part of a block is a run of words whose meanings are **not** claimed here. The reference
gives some of them names for its conversion rules (a simulated object's own part grows 68/84 → 116
bytes between 2K25 and 2K26; a collision shape's 84 → 100), and that is recorded for future work,
not implemented.

## 3. What we own and what we do not

| Part | Decision | Why |
|---|---|---|
| **YCL block codec** (parse / emit / round-trip / versions / names) | **implement** (done) | pure data, proven against three files |
| YCL per-kind conversion (2K19/2K25 → 2K26) | future | needs their field rules per kind; the container is now in place |
| Fit solver (`fit_engine.py`, `geom.py`, `skin_transfer.py`) | future, not this pass | 200 KB of geometry driven by Blender; porting it is a project, not a slice |
| `.mcd` read/write | future | partly in compiled `.pyd`; Aurora has its own MCD work to build on |
| Material resolution + `.jmtl` writing | future | four presets are the author's assets; the *rules* are portable |
| GUI, service, installer, WebView2 | **decline** | not a capability; reproducing their app is out of scope |
| Bundled `body26*.npz`, `teeth26.npz`, `mouth26.npz` | **decline to ship** | their models, not ours |

## 4. Where Aurora stands

| Need | Existing | Status |
|---|---|---|
| YCL container (header + top-level list) | `animation/tools/ycl-inspect.js`, `aurora-formats/ycl.js` | reuse; **flattens** the tree |
| YCL block tree (nesting, own/whole sizes, kinds, names, versions) | — | **this item** |
| `.mcd`, materials, CAK | `animation/tools/*` (own work) | out of this slice |

**Correction to the existing reader, for the record:** its "chunk header `{type, flags, size,
count}`" is the block header `{kind, own size, whole size, first own word}`. On `blank_male.ycl` it
reports chunk 0 as `{type:1, flags:64, size:3040, count:2}`; the block is `kind 1, own 64, whole
3040` with **two nested blocks**, so `flags` is the own size and `count` is the first own word (which
happens to equal the child count in these files). Its 30 "chunks" are the 30 top-level blocks; the
tree holds **105** blocks. The adapter's `writable: false` and "in-chunk layout not established"
remain correct for that tool; they are superseded by this codec.

## 5. Failure modes

| Condition | Behaviour |
|---|---|
| Header size ≠ 32, or file shorter than 32 bytes | refused: "not a .ycl file" |
| Header size ≠ buffer length | refused, with both numbers |
| Top-level count ≠ parsed count | refused |
| A run does not tile its range exactly | refused: "the block tree does not tile the file" |
| `own size` or `whole size` < 12 or not a multiple of 4 | refused |
| `whole < own size` | block kept verbatim (`asIs`), not interpreted |
| Nesting deeper than 32 | refused (cycle guard) |
| Emitted size ≠ header size | refused before returning bytes |
