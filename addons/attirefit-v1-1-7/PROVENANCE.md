# PROVENANCE — `attirefit-v1-1-7`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `AttireFit v1.1.7` (T0, `port-from-source`)
**Input (read-only):** `D:\Addons-Torip\decompile\AttireFit_v1.1.7\AttireFit_v1.1.7\`

---

## 1. What was read

| Path | How | SHA-256 |
|---|---|---|
| `AttireFit\README.md` (127,446 B) | section map, then the sections on Fit, physics conversion and materials (quoted at length in SPEC/REPORT only as paraphrase) | `8739ADD316FAB472CB9BDF8AB8C401D70BD3047DFC5832EF16BCD948B9AC9F59` |
| `AttireFit\app\ycl.py` (65,396 B) | module docstring, the block model, `version`, `names`, `read_blocks`; the rest scanned for the conversion rules it names | `54867CE78FAAC619803B29CCF291B1D855F92913579B7237A0435BB986C0CABB` |
| `AttireFit\app\autofit.py` (12,693 B) | docstring and function list; the Blender call path | `32A68799ACCED9F4AB616300ECE2EEFC15BA0240BAA759145936E1FC3F5D944E` |
| `AttireFit\app\engine\*` | file list only (sizes/names), to place the fit engine | — |
| `AttireFit\app\ref\blank_{male,female,large}.ycl` | parsed with our codec and one Python probe | `C5626FAE…F2E2` (male), others measured |
| `AttireFit\app\ref\presets\*.jmtl` | sizes only | — |
| `install.ps1`, `installer_common.ps1`, `INSTALL.txt`, `Install Attire Fit.bat` | hashed; installer behaviour taken from `INSTALL.txt` | — |

Nothing under the input folder was written, moved or deleted.

Evidence at `.local/addons-analysis/attirefit-v1-1-7/`: `probe-ycl.py` (structural probe) and its
output. Not committed.

## 2. What was learned

Written up in SPEC.md:

1. The **YCL container**: 32-byte header, then a **recursive block tree** where each block carries
   kind, own size and whole size; what follows the own part is either more blocks (tiling exactly)
   or plain data; `whole < own` is kept verbatim.
2. The version rule, including the content override that turns a "25" header into 2K26 when the tree
   already holds only 2K26 simulated objects.
3. That names live only in kind-24 blocks (46 per reference file), which is why a byte scan is the
   wrong source.
4. The fit pipeline: UV-anchored distance-preserving transfer, push-out, edge repair, iteration,
   vertex-count preservation, weight retention, HPL masking, and the identity check before a `.mcd`
   is replaced.
5. That our existing reader is a **flattening** of the same container, and exactly how its four
   fields map onto the block header.

## 3. What was written

Our own: `src/ycl-blocks.js` (parse/emit/build/version/names/walk), `tests/ycl-blocks.test.js`
(18 checks, synthetic fixtures written by the test itself), and the four documents.

The codec is a from-scratch implementation of the documented container, not a translation of
`ycl.py`: it has an explicit `asIs` case, a tiling check, a depth guard, header/tree cross-checks,
and a `build()` used only by tests. No Python was ported line by line and no Python text appears in
`src/`.

## 4. Statement on copying

* **No `.pyd`, `.dll`, `.npz`, `.ycl`, `.jmtl`, `.dds` or any other binary from the input set was
  copied anywhere.** The three reference `.ycl` files are read in place by the tests, which skip
  cleanly when they are absent.
* No source file, function body, docstring, UI string, icon or translation is reproduced. The
  format rules in SPEC are stated in our own words from observed behaviour (proven by round-trip).
* The author's bundled body/teeth/mouth models are **not** used, referenced or shipped.
* Block-kind numbers (3, 8, 18, 21, 23, 24, 25, 62, 63) and version numbers (0/1, 25, 26) are facts
  about the file format, not expression.
* The literal `AttireFit` appears once, in `tests\ycl-blocks.test.js`, as the read-only path of the
  reference files the guarded test opens. It is a path, and the test skips when it is absent.

## 5. Authorship / scope check

The tool fits attire meshes and converts physics files for a single-player game. It contains no
payment check, no DRM, no anti-cheat interaction and no licence validation; its network use (the
TRIBUTE plugin bridge) is out of scope here. Nothing about it requires circumventing protection, so
the item is in scope and the portable part is implemented.

The GUI, the installer and the bundled models are declined explicitly: we do not reproduce the app
and we do not re-host its assets.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; hashes were taken before use.
* Writes were limited to `C:\nt100-codebasemain\addons\attirefit-v1-1-7\` and
  `.local\addons-analysis\attirefit-v1-1-7\`.
* No file in `animation/tools`, the loader tree, `inventory/`, `docs/private/` or another addon's
  folder was modified.
* No git operation was performed.
* No game was launched; no process or window was monitored.
* No secret, token or key was read or printed.
