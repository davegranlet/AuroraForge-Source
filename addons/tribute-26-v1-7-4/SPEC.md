# SPEC — `tribute-26-v1-7-4` (TRIBUTE 26 v1.7.4 host application)

**Item:** `tribute-26-v1-7-4` — tier **T3 (native application)**, SPECIFICATION ONLY.
**Spec author:** W20, 2026-11-10 (America/New_York).
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE 26 v1.7.4\` (93 files, 98,251,735 B).
**Evidence:** `.local/addons-analysis/tribute-26-v1-7-4/export/` (see `RECON.md` §7).
**Cleanroom:** behaviour and formats only. No function body, string table, resource,
icon, translation or asset from the reference is reproduced in this repository.
Short diagnostic literals are quoted as evidence only.

**Implementation rule:** for T3 a **different agent** implements than the one that
wrote this spec. This document contains no `src/` and no `tests/`.

---

## 1. What the product is

TRIBUTE 26 v1.7.4 is a **single-exe, mixed-mode C++/CLI WinForms data editor** for
WWE 2K26. It edits the game's JSFB tables and the player's game save, applies a
`BakeMe\` tree, and hands off to CakeView for baking. It is **not** a plugin host.

| Fact | Value |
|---|---|
| Managed namespace | `TRIBUTE26` (196 managed classes; `MainForm` is the shell) |
| Title string | `TRIBUTE 26 v1.7.4` (a leftover label reads `TRIBUTE 25 - BASIC v1.0`) |
| UI framework | WinForms (C++/CLI), 35 MB exe |
| CLR | mixed-mode C++/CLI, runtime 2.5, metadata 0x1570ce8 bytes |
| Native helper DLLs | `WGE_SaveData.dll`, `lib-fonts-x64.dll`, `DDSTextureLoader.dll`, `libxl.dll`, `libcrypto-3-x64.dll`, `discord_partner_sdk.dll`, `libssl-3-x64.dll` |
| Companion exes | `Adefs ID Renamer\AdefsIDRenamer.exe`, `TRIBUTE Universe Editor\Tribute.UniverseProfileEditor.exe` |
| Activation | one-time Discord activation (`Discord_Activate` form, `RunActivationCheck`, `checkDriveVolumeLabels`) |
| Author build path (PDB string) | `C:\Users\rober\source\repos\TRIBUTE 26\x64\Release\TRIBUTE 26.pdb` |

Main-menu capability inventory (measured from `MainForm` and the class list):

`Create Character`, `Roster Manager`, `Attire Manager`, `Arena Manager`, `GFX Manager`,
`Props Manager`, `Add Belt`, `Team Manager`, `Add Nameplate`, `Add Theme`, `Edit Themes`,
`Hash Generator`, `Add Arena`, `Merge Files`, `Underground Edit`, `Edit Belts`,
`Move Editor`, `Jukebox`, `Advanced Editing`, `Universe DRAFT`, `MyGM Manager`,
`Easy Wizard!`, `Game-Save Editor`, `BACKUPS LIST`, plus `ConfigSettings` (gear icon)
and `Locker` (roster locker). The `zGameSaveEditorHub` exposes `ENTRANCE / VICTORY`,
`ATTRIBUTES`, `MOVESETS`, `CAWS`, `UNIVERSE MODE`, `BULK OPERATIONS`.

---

## 2. Host contract — the correction (highest-value output)

### 2.1 This host does not load `.dlp` plugins

| Check | Result |
|---|---|
| ASCII/UTF-16 `plugin`, `Plugin`, `DevKit`, `.dlp`, `Plugins`, `DataCtrlLink` in the 35 MB exe | **0** |
| `#Strings` heap (121,037 identifiers): `Plugin`, `DevKit` | **0** |
| `plugin.json`, `Assembly.Load`, `LoadFrom`, `AddTool`, `Activator` | **0** |
| `Plugins\` directory in the input tree | absent |
| Import table | no `coreclr` / `hostfxr` / `nethost`; no plugin ABI |
| Export table | empty |

The `.dlp` contract in `addons/README.md` and `tribute-jiggleforce-v1-2/SPEC.md` Part A
("host loads the DLL from `<game>\plugins` (LoadLibrary semantics)") describes the
**game-side loader** (DataCtrlLink / CakeHook), not this application. The CakeHook
framework (`cakehook-3-0-2/SPEC.md` Part A) is likewise a separate loader that
enumerates `plugins\*.dlp`. Neither loader is TRIBUTE 26 v1.7.4.

### 2.2 This host does not host .NET plugins and has no `Tribute.DevKit` API surface

`showtabs-v1-3-1/SPEC.md` §10 and `tributepluginmanager/SPEC.md` §3 describe
`<TRIBUTE>\Plugins\<AnyName>\plugin.json` + `Tribute.DevKit.ITributePlugin` (`Load` /
`Unload`, `host.AddTool`). That is the **TRIBUTE Remastered v2.0.0** host contract.
This binary has no `Tribute.DevKit.dll`, no `Plugins\` folder, no `plugin.json` parser
and no `ITributePlugin`. The DevKit API surface is **not recoverable from this item**;
it is documented in `TRIBUTE DEV KIT.pdf`, which is part of the separate archive-bundle
item (`addons/tribute-26`, file #21 in its `inventory.json`), not in this input.

### 2.3 What "plugin-like" mechanisms actually exist here

| Mechanism | Kind | Evidence |
|---|---|---|
| `WGE_SaveData.dll` | delay-imported native helper; 39 exports (`WGE_EditCAWSlotData`, `WGE_EditMovesetArray`, `WGE_GetEntranceVictoryGFX`, `WGE_SetUniverseProfile`, …) | PE delay-import directory; export list |
| `lib-fonts-x64.dll` | delay-imported native helper (misnamed); Discord Partner SDK + cpp-httplib + OpenSSL + SDB updater; exports `CheckSDBStatus1`, `PollSDBData`, `UpdateSDBIndexStart`, `FB_Finalise`, `SetFinaliseCallback`, `RemoveSDBData` | PE exports/imports; PDB string `…\TRIBUTE 26\DiscordUtils26\…\lib-fonts-x64.pdb` |
| `libxl.dll`, `libcrypto-3-x64.dll` | delay-imported native helpers (Excel, crypto) | PE delay-import directory |
| `DDSTextureLoader.dll`, `libssl-3-x64.dll`, `discord_partner_sdk.dll` | sibling DLLs loaded by name | imports |
| `AdefsIDRenamer.exe` | companion native exe, launched from `Adefs ID Renamer\`; headless entry `RenameAdefsHeadless` | ASCII string + metadata symbol |
| `Tribute.UniverseProfileEditor.exe` | standalone .NET 9 WPF companion tool (net9.0, no external deps) | `runtimeconfig.json`, `deps.json`, type list |
| CakeView | external tool invoked by path (`PATHS.CakeviewPath`) | `TellCakeviewToBake` |

**There is no ordering contract to reverse**: the delay-imported helpers are loaded by
the Windows loader, not by an application plugin manager. The companion exes are
independent programs.

### 2.4 Consequence for Aurora

* Do **not** attribute a DevKit API, a `plugin.json` manifest or a `.dlp` loader to
  TRIBUTE 26 v1.7.4 in later specs. Cite `showtabs-v1-3-1/SPEC.md` §10 for Remastered
  and `tribute-jiggleforce-v1-2/SPEC.md` Part A for the game-side loader.
* "Host-compatible plugin packaging" is **not** the capability slice for this item.
  The slice is the **BakeMe application pipeline** (§4) plus the `Config.ini` contract.

---

## 3. Configuration and state files

### 3.1 `Config.ini` (native writer; measured keys)

Sections and keys observed in the binary's ASCII literal pool:

| Section | Key | Meaning |
|---|---|---|
| `[PATHS]` | `GamePath` | game install directory |
| `[PATHS]` | `SavePath` | game-save directory (the app warns "You MUST backup your save folder before…") |
| `[PATHS]` | `CakeviewPath` | path to the CakeView executable |
| `[SDB]` | `Language` | SDB language selection (`cb_SdbLanguage`) |
| `[SDB]` | `BannerImageID` | banner image id |
| `[CUSTOM]` | `CustomBannerImagePath` | user banner image |
| `[LABELS]` | `LabelColor` | 8-digit hex `RRGGBBAA`-style colour (`Convert.ToInt32(text,16)`, length must be 8) |

`[CTV]` also appears in the binary, inside a high-entropy/encrypted region; its
purpose is **unresolved** (§9). A `temp.ini` literal exists (temp config).

The managed `ConfigSettings` form calls native setters: `SetGamePath`, `SetSavePath`,
`SetCakeviewPath`, `SetSDBLanguage`, `SetCustomBannerImagePath`, `SetLabelColor`.
`cbEnableAutoBaking` controls whether `CakeviewPath` is stored or cleared.

### 3.2 Other state/config files

| File | Size in input | Role (measured) |
|---|---|---|
| `entVicConfig.dat` | 116 B | magic `T26F`, then `02 00 00 00`, then 108 B of opaque (encrypted/compressed) data. Entrance/victory config. Format **not reverse-engineered** (§9). |
| `SaveData.txt` | 0 B | referenced by name; runtime-created (game save marker/log) |
| `Logs.dat` | 0 B | referenced by name; runtime log |
| `BACKUP_01.dat` … `BACKUP_99.dat` | absent in input | BakeMe backup archives (zip), numbered 1–99 |
| `BACKUP_DATA\VANILLA\{Characters,MoveData,Roster}\*.jsfb` | 6 files | vanilla JSFB backups used by the restore path |
| `CManager\{cMappingSaves,rosterSaves,facetexSaves}.jsfb` | 0 B | CManager save backups |
| `Movesets\Moves_MergeBackup.jsfb` | 28 B | moveset merge backup |
| `Universe Profiles\UniverseProfile_Slot0N.json` | absent | universe profile JSON (read/written by the companion editor) |
| `Unlocker\UnlockALL.dat` | absent | unlock-all data |

Static in-process state lives in native `Tribute_StaticProperties` fields, including:
`GamePath` (via getter/setter), `saveFolderPath`, `cakeview_Path`, `SDBLanguage`,
`CustomBannerImagePath`, `LabelColor`, `Tribute_Version`, `FreeVersion`,
`LastDir`, `LastDirAtt`, `LastFolder`, `lastUsedUniqueID`, `replaceSlotActive`,
`ArenaDef_Current`, `Preload_Current`, `RingDefault_Current`, `DraftData_Loaded`,
`DraftData_Map`, `LastLoadedEntVicsFromMemory`, `LastLoadedMovesetsFromMemory`,
`LastLoadedMovesetsFromMemory_StartAddys`, and per-form filtered/original profile
index caches.

---

## 4. How it applies a BakeMe tree (the capability slice)

### 4.1 Measured function-level contract

| Function (native, C++ mangled) | Signature | Behaviour |
|---|---|---|
| `CreateBackupOfBakeMeFolder()` | `bool ()` | zips the current `BakeMe\` folder into `BACKUP_<n>.dat`; called automatically from `MainForm.DoWorkAfterFullyShown()` at startup |
| `CopyAllJSFBFiles(sourceDir, destDir)` | `bool (path, path)` | copies all `.jsfb` files from source to dest; logs `Error copying .jsfb files: ` on failure |
| `RestoreBakeMeFromLastBackup()` | `bool ()` | restores from the newest `BACKUP_<n>.dat` |
| `RestoreBakeMeFromBackup(int)` | `bool (int)` | restores from `BACKUP_<n>.dat`; validates `1–99` |
| `GetBackupList()` | `vector<string> ()` | lists available backups |
| `zip_folder(path, path)` / `unzip_folder(path, path)` | `void (path, path)` | backup archive helpers |
| `CheckFolderAndFiles(out, folder)` | `vector<string> (string)` | returns the list of missing files under a folder (BakeMe completeness check) |
| `processData()` | `bool ()` | called at `MainForm_Load`; if it returns true the app exits |
| `TellCakeviewToBake(bool, string, string)` | `bool (bool, string, string)` | hands the tree to CakeView |

Diagnostic literals (evidence):

```
BakeMe folder not found: 
Failed to copy .jsfb files from BakeMe.
Failed to copy .jsfb files from backup.
Error copying .jsfb files: 
Files are missing from your BakeMe folder!
MAKE SURE YOU BACKUP YOUR BAKEME FOLDER
Just bake the BakeMe folder!
TEMPDATA
TEMP_RESTORE
```

### 4.2 Observed pipeline

```
MainForm_Load
  └─ processData()            ; returns true → Application.Exit()
DoWorkAfterFullyShown
  └─ CreateBackupOfBakeMeFolder()   ; BACKUP_<n>.dat
[edits write into BakeMe\<Category>\*.jsfb]
BakeMeStatus_Click
  └─ CheckFolderAndFiles("BakeMe")  ; reports missing files
TellCakeviewToBake(bool, string, string)
  └─ launch CakeView via PATHS.CakeviewPath
Restore path: RestoreBakeMeFromBackup(n) / RestoreBakeMeFromLastBackup()
```

The `BakeMe\` tree in the input mirrors the game's data layout by category, e.g.
`BakeMe\Characters\CharacterMapping.jsfb`, `BakeMe\Roster\CharProfileTable.roster.jsfb`,
`BakeMe\Entrances\EntranceListData.jsfb`, `BakeMe\Sdb\UPDATE.sdb`,
`BakeMe\Environment\PropsSet\PropsSet_*.jsfb`, `BakeMe\Cutscene\CutsceneNoRegistry.jsfb`.
The app also references `BakeMe\Hide\HideCtrlData.hidelink.jsfb` — **Aurora must never
touch or ship that file** (standing AGENTS.md rule; entitlement data out of scope).

### 4.3 What is not established (see §9)

The exact **destination** of `CopyAllJSFBFiles` (game folder vs save folder vs CakeView
staging) and the argument semantics of `TellCakeviewToBake` are not resolved. The
strings are not RIP-referenced from the `.nep` native section by a `lea`/`mov` scan;
the literals are referenced through a `.rdata` 32-bit RVA table (e.g. `BakeMe/`
RVA `0x763380` referenced at `0xd2f342` and `0x20a6674`). Resolving this needs a
Ghidra pass on the native `processData` / `CopyAllJSFBFiles` / `TellCakeviewToBake`.

---

## 5. Other capability surfaces (context, not the slice)

| Surface | Evidence | Aurora status |
|---|---|---|
| JSFB table editing (roster, attires, arenas, belts, movesets, entrances, cutscenes, props, nameplates, GM mode, universe) | 196 managed classes; 73 JSFB in the input tree | Aurora already reads JSFB (`animation/tools/aurora-formats/jsfb`); editors are UI |
| Game-save editing | `WGE_SaveData.dll` 39 exports; `zGameSave_*` forms; `InjectSelectedProfileIntoMemory`, `InjectAllProfilesIntoMemory`, `InjectEntVicProfileToMemory_26`, `InjectDefaultsToGameSave`, `InjectAllDefaultsToGameSave` | Aurora has save readers; runtime injection is declined (§7) |
| SDB string database | `[SDB]` config; `CheckAllSDBEntries`, `CreateSDBEntry`, `RemoveSDBEntry`, `SDBUpdate`; `BakeMe\Sdb\UPDATE.sdb`; `ENG.sdb` 7.26 MB | Aurora has `animation/tools/sdb-2k26.js` |
| Memory injection into `WWE2K26_x64.exe` | `OpenProcess`, `WriteProcessMemory`, `VirtualProtectEx`, `Module32First`, `CreateToolhelp32Snapshot`; literals `failed to find process ID for WWE2K26_x64.exe`, `superstar address found at: 0x` | declined (§7) |
| Activation / DRM | `Discord_Activate` form ("One-Time Activation!", "Activation successful! You may now use TRIBUTE 26."), `RunActivationCheck`, `checkDriveVolumeLabels`, `lib-fonts-x64.dll` (Discord + OpenSSL + HTTP) | declined (§7) |
| Discord Rich Presence | `discord_partner_sdk.dll` + helper | declined (UI/telemetry) |
| Excel import/export | `libxl.dll` delay import | declined (UI/export) |
| Texture preview | `DDSTextureLoader.dll` (`LoadTextureFromDDS`) | declined (UI) |
| ADEF renaming | `AdefsIDRenamer.exe` + `oo2core_9_win64.dll`; `RenameAdefsHeadless` | separate item / UI |
| Universe profile editing | `Tribute.UniverseProfileEditor.dll` (net9.0 WPF, `UniverseProfileService`, `ProfileDocument`, JSON merge) | separate item |

---

## 6. Failure modes / edge cases (measured)

| Condition | Reference behaviour |
|---|---|
| BakeMe folder missing | `BakeMe folder not found: <path>`; status `Missing Data` (red) |
| Some BakeMe files missing | `Files are missing from your BakeMe folder!` + list; status `Missing Data` |
| All BakeMe files present | `Good` (green) |
| Copy failure | `Error copying .jsfb files: <path>`; `Failed to copy .jsfb files from BakeMe.` |
| Backup restore failure | `Failed to copy .jsfb files from backup.`; `Error restoring from backup: ` |
| Backup number out of range | `Invalid backup number: <n> (must be 1-99)` |
| Backup file missing | `Backup file not found: <path>` |
| `BACKUP_DATA` missing | `BACKUP_DATA folder not found: ` / `No backup files found in BACKUP_DATA.` |
| `Config.ini` missing game dir | `Game Directory Not Set in Config!` |
| No save folder loaded (Game-Save Editor) | `Please load a game save to edit!` + dialog |
| SDB missing | `Failed to find your SDB file!` (Locker) |
| Activation cancelled | `RemoveSDBEntry` then `Application.Exit()` |
| `processData()` returns true | `Application.Exit()` at startup |
| `LabelColor` wrong length | `Convert.ToInt32` throws; settings not saved |

---

## 7. Decision

### 7.1 Capability slice Aurora should own

**Host-compatible BakeMe application pipeline** (file-level, offline, no UI):

1. `validate` — check a BakeMe tree against the expected category/file set.
2. `backup` — archive the current tree to a numbered backup.
3. `apply` — copy `.jsfb` (and SDB/asset) files into the target game/save location.
4. `restore` — restore from a numbered backup, with `1–99` validation.
5. `handoff` — invoke the user's baker/CakeView with the tree.

Plus a **`Config.ini` reader/writer** for the measured `[PATHS]`/`[SDB]`/`[CUSTOM]`/
`[LABELS]` keys, so a user migrating from the original host keeps their paths.

Rationale: this is the only part of the product that is (a) a file-level contract,
(b) already supported by Aurora's JSFB/CAK toolchain, (c) not UI, and (d) not DRM
or game-process manipulation. It is the "host-compatible packaging" equivalent for
this product.

### 7.2 Declined

| Declined | Reason |
|---|---|
| WinForms UI (all ~80 forms) | UI-only; Aurora's editors are separate |
| Discord activation / `RunActivationCheck` / `checkDriveVolumeLabels` | DRM; handoff rule 6 — document, never reproduce or bypass |
| `lib-fonts-x64.dll` network/activation/SDB poller | DRM-adjacent third-party helper; not our capability |
| Runtime memory injection into `WWE2K26_x64.exe` | game-process manipulation; only the owner launches games; no offline value |
| Discord Rich Presence, Excel export, DDS preview | presentation/telemetry only |
| Adefs ID Renamer, Universe Profile Editor | separate items / separate executables |
| `entVicConfig.dat` decryption | opaque encrypted blob; no evidence of a documented format; not needed for the slice |
| `TRIBUTE 26 v1.7.4-crack.rar` (in the archive bundle, not this input) | DRM bypass; documented by `addons/tribute-26/RECON.md`, must not be reproduced or executed |

---

## 8. Implementation plan (for a different agent; 3-Series only)

1. Add `addons/tribute-26-v1-7-4/src/` as a Node/TS CLI (`bakeme-pipeline`) with
   `validate|backup|apply|restore|handoff` subcommands and explicit `--bake-me`,
   `--game`, `--save`, `--cakeview` inputs; fail closed on unknown paths.
2. Reuse `animation/tools/aurora-formats/jsfb` for JSFB validation and
   `cak-foundry`/existing CakeView handoff for baking; do not write a second JSFB parser.
3. Implement the `Config.ini` contract (§3.1) with our own atomic writer; treat
   `entVicConfig.dat` as opaque (detect magic `T26F`, never parse).
4. Unit tests with **our own synthetic BakeMe trees**: validate/backup/apply/restore
   round-trips, backup numbering `1–99`, missing-file reporting, no writes outside
   the target root; byte-level parity for backup/restore.
5. Second-agent verification: re-read this spec, run the tests, `rg` for distinctive
   literals from the reference; no game launch, no third-party binaries in the repo.

---

## 9. Explicit unknowns

| Unknown | Why | Needed for |
|---|---|---|
| Exact `CopyAllJSFBFiles` destination (game vs save vs CakeView staging) | strings not RIP-referenced from `.nep`; literals live in a `.rdata` RVA table | `apply` semantics |
| `TellCakeviewToBake(bool, string, string)` argument meanings | signature only; body not decompiled | `handoff` |
| `processData()` behavior (returns true → app exits) | native body not decompiled | startup/validation |
| `entVicConfig.dat` (`T26F`) layout/encryption | opaque 108 B payload; not reverse-engineered | only if compatibility needed |
| Activation state storage (`RunActivationCheck`, `checkDriveVolumeLabels`) | DRM; deliberately not analyzed | nothing (declined) |
| `[CTV]` config section purpose | appears inside an encrypted region | Config.ini completeness |
| `WGE_SaveData.dll` save format (`contents_file_a.bin`/`contents_file_b.bin`, `wge_tcaw_%016llx`) | separate helper; not decompiled | save editing (separate item) |
| Whether `SaveData.txt`/`Logs.dat` are app-written or game-written | 0-byte files; no code path resolved | state-file contract |
| `.dlp` loader host identity | not this binary; see `tribute-jiggleforce-v1-2` caveat | loader items |

---

## 10. Corrections to prior programme findings (summary)

| Prior claim | Source | Corrected fact |
|---|---|---|
| "This is the TRIBUTE host application — the one whose plugin contract we have been inferring" | W20 task brief | False for TRIBUTE 26 v1.7.4. It is a C++/CLI data editor with no plugin system. |
| `.dlp` plugins are loaded by "the Tribute loader" | `README.md`, `tribute-jiggleforce-v1-2/SPEC.md` Part A | The loader is the game-side component (DataCtrlLink/CakeHook), not TRIBUTE 26. |
| TRIBUTE = `Tribute.DevKit.dll` + `Plugins\<name>\plugin.json` + `ITributePlugin` | `showtabs-v1-3-1/SPEC.md` §10, `tributepluginmanager/SPEC.md` §3 | That is **TRIBUTE Remastered v2.0.0**, a different product. TRIBUTE 26 v1.7.4 has none of it. |
| "Host-compatible plugin packaging" is the likely slice for this item | W20 task brief | Not applicable. The slice is the **BakeMe application pipeline** + `Config.ini`. |
| `entVicConfig.dat` magic `T26F` | `addons/tribute-26/SPEC.md` §4.3 | Confirmed; layout still opaque (§9). |

No prior finding is contradicted on the `.dlp`/CakeHook loader contract itself; the
correction is about **which product** owns the DevKit/`plugin.json` contract.
