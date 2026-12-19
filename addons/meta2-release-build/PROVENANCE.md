# PROVENANCE — Meta2_Release_Build

**Worker:** W17 · **Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Meta2_Release_Build\` — 243 files, 202,580,484 bytes
**Output:** `addons/meta2-release-build/{RECON.md,SPEC.md,PROVENANCE.md}` (specification only; no `src/`, no `tests/`)
**Evidence (never committed):** `.local/addons-analysis/meta2-release-build/`

## What was read

- Directory listing and sizes of all 243 input files.
- SHA-256 of every input file → `input-hashes.csv`.
- PE headers of the 4 EXEs and 7 native DLLs (magic bytes only).
- `Meta.Editor.runtimeconfig.json`, `Meta.Editor.dll.config`, `Meta.Editor.deps.json`.
- Decompiled (ILSpy 7.2.1.6856) type lists and C# for:
  `Meta.Editor.dll`, `Meta.Core.dll`, `Bakery.*` (9), `Meta.Structures.Flatbuffers.dll`,
  all 15 `plug-ins\WWE 2K26\*.dll`, plus targeted types (`Plugin`, `PluginManager`,
  `SchemaManager`, `FlatbufferSchema`, `FlatBufferConverter`, `BakeryService`, `Mem`,
  `GameConfiguration`, `MetaEditor.App`, `SplashWindow`).
- Byte-level inspection of the 114 `.dat` files and `Meta.Properties.db`.
- Prior project knowledge: `knowledge-harvest-2026-10-18/worker-05-…/FINDINGS.md` (F1, F18,
  F24, F25), `AURORA-FORGE-OCT5-INVENTORY.md`, `animation/tools/sdb-container-2k26.js` header.

## What was learned

- The tool is **Discovery Meta / Meta.Editor v13.5.1**, a .NET 10 WPF schema-driven game-data
  editor for WWE 2K22–2K26 (not a loader, plugin, DRM or anti-cheat tool).
- `.dat` = UTF-8 JSON XOR `0x0B` (114 files, 5 game groups).
- `Meta.Properties.db` = AES-256-CBC/PKCS7 (key `c8e9…50e0`, IV `0123456789ABCDEF`) then
  XOR `0xA1`; it holds **1589 FlatBuffers `.fbs` schemas** across 5 groups.
- Plugin contract: `plug-ins/**/*.dll`, `[RegisterMenuExtension]`, `MenuExtension.MenuItemClicked`,
  assembly metadata attributes.
- Assembly map by responsibility (entry/core, Bakery library, 38 game plugins, 69 third-party
  packages, 7 native binaries) — RECON §3.
- Bakery primitives actually used by Meta2 vs. Aurora's existing ownership — RECON §9.
- Capability Aurora needs: schema DB reader + `.fbs` registry + generic `.jsfb` codec + `.dat`
  codec + CAK routing (SPEC §4).

## What was written

- `addons/meta2-release-build/RECON.md` — inventory, assembly map, `.dat` and schema-DB formats.
- `addons/meta2-release-build/SPEC.md` — behaviour, formats, capability slice, implementation
  plan, test plan, unknowns.
- `addons/meta2-release-build/PROVENANCE.md` — this file.
- Evidence under `.local/addons-analysis/meta2-release-build/` (hashes, ILSpy output, decoded
  `.dat` JSON, decrypted schema DB, recovered `.fbs` schemas, recovery scripts).

## Confirmation: nothing copied

- **No** Meta2 source code, decompiled code, strings, resources, icons, translations, schemas,
  `.fbs` text, `.dat` data, or assets were copied into `addons/meta2-release-build/` or anywhere
  else in the repository.
- The repo output is **specification prose only**. The recovered `.fbs` schemas and decoded
  `.dat` JSON live exclusively in `.local/addons-analysis/` (locally excluded, never committed).
- No binaries or assets from the input set were added to the repo.
- The input tree was treated as read-only; no file under `D:\Addons-Torip\decompile\` was
  written, moved, renamed or deleted. No Meta2 binary was executed. No game was launched.
- No secrets are recorded. (The AES key/IV and XOR constants are format constants required to
  read a data file, not credentials.)
- 3-Series only: this item is new capability; no 2-Series change is proposed.

---

## Implementation provenance (W22, 2026-11-10)

**Output:** `addons/meta2-release-build/{REPORT.md,src/,tests/}` plus this section.

### What was read (new, beyond W17's list)

- `AGENTS.md`, `addons/README.md`, this item's `SPEC.md`, `RECON.md`, `PROVENANCE.md`.
- Evidence scripts `.local/addons-analysis/meta2-release-build/decrypt-properties-db.js`
  and `dump-schemas.js` (read to confirm the decryption/parse order; not copied).
- Recovered `.fbs` schemas under `.local/addons-analysis/meta2-release-build/schemas/group-4/`:
  `Entr_EntranceListData`, `Vict_VictoryListData`, `Book_BookingAssetData`,
  `Comm_CommonCommissionerGoals`, `Scen_CutsceneAssembly`, `Powe_PowerCardModelData`,
  `Dram_DramasModelData`, `Game_ArenaPlayerObjects`, `ArenaData_WWE2K23` (fixed-length array),
  plus an automated parse of all 1,589 entries.
- Real `.jsfb` files under `AURORA_2K26_EXTRACT` (`…\Root`): 16 targeted round-trip files
  (Entrances, GMMode, Cutscene, Arena, Audio, Roster, Characters, Stable, SharedGameplay,
  Rules) and a 400-file sample for auto-detection coverage. `Hide\HideCtrlData.hidelink.jsfb`
  was excluded and never opened.
- `animation/tools/jsfb-append-lib.js` (reused primitives; read in full).
- Targeted decompiled types: `Meta.Structures.Flatbuffers.SchemaManager`,
  `.FlatbufferSchema`, `Meta.Core.IO.NativeReader` (read to confirm `GetTag` discards the
  4-byte root offset and reads the identifier at offset 4).

### What was learned

- The real `Meta.Properties.db` matches SPEC §3.2 exactly: 1,589 entries, 5 groups,
  `num2=80`, group 4 = 1,166 entries / 190 names / 100 identifiers.
- Field ids are declaration-order; deprecated fields still consume an id; a union field
  consumes two ids (type slot then value slot); `(id: N)` overrides. Confirmed against
  real tables (`ArenaPlayerObjects`, `MatchVariablesData`, `CutsceneAssembly`).
- Real files use negative `soff` (vtable after the table), vtable dedup, shared strings,
  scalar/string/table/struct vectors, enums with negative defaults, unions and vectors of
  unions. One 2K23 schema uses a fixed-length array `[uint:20]`.
- The recovered schemas are incomplete for some real tables: 84/400 sampled files fail
  strict validation (present vtable slots or union members the schema does not describe).
  The codec round-trips every file it can parse (0 failures).

### Confirmation: nothing copied (W22)

- No Meta2 source, decompiled code, strings, resources, icons, translations, `.fbs` text,
  `.dat` data, schemas or assets were copied into `addons/meta2-release-build/`.
- The implementation was written from the SPEC/RECON descriptions and the format
  behaviour observed in the input; the `.fbs` parser and FlatBuffers codec are original
  code. No function body from the input was reproduced.
- No `.jsfb` fixture, binary or asset is stored in the repo; synthetic fixtures are built
  in code by the tests.
- Evidence, scratch scripts and the 400-file sample output remain under
  `.local/addons-analysis/meta2-release-build/` (locally excluded, never committed).
- The input tree was read-only; no Meta2 binary was executed; no game was launched.
- 3-Series only: this is new capability; no 2-Series change is proposed.
