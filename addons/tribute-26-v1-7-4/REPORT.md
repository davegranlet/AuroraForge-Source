# REPORT — `tribute-26-v1-7-4`

**Item:** `tribute-26-v1-7-4` — TRIBUTE 26 v1.7.4 host application.
**Worker:** W26 (implementation), 2026-11-10 (America/New_York).
**Decision:** `implement` — the capability slice is the **BakeMe apply/backup/
restore pipeline** plus the measured `Config.ini` contract (`SPEC.md` §7.1).
The spec's key correction is accepted: **this product has no plugin host**;
no `.dlp`/DevKit/`plugin.json` capability is implemented or implied.

---

## 1. Implementation (W26)

### 1.1 Modules

| File | Role |
|---|---|
| `src/bakeme-pipeline.js` | `validate` / `backup` / `apply` / `restore` / `config` / `handoff`; root resolution, completeness, containment, protected-file refusal |
| `src/bakeme-archive.js` | Minimal ZIP reader/writer for the numbered `.dat` backups (store + deflate, CRC-32 verified, name-safe) |
| `src/cli.js` | JSON CLI, exit codes 0/1/2, `selftest` |

JSFB structure is checked with the existing `animation/tools/aurora-formats/jsfb.js`
reader; there is no second JSFB parser. `cak-foundry` is referenced by `handoff`
as the baker plan target (`cak-foundry/scripts/bake-v93-cli.js`); nothing is
launched.

### 1.2 Commands

```
node src/cli.js validate <root>
node src/cli.js backup <root>
node src/cli.js apply <root> --bake-me <dir> [--allow-new] [--dry-run]
node src/cli.js restore <root> --backup <n> [--dry-run]
node src/cli.js config get <root> [--section <s>] [--key <k>]
node src/cli.js config set <root> --section <s> --key <k> --value <v> [--allow-unknown]
node src/cli.js handoff <root> [--cakeview <path>]   # plan only, never launches
node src/cli.js selftest
```

`<root>` is the TRIBUTE host directory that contains `BakeMe\`, `BACKUP_DATA\VANILLA\`
and `Config.ini`. `apply` treats `<root>` as the destination tree and `--bake-me`
as the overlay; the overlay must live outside the destination tree.

### 1.3 Safety properties implemented and tested

1. **Root resolution fails closed** — missing/non-directory root, missing `BakeMe`,
   missing `BACKUP_DATA\VANILLA` and missing `Config.ini` each produce a distinct
   code (`ROOT_NOT_FOUND`, `BAKEME_NOT_FOUND`, `BACKUP_DATA_NOT_FOUND`, `CONFIG_NOT_FOUND`).
2. **Completeness** — every file under `BACKUP_DATA\VANILLA` must exist under
   `BakeMe` at the same relative path (`MISSING_FROM_BAKEME`); extra BakeMe files
   are reported as warnings, not errors.
3. **Protected file** — `Hide/HideCtrlData.hidelink.jsfb` is refused by `validate`,
   `backup`, `apply` and `restore` (`PROTECTED_FILE_PRESENT`). It is never staged,
   archived or restored.
4. **No symlink following** — links and special files in BakeMe, the overlay or a
   target path are refused (`SYMLINK_NOT_ALLOWED`, `TARGET_SYMLINK`).
5. **Numbered backups** — first free `BACKUP_01..99.dat`; existing files are never
   overwritten (exclusive create); all 99 occupied → `BACKUP_EXHAUSTED` refusal.
   Every backup is read back and its member list verified before success.
6. **Restore** — `1–99` validated (`INVALID_BACKUP_NUMBER`); missing archive →
   `BACKUP_NOT_FOUND`; corrupt archive/truncated ZIP/CRC mismatch → `ARCHIVE_INVALID`;
   a **pre-restore snapshot** (`RESTORE_SNAPSHOT_<UTC>.dat`, inside the root, never a
   01–99 slot) is written before BakeMe is touched; every restored file is verified
   against the archive bytes.
7. **Apply fails closed** — every destination must already exist (`missing` list,
   nothing written) unless `--allow-new`; one missing target writes nothing.
8. **No writes outside the target tree** — the overlay must be outside the target
   (`OVERLAY_INSIDE_TARGET`); every destination is containment-checked (`ESCAPE`);
   temporaries are created next to the destination and renamed; a canary outside the
   target is unchanged and no `.tmp-` files remain.
9. **Config.ini atomic writer** — temp file + rename; unknown sections/keys, comments
   and blank lines preserved; UTF-8 BOM preserved; read-back verified; `LabelColor`
   must be exactly 8 hex digits; unknown section/key rejected unless `--allow-unknown`.
10. **Handoff is plan-only** — prints the cak-foundry bake invocation and the
    configured CakeView path; launches nothing and writes nothing.

### 1.4 Tests

```
node --test addons/tribute-26-v1-7-4/tests/bakeme-archive.test.js \
         addons/tribute-26-v1-7-4/tests/bakeme-pipeline.test.js \
         addons/tribute-26-v1-7-4/tests/cli.test.js
```

Result (2026-11-10, Node v24.18.0):

```
tests 35   pass 35   fail 0   skipped 0   (exit 0)
```

Log: `.local/addons-analysis/tribute-26-v1-7-4/node-test.txt`.

Coverage: archive round-trip (text/binary/empty/large/unicode), CRC and truncation
detection, unsafe/duplicate names; validate success and each failure code; corrupt
JSFB; protected file; backup numbering, no-overwrite, exhaustion, read-back verify;
backup→damage→restore byte parity; pre-restore snapshot content; restore number and
missing-archive refusals; apply byte parity, fail-closed missing target, `--allow-new`,
overlay-inside-target, protected overlay, dry-run, canary outside target and no
temporaries; `isInside` traversal; Config round-trip/BOM/unknown preservation/value
validation/file creation; handoff plan-only; CLI exit codes and selftest.

All fixtures are synthetic and live in `os.tmpdir()`. No game directory, mod slot,
CAK or input-set file is written by any test.

### 1.5 Read-only real-input observation (evidence, not a test)

`validate` was run read-only against the input tree `TRIBUTE 26 v1.7.4\TRIBUTE 26`
(evidence: `.local/addons-analysis/tribute-26-v1-7-4/validate-real-input.json`):

| Metric | Measured |
|---|---:|
| BakeMe files | 64 (63 `.jsfb` + 1 `.sdb`) |
| `BACKUP_DATA/VANILLA` files | 7 |
| Vanilla files missing from BakeMe | 0 |
| BakeMe `.jsfb` valid with `aurora-formats/jsfb` | 63 / 63 |
| Vanilla `.jsfb` valid | 7 / 7 |
| `Config.ini` | absent (only reported error) |

This corrects `RECON.md` §2's "71 JSFB under `BakeMe\`": the measured count is
63 `.jsfb` (64 files total). The missing `Config.ini` is expected — the reference
host creates it at runtime; `validate` reports it as a required file.

## 2. Files written

```
addons/tribute-26-v1-7-4/src/bakeme-pipeline.js
addons/tribute-26-v1-7-4/src/bakeme-archive.js
addons/tribute-26-v1-7-4/src/cli.js
addons/tribute-26-v1-7-4/tests/helpers/make-fixture.js
addons/tribute-26-v1-7-4/tests/bakeme-archive.test.js
addons/tribute-26-v1-7-4/tests/bakeme-pipeline.test.js
addons/tribute-26-v1-7-4/tests/cli.test.js
addons/tribute-26-v1-7-4/REPORT.md
.local/addons-analysis/tribute-26-v1-7-4/validate-real-input.json
.local/addons-analysis/tribute-26-v1-7-4/node-test.txt
```

No binary, asset or input-set file was copied into the repository. No shared file,
queue file, tool tree or other addon folder was modified. `verify-cleanroom.mjs`
reports `clean: no banned artefact found` for this slug.

## 3. Gaps

1. **Reference zip flavour unknown.** The input contains no `BACKUP_<n>.dat`; the
   archive container is this project's own minimal ZIP, not a byte-compatible
   re-implementation of the reference `zip_folder`. Backup numbering, no-overwrite
   and restore semantics match the measured contract.
2. **Reference `apply` destination unresolved** (`SPEC.md` §4.3/§9). This
   implementation defines the destination as an explicit target root and requires
   every destination to exist by default, which is the fail-closed reading of
   "checking every target exists". The reference's `CopyAllJSFBFiles` destination
   (game vs save vs CakeView staging) was not decompiled.
3. **`apply` does not validate overlay JSFB by default.** `validate` performs the
   structural JSFB check; `apply` is a file-level stage. A future flag could reuse
   `aurora-formats/jsfb` to refuse corrupt overlays.
4. **`handoff` is plan-only.** It names the cak-foundry bake CLI and the configured
   CakeView path but does not launch either; the owner runs the bake.
5. **`entVicConfig.dat` (`T26F`) and `[CTV]` remain opaque/unknown** (SPEC §9); they
   are neither parsed nor written.
6. **Runtime acceptance untested** (offline item; no game launch, no staging).

## 4. Lead hand-off (3-Series only)

* Wire `src/bakeme-pipeline.js` into the 3.0.x app as the BakeMe pipeline service
  and `src/cli.js` as its CLI. All inputs are explicit; every write is contained.
* Keep `validate` as the intake gate (it reuses `aurora-formats/jsfb` and fails
  closed on missing vanilla files, corrupt JSFB and the protected entitlement file).
* `apply` defaults to in-place replacement only; `--allow-new` is the explicit
  opt-in for creating missing destinations. Confirm that matches the intended
  3-Series behaviour before staging anything.
* Do not ship any BakeMe content, `.jsfb`, `.sdb` or `.dat` archive; the module and
  synthetic tests are the deliverable.

**Next step (owner):** none required. The pipeline is implemented and proven
offline; the only decision is whether the default strict `apply` (no new files)
is the intended 3-Series policy.
