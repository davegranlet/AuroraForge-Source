# PROVENANCE — `clips-editor-v3-45`

**Worker:** W5
**Date:** 2026-11-09/10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Clips Editor v3.45\` — 44 files
**Output:** `C:\nt100-codebasemain\addons\clips-editor-v3-45\`
**Evidence:** `C:\nt100-codebasemain\.local\addons-analysis\clips-editor-v3-45\` (git-ignored)

## 1. What was read

| Group | Files | How | What was learned |
|---|---:|---|---|
| `Clips Editor.exe` | 1 | Ghidra 12.2 headless decompile (`export/decompiled.c`, 1668 functions), `pefile` PE dump, ASCII/UTF-16 string dump, capstone disassembly of selected functions | Entry point, module map, `.clips`/`.clip`/`.cspc` layouts, group90 decode, validations, config path |
| Qt5 / plugin DLLs | 20 | filename + PE import scan only | Standard Qt 5.15 runtime; no app logic |
| `translations/*.qm` | 23 | filename + hash only | Qt locale catalogs; declined, never parsed or copied |
| Input hash list | 44 | `Get-FileHash SHA256` | `input-hashes.txt` |

Evidence files written under `.local/addons-analysis/clips-editor-v3-45/`:
`exe-pe.json`, `exe-strings.txt`, `input-hashes.txt`, `disasm-reader.txt`,
`disasm-g38decode.txt`, `fn-*.txt` (extracted pseudo-C), `pe-dump.py`,
`strings.py`, `disasm.py`, `show-fn.py`, `dump-record.py`,
`dump-record-index.py`, `scan-counts.py`, `scan-padding.py`,
`decode-g90.py`, `simulate-appsave.py`, and the Ghidra `export/` directory.

## 2. What was written

| File | Origin |
|---|---|
| `addons/clips-editor-v3-45/RECON.md` | contents, hashes, PE facts, entry point, module map, features |
| `addons/clips-editor-v3-45/SPEC.md` | behaviour, formats, invariants, capability map, implementation plan, unknowns |
| `addons/clips-editor-v3-45/PROVENANCE.md` | this file |

No `src/` and no `tests/` were written: this item is **specification only**
(handoff §2.3 — a different agent implements T3).

## 3. Cleanroom confirmation

* **No code copied.** The spec describes behaviour and formats from the binary;
  no function body, pseudo-C or assembly is reproduced in `addons/`. Function
  addresses and behaviour labels are evidence, not source.
* **No strings, resources, icons or translations copied.** A few UI labels are
  quoted in `RECON.md` as behaviour evidence only. No `.qm`, `.ico`, `.qss`,
  shader or resource byte is present in this item.
* **No binaries or assets from the input set.** No `.dll`, `.exe`, `.qm`,
  `.zip`, `.cak`, `.jsfb`, `.sdb`, `.mcd`, `.dds` or `.bin` from the input set
  exists under `addons/clips-editor-v3-45/`. `node addons/_tools/verify-cleanroom.mjs
  clips-editor-v3-45` passes.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed, moved or deleted. All analysis scripts wrote only under
  `.local/addons-analysis/clips-editor-v3-45/`.
* **No game launch.** The app was never executed; no game, mod, CAK or loader
  path was touched.
* **No git operations.** No commit, push, stash or checkout was performed.
* **No secrets.** No tokens, keys, passwords or webhook URLs appear in any
  output.
* **Authorship.** Clips Editor is a third-party tool. This item documents its
  behaviour so Aurora can own the capability; it does not republish or wrap the
  tool.
* **3-Series only.** Every implementation note targets the 3-Series app; no
  2-Series change is proposed.

## 4. Measurement highlights (reproducible)

* App parse + re-serialize of a native record is **byte-identical** for the
  tested records (`simulate-appsave.py`): victory fixture records 0 and 2, and
  native `MotionArea_00000_00020.clips` record 0.
* `descriptorCount == trackCount*6 + group38Count` holds for every record
  measured.
* 277 native files / 200,469 records: every record length is a multiple of 8 and
  no inter-record padding exists.
* 100,172 native records: `0x0A` and all reserved header fields are zero.
* 30,697 native records: the only paired-count mismatch is group90
  (`0x90` allocated vs `0x94` used); all other pairs are equal.
* Both root-track ids used by the app's align-root (`0x1F4DA262FC146772`,
  `0x11558A1746547CA2`) occur 88,759 times each across 3,001 native files.
