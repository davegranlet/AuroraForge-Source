# PROVENANCE — `tributepluginmanager`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\TributePluginManager\TributePluginManager\`
**Output:** `C:\nt100-codebasemain\addons\tributepluginmanager\`

## 1. What was read

| File | Bytes | What was learned (one line) |
|---|---:|---|
| `README.txt` | 16 579 | User-facing install/uninstall semantics, where each package kind goes, which user files are preserved. |
| `READ ME FIRST.txt` | 2 502 | Entry-point expectations, prerequisites (Python 3.10+, 7-Zip, CakeView/CakeHook). |
| `app\manager_core.py` | 94 682 | Engine: state file location/shape, TRIBUTE/game detection, package classification, destination resolution, duplicates, plan/backup/apply, uninstall and cleanup, Python/registry hooks. |
| `app\manager_detect.py` | 23 898 | Package inference from .NET metadata and package text (link files, plugin folder, Python needs); helps confirm what the manager derives rather than stores. |
| `app\manager_gui.py` | 60 740 | Tk UI only: panels, confirmation text, banner placement. Skimmed for behaviour that affects install decisions. |
| `TributePluginManager.exe` | 2 222 080 | PE32+ x64 GUI launcher, no CLR; classified with `pefile` only (no decompilation). |
| `app\banner.png` | 293 800 | Asset; not opened beyond metadata. |
| `app\icon.ico` | 35 088 | Asset; not opened beyond metadata. |

Analysis helpers and captured evidence live in
`.local/addons-analysis/tributepluginmanager/` (hashes, unit-test log, plan JSON,
synthetic CLI demo). None of it is committed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, classification, dependency notes, capability split |
| `SPEC.md` | package rules, manifest contract, destination/conflict model, state schema, failure modes, declined slices — written by us from observed behaviour |
| `REPORT.md` | decisions, implementation summary, real test/CLI output, gaps |
| `PROVENANCE.md` | this file |
| `src/plugin_plan.py` | our own planner/executor/CLI, written from `SPEC.md`, stdlib only |
| `tests/test_plugin_plan.py` | our own tests against synthetic temp trees |

## 3. Cleanroom confirmation

* **No source code copied.** No function, class, comment block or constant table
  from the vendor's modules appears in `src/` or `tests/`. The spec describes rules
  in our words; the implementation was written from that description.
* **No distinctive strings copied.** The only shared vocabulary is the file-format
  contract (`plugin.json`, `api`, `assembly`, `entry`, `mods`, `plugins`, `.cak`,
  `.dlp`) and generic terms needed to interoperate. `rg` for the vendor's
  distinctive identifiers/paths finds nothing in `src/`.
* **No assets.** `banner.png` and `icon.ico` were never copied; the item folder
  contains only `.md` and `.py`.
* **No binary redistributed.** `TributePluginManager.exe` was classified by PE
  header only and is not present anywhere in the repository.
* **No runtime dependency** on the vendor program or its state folder. Our module
  never reads or writes `%APPDATA%\TributePluginManager`.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` was
  written, renamed or deleted.
* **No game writes or launches**, no registry writes, no package script execution:
  all tests and the CLI smoke test used synthetic trees under a temporary folder.
* **No git operations.**
* **Authorship.** Free community installer; no payment, DRM or anti-cheat bypass.
  Interoperability research only.
