# PROVENANCE — `directorhub-2-0`

Record of what was read, what was learned, and what was written. Owner: W5, 2026-11-09.

## 1. Sources read (all read-only, never modified)

| Path | SHA-256 | How it was read |
|---|---|---|
| `…\DirectorHub-2.0\Cakehook Users\Plugins\DirectorHub.dlp` | `A8DA96CC…A9C2286` | Ghidra 12.2 headless, `pefile` 2024.8.26, `capstone` 5.0.7, our `src/build-delta.js` |
| `…\Simple Cakehook Users\scripts\DirectorHub.asi` | `24B0F182…946395A1` | `pefile`, `capstone`, `src/build-delta.js` |
| `…\Simple Cakehook Users\dinput8.dll` | `6203C5A0…C495C6E6A4E` | `pefile`, `src/build-delta.js` |
| `…\DirectorHub.cutscenes.csv` (both copies, identical) | `6FF0E8C1…478FC8DF3` | read as bytes by our own reader for schema/statistics; **never copied into the repo** |
| `…\DirectorHub.ini` (both copies, identical) | `A4AA3E46…6984789D4` | read as text |
| `…\README.txt` | `F37D5234…A64C759267` | read as text |
| `…\THIRD_PARTY_NOTICES.txt` | `6D7AAEC5…43A315646` | read as text |

Input root: `D:\Addons-Torip\decompile` (read-only). No file under it was written, moved,
renamed or deleted. Nothing was executed.

## 2. Tools used

| Tool | Version | Purpose |
|---|---|---|
| Ghidra + Temurin | 12.2 / 25 | import + `ExportDecomp.java` (2,459 functions, 267 s analysis) |
| `pefile` | 2024.8.26 | PE facts, export/import tables, `.pdata` |
| `capstone` | 5.0.7 | per-function disassembly to locate string references |
| Node.js | 24.18.0 | our implementation + `node:test` |

Ghidra project: `ghidra-projects/addons/directorhub-2-0-dlp` (gitignored, discarded).
Evidence exports: `.local/addons-analysis/directorhub-2-0/`.

## 3. What was learned (all recorded in `SPEC.md`)

1. The three artefacts are two builds of one program plus an ASI-loader proxy; the delta is
   a standalone frame-pacing subsystem.
2. Director Hub's real capability is a **catalog-driven cutscene player** over the game's
   own `yCRtcsManager` runtime, with cast gating, skip, and reference-counted hand-back.
3. The catalog is a 14-column join of CdefDatabase and CsaDatabase for one game build, with
   the CsaDatabase field-0 identity (`csa_path_hash`) equal to FNV-1a64 of
   `cutscene/cutsceneassembly/<motion>.jsfb` — matching Aurora's existing rule exactly.
4. Proxy DLLs in this ecosystem serve at least three distinct roles that are distinguished
   only by their export tables.

## 4. What was written

- `addons/directorhub-2-0/RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`
- `addons/directorhub-2-0/src/catalog.js`, `src/build-delta.js`
- `addons/directorhub-2-0/tests/catalog.test.js`, `tests/build-delta.test.js`
- evidence under `.local/addons-analysis/directorhub-2-0/` (not committed)

## 5. Cleanroom statement

- **No source code was copied.** No decompiled function body appears in `src/`; the only
  decompiler output used is the address/size of a function and the identity of a column
  probe, quoted as an anchor.
- **No strings, icons, resources or translations were copied.** Quotations in `SPEC.md` are
  short log lines used as behavioural evidence ("quote at most a few lines to prove a
  point"), not code, and none of them appear in `src/` or `tests/`.
- **No data or assets were copied.** The 1.46 MB catalog was read as an input to derive a
  schema and to run a validator; no row from it exists in this folder. All test fixtures are
  synthetic values constructed in the test files.
- **No binaries were copied.** No `.dll`, `.dlp`, `.asi`, `.exe`, `.zip`, `.rar`, `.cak`,
  `.jsfb`, `.sdb`, `.mcd`, `.dds` is present anywhere in this folder.
- **Authorship respected.** The product belongs to its author (README credits Titavius).
  This item documents interoperability and ships Aurora's own validator, not a replacement
  binary, a patched build, or a bypass of any payment, DRM or anti-cheat mechanism. No such
  mechanism was encountered in the artefacts.
- **No game launch, no installation, no writes to the game, `mods`, `sound` or the CAK
  slot.** No git operations were performed.
