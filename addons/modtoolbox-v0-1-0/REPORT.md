# REPORT — `modtoolbox-v0-1-0`

**Stage: `spec-ready`.** Specification only, per handoff §2.3 (a different agent implements T2 items).
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)

---

## 1. What was delivered

| File | Contents |
|---|---|
| `RECON.md` | files and hashes, hosting, the complete `ITributeHost` surface used, type map, dead code |
| `SPEC.md` | the three capabilities as rules, the 15 health-check conditions, the mod-set and save flows, the constraints list, what Aurora does instead, non-goals, unknowns |
| `PROVENANCE.md` | what was read, what was learned, nothing copied |
| `REPORT.md` | this file |

**No `src/`, no `tests/`** — deliberately. The implementation is the next agent's task.

## 2. The tool in one paragraph

A TRIBUTE plugin with three tabs. **Mod Sets** turns mods on and off by moving `.cak` files between
`<game>\mods` and `<game>\mods_off` (the folder *is* the state), saves a selection as a named set,
undoes the last switch from a `last_switch.json` record, and reports files claimed by more than one
`BakeMe` folder. **Health Check** scans roster, character maps, attires, GFX, entrances and teams
through Tribute's DevKit and lists 15 kinds of breakage in three severities, applying the ticked ones
inside one batch with one bake, re-validating each row's id before mutating it. **Universe Saves**
snapshots one Universe save slot to a file beside the plugin and puts any snapshot back, taking an
automatic snapshot first.

## 3. What the implementer needs that is easy to miss

1. **The plugin parses no game file.** Every structural fact is a DevKit object; two id families are
   read out of the row `Display` strings (`"Template ID:"`, `"Music ID:"`). That is why Aurora's
   version must be built on our own readers, not on a port of this code.
2. **Index-based fixes must re-read the row and compare the id** before mutating (map rows, GFX stars,
   teams). The reference does this and it is the difference between fixing and corrupting.
3. **The model-folder check has a bail-out** (>4 folders and >half unmatched → skip with a note).
   Without it, every folder is reported.
4. **Apply is not transactional** and refuses while the game runs; `0` is the "none" sentinel
   everywhere, while `MappedSlot < 0` (not 0) means unmapped.
5. The full constraints list is SPEC §7 (ten items, each with the failure it prevents).

## 4. What Aurora should build, in order

1. **Mod-set model + clash detector** — pure filesystem/manifest work, reusing
   `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_manifest.*`; highest test value per hour and
   it composes with the loader we already own.
2. **Universe save snapshot/restore** — `animation/tools/aurora-formats/gamesave.js` already parses
   the TCAW header and exposes `slotId`; only the copy/restore flow is new.
3. **Lint rules** — one rule per fixture, reusing `aurora-formats/{jsfb,sdb,tdb,mtls,ycl,propmaps,inst}.js`.

The offline tests each of those needs are named in SPEC §8.

## 5. Non-goals (SPEC §9)

WPF UI, installer, `Sheet`/`SheetCache`/`WikiPage` (dead code in this build), hosting or shipping
their assembly. Any UI for this belongs to the **3-Series**; the 2-Series is bug-fix-only per the
owner decision of 2026-11-09.

## 6. Unknowns carried into the spec

`Display` string formats, `HashAssetPath`'s algorithm, the meaning of default template ids 100/124,
and whether `GfxId >= 13000` is the intended "custom" threshold — each with the evidence that would
close it (SPEC §10). None of them blocks the first two slices.

## 7. Files written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md` in `addons/modtoolbox-v0-1-0/`, plus the
decompiled evidence under `.local/addons-analysis/modtoolbox-v0-1-0/ilspy/`. No binary from the input
set is in the repository; no shared file was modified.

---

## 8. Implementation (W28)

**Status: implemented and offline-tested.** The specification above is unchanged; this section is
the implementation record. Date: 2026-11-10 (America/New_York).

### 8.1 Modules

| File | Contents |
|---|---|
| `src/names.js` | `norm` / `base` roster-name normalisation (SPEC §7.10) |
| `src/modsets.js` | strict loader-compatible manifest/selection readers, package discovery, effective load order, pure plan builder, clash detector |
| `src/apply.js` | process-name game check, path containment, atomic writes with backup/rollback, baseline re-read, journal and undo |
| `src/gamesave-snapshot.js` | save snapshot, hash manifest, verify, restore (uses `aurora-formats/gamesave.js`) |
| `src/lint.js` | the 15 finding conditions over plain rows, plus guarded index removal and the descending-order batch fixer |
| `tests/{modsets,apply,gamesave-snapshot,lint}.test.js` | 45 tests |

### 8.2 Clash and ordering rule

Aurora's mod-set model is the loader's own state, not the reference tool's `mods`/`mods_off`
folders. A set is a map of package name → enabled. Applying it writes
`<game>/mods/manifest.json` (`cakOrder`, `packageOrder`) and `<game>/mods/mod-selection.json`;
nothing is moved. Effective load order, taken from
`loaders/Secure-DataCtrlLink-WWE2K26/src/shared/{mod_manifest,mod_selection}.cpp`:

1. manifest `cakOrder` entries that exist and are enabled;
2. CAKs in `mods/` but not listed, sorted by name (auto-enabled unless disabled in the selection);
3. custom packages: only manifest `packageOrder` entries that exist and are enabled.

A clash is one lower-case path key claimed by two or more enabled packages. Folder packages are
keyed by their relative POSIX paths; CAK packages by the reader's resolved virtual paths. The
winner is the claimant latest in effective order, because later mounts replace earlier ones.

### 8.3 Safety properties (implemented and tested)

- Apply refuses while any process name, spaces removed and case-insensitive, contains `WWE2K26`.
- Apply re-reads both state files at apply time and compares SHA-256 with the plan baseline; a
  changed or newly appeared file aborts.
- Writes stay inside the explicit game directory; `..` escapes and symlinked components are
  refused. Snapshot restore refuses any target outside its allowed root.
- Backups are taken before overwrite and a failing write rolls back the earlier one.
- Rows whose state is unchanged are not rewritten (`plan.noop`); set entries naming unknown
  packages are reported, not applied.
- Lint fixes re-read the row at its old index and compare the identity field before splicing; a
  shifted list throws `… changed - check again` instead of deleting the wrong row.
- No region or registry writes; no game launch; no writes to the installed game, `mods`, `sound`
  or CAK slot. Tests use temporary directories only.

### 8.4 Tests

```powershell
node --test "addons/modtoolbox-v0-1-0/tests/*.test.js"
# tests 45 · pass 44 · fail 0 · skipped 1
```

The one skip is the real-CAK resolver test, gated on `AURORA_MODTOOLBOX_TEST_CAK`; no `.cak`
fixture is kept in the repository. `node addons/_tools/verify-cleanroom.mjs modtoolbox-v0-1-0`
reports `clean: no banned artefact found`.

### 8.5 Gaps

- The default CAK path resolver is exercised only against folder trees and an injected resolver
  in tests; a real archive would close that gap.
- The lint rules run on plain row objects. Binding them to the real JSFB/SDB/TDB tables is not
  done here; the required field names are documented in `src/lint.js`.
- `HashAssetPath`/`HashFiles` stay caller-supplied: rules 8 and 9 accept pre-hashed sets and
  skip with a Note when none are supplied (SPEC §7.9).
- The SPEC §10 unknowns (`Display` string formats, `HashAssetPath`, ids 100/124, `GfxId >= 13000`)
  remain open; none of them blocked the implemented slices.
- 3-Series only; no 2-Series change is proposed.

### 8.6 Files written by this implementation

`src/names.js`, `src/modsets.js`, `src/apply.js`, `src/gamesave-snapshot.js`, `src/lint.js`,
`tests/modsets.test.js`, `tests/apply.test.js`, `tests/gamesave-snapshot.test.js`,
`tests/lint.test.js`, plus `.local/addons-analysis/modtoolbox-v0-1-0/W28-IMPLEMENTATION-NOTES.md`.
No shared file outside this item was modified; no binary or asset from the input set was copied.
