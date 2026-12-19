# PROVENANCE — `tribute-remastered-v2-0-0`

**Item:** `tribute-remastered-v2-0-0` (tier T3, `decompile-native-app`)
**Worker:** W21
**Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE REMASTERED v2.0.0\`
**Output:** `addons/tribute-remastered-v2-0-0/`
**Evidence:** `.local/addons-analysis/tribute-remastered-v2-0-0/`

---

## 1. What was read

Everything was read-only. No file under `D:\Addons-Torip` was written, moved,
renamed or deleted. The application was never executed. No game was launched.

| Source | Files | Purpose |
|---|---|---|
| `TRIBUTE REMASTERED v2.0.0\TRIBUTE REMASTERED\` | all 101 files | inventory, hashing, PE classification |
| `…\TCore\Tribute.DevKit.dll` | 105,984 B | full .NET decompilation (plugin API + host interfaces) |
| `…\TCore\Tribute.dll` | 1,353,728 B | full .NET decompilation (hub, plugin catalog, host, settings) |
| `…\TCore\Tribute.Roster.dll` | 1,503,744 B | targeted decompilation: `RosterService`, `TributeSettings`, `CakeviewHost`, `LicenseService`, `RenderPreview`, `DefaultsTransfer`, `MusicNames`, `LockerConfig` |
| `…\TCore\Tribute.MatchEditor.dll`, `Tribute.Ui.dll`, `Tribute.UniqueAnimManager.dll`, `Tribute.UniverseProfileEditor.dll` | 1,175,936 B total | type listings only (capability identification) |
| `…\TCore\TributeCore.dll` | 3,911,680 B | strings analysis (ASCII + UTF-16LE), export list |
| `…\TCore\UniqueAnimCore.dll`, `WGE_SaveData.dll` | 2,390,016 B | export lists, strings analysis |
| `…\Tribute.exe`, `…\TCore\Tribute.exe` | 304,128 B | strings analysis (launcher / apphost behaviour) |
| `…\TCore\Tribute.runtimeconfig.json`, `Tribute.deps.json`, `entVicConfig.dat` | 3,483 B | framework identity, project versions, config magic |
| `TRIBUTE 26 v1.7.4\TRIBUTE 26\` | 93 files (comparison only) | structural/hash comparison for the "differs from TRIBUTE 26" section; no decompilation |

The sibling product comparison used only directory listings, file sizes and
SHA-256 hashes, plus a strings grep of `TRIBUTE 26.exe` for the presence/absence of
`Plugins`, `Tribute.DevKit`, `plugin.json`, `TributeCore`, `UniqueAnimCore` and the
config keys. No TRIBUTE 26 code was decompiled by this worker.

## 2. What was learned

* The product is internally **TRIBUTE 26 Remastered**; the "Remastered" line is a
  modular rebrand of the same product, not a different game line.
* Install shape: native launcher `Tribute.exe` + `TCore/` .NET apphost + 7 managed
  assemblies + 3 native cores, with a `BakeMe/` data overlay and
  `BACKUP_DATA/VANILLA/` snapshots.
* The **plugin host contract**: `<root>\Plugins\<folder>\plugin.json`, manifest
  fields and validation, default-ALC assembly loading, `ITributePlugin`
  (`Load`/`Unload`), the full 25-member `ITributeHost` surface, tool-window
  threading, and the host's failure modes.
* The **BakeMe overlay format**: a game-layout directory tree of native game
  files, edited in place; required files; vanilla restore set; `Config.ini`
  schema; the external **CakeView** bake contract
  (`"<root>\<folder>" "<name>" 3 0x99`).
* **Differences from TRIBUTE 26 v1.7.4**: 64/64 shared BakeMe files are
  byte-identical; Remastered adds 4 overlay files; `BACKUP_DATA/VANILLA` differs;
  Remastered adds the plugin system and modularises the app; `entVicConfig.dat`
  magic/version changes (`RM2F` v3 vs `T26F` v2).
* Two prior specs were corrected: `showtabs-v1-3-1/SPEC.md` §10.1 (root/DevKit
  location, manifest fields, full host surface, plugin name vs tool title, game
  discovery) and `tributepluginmanager/SPEC.md` §3/§4 (the host ignores `id` and
  `version`; no duplicate detection or update handling).

## 3. What was written

| Path | Content |
|---|---|
| `addons/tribute-remastered-v2-0-0/RECON.md` | input shape, 18-PE hash table, PE facts, dependencies, method, evidence index |
| `addons/tribute-remastered-v2-0-0/SPEC.md` | behaviour and contracts: layout, plugin host, BakeMe overlay, CakeView, TRIBUTE 26 diff, corrections, capability slice, declined, plan, unknowns |
| `addons/tribute-remastered-v2-0-0/PROVENANCE.md` | this file |
| `.local/addons-analysis/tribute-remastered-v2-0-0/` | evidence only: `input-hashes.txt`, `inventory.json`, `binary-table.md`, `compare-lines.txt`, `recon_pe.py`, `strings.py`, `compare-lines.py`, `export/` (decompiler output and strings dumps) |

No `src/` and no `tests/` were created: this is a T3 specification-only item and a
different agent implements it.

## 4. Nothing was copied

* No source code, method body, function body, string table, resource, icon,
  translation, asset or binary from the input set was copied into
  `addons/tribute-remastered-v2-0-0/`.
* Decompiler output is **evidence** and remains under
  `.local/addons-analysis/tribute-remastered-v2-0-0/export/`; it is never committed.
* The specification describes behaviour and contracts in the worker's own words.
  Short diagnostic strings (error messages, path literals, the `RM2F`/`T26F`
  magics, the CakeView argv) are quoted only as measured evidence, as permitted by
  handoff §2.2.
* No `.dll`, `.dlp`, `.asi`, `.exe`, `.zip`, `.rar`, `.cak`, `.jsfb`, `.sdb`,
  `.mcd` or `.dds` from the input set is present in the output tree.
* No secret, token, key, password or webhook URL was printed. The native core's
  network/licence behaviour is described only by its exported function names and
  the fact that activation is Discord-based.

## 5. Rules compliance

| Rule | Status |
|---|---|
| Read-only input, hash before use | complied — SHA-256 of all 101 files recorded before analysis |
| Cleanroom | complied — no copied code/assets; decompiler output is evidence only |
| Spec-first, T3 separate implementer | complied — `SPEC.md` only, no `src/` or `tests/` |
| No binary redistribution | complied — no input binary in the output tree |
| Provenance log | this file |
| No DRM / anti-cheat / payment bypass | complied — activation/licence documented as out of scope, not bypassed |
| No game launch / no writes to installed game | complied |
| No git commits or pushes | complied |
| Never print secrets | complied |
| One owner per folder | complied — W21 only |
| 3-Series only | complied — the implementation plan targets the 3-Series app and proposes no 2-Series change |

## 6. Tool versions

| Tool | Version |
|---|---|
| `pefile` | 2024.8.26 |
| `capstone` | 5.0.7 (available; not needed for this spec) |
| `ilspycmd` | 7.2.1.6856 (dotnet 6.0.421) |
| Node.js | v24.18.0 |
| Python | 3.x (Windows) |
| Ghidra | not used (no native function required decompilation for this spec) |
