# PROVENANCE — AnimationEditor_26_V2.2

**Item:** `animationeditor-26-v2-2`
**Worker:** W19, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\AnimationEditor_26_V2.2\`

## What was read

* `AGENTS.md`, `docs/private/aug26/HANDOFF-ADDONS-CLEANROOM-2026-11-09.md`,
  `addons/README.md`.
* The 19 input files (read-only): `AnimEditor.exe`, the 16 Qt DLLs and the two
  `.bin` data files. Every file was hashed with SHA-256 before use; the hashes
  are recorded in `RECON.md`.
* `AnimEditor.exe` PE headers, imports, sections, resources, strings and
  cross-references (pefile 2024.8.26, capstone 5.0.7).
* Ghidra 12.2 headless decompilation of `AnimEditor.exe`
  (`.local/addons-analysis/animationeditor-26-v2-2/export/decompiled.c`,
  `functions.txt`, `strings.txt`, `sections.txt`).
* `event_project.bin` parsed directly with a cleanroom Python reader
  (`parse_bxml.py`, `parse_bxml2.py`).
* Repo-owned context: `animation/tools/adefs-format.md`, `adefs-payload.js`,
  `adefs-json-export.js`, `adefs-json-export.test.js`, `adefs-tool.js`,
  `export-adefs-command-map.js`, `addons/clips-editor-v3-45/SPEC.md`,
  `addons/tribute-new-motions-mod-2k26-v1-2/SPEC.md`.

## What was learned

* The app is a Qt5 animation-definition/event editor for `.adefs`; it does not
  read or write `.clips`.
* All application logic is statically linked into `AnimEditor.exe`; the 16 DLLs
  are stock Qt 5.15.1.0 and carry no app logic.
* Real entry point: `main` @ `0x140051b20` (PE entry `0x140068c74` is the CRT).
* The `.adefs` container and sequential payload grammar are already owned by
  `adefs-file.js` / `adefs-payload.js`.
* The AnimationEditor's `DEF_FULL` JSON reader is already owned by
  `adefs-json-export.js`; the writer/injector and the RAT/BXML event-project
  format are not.
* `event_project.bin` is a BXML tree (magic `BX`, version 1, node types 1/4/5);
  `event_templates.bin` is unreferenced by this build.

## What was written

Only inside the two authorised paths:

* `addons/animationeditor-26-v2-2/RECON.md`
* `addons/animationeditor-26-v2-2/SPEC.md`
* `addons/animationeditor-26-v2-2/PROVENANCE.md`
* `.local/addons-analysis/animationeditor-26-v2-2/` — analysis evidence only
  (PE/string/xref dumps, Ghidra export, cleanroom parse scripts). This directory
  is gitignored and is never committed.

No `src/`, no `tests/`, no implementation code (spec-only item).

## Cleanroom confirmation

* No source, strings, icons, translations, assets or binaries from the input
  set were copied into `addons/animationeditor-26-v2-2/` or anywhere else in
  the repository.
* No decompiled function body was pasted into any deliverable. Behaviour is
  described in the spec author's own words; only short format identifiers
  (`RATFile`, `BXML`, `DEF_FULL`, `DEF_EVENT`, `event_project.bin`, `epyt`,
  `sgra`, `feda`, `stmr`, `cmds`) are named as evidence, which is necessary for
  interoperability.
* No input file was written to, moved, renamed or deleted.
* No game was launched; no installed game/mod/CAK/sound path was touched.
* No git command was run; no secrets were printed.
* The input root is not hardcoded in any deliverable; the spec uses the
  environment-variable convention (`AURORA_ADDONS_INPUT`, `AURORA_2K26_EXTRACT`).
