# REPORT — `tributepluginmanager`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — install/list/uninstall planner implemented and tested; detection
and program lifecycle explicitly declined with reasons.

---

## 1. Decision per slice

| Slice | Decision | Notes |
|---|---|---|
| Package classification (plugin folder / `mods` / `plugins` / loose `.cak`/`.dlp` + companions, junk and runtime-junk rules, single-wrapper unwrap) | **implement** | `scan_package` |
| `plugin.json` contract (API 1, assembly/entry, containment, DevKit ban, `enabled:false`, comments/trailing commas/BOM) | **implement** | `validate_manifest`, `relax_json` |
| Destination resolution (same-id in-place update, unique ` (2)` suffixes, exact-folder refusal) | **implement** | `_choose_plugin_folder` |
| Duplicate handling (same id anywhere, same DLL name under another id) + retirement folder | **implement** | conflicts + `retire` op |
| Upgrade/downgrade policy | **implement** | `compare_versions`, `--allow-downgrade` |
| Ordered plan, backups, settings preservation, stale-file pruning, journal rollback | **implement** | `plan_install` / `execute` |
| Inventory state (versioned JSON, atomic write) | **implement** | `SCHEMA = aurora.plugin-inventory/1` |
| Uninstall (created vs pre-existing folders, restore backups, quarantine for rollback) | **implement** | `plan_uninstall` / `execute_uninstall` |
| TRIBUTE/game folder detection | **partial** | caller supplies paths; only `Tribute.exe` + folder check. Their authenticity proof reads .NET type names out of `Tribute.dll`/`Tribute.DevKit.dll`; declining that avoids coupling to their binaries. |
| Archive extraction (`.rar`/`.7z`, nested archives) | **decline** | needs third-party tools; the planner consumes an extracted tree |
| `tpm.json` hooks (program folders, Python venv/pip, link files, HKCU registry, `merge_json`) | **decline** | program lifecycle has no Aurora consumer yet; documented in SPEC §10 |
| .NET metadata inference (`manager_detect`) | **decline** | only serves program-hook inference |
| GUI/banner/clipboard | **decline** | presentation only |

## 2. Implementation summary

```
addons/tributepluginmanager/
  src/plugin_plan.py      planner, executor, state, CLI (stdlib only)
  tests/test_plugin_plan.py
```

Key behaviours, all driven by the spec:

* **Plan, then apply.** `plan_install` reads only. `execute` performs ops in order
  `mkdir → backup → copy → retire → delete` and writes state last. Any failure
  reverses the journal: copied files removed, backups restored, retired folders
  moved back, created folders removed; the state file is untouched.
* **Uninstall is reversible too.** Files and created folders are moved to a
  quarantine area during the run and discarded only after state is written, so an
  uninstall failure restores them.
* **Ownership.** State records the installed top-level paths, the files inside
  each folder, created folders, backups and kept settings. Uninstall removes only
  that set: a pre-existing `Plugins\<name>` folder keeps unrelated user files.
* **Conflict model.** Downgrade, malformed manifest, exact-folder occupied by a
  different plugin, same assembly under a different id, missing game folder, and
  two package plugins resolving to one folder are all reported before any write.
* **CLI.** `plan|install|list|uninstall|validate`, `--json`, `--dry-run`,
  `--allow-downgrade`, `--replace-duplicate`, `--plugin-folder`, `--assume-layout`.

## 3. Tests — exact commands and real output

Command (repository root):

```
python -m unittest discover -s addons/tributepluginmanager/tests -v
```

Result (full log `.local/addons-analysis/tributepluginmanager/unittest-output.txt`):

```
----------------------------------------------------------------------
Ran 29 tests in 1.059s

OK
```

Exit code 0. All fixtures are synthetic trees under `tempfile.mkdtemp()`; nothing
touches the game, the addon tree or the network.

Coverage: relaxed JSON and every `plugin.json` rule; wrapper unwrap and junk;
loose-file companions (`.ini` kept, `.log` dropped); clean install; identical-file
skip; unknown package; upgrade with stale-file deletion; downgrade refusal and
override; same-id in-place update; duplicate assembly conflict and
`--replace-duplicate`; exact-folder refusal; two plugins in one package; missing
tribute folder / missing `Tribute.exe`; game-files-need-game-folder; user settings
preserved; read-only destination fails with rollback (no partial copy, state not
created); created-folder uninstall; pre-existing-folder uninstall; backup restore;
version comparison.

## 4. CLI smoke test (real output)

Synthetic tree under `.local/addons-analysis/tributepluginmanager/cli-demo`
(a fake `TRIBUTE\Tribute.exe`, a package with one plugin and one `.cak`):

```
python addons/tributepluginmanager/src/plugin_plan.py plan \
  --source .local/addons-analysis/tributepluginmanager/cli-demo/pkg \
  --tribute .local/addons-analysis/tributepluginmanager/cli-demo/TRIBUTE \
  --game .local/addons-analysis/tributepluginmanager/cli-demo/game \
  --state .local/addons-analysis/tributepluginmanager/cli-demo/state/inventory.json
```

```json
{
  "action": "install",
  "name": "Demo Plugin",
  "version": "1.2.0",
  "pluginId": "demo.plugin",
  "ok": true,
  "conflicts": [],
  "operations": [
    { "kind": "mkdir", "dst": "...\\TRIBUTE\\Plugins\\Demo Plugin", "reason": "create folder" },
    { "kind": "copy",  "src": "...\\pkg\\DemoPlugin\\Demo.dll", "dst": "...\\TRIBUTE\\Plugins\\Demo Plugin\\Demo.dll" },
    { "kind": "copy",  "src": "...\\pkg\\DemoPlugin\\plugin.json", "dst": "...\\TRIBUTE\\Plugins\\Demo Plugin\\plugin.json" },
    { "kind": "copy",  "src": "...\\pkg\\mods\\demo.cak", "dst": "...\\game\\mods\\demo.cak" }
  ]
}
```

`install` with the same arguments printed `installed Demo Plugin (4 operations)`;
`list` printed the entry with version `1.2.0` and the plugin folder. `validate`
printed the parsed manifest and `gameFiles: ["mods/demo.cak"]`.

## 5. Interoperability contract worth keeping

* Plugin identity is `plugin.json` `id` when present; `assembly` basename is a
  second identity because the loader cannot load one DLL twice.
* Destination is decided by existing id, not by package name: an update must land
  in the folder the old copy already occupies, otherwise the loader sees two copies.
* TRIBUTE loads only **direct children** of `Plugins`, in name order, and a folder
  there without `plugin.json` is a reported problem — so retirement moves folders
  out rather than deleting them.
* Settings files (`.ini/.cfg/.json/…`) inside the game folder are user data and
  are never overwritten by a package.
* Our state schema is documented in SPEC §7. Their `settings.json` shape is
  compatible in semantics; a future reader can map
  `packages[].{name,source,time,paths,files,plugin_ids,backups,created}` onto ours
  — not implemented here because we do not write to their location.

## 6. Gaps / open questions

1. **TRIBUTE authenticity.** Their check verifies .NET assembly names and type
   names inside `Tribute.dll` / `Tribute.DevKit.dll`. We accept `Tribute.exe` and
   offer `--assume-layout` for synthetic layouts. If the lead wants the stronger
   check, it needs a PE/CLR metadata reader in Aurora (small, testable) — **not**
   their binaries. Proposed follow-up, not blocked.
2. **Archive input.** `.rar`/`.7z` and nested archives are not unpacked. Decision:
   extraction belongs to a separate, separately tested slice; the planner is
   correct for extracted trees and `.zip` contents once extracted by the caller.
3. **Program folders** (plugins that ship a Python/Electron program) are
   deliberately out of scope. Doing it properly needs Python discovery, venv,
   link-file writing and registry writes — a second item, not a silent half-copy.
4. **Live game running check** is not implemented: the vendor does not detect it
   either; failures surface as locked files and now roll back cleanly.

## 7. Lead hand-off (shared files not touched)

* `inventory/addons-decompile/WORK-QUEUE.json`: this item is fine as T1, but the
  note could say *"ships readable Python: plugin package install/detect/order
  model; implement planner, not GUI"*.
* Wiring proposal: expose `plugin_plan.py` from the app as
  "Plugin library → Plan install", and keep `src/` as the single implementation
  (do not duplicate in `animation/tools`).
* If a stronger TRIBUTE check is wanted, add a small CLR-metadata reader to this
  module (assembly name + type-name set) and use it instead of declining; that is
  the one place their behaviour is worth mirroring exactly.

## 8. Rules compliance

* Input read-only; all eight files hashed before use. No writes under
  `D:\Addons-Torip\decompile`.
* No source, strings, assets, icons or binaries copied. The item folder contains
  only Markdown and Python (verified).
* No `.exe`/`.png`/`.ico` in the repository; the executable was PE-classified only.
* Tests and CLI used only synthetic temp trees; no game launch, no writes to
  game/mods/sound/CAK.
* No git operations; only this slug's folder and `.local/addons-analysis/<slug>/`
  were written.

**Next step (owner):** none required. The lead should decide whether to wire the
planner into the app and whether to commission the small CLR-metadata check (§6.1)
or leave the `Tribute.exe` check as the accepted boundary.
