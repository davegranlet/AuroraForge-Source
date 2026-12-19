# REPORT — `tribute-remastered-v2-0-0`

**Item:** `tribute-remastered-v2-0-0` (T3, `decompile-native-app`)
**Decision:** implement (capability slice from SPEC §5: read-only install/overlay
contract tooling; no UI, no game writes).
**Implementation worker:** W27, 2026-11-10 (America/New_York)
**Spec author:** W21 (`SPEC.md`, 2026-11-10). Implementation is cleanroom from the
specification and the evidence under `.local/addons-analysis/tribute-remastered-v2-0-0/`.

---

## Implementation (W27)

Three read-only modules plus a CLI, under `src/`. No module writes, spawns, loads an
assembly or touches the game; `src/bakeme-tree.js` contains no write call at all.

### `src/bakeme-tree.js`

* `resolveRoot(candidate)` mirrors `RosterService.MapCoreToRoot`: a directory named
  `TCore` (case-insensitive) whose parent contains `Tribute.exe` maps to that parent;
  anything else is returned unchanged. Reparse points (symlinks/junctions) on the
  path, its parent or the launcher abort the mapping. Returns the decision
  (`mapped`, `reason`) so the CLI can report why a root was rejected.
* Required-file set: the measured subset
  `BakeMe/Roster/CharProfileTable.jsfb` and `BakeMe/Roster/LocationsData.jsfb`
  (SPEC §3.1). The complete native `TR_CheckBakeMeFiles` list was not recovered
  (SPEC §8), so the set is labelled `requiredSource: "measured-subset"` and can be
  replaced with `options.requiredFiles`. The report also checks the 24 measured
  top-level BakeMe areas (SPEC §3.1).
* `BACKUP_DATA/VANILLA` comparison: all seven pristine files (SPEC §3.2) are checked
  for presence, size, existence of the `BakeMe/` counterpart and byte equality with
  it. `missing` and `modified` lists expose restore state without restoring.
* `Config.ini` parsing mirrors `TributeSettings.Read` (trim, `#`/`;`/`//` comments,
  `[section]`, first-`=` split, Ordinal sections/keys, last duplicate wins) and the
  six-language normalisation (`ENG` fallback). Absent `Config.ini` is reported, not
  treated as an error (the shipped tree has none; SPEC §1.2). The AppData migration
  source and `cakeview.path` fallback are deliberately not read: machine-local and
  outside an offline auditor.
* `auditBakemeTree()` emits the JSON report: `ok`/`overlayOk`, root decision, BakeMe
  state, vanilla state, config state, optional Plugins catalog summary and a flat
  `problems` list. Plugins are validated through `tribute-plugin-manifest.js`.

### `src/tribute-plugin-manifest.js`

* `parseJsonLenient()` emulates the host's `System.Text.Json` options:
  `PropertyNameCaseInsensitive`, `ReadCommentHandling.Skip`, `AllowTrailingCommas`,
  UTF-8 BOM tolerated. A separate token scan applies the host's type rules (`api`
  must be an integer literal — `1.0` and `"1"` are rejected; `enabled` must be
  `true`/`false`/`null`; the other fields must be strings). A literal `null`
  document is "empty"; an empty file is "could not be read", matching the host.
* `validatePluginFolder()` implements the measured validation order (SPEC §2.2):
  read/parse → `enabled:false` silent skip → `api != 1` → blank `assembly`/`entry`
  → path containment → file exists → entry check. Problem strings are the measured
  host strings. Path containment rejects rooted, UNC and `..`-escaping paths.
* Host-assembly refusal: the resolved assembly must not equal a host binary. The
  default host set is `<root>/TCore/*.{dll,exe}` (root derived from
  `<root>/Plugins/<folder>`); an explicit array (including `[]`) overrides it.
* `probeDotNetAssembly()` is the "cheaply checkable" entry check: it parses the PE
  headers, the CLR data directory, the CLI header and the metadata `#Strings` heap,
  and reports whether the entry type name is present. It never loads or executes the
  assembly. Because metadata stores namespaces and simple names as separate heap
  strings, the check accepts the fully qualified name or the simple name; a miss is
  only reported when neither exists. `referencesDevKit` reports the presence of the
  `ITributePlugin` heap string. This is a heuristic, labelled as such — it cannot
  prove interface assignment.
* `validatePluginCatalog()` mirrors the discovery contract (SPEC §2.1): missing
  `Plugins` folder = empty catalog with no problems; immediate subdirectories in
  `OrdinalIgnoreCase` name order; a folder without `plugin.json` is a problem.

### `src/cakeview-invocation.js`

* `buildBakeInvocation()` builds the measured CakeView plan (SPEC §3.4):
  `fileName = CakeviewPath`, `arguments = "<root>\<folder with />" "<name>" 3 0x99`,
  `workingDirectory = <root>`, `useShellExecute = false`. It returns the exact host
  argument string plus a shell-free `argv` array (`[folder, name, "3", "0x99"]`).
* It refuses blank `root`/`exe`/`folder`/`name` (the host's `TryBuildStartInfo`
  rule) and, by default, missing paths (root directory, CakeView executable, bake
  folder) — an Aurora-side safety gate the host does not apply. `checkPaths:false`
  mirrors the host's blank-only rule. A rooted folder that escapes the root is built
  but warned about; a name containing quotes or line breaks is refused.

### CLI (`src/cli.js`)

```
node src/cli.js audit --root <path> [--required <rel>]... [--no-plugin-check]
node src/cli.js validate-plugin --folder <path> [--no-entry-check]
node src/cli.js validate-catalog --root <path> [--no-entry-check]
node src/cli.js bake-plan --root <path> --folder <path> --name <name> [--exe <path>] [--no-path-check]
```

JSON on stdout; exit 0 ok, 1 validation/refusal, 2 usage/IO. `bake-plan` resolves
`CakeviewPath` from `Config.ini` when `--exe` is omitted and refuses when it is
blank (the host raises `BakeFailed`).

---

## Tests

Command (from `C:\nt100-codebasemain`):

```
node --test "addons/tribute-remastered-v2-0-0/tests/*.test.js"
```

Result: **42 tests, 42 pass, 0 fail, 2 skipped** without `AURORA_ADDONS_INPUT`
(the two real-input tests). With `AURORA_ADDONS_INPUT=D:\Addons-Torip\decompile`:
**42 pass, 0 fail, 0 skipped**. Evidence: `.local/addons-analysis/tribute-remastered-v2-0-0/w27-implementation-evidence.md`.

Coverage: root mapping (including junction/reparse refusal), Config.ini parsing and
language normalisation, the seven-file vanilla set (missing/modified/identical),
required-file and area checks, a before/after snapshot test proving the audit never
writes, manifest lenient parsing and type rules, all measured problem strings,
`enabled:false` silent skip, traversal/UNC/absolute rejection, missing assembly,
entry-present/entry-absent metadata probing, non-.NET assemblies, host-assembly
refusal, catalog ordering, the exact CakeView argument string and argv, path
refusals, and all three CLI commands end to end. Fixtures are synthetic text trees
plus an in-memory minimal PE builder; no binary or asset is committed.

Real-input checks (env-gated): the full audit of the shipped install root reports
`ok: true`, 68 BakeMe files, all 24 areas, 7/7 vanilla files byte-identical to their
BakeMe counterparts, no `Config.ini`, no `Plugins` folder; the metadata probe finds
`Tribute.DevKit.ITributePlugin` in the real `TCore\Tribute.DevKit.dll` and rejects
`Tribute.DevKit.NoSuchType`.

---

## What the auditors catch

* A wrong install root: `BakeMe` missing, a `TCore` path without a launcher beside
  it, or a reparse-point shortcut masquerading as the install root.
* Missing required BakeMe files (measured subset; extendable), missing top-level
  areas, and a missing/partial `BACKUP_DATA/VANILLA` set.
* Vanilla drift: BakeMe files that no longer match their pristine snapshot
  (`modified`), i.e. the state "restore vanilla" would change.
* Config schema problems and unsupported language values (normalised, not fatal).
* Plugin manifest defects: missing/unreadable/empty `plugin.json`, unsupported
  `api`, blank `assembly`/`entry`, traversal/absolute/UNC assembly paths, missing
  assembly files, non-.NET assemblies, an entry type absent from the assembly
  metadata, and use of a host binary as the plugin assembly. `enabled:false` is
  reported as a silent skip, not a problem.
* A CakeView bake plan pointing at a missing root, executable or folder, or a
  manifest-supplied `CakeviewPath` that is blank.

## Gaps and unknowns

* The full `TR_CheckBakeMeFiles` required-file list is native-only and was not
  recovered (SPEC §8). The default required set is the measured two-file subset;
  pass `options.requiredFiles` when the full list is known.
* The entry check is a metadata-string heuristic. It can miss a type whose name is
  only present as a nested/generic metadata name, and it cannot prove
  `ITributePlugin` assignment. The authoritative check remains the host's
  `GetType` + `IsAssignableFrom` at load time.
* Reparse-point detection uses Node's `lstat`/`readlink`, which cover symlinks and
  Windows junctions; other reparse tags without a link target are not detected
  without a native helper.
* The AppData `Config.ini` migration source and `cakeview.path` fallback are not
  read (machine-local, offline scope).
* The meaning of the CakeView arguments `3` and `0x99` is not decoded (SPEC §8);
  they are reproduced verbatim as measured.
* No runtime/game-launch verification was performed or is possible offline. This
  report covers structural validity only, not source fidelity or archive integrity.

## Cleanroom and rules

* Read-only input; no file under the input root was written, moved or executed.
* No source, string table, resource, icon, translation, asset or binary from the
  input set was copied into `src/` or `tests/`. Short diagnostic strings and the
  CakeView argv are contract literals quoted from `SPEC.md` as evidence.
* No `.dll`, `.exe`, `.jsfb`, `.sdb` or other binary/asset from the input set is
  present in the item tree; the PE used in tests is generated in memory.
* No game launch, no writes to the installed game/mods/CAK slot, no git operations.
* 3-Series only: this is new capability in the addons programme; it proposes no
  2-Series change and touches no 2-Series code or updater channel.
* `addons/_tools/verify-cleanroom.mjs tribute-remastered-v2-0-0`: clean, 4/4 docs.

## Next step (owner)

None required for this worker's scope. The lead can review `src/`, `tests/` and this
report and mark the queue item `done`; if the full native required-file list is ever
recovered, pass it as `options.requiredFiles` and extend the test fixture.
