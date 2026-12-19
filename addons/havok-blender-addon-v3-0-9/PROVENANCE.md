# PROVENANCE — `havok-blender-addon-v3-0-9`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\Havok_Blender_Addon_v3.0.9\Havok_Blender_Addon\`
**Output:** `C:\nt100-codebasemain\addons\havok-blender-addon-v3-0-9\`

## 1. What was read

Every file in the input folder was read in full except the binary `hkLib.dll`,
which was inspected only through its PE headers, section table and export table
(`pefile`, no decompilation, no disassembly) and through its documented `ctypes`
prototypes in the add-on's own source. `TBODY.bin` was read as bytes and parsed
read-only to recover class sizes and member offsets.

| File | Bytes | What was learned (one line) |
|---|---:|---|
| `__init__.py` | 6 163 | Add-on identity (`Havok Collision` 3.0.9, Blender 4.0), module layout, registration of every operator/property, DLL + registry initialisation. |
| `BlenderLink\import_hk.py` | 11 469 | Import path: open tag library, create one Blender collection, build shape objects per `hknpShape` type (0x0/1/2/3/5/7/9/0x15), constraints, navmesh, then a bone→body map. |
| `BlenderLink\ui_pannel.py` | 31 307 | Pure UI: panels, flag/bit checkboxes, copy/paste operators for body, shape and instance data. No format logic. |
| `Library\hkTypeDefs.py` | 82 020 | The DLL C-API record shapes (`ctypes`), property groups, enums (shape/dispatch/constraint types), pointer string helpers. |
| `Library\Wrapper.py` | 41 786 | ctypes bridge: which DLL functions exist, their argument/return conventions, object lifetimes, and the export asset-name rewrite. |
| `Library\TBODY.bin` | 76 728 | `HKREG\0` type registry (version 0x170): class names, sizes, base classes, member names/types/byte offsets. |
| `Library\hkLib.dll` | 591 872 | PE32+ x64, no CLR, 76 C exports covering tag library I/O, bodies/shapes/constraints/navmesh accessors and mutators. Not used at runtime. |
| `Serialize\export_hkt.py` | 8 962 | Export path: collect bodies/constraints/navmesh from the collection tree, rebuild shape tree, constraint body indices, bone map; write the tag file. |
| `Serialize\shapehandler.py` | 27 040 | Mesh→primitive conversion rules for box, convex, cylinder, capsule, compound, mesh; defaults and tolerances. |

Repository-side evidence read (read-only): three `.hkt` fixtures
(`animation/tools/fixtures/hkt/SashaBanks_Glasses_v2019.hkt`,
`Props/9410_ringbell/havok/Tray.hkt`, `Props/9414_Shillelagh/havok/Bat.hkt`), plus
the existing Aurora tools `animation/tools/hkt-2k26.js`,
`hkt-2k26.test.js`, `hkt-inspect.py`, `hkt-inspect-constraints.py`.
Analysis probes and captured outputs live in
`.local/addons-analysis/havok-blender-addon-v3-0-9/` and are not committed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | our measurements and classification |
| `SPEC.md` | our description of the observed behaviour and file layout |
| `REPORT.md` | our decisions, tests and hand-off |
| `PROVENANCE.md` | this file |
| `src/hkt_container.py` | our own reader, written from the measured record framing |
| `src/hkt_records.py` | our own offset-table codec; offsets are facts read from the registry, expressed in our own schema |
| `src/collision_fit.py` | our own geometry implementation (stdlib only) |
| `tests/*.py` | our own tests; fixtures are repository `.hkt` files or synthetic data generated in memory |

## 3. Cleanroom confirmation

* **No source code was copied.** No function, class or block from the add-on
  appears in `src/` or `tests/`. The SPEC quotes at most single identifiers/values
  as evidence.
* **No strings, icons, translations or other assets were copied.** The only shared
  strings are Havok class and field identifiers (`hknpBodyCinfo`, `motionType`,
  `hkStringPtr`, …), which are format vocabulary, plus the SDK version strings that
  are read from the files at runtime.
* **No binary was added to the repository.** `hkLib.dll`, `TBODY.bin` and every
  `.hkt` referenced here remain outside the item folder; the item folder contains
  only `.md`, `.py` files (verified: 9 files, all text).
* **No runtime dependency on the vendor DLL.** `src/` and `tests/` never load
  `hkLib.dll`; the only mention is in documentation explaining why we do not.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed or deleted. Hashes in `RECON.md` were taken with
  `Get-FileHash -Algorithm SHA256` from the actual files.
* **No game launch, no game/mods/sound/CAK writes, no git commands.**
* **Authorship.** This is a free community add-on with no payment, DRM or
  anti-cheat bypass; interoperability research only. Its Patreon button is a
  preferences link and was not reproduced anywhere.
