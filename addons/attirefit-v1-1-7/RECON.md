# RECON — `attirefit-v1-1-7`

**Item:** `AttireFit v1.1.7` (T0, `port-from-source`: Python tool with compiled dependencies)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\AttireFit_v1.1.7\AttireFit_v1.1.7\`
**Evidence (not committed):** `.local/addons-analysis/attirefit-v1-1-7\`

---

## 1. Files (measured)

| File | Size (B) | SHA-256 |
|---|---:|---|
| `AttireFit\README.md` | 127,446 | `8739ADD316FAB472CB9BDF8AB8C401D70BD3047DFC5832EF16BCD948B9AC9F59` |
| `AttireFit\app\ycl.py` | 65,396 | `54867CE78FAAC619803B29CCF291B1D855F92913579B7237A0435BB986C0CABB` |
| `AttireFit\app\autofit.py` | 12,693 | `32A68799ACCED9F4AB616300ECE2EEFC15BA0240BAA759145936E1FC3F5D944E` |
| `AttireFit\app\ref\blank_male.ycl` | 5,984 | `C5626FAE8C6E322D60CA02F8C9962F39CED78F85D476A43BF6EE4B3F0AD9F2E2` |
| `AttireFit\app\ref\blank_female.ycl` | 5,664 | (measured in place) |
| `AttireFit\app\ref\blank_large.ycl` | 5,984 | (measured in place) |
| `install.ps1`, `installer_common.ps1`, `INSTALL.txt`, `Install Attire Fit.bat` | — | hashed, not relied on |

Folder totals: 95 `.py`, 7 `.pyd`, 5 `.npz`, 4 `.dll`, 3 `.ycl`, 3 `.js`, 4 `.jmtl`, 10 `.json`.

## 2. Shape of the program

| Layer | Files | Weight |
|---|---|---|
| GUI | `app\main.py` (304 KB), `app\*.pyw`, WebView2 (`Microsoft.Web.WebView2.*.dll`, `WebView2Loader.dll`) | most of the size, and **out of scope** |
| Service | `app\service.py` (158 KB), `app\project.py` (117 KB) | out of scope |
| **Fit engine** | `app\engine\fit_engine.py` (147 KB), `fit_native.py` (30 KB), `geom.py` (25 KB), `skin_transfer.py` (8 KB), `face_follow.py`, `render_scene.py`, `mesh_anim.py` | the capability, driven **through Blender** |
| **YCL physics** | `app\ycl.py` (65 KB) | the capability, pure Python, **portable** |
| Materials | `app\materials.py`, `cloth_maps.py` (47 KB), `cloth_*.py` | future |
| Model IO | `app\game25.pyd` (204 KB), `cak25.pyd` (172 KB), `bcn.py`, `ddsio.py`, `mcd_*.py` | partly compiled |
| Models | `body26_{male,female,large}.npz`, `teeth26.npz`, `mouth26.npz` | **never shipped** |

`.pyd` modules present: `game25`, `game`, `cak25`, `cak`, `textures`, `crypto`, `hashes`. They are
compiled accelerators for the `.mcd`/CAK/texture work; the fit engine itself is Python plus Blender.

## 3. What the README documents (author's own account, verified where possible)

* **Autofit** runs over a character folder: `BaseModel\` holds the body; every other folder with a
  model is an attire. Each attire is fitted onto its base model, then only its `.mcd` is replaced.
* **The fit** carries each garment vertex to "the same UV position on the skin, at the same distance
  from it", pushes it out of the skin, repairs stretched edges, and iterates (Gap / Passes / Spread).
  Vertex counts never change, so the attire's `.ycl` still matches. Bone weights are kept and the
  bones are moved to the base model's; HPL skin-masking is carried over or generated.
* **Physics files** (`.ycl`) are converted to the 2K26 layout block by block, with per-kind rules
  (simulated object own part 68/84 → 116 bytes; collision shape 84 → 100), and a file with a block
  the tool has no rule for is refused rather than guessed.
* **Materials** (`.jmtl`) are written from four vanilla presets, naming textures by the hash of their
  game path; missing materials are resolved by folder name and then by naming convention.

## 4. Why the YCL codec is the slice

`app\ycl.py` is the only substantive part that is (a) pure Python, (b) free of the bundled models
and `.pyd` accelerators, and (c) provable offline with data the tool itself ships (three reference
`.ycl` files). It is also the piece the repository already flags as the blocker: `CURRENT-STATE.md`
records that YCL has "no writer … in-chunk entry sizes are not `size / count`, so the plan's
no-change round-trip gate cannot be met yet". The block tree closes exactly that.

## 5. Prior project knowledge

* `animation/tools/ycl-inspect.js` + `EXTRACTED-TOOLS-YCL-EVIDENCE.md` (read-only chunk reader,
  `writable: false`, "the layout inside a chunk is NOT established").
* `animation/tools/aurora-formats/ycl.js` exposes that reader as `chunk-layout-read-only`.
* `CURRENT-STATE.md` §"YCL read-only chunk reader" lists what would unblock a writer.
* `aurora-project-history-search.js` timed out at 3 minutes on this query; the targeted searches
  above were used instead and are recorded in the ledger entry for this item.

## 6. Tooling used

| Tool | Use |
|---|---|
| `node` | our codec and tests |
| `python` 3.13 | one-off structural probe of the three reference `.ycl` files |
| `rg` | README section map, dependency inventory, prior-knowledge greps |
