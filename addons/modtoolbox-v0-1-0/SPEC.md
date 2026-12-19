# SPEC — `modtoolbox-v0-1-0`

**Written by:** W2, 2026-11-09, from the decompiled assembly only (14 files, 103 KB).
**Status:** specification for a **different agent** to implement (handoff §2.3). No code is included
here beyond what is needed to state a rule.
**Evidence addresses** are `File.cs → member` in
`.local/addons-analysis/modtoolbox-v0-1-0/ilspy/project/`.

---

## 1. What the tool is

One TRIBUTE Remastered window with three independent tools:

| Tab | Capability | Touches |
|---|---|---|
| **Mod Sets** | turn mods on/off by moving `.cak` files between `<game>\mods` and `<game>\mods_off`, save a selection as a named "set", undo the last switch, and report files claimed by more than one `BakeMe` folder | the filesystem only |
| **Health Check** | scan the roster/attire/character-map/GFX/entrance/team data through Tribute, list breakages in three severities, and apply the ones the user ticks | Tribute's data model (DevKit), then one bake |
| **Universe Saves** | snapshot one Universe save slot to a file and put any snapshot back | Tribute's game-save API |

No game process is launched, no CAK/JSFB is parsed by this tool, and it ships no assets.

## 2. Hosting and where state lives

Hosting is TRIBUTE's plugin contract — **`addons/showtabs-v1-3-1/SPEC.md` §10**, not repeated here.
Entry: `TributePlugins.ModToolbox.ModToolboxPlugin : ITributePlugin`, `AddTool` with one window and
the three tabs (`ModToolboxPlugin.cs → Load`).

`TributePlugins.Common.Store` keeps every setting as JSON **beside the plugin assembly**:

```
<Tribute>\Plugins\ModToolbox\modsets.json        { GameDir, Sets{ name -> { cakName -> bool } } }
<Tribute>\Plugins\ModToolbox\last_switch.json    [ { From, To } ]
<Tribute>\Plugins\ModToolbox\universe_saves.json { Snaps: [ { Name, Slot, Made, File, Auto } ] }
<Tribute>\Plugins\ModToolbox\snapshots\          slot<N>_<yyyyMMdd_HHmmss>_<name>.json
```

Write is atomic (`<file>.tmp` then move-over). A settings file that fails to parse is copied to
`<file>.bad` and replaced with defaults (`Store.cs → Load/Save/TryKeepBad`).

## 3. Mod Sets — exact behaviour

### 3.1 Discovery

Game folder, in order (`ModSetsPanel.cs → FindGame`):

1. `<Tribute>\Config.ini`, line matching `^\s*GamePath\s*=\s*(.+?)\s*$`, accepted only if
   `<dir>\mods` exists.
2. Steam `libraryfolders.vdf` under `C:\Program Files (x86)\Steam` and `C:\Program Files\Steam`:
   every `"path"\s*"(.+?)"` value (with `\\` unescaped).
3. `<drive>:\SteamLibrary` for every fixed drive.
   The first candidate where `<candidate>\steamapps\common\WWE 2K26\mods` exists wins.

A folder chosen by hand is accepted only if it contains `mods` (`PickGame`).

### 3.2 Rows

Every `<game>\mods\*.cak` is **on**; every `<game>\mods_off\*.cak` is **off** (the folder *is* the
state). Each row records the file name, size (MB, or GB above 1 GiB), and a source label
`Tribute: <basename>` when a `<RootPath>\BakeMe*` folder has that basename
(`Kit.cs → BakeTrees`).

### 3.3 Apply (the only mutation)

1. Rows where `On != WasOn` only; none → "Nothing to change."
2. Refuse while the game runs: any process whose name, spaces removed, contains `WWE2K26`
   (case-insensitive).
3. `Directory.CreateDirectory(mods_off)`.
4. Per row: `from = WasOn ? mods : mods_off`, `to = On ? mods : mods_off`.
   **If `to` already exists, abort the whole apply** with
   "`<name>` is in both the mods and mods_off folders - sort that one out by hand first." Files
   already moved by that point stay moved (see §7).
5. `File.Move(from, to)`; append `{From, To}` to the undo list.
6. Always: write `last_switch.json` when at least one move happened, and
   `host.Log("Mod Sets: N mod(s) on, M off.")`.

### 3.4 Undo

Read `last_switch.json`; refuse while the game runs; iterate **in reverse**; move `To → From` only
when `To` exists and `From` does not; delete the file; report the count.

### 3.5 Sets

* Save: `Sets[name] = { cakName → On }` for every current row (case-insensitive keys).
* Load: for each row present in the set, apply its stored value; rows not in the set are left alone
  (reported as "newer mod(s) aren't in this set"); set entries with no row are counted as
  "aren't in the game any more". No file operation happens until Apply.
* Delete: confirmation, then remove the entry.

### 3.6 Clash report

For the rows that are **on**, take their basenames (without `.cak`) and match them to
`<RootPath>\BakeMe*` folders by folder name. In those folders, enumerate every file recursively,
key by **path relative to the folder** (case-insensitive), and report every key claimed by more than
one folder, sorted by relative path. This is read-only (`ModSetsPanel.cs → Clashes`).

## 4. Health Check — exact behaviour

Findings are `{Level, Area, Item, What, FixText, Fix, Order, Careful}`; levels are `Problem`,
`Warning`, `Note`. The list is sorted by level (Problem, Warning, Note) and then by area
(`HealthCheckPanel.cs → RunChecks`).

| # | Area | Condition | Level | Fix |
|---|---|---|---|---|
| 1 | Roster | two or more non-blank names equal after `Names.Norm` | Warning | — |
| 2 | Roster | blank name | Warning | — |
| 3 | Character map | map row whose `WrestlerId` is not on the roster | **Problem** | `RemoveCharMap(index)`, `Careful`, order `100000+index` |
| 4 | Character map | two or more rows with the same (`WrestlerId`, `AttireNum`) | Warning | — |
| 5 | Attire | `MappedSlot < 0` (Slot: N/A) | Warning | — |
| 6 | Attire | `MappedSlot > 0` and no map row for (`WrestlerId`, `MappedSlot`) | **Problem** | — |
| 7 | Attire | `RenderHash == 0` | Note | — |
| 8 | Model folder | a folder under `<RootPath>\BakeMe_Characters\Characters\` whose files, folder path and folder path + separator hash to nothing used by any map row | Warning | move the folder to `<RootPath>\_unused_models`, `Careful` |
| 9 | GFX | a `Gfx` entry with `GfxId >= 13000`, `VideoPath != 0`, and no `.bk2` with that hash in the `BakeMe*` trees | Note | — |
| 10 | GFX | a star row whose `OwnerId` is not on the roster | **Problem** | `RemoveStar(index)`, `Careful`, order `200000+index` |
| 11 | GFX | a star row using titantron/banner/stage/apron/barricade ids absent from the `Gfx` list | **Problem** | — |
| 12 | Entrance | entrance or victory template id absent from the template lists | **Problem** | `SetSlotTemplates(id, bad?default:keep, …)` where default is **100** male / **124** female |
| 13 | Music | an entrance template used by a wrestler whose `HasMusic` is true, `MusicIndexId != 0`, and that id is absent from the music list | **Problem** | — |
| 14 | Team | team with no members | Warning | — |
| 15 | Team | team with members not on the roster | **Problem** | remove only the missing members, and only when at least one member remains |

**Model-folder bail-out (important):** when there are more than four folders and more than half of
them fail to match, the check is skipped and a single Note is shown. Without that guard a roster whose
paths hash differently reports every folder as unused.

**Fixes** (`FixTicked`): run in **descending `Order`**, each in its own try/catch (a failure is
collected, not thrown), inside one `Kit.Batch(host, bake: true, …)` so Tribute bakes once; then
`host.Log("Roster Health Check: fixed N thing(s).")` and the checks run again.

**Every destructive fix re-reads the row and compares the id before mutating** and throws
"…changed - check again" if it moved: map rows compare `WrestlerId`, GFX stars compare `OwnerId`,
teams compare `TeamId`. This is not defensive padding — the indices are positional.

## 5. Universe Saves — exact behaviour

`GameSave.Probe()` returns 0 normally and 1/2/3 for "no save folder set", "save library missing",
"roster save missing"; anything else is reported with `LastError` (`UniverseSavesPanel.cs → ctor`).

**Snapshot** (`Take` → `Export`):
1. Slot text must parse as a non-negative integer; the game must not be running.
2. `GameSave.ExportUniverse(slot)`.
3. Locate the file Tribute wrote: every directory under `RootPath` **except** names starting with
   `BakeMe` and except `Plugins`, recursively for `*.json`, plus `*.json` directly in `RootPath`;
   keep files whose last write is within the last 2 seconds; order by (name contains "univ")
   descending, then by last write descending; take the first. If none: throw.
4. Copy it to `snapshots\slot<N>_<yyyyMMdd_HHmmss>_<name>.json`, where the name is sanitised by
   replacing every character outside `[\w\- ']` with `_` and trimming.
5. Append `{Name, Slot, Made, File, Auto}` to `universe_saves.json`.

**Restore** (`Restore`): confirm; target slot defaults to the snapshot's own slot; take an
**automatic** snapshot of the current contents first (`Auto = true`, name "before putting back …");
if that fails, ask whether to continue without it; then `GameSave.ImportUniverse(slot, file)`.

**Fill** drops entries whose file has vanished and sorts by `Made` descending. **Rename** sets
`Auto = false`. **Delete** removes the file and the entry.

## 6. Formats and fields this tool touches

| Thing | Where | Evidence |
|---|---|---|
| `.cak` files in `mods`/`mods_off` | moved only; never opened | `ModSetsPanel.cs → Refresh/Apply` |
| `BakeMe*` trees under `RootPath` | file lists and relative paths only | `Kit.cs → BakeTrees`, `→ Clashes` |
| `BakeMe_Characters\Characters\*` | folders hashed via `HashAssetPath` | `HealthCheckPanel.cs` (model folders) |
| `*.bk2` in `BakeMe*` | hashed, for GFX video references | `Kit.cs → HashFiles` |
| Roster / char map / attire / GFX / entrance / music / team rows | **DevKit objects only** — the plugin parses no game file itself | the `ITributeHost` members in RECON §2 |
| Entrance & music ids | read out of each row's `Display` string | `Kit.cs → IdAfter`, `→ EntranceIds`, `→ VictoryIds` |
| Game save slots | exported/imported by Tribute | `UniverseSavesPanel.cs` |

**The critical format fact:** the plugin never reads a CAK, JSFB, SDB or save file. Every structural
fact comes from Tribute's object model, and two ids come from *formatted display text*
(`"Template ID:"`, `"Music ID:"`). Reproducing this tool outside Tribute therefore means
re-implementing that discovery against real files — which is exactly where Aurora's own readers
belong (§8).

## 7. Implementation constraints (things that corrupt silently if done naively)

1. **`mods` ⇄ `mods_off` is the state.** Do not write a "enabled" flag into a manifest as well, or the
   two disagree the first time someone moves a file by hand.
2. **Apply is not transactional.** Files move one at a time; a collision on file *k* leaves *1…k−1*
   moved. Either move all-or-nothing (stage into `mods_off\.tmp\` then rename) or record the partial
   list the way `last_switch.json` does — but decide deliberately.
3. **Never move a `.cak` while the game runs** (the game keeps archives open).
4. **Health fixes are index-based over mutable lists.** Always re-read and compare the identity field
   before mutating, as the reference does; otherwise a shifted list deletes the wrong row.
5. **One batch, one bake.** All ticked fixes run inside `BeginBatch`/`EndBatch(bake: true)`; note that
   the reference sets the "ok" flag only if `work()` returns normally, but catches per-fix exceptions
   inside it, so a partial success still bakes.
6. **The model-folder check needs its bail-out** (§4) or it mass-reports on a roster it cannot match.
7. **`HashAssetPath` semantics:** a `.dds` is hashed both as itself and as `.tex`; a folder is hashed
   with and without a trailing separator (`Kit.cs → HashFiles`, model-folder check).
8. **Sentinel ids:** `0` means "none" everywhere (template, music, video); a check that treats 0 as
   missing reports every wrestler. `MappedSlot < 0` (not 0) means unmapped.
9. **Display-string parsing fails silently:** if the text format changes or is localised, the id sets
   come back empty and *everything* looks broken. Guard: if a set is empty, skip that check and say so.
10. **Name normalisation must match exactly** (`Names.Norm`: lower-case, apostrophes removed,
    non-alphanumerics to space, leading "the " dropped, trailing `jr|sr|ii|iii` dropped; `Base`
    additionally strips a trailing `(...)` and a trailing 2–4 digit suffix), or duplicate detection
    gives different answers.

## 8. What Aurora does instead

| Reference tool | Aurora capability | Reuse | Offline test |
|---|---|---|---|
| Mod Sets (move `.cak`s) | a **mod-set/profile** model: named sets of enabled packages, applied by editing the loader's manifest rather than moving files (the loader already owns manifest order) | `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_manifest.*`, `mod_selection.*`; `animation/tools/aurora-formats/cak.js` to validate a package before it is enabled | manifest round-trip + set apply/revert on synthetic manifests; no game needed |
| Clash report | **conflict detector** over a bake tree: same relative path in two enabled packages | new, but built on plain directory walking; `aurora-formats` has the CAK/JSFB readers for the case where the packages are archives rather than folders | two synthetic trees, one clashing path |
| Health Check | **roster/attire lint** over the game's real data instead of Tribute's model: missing char-map rows, attires without models, GFX ids absent from the GFX list, entrance templates/music ids absent from the entrance and music tables, team members not on the roster, duplicate names | `animation/tools/aurora-formats/{jsfb,sdb,tdb,mtls,ycl,propmaps,inst}.js` for the tables; `Names.Norm` semantics re-implemented from §7.10 | synthetic table fixtures with one planted defect per rule |
| Universe Saves | **save-slot snapshot/restore** using our own save codec | `animation/tools/aurora-formats/gamesave.js` (TCAW header, `slotId` at `+8`, inner `CINT` members) | header/round-trip on a synthetic TCAW buffer; snapshot copy + restore on a temp directory |

Order of work for the implementer: the **Mod Sets set-model and clash detector** first (pure
filesystem, no game data, highest test coverage per hour), then the **Universe save snapshot**
(one codec already exists), then the **lint rules** (each is an independent, fixture-testable rule).

## 9. Non-goals

* The WPF UI (`Ui.cs`), the installer (`install.ps1`, `installer_common.ps1`), and the "Open the
  snapshots folder" shell-out.
* `Sheet.cs`, `SheetCache.cs`, `WikiPage.cs` — **dead code in v0.1.0**; no panel references them. Do
  not port a ratings/wiki feature that is not part of this build.
* Hosting, loading or shipping their assembly, and reproducing the plugin as a Tribute plugin.
* Any UI surface in the 2-Series: new capability is **3-Series only** (owner decision 2026-11-09).

## 10. Unknowns (not guessable from this binary)

| Unknown | Why it is unknown | What would close it |
|---|---|---|
| The exact `Display` string formats for entrance/music rows | they are produced by Tribute, not by this plugin | one screenshot/export of `host.Entrance.GetEntrances()` and `host.Music.GetList()` rows, or a JSON dump |
| `HashAssetPath`'s algorithm | it is Tribute's; the plugin only consumes it | the DevKit documentation, or two (path, hash) pairs |
| What template ids 100 and 124 mean | hardcoded defaults in the source | the entrance table's first rows |
| Whether `GfxId >= 13000` is the intended "custom" threshold | a magic number with no comment | the GFX table's id ranges |
| Whether the health-check rule set matches the game's real failure modes | untested here | one run's findings list against a known-broken roster |
