# SPEC — TRIBUTE plugin package inventory and install planning

**Item:** `tributepluginmanager`
**Spec author:** W1, 2026-11-09
**Evidence:** the three readable Python modules, the README, and measurements of the
package rules they implement (see `RECON.md` / `PROVENANCE.md`). This describes the
behaviour we own; it is not a transcription of their code.

---

## 1. What the capability is

A manager that takes a downloaded package — `.zip`/`.rar`/`.7z`, an unpacked folder,
or a loose `.cak` / `.dlp` — and installs it into one of two places:

* a **TRIBUTE Remastered** folder → `Plugins\<folder>\` for a plugin,
* a **WWE 2K26** folder → `mods\` or `plugins\` for game content,

then keeps enough state to list and uninstall exactly what it put there. Aurora's
version is an inventory/planning engine and CLI; it never drives a GUI and never
runs a package's own installer scripts.

## 2. Package classification (measured rules)

The whole extracted tree is searched, at any depth (the vendor caps recursion at 24
levels). Junctions:

| Found | Destination |
|---|---|
| a folder containing `plugin.json` | `<TRIBUTE>\Plugins\<name>\`; do not descend into it |
| a folder named `mods` | its children → `<game>\mods\<child>` |
| a folder named `plugins` | its children → `<game>\plugins\<child>` |
| any other `.cak` file | `<game>\mods\<name>` |
| any other `.dlp` file | `<game>\plugins\<name>` |
| a folder named after a loose `.dlp`/`.cak` stem | travels with that file |
| siblings named `<stem>.<ext>` | companions of that loose file (settings/ini/json…) |

Junk is skipped everywhere: `__MACOSX`, `.DS_Store`, `thumbs.db`, `desktop.ini`.
Runtime junk is never installed: `*.log`, `*.log.*`, `*.bak`, `*.old`, `*.tmp`,
`*.pid`, `*.lock`, and names containing `.old_`.

Ordering rule: destinations are de-duplicated, first plan entry wins.

A single outer wrapper folder is unwrapped first (unless it directly holds
`plugin.json`, `mods` or `plugins`), so a package zipped as `MyMod-v1\MyMod\…`
classifies the same as one zipped flat.

### 2.1 Loose `.cak` / `.dlp`

A loose file is installed by basename next to its companions: every sibling file
with the same stem and a different extension (except another `.cak`/`.dlp`) and a
sibling folder with exactly the stem name. This mirrors the vendor's `companions`
rule. `.cak` → `mods`, `.dlp` → `plugins`.

## 3. `plugin.json` contract (TRIBUTE Dev Kit API 1)

This is the interoperability contract worth specifying. Parsing is case-insensitive
for keys; `//`, `/* */` comments and trailing commas are tolerated (TRIBUTE does);
files may start with a UTF-8 BOM.

Validation rules, all reproduced as plan-time errors:

| Field | Rule |
|---|---|
| `enabled` | absent or true; `false` means TRIBUTE skips the plugin → treated as a problem |
| `api` | must be the integer `1`; booleans and other numbers are rejected |
| `assembly` | required; must be a relative path that stays inside the plugin folder; must exist; basename must not be `Tribute.DevKit.dll` |
| `entry` | required, non-empty |
| `name`, `version`, `id` | optional; `id` is what the vendor's manager uses for duplicate detection (`version` for updates) |

`id` is *optional* in the contract but is the only stable identity across versions.
When absent we fall back to the folder name, and additionally treat the assembly
filename as an identity for duplicate detection (TRIBUTE cannot load the same DLL
twice in one load context).

## 4. Destination resolution

Given the manifest id (`pid`), assembly basename (`asm`) and the wanted folder name:

1. **Exact folder** (package asks for a specific `Plugins\<name>`): use it; if it
   already holds a plugin.json for a *different* id and assembly → refuse with
   "already holds a different plugin".
2. Otherwise, if a plugin with the same `pid` already exists in `Plugins\<x>`,
   install over that folder (prefer the one whose folder name equals the wanted
   name). This is how updates replace instead of duplicating.
3. Otherwise use `Plugins\<wanted>`; while that name is taken by another plugin,
   append ` (2)`, ` (3)`, …
4. Two plugin folders from the *same* package that resolve to one destination get a
   suffixed name for the second.
5. After installing, other folders in `Plugins` with the same id **or** the same
   assembly filename are *retired*: moved to `<TRIBUTE>\Plugins (retired by Aurora)\<name> <timestamp>`
   (a folder of ours, so it can never be mistaken for an installed plugin).
   If the move fails (folder open), rename its `plugin.json` to
   `plugin.json.old_<stamp>`; if that also fails, report it.

## 5. Conflict and validation model

The planner refuses to write until all of these hold:

* target TRIBUTE folder exists and is a directory (their manager additionally
  proves the install by reading .NET assembly names out of `Tribute.dll` and
  `Tribute.DevKit.dll`; we cannot do that without their binaries, so we accept an
  explicit `--assume-layout` and otherwise require `Tribute.exe`);
* every plugin manifest in the package passes §3, including path containment;
* when the package contains game files, a game folder is supplied and exists;
* the destination is not an existing *file* where a folder is required;
* `version` downgrade is refused unless `--allow-downgrade` (upgrade and equal
  versions are allowed; equal means "reinstall");
* duplicate assembly (same DLL filename, different id) is reported as a conflict
  unless `--replace-duplicate`.

Read-only destinations are detected where the platform exposes it, but the final
authority is the copy: a failed write rolls the whole plan back and reports the
failing path.

## 6. What an install plan contains

Operations are ordered so that a partial run can always be undone:

1. `mkdir` for each folder that will be created;
2. `backup` for every existing destination file the package will replace, unless
   the file is identical or was installed by the same package (owned);
3. `copy` for each file; a package file that is byte-identical to the destination
   is skipped;
4. `retire` for duplicate plugin folders;
5. `delete` for files the previous version installed that the new version no longer
   contains (and only those);
6. `state` — the new inventory entry, written last.

Settings preservation: an existing `.ini/.cfg/.json/.toml/.yaml/.yml/.conf/.xml`
inside the game folder is **not** overwritten by a package's copy (the user's
settings win); it is still recorded so uninstall can remove a file the package
itself installed earlier.

Folders that existed before are never removed wholesale: uninstall removes only the
files the package recorded. Folders created by the install are removed if empty.

## 7. State / manifest (our format)

`state.json`, UTF-8, atomic replace, versioned:

```json
{
  "schema": "aurora.plugin-inventory/1",
  "tribute_dir": "...",
  "game_dir": "...",
  "packages": [
    {
      "name": "My Plugin", "version": "1.2.0", "plugin_id": "my.plugin",
      "source": "...", "installed_at": "2026-11-09 14:00",
      "paths": ["...\\Plugins\\MyPlugin", "...\\mods\\x.cak"],
      "files": {"...\\Plugins\\MyPlugin": ["plugin.json", "MyPlugin.dll"]},
      "backups": {"...\\mods\\x.cak": "<backup dir>\\C\\...\\x.cak"},
      "created": ["...\\Plugins\\MyPlugin"]
    }
  ]
}
```

The vendor's equivalent (`%APPDATA%\TributePluginManager\settings.json`) stores the
same facts under `packages[]` with keys `name, source, time, paths, cleanup, files,
plugin_ids, program_dir, program_owned, program_files, backups, created`. We adopt
the semantics, not the exact keys; `schema` makes ours versioned. Reading their
file is possible by mapping those keys (documented in `REPORT.md` as a follow-up),
but this item does not write their location.

## 8. Uninstall model

* For each recorded path: if it is a folder this install created → remove it whole;
  if it was pre-existing → remove only the recorded relative files, then prune
  empty subfolders but keep the top folder.
* Remove recorded stale/companion files only if they still exist.
* Restore every backup over its destination, then delete the backup copy.
* Drop the state entry only when nothing failed; otherwise keep it and return the
  failed paths so a retry is possible.
* Program folders are out of scope for this item (the vendor's "plugin with a
  program" model is documented in §10 but not implemented).

## 9. Failure modes and expected behaviour

| Situation | Plan | Apply |
|---|---|---|
| target folder missing | error, no ops | refused |
| plugin.json invalid | error naming the field | refused |
| assembly outside plugin folder | error (path containment) | refused |
| two packages ship the same plugin id | second plan retires the first | retire op runs before copy |
| same assembly name, different id | conflict; `--replace-duplicate` overrides | retire the other folder |
| downgrade | conflict unless `--allow-downgrade` | refused |
| destination file read-only / locked | plan succeeds (op listed) | copy fails → full rollback, error names the path |
| destination is a file where a folder is required | error at plan time | refused |
| package contains game files but no game folder | error | refused |
| previous version's file removed in new version | `delete` op | removed after copies |
| identical file already present | copy skipped | no write |
| uninstall with a file locked | plan lists it | skips it, keeps state, returns failure |

Rollback contract: on any `apply` error, every completed operation is reversed in
reverse order — copied files removed (unless a backup restores the original),
retired folders moved back, created folders removed, state untouched.

## 10. Explicit non-goals (declined)

* **Blender/GUI panels, banner placement, clipboard** — presentation only.
* **The vendor's .NET proof-of-install** (`Tribute.dll` / `Tribute.DevKit.dll`
  metadata inspection to confirm the folder is genuine TRIBUTE). We require
  `Tribute.exe` and an explicit opt-out; forging authenticity checks is not needed
  for an install planner and would couple us to their binaries.
* **Running package setup scripts, creating Python virtualenvs, pip installs,
  writing HKCU registry values, unpacking `.rar`/`.7z` with third-party tools.**
  Our planner consumes an already-extracted tree; archive extraction remains the
  caller's job (or a later, separately tested slice).
* **Program-folder management for plugins that ship a program** (the vendor's
  `program_dir` / `program_files` / link-file model). Documented above; not
  implemented in this item because it needs a program lifecycle (Python discovery,
  venv, link files) that has no consumer in Aurora yet.
