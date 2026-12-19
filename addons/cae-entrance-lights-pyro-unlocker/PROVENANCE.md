# PROVENANCE — `cae-entrance-lights-pyro-unlocker`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `CAE Entrance Lights & Pyro unlocker` (T0, `format-or-assets`)

---

## 1. What was read

| Path | How | SHA-256 before use |
|---|---|---|
| `D:\Addons-Torip\decompile\CAE Entrance Lights & Pyro unlocker\Entrances\EntranceListData.jsfb` (469,208 B) | parsed with the repository JSFB reader; section walk, record signatures, id extraction, appended-record dumps | `A657A094785973D6916CC0F7816A14F7E3CFAAD2BFCF7EED85BED83DC5AB2B83` |
| `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Entrances\EntranceListData.jsfb` (416,144 B) | same, as the stock control | `FE5704DF24E4E330AFF4B4F55C11C387B191532257BBBE16BD1A6CADFE437697` |
| `animation/tools/jsfb-append-lib.js` | read, used as a library (read-only) | n/a (in-repo tool) |
| `animation/tools/jsfb-clone-append.js` | read (its `collectRefs` was evaluated) | n/a |
| `animation/tools/aurora-formats/jsfb.js` | read | n/a |

Evidence kept at `.local/addons-analysis/cae-entrance-lights-pyro-unlocker/` (probe scripts,
section/record dumps, diff output). Not committed.

## 2. What was learned

Written up in `SPEC.md`:

1. The container layout (root `u32` + `"Entr"`; 9 root fields → one-field wrappers → record
   vectors) and that both files parse with the existing reader despite having opposite table/
   vtable placement.
2. The exact diff: sections 4, 5, 6 are **pure appends** (+204, +10, +1,080) with the stock
   records byte-identical and in order; sections 1, 2, 3, 7 are untouched; section 8 is a
   **rewrite** (754 → 770, divergence at record 52, one stock record replaced).
3. Id continuity per section (5 and 6 continue a sequence; 4 is sparse).
4. That the changed records carry **no file offsets**, which is what makes an in-place append
   safe in principle.
5. A defect in the shared `collectRefs` (value-based classification, plus a permissive
   `tableAt` that accepted false tables inside real records) and its structural replacement:
   forward-only, outside the source object, exactly one interpretation, and tables must be
   4-byte aligned. Ambiguity is reported so the caller refuses.

## 3. What was written

Our own: `src/unlock-plan.js` (section reader, planner, appender, verifier),
`tests/plan.test.js` (16 checks, including a synthetic JSFB builder written by us), and the four
documents. The synthetic fixture is generated in the test from our own writer; no input bytes are
embedded.

**Shared-tool change (lead-authorised, this item only):**
`animation/tools/jsfb-clone-append.js` — `collectRefs` now classifies a 4-byte field
structurally (forward, outside its own object, exactly one of table / offset-vector / string,
and tables must be 4-byte aligned and size-bounded) instead of by value, and reports ambiguous
fields so the caller refuses. Two added tests in `jsfb-clone-append.test.js` cover the
scalar-heavy case. No other file in `animation/tools` was touched.

## 4. Statement on copying

* **No `.jsfb` and no other binary from the input set was copied anywhere.** The input is only
  read in place; the stock control is the v116 extraction.
* No author strings, names or assets are reproduced. The only identifiers used are format-level
  ones (`"Entr"`, field offsets, section indices), which are properties of the container.
* Our test fixture is synthetic (built byte by byte in the test file); the real-file checks read
  the input where it lives and **skip cleanly** when it is absent.
* No data from the input file is embedded in the repository, neither as hex nor as a generated
  table.

## 5. Authorship / scope check

The artefact is a data file that extends in-game entrance light/pyro lists. It contains no code,
no payment check, no DRM and no anti-cheat interaction. It is only a data edit, so it is in
scope, and the correct Aurora output is the *operation* rather than the file.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; the folder still holds the
  single file with its original hash.
* The stock control under `D:\games\...` was opened read-only.
* Writes were limited to `C:\nt100-codebasemain\addons\cae-entrance-lights-pyro-unlocker\` and
  `.local\addons-analysis\cae-entrance-lights-pyro-unlocker\`, plus the lead-authorised edit to
  `animation/tools/jsfb-clone-append.js` and `animation/tools/jsfb-clone-append.test.js`.
  Nothing else in `animation/tools` and nothing in `aurora-formats/*` was modified.
* No git operation was performed.
* No game was launched; no process or window was monitored.
* No secret, token or key was read or printed.
