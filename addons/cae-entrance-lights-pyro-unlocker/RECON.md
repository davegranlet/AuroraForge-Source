# RECON — `cae-entrance-lights-pyro-unlocker`

**Item:** `CAE Entrance Lights & Pyro unlocker` (T0, `format-or-assets`)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\CAE Entrance Lights & Pyro unlocker\Entrances\EntranceListData.jsfb`
**Evidence (not committed):** `.local/addons-analysis/cae-entrance-lights-pyro-unlocker\`

---

## 1. Files and hashes

| File | Size (B) | SHA-256 |
|---|---:|---|
| Input `EntranceListData.jsfb` | 469,208 | `A657A094785973D6916CC0F7816A14F7E3CFAAD2BFCF7EED85BED83DC5AB2B83` |
| Stock reference `EntranceListData.jsfb` (v116) | 416,144 | `FE5704DF24E4E330AFF4B4F55C11C387B191532257BBBE16BD1A6CADFE437697` |

Stock path: `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Entrances\EntranceListData.jsfb`.
The installed game directory contains no loose copy (the file lives inside the CAK), so the v116
extraction is the stock control. The input folder holds exactly one file — no readme, no config,
no licence.

## 2. Container

FlatBuffers-family **JSFB**:

* bytes 0–3: `u32` root table offset (`0x20` stock, `0x08` input);
* bytes 4–7: identifier `"Entr"`;
* root table: 9 `uoffset` fields, each pointing at a one-field wrapper table, each wrapper
  pointing at a vector of record tables.

Both files parse with the repository reader (`animation/tools/jsfb-append-lib.js`
`readHeader`/`tableAt`/`readVector`). They differ only in layout: the stock file stores each
table *after* its vtable (positive soff), the input stores the root table before a
far-away vtable (negative soff). The reader handles both, which is why a naive "same layout"
assumption would have been wrong.

## 3. Section inventory (stock → input)

| Section | Stock records | Input records | Delta |
|---|---:|---:|---:|
| 0 | 0 | 0 | — |
| 1 | 2,080 | 2,080 | 0 |
| 2 | 2,080 | 2,080 | 0 |
| 3 | 2,080 | 2,080 | 0 |
| 4 | 76 | **280** | **+204** |
| 5 | 9 | **19** | **+10** |
| 6 | 88 | **1,168** | **+1,080** |
| 7 | 304 | 304 | 0 |
| 8 | 754 | **770** | **+16** |

## 4. What the diff says (detail in SPEC §2)

* Sections 1, 2, 3 and 7: record-for-record **identical** (byte-equal table payloads).
* Sections 4, 5 and 6: the stock records are preserved **byte-identically and in order** at the
  front of the list; the input **appends** 204, 10 and 1,080 records respectively.
* Section 8: **not an append.** 753 of the 754 stock records survive, the order changes from
  record 52 onward, one stock record is replaced, and 17 records are new (754 − 1 + 17 = 770).
* Section 4's 64-bit column and the 4-byte columns are **scalars, not file offsets**: the same
  records appear byte-identical in two files with completely different layouts, which is only
  possible if no field holds a file offset.

## 5. Capability check

`animation/tools` already provides the reader (`jsfb-append-lib`), a structural differ
(`diff-jsfb-tables.js`), a clone-and-append helper (`jsfb-clone-append.js`) and an append
primitive (`spliceAppend`/`spliceAppendAt`). No new *format* support is needed; what is missing
is a decision/verification layer for these tables and a ref collector that is safe on them
(REPORT §6).

## 6. Tooling actually used

| Tool | Use |
|---|---|
| `node` + `animation/tools/jsfb-append-lib.js` | header, tables, vectors, sections, record shapes |
| `animation/tools/diff-jsfb-tables.js` | attempted first; the full graph walk did not finish inside a 3-minute budget on the 469 KB input, so the section/record diff was computed directly with the same library |
| `animation/tools/jsfb-clone-append.js` | its `collectRefs` was evaluated for the append path; see REPORT §6 |
| plain `fs`/`Buffer` scripts in the evidence folder | section walk, record signatures, id extraction, appended-record dumps |
