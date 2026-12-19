# REPORT — `attirefit-v1-1-7`

**Decision: `implement` for the YCL block codec; `decline` for the GUI, installer and bundled
models; future work for the fit solver, `.mcd` IO and materials.**
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)

---

## 1. What was built

```
addons/attirefit-v1-1-7/
  RECON.md                 inventory, dependency map, README summary, prior knowledge
  SPEC.md                  the pipeline, the YCL container, what we own
  REPORT.md                this file
  PROVENANCE.md            what was read, what was learned, nothing copied
  src/ycl-blocks.js        YCL block codec: parse, emit, build, versions, names, walk
  tests/ycl-blocks.test.js 18 checks (synthetic fixtures + the three reference files)
```

## 2. The pipeline (answer to spec §1, in six lines)

1. A character folder is a `BaseModel\` plus attire folders, each holding a `.mcd` (game model),
   `Materials\*.jmtl`, textures and a `.ycl` (physics).
2. The fit engine carries every garment vertex to the same UV position on the target skin at the
   same distance out, pushes it outside the skin, repairs stretched edges, and iterates.
3. Vertex counts never change, so the attire's `.ycl` and `.mtrl`/`.mtls` indices stay valid; bone
   weights are kept while the bones move to the base model's skeleton.
4. HPL skin masking is carried over or generated for the new body.
5. Only the attire's `.mcd` is written back, after a mesh/vertex-count/material identity check,
   with a backup under `_work\autofit_backup\<time>`.
6. Physics files are converted to the 2K26 block layout block by block; materials are written from
   four vanilla presets.

## 3. Decision per slice

| Slice | Decision | Reason |
|---|---|---|
| **YCL block codec** | **implement** | pure data, no models, no `.pyd`; proven by byte-exact round-trip on the three reference files |
| YCL per-kind conversion (2K19/2K25 → 2K26) | future | needs their per-kind field rules; the container is now in place |
| Fit solver (`fit_engine.py`, `geom.py`, `skin_transfer.py`, Blender) | future | ~200 KB of geometry driven by Blender; not a slice |
| `.mcd` IO, material resolution, `.jmtl` writing | future | partly in `.pyd`; presets are author assets |
| GUI / service / installer / WebView2 | **decline** | not a capability |
| Bundle `body26*.npz`, `teeth26.npz`, `mouth26.npz` | **decline** | their models; we do not ship them |

## 4. Test command and result

```
cd addons/attirefit-v1-1-7
node tests/ycl-blocks.test.js
```

**Result: `18 checks, 0 failures`, exit 0.**

| Group | Assertions |
|---|---|
| synthetic (our own writer) | round-trip byte-identical; header fields read and re-checked; nesting preserved; names from name blocks only; version 26; `(0,1)` → pre-2k25; a 25 header holding only 2K26 simulated objects → 2k26; a 25 header with the old kind stays 2k25 |
| refusals | wrong top-level count; truncated file; misaligned sizes; not a `.ycl` |
| walk | exact path/kind sequence for a nested fixture |
| odd block | `whole < own size` kept verbatim and emitted unchanged |
| **reference files** | all three parse **and emit byte-identically**; 30 top-level blocks each; every one is a 2K26 file with names; names found through the tree are all also found by an independent byte scan; the three files have the same block-kind set |

Round-trip figures: `blank_female` 5,664 B, `blank_large` 5,984 B, `blank_male` 5,984 B — **3/3
byte-identical**, 105 blocks each, depth 3, 46 names each.

## 5. Verified statically

* The block header (kind / own / whole), the 32-byte header, the tiling rule, the recursive split
  between "blocks" and "plain data", and the `whole < own` verbatim case.
* The version rule, including the content override for files whose header says 25 but whose tree is
  already 2K26.
* That names live only in kind-24 blocks (cross-checked against a byte scan).
* That our own reader (`ycl-inspect.js`) is a flattened view of the same container, and exactly how
  its four fields map onto the block header (§4 of SPEC).

## 6. Remaining gaps

**G1 — per-kind field meanings.** The container is owned; the *contents* of own parts are not. The
reference names a few (simulated object 68/84 → 116 bytes, collision shape 84 → 100) and those are
where a 2K26 converter would start. Nothing is claimed or written there.

**G2 — no writer for edits.** We can re-emit a parsed file byte-identically, but there is no
operation that changes a field yet: that needs G1. Any mutation must call `emit()` and will be
rejected if the header no longer matches the tree.

**G3 — the fit itself is untouched.** It is Blender-driven geometry; a separate, much larger item.

**G4 — no in-game verification**, per the rules.

## 7. Lead hand-off

1. **This closes the YCL blocker recorded in `CURRENT-STATE.md`.** That entry says a writer is
   impossible because "in-chunk entry sizes are not `size / count`". They are not sizes at all:
   every block carries its own and whole sizes, and the round-trip is byte-exact on 3/3 reference
   files. A follow-up pass can now build the writer on top of `src/ycl-blocks.js`.
2. **`ycl-inspect.js` labels are wrong for the record** (`flags` = own size, `count` = first own
   word; "chunk" = top-level block; 30 vs 105 blocks). Not edited — another item owns that file.
   Recommend a one-line doc correction there when someone is next in it.
3. **3-Series only**: any UI for this belongs in the 3-Series surface. The 2-Series is bug-fix-only
   per the owner decision of 2026-11-09.
4. No shared file was modified by this item.

## 8. Files written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`, `src/ycl-blocks.js`, `tests/ycl-blocks.test.js`,
plus the probe script and notes under `.local/addons-analysis/attirefit-v1-1-7/`. No `.pyd`, `.npz`,
`.dll`, `.ycl` or `.jmtl` from the input set is in the repository.
