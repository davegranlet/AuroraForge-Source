# RECON — `modtoolbox-v0-1-0`

**Item:** `ModToolbox v0.1.0` (T2, .NET tool — **specification only**, see REPORT)
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\ModToolbox_v0.1.0\ModToolbox_v0.1.0\`
**Evidence (not committed):** `.local/addons-analysis/modtoolbox-v0-1-0\`

---

## 1. Files (measured)

| File | Size (B) | SHA-256 |
|---|---:|---|
| `ModToolbox\ModToolbox.TributePlugin.dll` | 103,424 | `9BF136EDFF165FA56DAC580D96D9AC0365A591B22E2A1B8CAD4F401AC209DD16` |
| `ModToolbox\plugin.json` | 210 | `0F123A4E3AD8B3047DA8539795B106581C02FC27CA020740E199AFE307D90C91` |
| `ModToolbox\ModToolbox.TributePlugin.deps.json` | 464 | `B007A5CD6083EE8069110003E2D93071A97142033ECD26A78B089B4529F131A6` |
| `install.ps1` | 1,630 | `50D92ACF577A78E9950D911C5F1832BB0094435C0C35409F02096690ED13DCA9` |
| `installer_common.ps1` | 11,247 | `778D2C1BE842FD4C47D6B27CF49BFFEDB3693366F8F09F422F78C5077DB45766` |
| `INSTALL.txt` | 2,672 | `6FEBD37B608A98998E30AC46B57715FD7CAA41BBE4D4E6966D6A725C3C006382` |
| `Install Mod Toolbox.bat` | 175 | `064E24EF80662983571CF10483DDA6A67249317882517332A2D22F5914E813A9` |

No `.pyd`, `.npz`, models or bundled assets. `installer_common.ps1` is byte-identical to the one
shipped with `ShowTabs v1.3.1` (`778D2C1B…`), i.e. the same TRIBUTE-plugin installer template.

## 2. Hosting

`plugin.json`:

```json
{ "id": "wrestletool.modtoolbox", "name": "Mod Toolbox", "version": "0.1.0",
  "api": 1, "assembly": "ModToolbox.TributePlugin.dll",
  "entry": "TributePlugins.ModToolbox.ModToolboxPlugin" }
```

The entry type implements `Tribute.DevKit.ITributePlugin` and registers one window with three tabs
(`ModToolboxPlugin.cs`):

```csharp
host.AddTool("Mod Toolbox", () => Ui.Host("Mod Toolbox", 1120, 800,
    ("Mod Sets", () => new ModSetsPanel(host)),
    ("Health Check", () => new HealthCheckPanel(host)),
    ("Universe Saves", () => new UniverseSavesPanel(host))));
```

The hosting contract itself (folder layout, `api: 1`, `ITributePlugin.Load/Unload`, `ITributeHost`
members, `netcoreapp9.0` + WPF + x64, `Tribute.DevKit` supplied by the host) is established in
**`addons/showtabs-v1-3-1/SPEC.md` §10** and is not re-derived here.

**`ITributeHost` surface actually used by this plugin** (complete, from source):

| Member | Used for |
|---|---|
| `AddTool(string, Func<Window>)` | register the window |
| `Log(string)` | one line per completed action |
| `BeginBatch()` / `EndBatch(bool bake)` | wrap a set of DevKit edits so Tribute bakes once |
| `LastError` | every failure message |
| `RootPath` | TRIBUTE install root (`BakeMe*`, `BakeMe_Characters`, `Config.ini`, `_unused_models`) |
| `Roster` | `GetList()` → rows with `WrestlerId`, `Name` |
| `Attire` | `GetCharMaps()`, `LoadCharMap(i)`, `RemoveCharMap(i)`, `GetList(id)`, `Load(id, j)` |
| `Entrance` | `GetEntrances()`, `GetVictories()`, `LoadProfile(id)`, `LoadEntranceById(id)`, `SetSlotTemplates(id, e, v)` |
| `Gfx` | `GetList()`, `Load(i)`, `GetStars()`, `LoadStar(i)`, `RemoveStar(i)` |
| `Music` | `GetList()` (music entries) |
| `Team` | `Load(index)`, `Save(index, slot)` |
| `GameSave` | `Probe()`, `ExportUniverse(slot)`, `ImportUniverse(slot, file)` |
| `ResolveString(uint)` / `AddString(string)` | text-table lookups and additions |
| `HashAssetPath(string)` | the game's asset-path hash for a file or folder (`.dds` is also hashed as `.tex`) |

## 3. Type map (14 files, 103 KB)

| File | Role |
|---|---|
| `TributePlugins.ModToolbox/ModToolboxPlugin.cs` | entry point, one line of registration |
| `TributePlugins.ModSets/ModSetsPanel.cs` | **Mod Sets** tab: `.cak` on/off by moving files, sets, undo, clash report |
| `TributePlugins.HealthCheck/HealthCheckPanel.cs` | **Health Check** tab: seven groups of findings over the roster/attire/gfx/entrance/team data |
| `TributePlugins.UniverseSaves/UniverseSavesPanel.cs` | **Universe Saves** tab: snapshot/restore one Universe slot |
| `TributePlugins.Common/Kit.cs` | DevKit helpers: batch, roster, row reflection, id-from-text, hashing, BakeMe trees |
| `TributePlugins.Common/Store.cs` | JSON settings beside the plugin, atomic write |
| `TributePlugins.Common/Names.cs` | name normalisation (`Norm`, `Base`) |
| `TributePlugins.Common/Teams.cs` | team list wrapper (`All`, `Members`, `SetMembers`) |
| `TributePlugins.Common/Ui.cs` | WPF chrome (out of scope) |
| `TributePlugins.Common/Sheet.cs`, `SheetCache.cs`, `WikiPage.cs` | **dead code in this build** — no panel references them (a ratings/wiki tab that was removed or not finished) |

## 4. Prior knowledge

* `addons/showtabs-v1-3-1/SPEC.md` §10 — the TRIBUTE plugin-host contract (cited, not re-derived).
* `addons/the-moveset-gigapack-v1` — unrelated format work, no overlap.
* Nothing in `animation/tools` or `aurora-formats` covers `.cak` enable/disable by folder move,
  roster health checks, or Universe slot snapshots; the CAK *format* is covered (see SPEC §6).

## 5. Tooling

`ilspycmd` 7.2.1.6856 (dotnet 6.0.421) — full project decompile into
`.local/addons-analysis/modtoolbox-v0-1-0/ilspy/project/` (14 files, 103 KB). IL and decompiled C#
are evidence only.
