# SPEC — TRIBUTE REMASTERED v2.0.0 (T3, specification only)

**Item:** `tribute-remastered-v2-0-0`
**Spec author:** W21, 2026-11-10 (America/New_York)
**Method:** PE classification (`pefile`), .NET decompilation (`ilspycmd`) of the 7
managed assemblies, strings analysis of the native core and launcher, and a
byte-level comparison against the sibling product line TRIBUTE 26 v1.7.4.
**Cleanroom:** behaviour, contracts and measured facts only. No method body,
string table, resource, icon, translation or asset from the reference is
reproduced in `src/`; short diagnostic strings are quoted only as evidence.
**Status:** specification ready for a **different agent** to implement (handoff §2.3).

---

## 1. Product identity and install layout

The product's internal name is **TRIBUTE 26 Remastered**, not a separate game line.
Measured identities:

| Fact | Value | Evidence |
|---|---|---|
| Launcher manifest identity | `TRIBUTE.Tribute.Launcher` | `Tribute.exe` resources |
| WPF `AppUserModelId` | `TRIBUTE.TRIBUTE26.Remastered` | `Tribute.App.App` |
| Launcher PDB path | `…\TRIBUTE 26 REMASTERED\bin\x64\Release\Tribute.pdb` | `Tribute.exe` |
| Launcher error text | "TCore folder is missing. Reinstall TRIBUTE 26." | `Tribute.exe` |
| Managed app version | `Tribute 2.0.0`, sub-projects `1.0.0` | `Tribute.deps.json` |
| Target framework | `net9.0` (Core + WindowsDesktop 9.0.0) | `Tribute.runtimeconfig.json` |

### 1.1 Two executables

1. `<root>\Tribute.exe` — native **launcher**. It checks for `<root>\TCore\Tribute.exe`
   and `<root>\TCore\Tribute.runtimeconfig.json`, then starts the apphost. It
   contains the full expected TCore file list as UTF-16 strings and reports
   "TRIBUTE could not start (error 4)" / "(error %lu)".
2. `<root>\TCore\Tribute.exe` — native **.NET apphost**. It loads
   `<root>\TCore\Tribute.dll`, whose `Tribute.App.Main` runs the WPF hub
   (`HubWindow.xaml`).

`RosterService.MapCoreToRoot(processDir)` resolves the root: if the process
directory's file name is `TCore` (case-insensitive) and its parent contains
`Tribute.exe`, the parent is the root; reparse points abort the mapping. The root
is what every path below is relative to.

### 1.2 Data directories managed by the app

| Path | Role | Measured state in the shipped tree |
|---|---|---|
| `BakeMe/` | **The data overlay.** A directory tree mirroring the game's virtual file layout. The app reads and writes game-native files in place. | 64 files present |
| `BACKUP_DATA/VANILLA/` | Pristine copies the app can restore. | 7 files (see §3.2) |
| `BACKUP_DATA/UniqueAnim/` | Restore source for `CAMMoveData.jsfb` after a failed move write. | absent in the shipped tree (created/expected at runtime) |
| `CManager/` | `cMappingSaves.jsfb`, `rosterSaves.jsfb` (character-mapping save state). | both 0 bytes |
| `Movesets/` | `Moves_MergeBackup.jsfb`. | 28-byte stub |
| `Props Profiles/` | User drop folder for `.propsprofile`. | 2 files |
| `Arena Profiles/`, `Arena Props/`, `Character Profiles/`, `EntVic Profiles/`, `BakeMe_Characters/`, `Render Previews/` | User content drop folders. | empty |
| `TCore/` | The application and native cores. | 18 binaries + config |
| `Adefs ID Renamer/` | External helper `AdefsIDRenamer.exe` + `oo2core_9_win64.dll`. | present |
| `Config.ini` | App settings. | created at runtime; absent in the shipped tree |
| `Plugins/` | Optional .NET plugin root. | absent in the shipped tree; the app treats a missing folder as "no plugins" |

The app also touches the **game save** through `WGE_SaveData.dll`; the save path is
`[PATHS] SavePath` in `Config.ini`, not a fixed location.

---

## 2. The plugin host contract (reusable for every future .NET item)

This is the part of the product Aurora should own as a **contract**, independent of
the WPF UI. It is a desktop host, not an in-game host.

### 2.1 Install location and discovery

* Plugin root: `<root>\Plugins\`. Each immediate subdirectory is one plugin.
* Discovery order: `Directory.EnumerateDirectories` sorted by file name,
  `StringComparer.OrdinalIgnoreCase`.
* A subdirectory with no `plugin.json` is a **problem**, not a silent skip:
  `"<folder> has no plugin.json."`
* A missing `Plugins` folder is **not** a problem; the catalog is empty.
* The catalog is only populated if `RosterService.SetRoot(root)` succeeds, i.e. a
  valid `BakeMe` tree must exist beside the program. If not, the single problem is
  `"BakeMe was not found beside the program."` (or the native last-error text).

### 2.2 `plugin.json`

Deserialized with `System.Text.Json`, `PropertyNameCaseInsensitive = true`,
`ReadCommentHandling = Skip`, `AllowTrailingCommas = true`. A UTF-8 BOM is
tolerated by the reader.

| Field | Type | Required | Rule |
|---|---|---|---|
| `id` | string | no | Parsed by the host but **never used** for identity, duplicate detection or updates. |
| `name` | string | no | Display name; falls back to the folder name when blank. Shown as `"<name>: <tool title>  (<version>)"`. |
| `version` | string | no | Display only; no update/downgrade logic in the host. |
| `api` | int | **yes** | Must equal `1`. Anything else → problem `": Dev Kit API <n> is not supported. This Tribute speaks API 1."` |
| `assembly` | string | **yes** | Relative path, must stay inside the plugin folder (path containment), must exist. Absolute paths and `..` traversal are rejected. |
| `entry` | string | **yes** | Fully qualified type name; non-empty. |
| `enabled` | bool? | no | `false` → the plugin is skipped **silently** (no problem recorded). Absent/`null` → enabled. |

Validation order (measured): read/parse → `enabled == false`? skip → `api != 1`?
problem → `assembly`/`entry` blank? problem → path containment? problem → file
exists? load.

### 2.3 Assembly loading and lifecycle

* `AssemblyLoadContext.Default.LoadFromAssemblyPath(fullPath)` — the **default**
  context, not a custom one. A plugin's `Tribute.DevKit` reference binds to the
  host's already-loaded `TCore\Tribute.DevKit.dll`.
* The entry type must be non-abstract and implement `Tribute.DevKit.ITributePlugin`;
  it is created with `Activator.CreateInstance` (public parameterless constructor).
* `host.BeginPlugin(name, version)` is called, then `plugin.Load(host)` exactly once.
* `plugin.Unload()` is called on shutdown; exceptions from `Unload` are swallowed.
* A failure in `Load` is caught: any `PluginTool` rows added by that plugin are
  rolled back and the problem text is the exception message. The plugin is not
  added to the loaded list.
* `Tribute.DevKit.ITributePlugin` has exactly two members: `void Load(ITributeHost)`
  and `void Unload()`.

### 2.4 `ITributeHost` — full surface in v2.0.0

Properties (18): `ApiVersion` (int, `=> 1`), `RootPath` (string), `LastError`
(string), `Roster`, `Attire`, `Arena`, `Hometown`, `Entrance`, `Belt`, `Gfx`,
`Prop`, `Music`, `Move`, `GameSave`, `Team`, `CreateCharacter`, `Locker`,
`Underground`.

Methods (7): `Log(string)`, `AddTool(string, Func<Window>)`,
`ResolveString(uint) → string`, `AddString(string) → uint?`,
`HashAssetPath(string) → ulong`, `BeginBatch()`, `EndBatch(bool bake) → bool`.

Semantics that matter:

* `LastError` is `[ThreadStatic]` and is cleared/set by each host call. It is the
  only error channel; the host never throws for a failed operation.
* `AddTool` requires a non-blank title and a non-null factory; the title is
  trimmed. Tools are grouped by `(plugin name, title)`.
* `AddString` returns `null` and sets `LastError` for empty input or a failed SDB
  add. `ResolveString` returns the resolved text and clears the error.
* `HashAssetPath` returns `0` when the path has no game-root component; `0` is the
  error sentinel.
* `BeginBatch`/`EndBatch(bool)` are the transaction boundary. `EndBatch(true)`
  triggers the registered **bake callback**; `EndBatch(false)` only finalises the
  batch. If no callback is registered the native core reports
  `"BakeMe was not baked: the bake tool is not connected."`
* There is **no game-path property** on the host. A plugin that needs the game
  folder must discover it itself (see §2.7).

The 15 API objects are grouped as: roster/profiles, attire, arena, hometown,
entrance/victory templates, belt, GFX/movies, prop, music/soundtrack, move/moveset,
game save, team/stable, create-a-character, locker, underground. Each is a thin
wrapper over `RosterService`/`TributeRosterNative`; the `IGameSaveApi` exposes
`SavePath`, `Probe`, attribute OVR, entrance/victory/advanced-profile JSON and
JSFB import/export, moveset JSON/JSFB inject, bulk export/inject and universe
import/export.

### 2.5 Tool windows

`PluginWindowHost.Open` runs each tool window on its **own STA thread with its own
Dispatcher**, themed from `Tribute.Ui` `DarkTheme.xaml`. One live window per
`(plugin name, title)`; a second open request reactivates the existing window.
`CloseAll` is called when the hub closes. `PluginResources.Current` is a
`[ThreadStatic]` resource dictionary applied to each window.

### 2.6 Failure modes (host side)

| Condition | Behaviour |
|---|---|
| `BakeMe` missing | no plugins load; one problem string |
| `Plugins` missing | empty catalog, no problems |
| folder without `plugin.json` | problem per folder |
| `enabled: false` | silent skip |
| `api != 1` | problem, plugin not loaded |
| `assembly` outside folder / missing | problem, plugin not loaded |
| entry not `ITributePlugin` / abstract / no ctor | problem, plugin not loaded |
| `Load` throws | tools rolled back, problem = exception message |
| `Unload` throws | swallowed |
| duplicate `id` or `assembly` | **no detection**; both plugins load |

### 2.7 Corrections to prior specs

**`addons/showtabs-v1-3-1/SPEC.md` §10.1.** The following are corrected or extended
by this build:

1. **Root and DevKit location.** The plugin root is `<root>\Plugins\`, where
   `<root>` is the directory containing the **launcher** `Tribute.exe`.
   `Tribute.DevKit.dll` is in `<root>\TCore\`, not "next to `Tribute.exe`". The
   host implementation is `Tribute.App.Plugins.TributeHost` in
   `TCore\Tribute.dll`.
2. **Manifest.** `enabled` (optional bool; `false` = silent skip) and `id`
   (parsed, unused) are missing from the earlier table. `api` must be the integer
   `1`. `assembly` is validated for path containment, not just presence.
3. **Host surface.** The earlier table was explicitly "observed in this plugin".
   The complete v2.0.0 `ITributeHost` is 18 properties + 7 methods (§2.4),
   including `ApiVersion`, `HashAssetPath`, `Attire`, `Arena`, `Entrance`, `Belt`,
   `Gfx`, `Prop`, `Music`, `Move`, `Team`, `Locker`, `Underground`, and
   `EndBatch(bool bake)`.
4. **`name` is not the tool title.** `name` is the plugin display name; each tool
   window title comes from `host.AddTool(title, …)`. The list shows
   `"<name>: <title>  (<version>)"`.
5. **How the plugin reaches the game.** The host provides no game path. The
   measured Show Tabs plugin discovers the game itself: `SHOWTABS_GAME` env var,
   then `HKCU\Software\Valve\Steam\SteamPath` + `steamapps\libraryfolders.vdf`,
   then a `C:`–`J:` drive scan for `…\WWE2K26_x64.exe`. It writes
   `<game>\plugins\ShowTabs\tabs.ini` and copies `ShowTabs.dlp` beside it. The
   TRIBUTE `Config.ini` `[PATHS] GamePath` is **not** used by the plugin.

**`addons/tributepluginmanager/SPEC.md` §3/§4.** The manager's duplicate/retire
logic is manager-side and is **not** enforced by the host: the v2.0.0 host parses
`id` and `version` but never uses them, performs no duplicate detection and no
update/downgrade handling, and loads two plugins with the same `id` or the same
assembly file name without complaint. `enabled: false` is a silent skip in the
host. The manager's `plugin.json` field rules otherwise agree with the measured
host contract.

---

## 3. The BakeMe overlay and the bake contract

### 3.1 Overlay model

`BakeMe/` is a directory tree that mirrors the game's virtual file layout. The app
edits the files **in place**; it does not build an archive itself. Measured
top-level areas:

```
Animation/            AnimSystem/         Audio/
Arena/                Belts/              Characters/
CreateShow/           Cutscene/           Environment/
Gameplay/             GMMode/             Logo/
MatchCreator/         MoveData/           Movies/
MSC/                  Particle/           Props/
Roster/               Rules/              Sdb/
SharedGameplay/       Stable/             UI/
```

File formats are the game's native formats, all of which Aurora already has
readers for (`animation/tools/aurora-formats/*`): JSFB flatbuffers, SDB
(offset-keyed cipher), ADefs, `.clips`, `.mcd`, `.mtls`, `.dds`/`.tex`,
`.propsprofile`, `.arenaprofile`, `.propmaps`, `.xcdef`, `.bk2`, `.ycl`, `.hpl`,
`.ctg`.

`RosterService.SetRoot` requires `BakeMe/Roster/CharProfileTable.jsfb`; the native
`TR_CheckBakeMeFiles` reports missing files, including
`"Missing BakeMe/Roster/CharProfileTable.jsfb under <root>"` and
`"Missing BakeMe/Roster/LocationsData.jsfb"`. `RosterService.MissingDataMessage`
is `"BakeMe was not found beside the program."`

### 3.2 `BACKUP_DATA/VANILLA`

Seven pristine files, all restored by the "restore vanilla" operation:

```
VANILLA/Characters/CharacterMapping.jsfb
VANILLA/Characters/CostumesTable.jsfb
VANILLA/Roster/CharProfileTable.jsfb
VANILLA/Roster/RefereeSelect.jsfb
VANILLA/Roster/CharMoveSetDataTable.jsfb
VANILLA/Roster/LocationsData.jsfb
VANILLA/MoveData/CAMMoveData.jsfb
```

The restore path is transactional (`TEMP_RESTORE`, `.restore-tmp`, `.bak`,
`BACKUP_<timestamp>.dat`); a failure reports `"FAILED TO RESTORE BACKUP!!"`.
`TR_CreateDataBackup` / `TR_RestoreDataBackup` / `TR_RollbackDataBackup` form a
separate whole-tree data-backup system.

### 3.3 `Config.ini`

```
[SDB]
Language=ENG
[PATHS]
GamePath=<game folder>
SavePath=<save folder>
CakeviewPath=<CakeView executable>
[CUSTOM]
CustomBannerImagePath=<image>
[LABELS]
LabelColor=<int>
[COLORS]
<key>=<hex>
```

`Language` is normalised to one of `ENG, ARA, FRA, GER, ITA, SPA` (default `ENG`).
`FilePath` is `<root>\Config.ini`; a pre-existing
`%APPDATA%\TRIBUTE 26 Remastered\Config.ini` is copied there once, and
`cakeview.path` is read from the same AppData folder when `CakeviewPath` is blank.
The file is rewritten atomically (`.tmp` + `File.Replace`/`Move`).

### 3.4 CakeView bake contract

TRIBUTE does not write a `.cak`. When the user bakes:

1. The native core calls the callback registered with `TR_SetBakeCallback`.
2. `CakeviewHost.OnBake(folder, name)` builds a `ProcessStartInfo`:
   * `FileName` = `CakeviewPath`;
   * `Arguments` = `"<root>\<folder>" "<name>" 3 0x99` (folder with `/` separators);
   * `WorkingDirectory` = `<root>`.
3. If `CakeviewPath` is blank, nothing is launched and `BakeFailed` is raised.

The trailing `3` and `0x99` are literal arguments measured in the string table;
their meaning to CakeView is **not** decoded here. The same `0x99` marker appears
in TRIBUTE 26 v1.7.4.

### 3.5 Game save path

`IGameSaveApi.SavePath` returns `[PATHS] SavePath`. The app reads/writes the save
through `WGE_SaveData.dll` (`WGE_EditCAWSlotData`, `WGE_EditMovesetArray`,
`WGE_EditEntranceVictoryGFX`, `WGE_GetAll*`, `WGE_Export*`, `WGE_CawPackSelfTest`,
…). The exact on-disk save schema is **not** decoded in this item; the existing
`animation/tools/aurora-formats/gamesave.js` and
`umbrella-app/electron/services/gamesave-service.js` are the Aurora-side starting
points.

---

## 4. How this line differs from TRIBUTE 26 v1.7.4

Measured by hashing both install trees (evidence: `compare-lines.txt`). TRIBUTE 26
v1.7.4 is the sibling product (`D:\Addons-Torip\decompile\TRIBUTE 26 v1.7.4`, a
separate queue item owned by W20); the comparison here is structural only.

### 4.1 The data overlay is the same; the application is not

| Aspect | TRIBUTE 26 v1.7.4 | TRIBUTE REMASTERED v2.0.0 |
|---|---|---|
| Application | one monolithic native `TRIBUTE 26.exe` (35,121,152 B) | launcher + `TCore` apphost + 7 managed assemblies + 3 native cores |
| `BakeMe/` shared files | 64 | **64 / 64 byte-identical** |
| `BakeMe/` extra files | — | `AnimSystem/wwe/wwe.adefs` (14,309,823 B), `Animation/animbanks/ingame/general_purpose/weapons.clips` (22,753,456 B), `Gameplay/GameplayGroup.jsfb` (287,456 B), `Gameplay/MatchTypes/MatchTypeGroup.jsfb` (43,192 B) |
| `BACKUP_DATA/VANILLA` | 7 files, sizes 33,992 / 68,480 / 6,198,176 / 764,312 / 25,764 for CostumesTable / CharacterMapping / CharMoveSetDataTable / CharProfileTable / LocationsData | same 7 paths, **different bytes and sizes** (34,056 / 68,776 / 6,230,000 / 767,624 / 25,796) |
| `Props Profiles/`, `Movesets/`, `CManager/` | present | **byte-identical** |
| Plugin system | **absent**: no `Plugins` folder, no `Tribute.DevKit`, no `plugin.json`, no `ITributePlugin` strings | present: `<root>\Plugins\`, `Tribute.DevKit.dll`, `Tribute.App.Plugins.*` |
| Universe Editor | separate standalone .NET app `TRIBUTE Universe Editor\Tribute.UniverseProfileEditor.exe` + `.dll` | integrated as `TCore\Tribute.UniverseProfileEditor.dll`, opened from the hub |
| Config | `Config.ini` with the same `[SDB]`/`[PATHS]`/`[CUSTOM]`/`[LABELS]` keys | same keys, plus `[COLORS]`; `BannerImageID` present in TRIBUTE 26 strings but not read by Remastered's `TributeSettings` |
| `entVicConfig.dat` | magic `T26F`, version `2` | magic `RM2F`, version `3` |
| Extra native DLLs | `libxl.dll`, `lib-fonts-x64.dll`, `DDSTextureLoader.dll` | `UniqueAnimCore.dll`, `TributeCore.dll`, `oo2core_9_win64.dll` |
| AppData config folder | `%APPDATA%\TRIBUTE 26 Remastered` (migration source) | same folder |

### 4.2 Compatibility rules for an Aurora-built package

1. **A BakeMe-only package is line-neutral.** All 64 shared overlay files are
   byte-identical, so a package that only adds/edits shared BakeMe files works
   with both lines, provided it does not reference Remastered-only records.
2. **A Remastered-only BakeMe package is not TRIBUTE-26-compatible** if it depends
   on `GameplayGroup.jsfb`, `MatchTypeGroup.jsfb`, `wwe.adefs` or `weapons.clips`.
3. **A plugin package is Remastered-only.** `plugin.json` + a managed assembly is
   ignored by TRIBUTE 26 v1.7.4 (no `Plugins` root, no DevKit).
4. **A `TRIBUTE Universe Editor` standalone package is TRIBUTE-26-shaped.** The
   Remastered line exposes the editor as an in-process library, not a separate exe.
5. **Config/entVic readers must handle both magics and versions** (`RM2F` v3,
   `T26F` v2) and both `BACKUP_DATA/VANILLA` size sets.
6. **Restore semantics differ per line** because the vanilla snapshots differ; a
   restore must use the snapshot shipped with the same product, not the other's.

---

## 5. Capability slice Aurora should own

Aurora already has readers for every format in the overlay
(`animation/tools/aurora-formats/*`) and a large TRIBUTE-parity surface
(`umbrella-app/docs/not-tribute/TRIBUTE-PARITY-MAP.md`). The missing, high-leverage
piece is the **install/overlay contract**, not another editor.

**Recommended first slice (spec-ready, no UI):**

1. `bakeme-tree` reader/auditor — resolve the install root the same way
   (`Tribute.exe` beside `TCore`), verify the required BakeMe files, the
   `BACKUP_DATA/VANILLA` set, the `Config.ini` schema and the optional `Plugins`
   tree; emit a structured JSON report. Pure reader, no game writes.
2. `tribute-plugin-manifest` reader/validator — the exact §2.2 rules, with
   fixtures for valid, `enabled:false`, bad `api`, traversal and missing-assembly
   cases. Pure reader.
3. `cakeview-invocation` adapter — build the exact argv
   `"<root>\<folder>" "<name>" 3 0x99` from a folder/name pair so Aurora's own
   bake pipeline can call CakeView identically. Small, testable, no UI.

**Later slices (each a separate item, not started here):**

* Unique-animation manager (`UniqueAnimCore.uanim_*` + `Tribute.UniqueAnimManager`).
* Match editor (`Tribute.MatchEditor` + `MatchCreator` tables).
* ADEF ID renamer (`AdefsIDRenamer.exe --rename`).
* Typed game-save editor (`WGE_SaveData` exports) — the parity map already tracks
  this as unresolved; Aurora has a generic `gamesave.js` container reader.

---

## 6. Declined (UI-only or out of scope)

* The WPF hub, settings window, theme/colour system, banner and label colours,
  window chrome and taskbar identity. Presentation only; the 3-Series app has its
  own UI.
* The plugin **window host** threading/theme plumbing. Aurora may implement the
  manifest/contract and its own host, but reproducing the WPF window host is not a
  capability.
* The Discord activation dialog, `LicenseService`, `TR_License_*` and any
  entitlement/DRM behaviour. Out of scope; no bypass is specified or implied.
* The native `TRIBUTE 26.exe` monolith, `discord_partner_sdk.dll`, `libssl`,
  `libcrypto`, `libxl`, `lib-fonts`, `DDSTextureLoader`, `oo2core` — third-party or
  unrelated binaries; analysis only.
* The `-crack.rar` launcher/`a.dll` variants recorded elsewhere in the addon set.
  Not touched, not executed, not redistributed.

---

## 7. Implementation plan for a different agent

1. Add `addons/tribute-remastered-v2-0-0/src/bakeme-tree.js` (or
   `animation/tools/bakeme-tree.js`) implementing root resolution, required-file
   checks, `BACKUP_DATA/VANILLA` membership, `Config.ini` parsing and a JSON report.
2. Add `src/tribute-plugin-manifest.js` implementing §2.2 exactly, plus
   `src/cakeview-invocation.js` for §3.4.
3. Write unit tests with synthetic fixtures only; read real input roots from
   `AURORA_ADDONS_INPUT` / `AURORA_2K26_EXTRACT` and skip cleanly when unset.
4. Run `addons/_tools/verify-cleanroom.mjs`; assert no input path, no binary, no
   asset and no copied literal is committed.
5. Report structural validity separately from source fidelity and archive
   integrity; no game launch, no writes to the installed game.

---

## 8. Explicit unknowns

* The complete `TR_SetRoot` / `TR_CheckBakeMeFiles` required-file list. Only two
  "Missing BakeMe" strings were recovered; the full list lives in native code and
  was not decompiled (Ghidra would be needed for that specific function).
* The `RM2F` / `T26F` config payload beyond magic + version.
* The meaning of the CakeView arguments `3` and `0x99`, and whether CakeView is
  invoked per folder or per file in every case.
* The exact `TR_EndBatch(bool)` semantics for `bake=false` vs `bake=true`.
* The `UniqueAnimCore` JSON schemas (`uanim_build`, `uanim_replacements_json`,
  `uanim_retarget_json`, `uanim_roundtrip_json`, `uanim_catalog_json`).
* The `WGE_SaveData` typed save schema; the parity map records it as unresolved.
* Whether the app ever writes into `<game>\mods` itself, or only hands a folder to
  CakeView and lets CakeView build the archive.
* The plugin `id` field's intended use (unused by the host; the manager spec says
  the manager uses it).
* The licence/activation endpoint and companion-file check
  (`TR_License_CompanionFilesMatch`); deliberately not decoded.
* The `.fptable` section in the launcher (256-byte scratch, same geometry as the
  `.dlp` files); not part of any contract and ignored.

---

## 9. Evidence

All paths are under `.local/addons-analysis/tribute-remastered-v2-0-0/`:
`input-hashes.txt`, `inventory.json`, `binary-table.md`, `compare-lines.txt`,
`export/devkit/`, `export/tribute/`, `export/roster/`, `export/strings-*.txt`.
No evidence file is committed to git.
