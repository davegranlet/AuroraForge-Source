# RECON — `tributepluginmanager`

**Item:** TRIBUTE Plugin Manager (installer/uninstaller for TRIBUTE Remastered plugins and WWE 2K26 mods)
**Queue tier:** T1, but it ships readable Python — treated as a source-port item
**Input (read-only):** `D:\Addons-Torip\decompile\TributePluginManager\TributePluginManager\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files and hashes

SHA-256 from the actual files (`Get-FileHash -Algorithm SHA256`); full list in
`.local/addons-analysis/tributepluginmanager/input-hashes.txt`.

| Path | Bytes | SHA-256 | Class |
|---|---:|---|---|
| `READ ME FIRST.txt` | 2 502 | `69F4E2EFA5EF532307D5B4977362407714F5E2CD2FC155FD89B146991BD1F3FB` | text / instructions |
| `README.txt` | 16 579 | `F293174D562625E3C1ED0EDD9A5BDF6260CD3B08EA9230CC16BA5C31E1264317` | text / user manual |
| `TributePluginManager.exe` | 2 222 080 | `775E9D14C6982F2E1E2F71805DB178E7EA0FAD7A3B16700A42CC142F203E86B3` | native x64 GUI launcher (no CLR) |
| `app\banner.png` | 293 800 | `C26F940659F253ECB3B2ADA9A0B899B99F5E77B3E56F58EDE2CEE82EAEB39D30` | asset (never copied) |
| `app\icon.ico` | 35 088 | `4717C0BC4324B5CE252B842085D60B8B4AF90D14A3FE423A02BE294E6552A116` | asset (never copied) |
| `app\manager_core.py` | 94 682 | `C43B1E2574D473A42EE783A85D31AA9AD68F8BD520637AA601E1D718AFA79D45` | Python source (engine) |
| `app\manager_detect.py` | 23 898 | `9F97540B56AC06122955A1C0470F91CE57FEB510BC8E51AF6F97E56FAB959A5E` | Python source (package inference) |
| `app\manager_gui.py` | 60 740 | `5CD5EEBD1F977725136B214B8740A39579AEC58627F0CEC636A91FA419A8E2C9` | Python source (Tk UI) |

Total ~2.7 MB; 179 KB of it is the readable application logic.

## 2. Classification

* **Python (3 files, 179 KB):** the whole functional program. `manager_core.py` is
  the engine (install/list/uninstall, extraction, planning, Python setup, registry
  writes); `manager_detect.py` infers plugin needs by reading .NET metadata and the
  package's own text; `manager_gui.py` is Tk presentation only.
* **Native launcher:** PE32+ x64 GUI subsystem, no CLR directory, `.text` 0.9 MB,
  `.rdata` 1.0 MB. It exists to start `app` with a system Python; it contains no
  install logic worth reversing and is **not** redistributed.
* **Assets:** banner and icon only. Never copied.

## 3. Runtime dependencies and configuration

* Python 3.10+ with Tk; 7-Zip/WinRAR (or Windows `tar`) only for `.rar`/`.7z`.
* State: `%APPDATA%\TributePluginManager\settings.json` (old location: next to the
  program, `manager_data.json`, read only when the new file is absent). Writes are
  temp-file + replace.
* Backups: `%APPDATA%\TributePluginManager\backups\<stamp>\<drive>\<path>`.
* Optional per-package `tpm.json` next to the package root with install hints
  (`program`, `plugin_folder`, `requires`, `python`, `write_files`, `merge_json`,
  `ignore`, `cleanup`, `registry`, `locate`, `game_files`).
* Built-in profiles for two known plugins; all other packages are inferred by
  `manager_detect.auto_hook` (reads the plugin DLL's .NET metadata, its scripts and
  READMEs to work out link files, folder name and Python needs).

## 4. What Aurora takes, and what it does not

| Slice | Class | Note |
|---|---|---|
| Package classification (plugin folders, `mods`/`plugins`, loose `.cak`/`.dlp` + companions) | **owns (implemented)** | behaviour measured from `plan`/`companions` |
| `plugin.json` contract + relaxed JSON parsing | **owns (implemented)** | API 1 rules, comments/trailing commas, BOM |
| Destination resolution, duplicate retirement, upgrade/downgrade policy | **owns (implemented)** | semantics re-derived; no code copied |
| Ordered install plan + journal + rollback + inventory state | **owns (implemented)** | new design, versioned schema |
| Detection of TRIBUTE/game folders | partial | candidate-path scan documented; authenticity check needs their DLLs → declined |
| Archive extraction (`.rar`/`.7z`), nested archives | declined for this item | needs third-party tooling; caller supplies an extracted tree |
| Python venv / pip / link-file / registry / `tpm.json` hook execution | declined | program lifecycle, no Aurora consumer yet |
| GUI, banner placement, clipboard, tooltips | declined | presentation only |
| .NET metadata reader (`manager_detect`) | declined as a dependency | interesting but only serves program-hook inference, which is declined |

## 5. Existing Aurora capability checked first

Searched `animation/tools`, `tools`, `research`, `loaders`, `cak-foundry` for
plugin/`.dlp` install logic. Aurora has loader sources
(`loaders/Secure-DataCtrlLink-WWE2K26`) and CAK tooling, but **no** plugin package
inventory, manifest validation, destination resolver or install/rollback planner.
The loader tree owns runtime loading, not install-time file management, so this item
does not duplicate it.

## 6. Evidence produced

* `.local/addons-analysis/tributepluginmanager/input-hashes.txt`
* `.local/addons-analysis/tributepluginmanager/unittest-output.txt` (29 tests)
* `.local/addons-analysis/tributepluginmanager/cli-plan.txt` (plan JSON)
* `.local/addons-analysis/tributepluginmanager/cli-demo/` (synthetic tree used by
  the CLI smoke test; no real game or addon files)
