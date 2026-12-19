# PROVENANCE — `tribute-26-v1-7-4`

**Item:** `tribute-26-v1-7-4` — TRIBUTE 26 v1.7.4 host application.
**Worker:** W20
**Date:** 2026-11-10 (America/New_York)
**Tier:** T3 (native application) — SPECIFICATION ONLY; no implementation written.

---

## 1. Input (read-only)

| Path | Files | Bytes |
|---|---|---|
| `D:\Addons-Torip\decompile\TRIBUTE 26 v1.7.4\` | 93 | 98,251,735 |

The input was treated as read-only throughout. Nothing under `D:\Addons-Torip` was
written, moved, renamed, deleted or executed. No application was run and no game was
launched.

## 2. What was read

* `TRIBUTE 26.exe` — full PE/CLR parse; section roles; import/delay-import tables;
  CLR header and metadata stream map; managed class list (261 entries); metadata
  `#Strings` heap (121,037 identifiers); raw ASCII and UTF-16 string dumps; selected
  managed type decompiles (`MainForm`, `ConfigSettings`, `InitConfig`, `SDBUpdate`,
  `Locker`, `Discord_Activate`, `zGameSaveEditorHub`, `EntranceAnimInstaller`).
* `WGE_SaveData.dll` — PE classification, export list (39 names), import list,
  string dump.
* `lib-fonts-x64.dll` — PE classification, export/import list, string dump
  (revealed the Discord/HTTP/OpenSSL/SDB role and the `DiscordUtils26` PDB path).
* `DDSTextureLoader.dll` — PE classification, export (`LoadTextureFromDDS`).
* `Tribute.UniverseProfileEditor.dll` / `.exe` — PE classification, `deps.json`,
  `runtimeconfig.json`, managed type list (75 entries).
* `AdefsIDRenamer.exe`, `oo2core_9_win64.dll`, `libxl.dll`,
  `discord_partner_sdk.dll`, `libssl-3-x64.dll`, `libcrypto-3-x64.dll` — PE
  classification only.
* `entVicConfig.dat` — 116 bytes, magic `T26F` + `02 00 00 00` + 108 opaque bytes.
* `Config.ini`-related literals and `BakeMe\*` literals from the exe string pools.
* Prior Aurora findings: `addons/README.md`, `addons/showtabs-v1-3-1/SPEC.md` §10,
  `addons/tributepluginmanager/SPEC.md`, `addons/tribute-jiggleforce-v1-2/SPEC.md`
  Part A, `addons/cakehook-3-0-2/SPEC.md` Part A, `addons/tribute-26/RECON.md`.

## 3. What was learned (summary)

1. TRIBUTE 26 v1.7.4 is a **mixed-mode C++/CLI WinForms data editor**, not a plugin
   host. It has **no `.dlp` loader, no .NET plugin host, no `Tribute.DevKit`, no
   `plugin.json` and no `Plugins\` folder** (0 occurrences in the whole 35 MB image
   and in the 121,037-identifier metadata heap).
2. The DevKit/`plugin.json` contract belongs to **TRIBUTE Remastered v2.0.0**; the
   `.dlp` loader contract belongs to the **game-side loader** (DataCtrlLink/CakeHook).
   See `SPEC.md` §2 and §10 for the explicit corrections.
3. The application's real "plugin-like" mechanisms are delay-imported helper DLLs
   (`WGE_SaveData.dll`, `lib-fonts-x64.dll`, `libxl.dll`, `libcrypto-3-x64.dll`),
   sibling DLLs, and companion executables (`AdefsIDRenamer.exe`,
   `Tribute.UniverseProfileEditor.exe`).
4. Config/state: `Config.ini` with `[PATHS]`/`[SDB]`/`[CUSTOM]`/`[LABELS]` keys,
   `entVicConfig.dat` (`T26F`, opaque), `SaveData.txt`/`Logs.dat`, numbered
   `BACKUP_<n>.dat` archives, `BACKUP_DATA\VANILLA\*` JSFB backups.
5. BakeMe application pipeline: `CreateBackupOfBakeMeFolder`, `CopyAllJSFBFiles`,
   `RestoreBakeMeFromBackup`, `RestoreBakeMeFromLastBackup`, `CheckFolderAndFiles`,
   `zip_folder`/`unzip_folder`, `processData`, `TellCakeviewToBake` (`SPEC.md` §4).
6. The product ships with a one-time Discord activation gate and a crack/launcher in
   the separate archive bundle. Both are DRM; documented, never reproduced.
7. The capability slice Aurora should own is the **BakeMe application pipeline** plus
   the `Config.ini` contract; UI, DRM, memory injection and companion tools are
   declined (`SPEC.md` §7).

## 4. What was written

```
addons/tribute-26-v1-7-4/RECON.md
addons/tribute-26-v1-7-4/SPEC.md
addons/tribute-26-v1-7-4/PROVENANCE.md
.local/addons-analysis/tribute-26-v1-7-4/export/   (evidence; never committed)
```

No `src/`, no `tests/`, no fixtures, no binaries, no assets.

## 5. Cleanroom confirmation

* **No source code was copied.** Decompiler output exists only as evidence under
  `.local/addons-analysis/tribute-26-v1-7-4/export/` and is never committed.
* **No strings, resources, icons, translations or assets from the input were copied
  into the repository.** Short diagnostic literals are quoted in `SPEC.md`/`RECON.md`
  as evidence only, within the handoff's "few lines" limit.
* **No binary or asset from the input set is in the repository.** Only the three
  Markdown files above were written under `addons/tribute-26-v1-7-4/`.
* **No DRM/anti-cheat bypass was performed or documented.** The activation gate and
  the third-party crack are documented as DRM and declined.
* **No game launch, no writes to the installed game/mods/sound/CAK slot.**
* **No secrets were printed.** The author's local PDB build path is recorded as
  provenance evidence only; no tokens, keys, passwords or webhook URLs are present.
* **No git commit or push** was made by this worker.
* **3-Series only:** all implementation notes target the 3-Series app; no 2-Series
  change is proposed.

## 6. Evidence paths

See `RECON.md` §7 for the full evidence file list. All evidence is local and
excluded from Git.
