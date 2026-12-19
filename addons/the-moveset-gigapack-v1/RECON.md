# RECON — `the-moveset-gigapack-v1`

**Item:** `The Moveset Gigapack V1` (T0, `format-or-assets`: 216 moveset JSON files)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\The Moveset Gigapack V1\`
**Evidence (not committed):** `.local/addons-analysis/the-moveset-gigapack-v1\`

---

## 1. Inventory

| Measure | Value |
|---|---|
| Files | **216** `.json`, 0 other types |
| Size | ~58 KB each (58,606 B for the sample), ~12.6 MB total |
| Folders | `GTEO2K Team`, `HarvAddy`, `iBudsMoves`, `Miscellanious_Creators`, `WolvPacSets`; `GTEO2K Team` and `HarvAddy` have `AEW` / `TNA` subfolders |
| Naming | `<Wrestler>_moveset_<Team>.json` |
| Readme / config | none |
| Parse failures across the corpus | **0** |

Sample hashed: `GTEO2K Team\Alan_Angels_moveset_GTEO2KTeam.json`, 58,606 B (read in place; nothing
copied).

## 2. What the files are

A **flat JSON object**: one integer per move slot, plus five fixed-length AI arrays. There is no
character id, no team id, no version and no metadata **inside** the file — identity is the file name
and the folder. It is an authored intermediate: the game does not read JSON.

## 3. Prior project knowledge

| Source | What it says |
|---|---|
| `umbrella-app\docs\not-tribute\EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` (2026-11-02) | `.moveset25` is a 5,700-byte binary with no self-describing schema, and **no input/output pair exists**, so no converter was built. It lists what would unblock one. |
| `animation/tools/moveset25-inspect.js` | read-only structural inspector for that binary |
| **`animation/tools/moveset-json-2k26.js`** | **an existing JSON → 2K26 importer** (`applyNamed`, `encodeNamed`) with `merge`/`replace` modes, driven by `moveset-2k26-names.json` (401 named slots) |
| `animation/tools/moveset-2k26.js` | the 2K26 moveset document model behind that importer |
| `docs/private/aug26/CURRENT-STATE.md` | records `.moveset25` as `writable: false` for the same missing-pair reason |

So the question "where does the JSON go" has a direct answer in this repository: **into our own
importer**, which maps it onto the 2K26 moveset document. What is new here is (a) the complete schema
of this corpus and (b) the discovery that the importer's vocabulary is **2 slots short** of it.

## 4. Binary pairing

* The game extract contains **no `.moveset25` / `.moveset26` files**. `Root\MoveData` holds six
  `.jsfb` tables only (`AttackData`, `CAMMoveData`, `HPLDamagePresets`, `DamageLevelPresets`, and two
  under `Havok`), and a bounded search of the extract root found no moveset binary anywhere.
* The one binary sample that exists (`TestExample.moveset25`, 5,700 B) is inside a different addon's
  folder and has no JSON partner.

**A binary pair is therefore not provable**, and no emitter is implemented. See SPEC §5 and
REPORT §6.

## 5. Tooling

| Tool | Use |
|---|---|
| `node` | schema probe, id probe, generator for the slot vocabulary, validator, tests |
| `animation/tools/jsfb-append-lib.js` | not used directly; `CAMMoveData.jsfb` was scanned as a flat u32 stream |
| `rg` | prior-knowledge search across the repository |
