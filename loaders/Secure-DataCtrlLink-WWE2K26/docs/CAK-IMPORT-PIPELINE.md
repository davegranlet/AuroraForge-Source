# CAK Import Pipeline — Scanner stage

Status: design of record for the import stage; the scanner implementation is
`animation/tools/cak-import-scan.js` with fixtures in
`animation/tools/cak-import-scan.test.js`.

The import pipeline turns "a user dropped a CAK somewhere" into "the loader
mounts exactly the archives that are structurally sound, in a stable order".
It runs in three stages and the stages are deliberately separate:

1. **Scan** (this document) — read-only inspection of `<game>\import\*.cak`,
   validation, and a proposed manifest.
2. **Stage** — copy accepted archives into `mods\` (needs owner authorization
   per the standing rules; out of scope here).
3. **Mount** — the loader's own startup mount of `mods\*.cak` (out of scope).

The scanner never mounts, never deletes, never copies payloads and never writes
outside `<game>\mods\`. It only produces two JSON files.

## Scanner

### Inputs and outputs

| Item | Value |
|---|---|
| Command | `node animation/tools/cak-import-scan.js <gameDir> [--dry-run] [--json]` |
| Optional flags | `--import-dir <path>` (default `<gameDir>\import`), `--confirm-staging` |
| Reads | `<gameDir>\import\*.cak` (direct children only, case-insensitive extension) |
| Reads | `<gameDir>\mods\manifest.imported.json` (merge base, if present) |
| Writes | `<gameDir>\mods\manifest.imported.json` — same schema as `manifest.json` |
| Writes | `<gameDir>\mods\import-scan-report.json` — accepts, rejects, reasons |
| Never writes | everywhere else; no payload copy, no delete, no mount |

`--dry-run` performs the full scan and merge and prints the result, but writes
nothing. `--json` prints the machine-readable result instead of a summary.
Because writing into a live install's `mods\` is a staging action, the scanner
refuses to write when `gameDir` looks like a real WWE 2K26 install
(`DataCtrlLink.log` or `WWE2K26_x64.exe` present) unless `--confirm-staging`
is passed; `--dry-run` always works.

The scanner refuses to run at all while the game process
`WWE2K26_x64.exe` is running (process-name check via `tasklist`; no hooks, no
file locks). Running it mid-session is pointless — CAKs mount at startup — and
it risks the loader re-reading a manifest that is being edited.

### What a valid WWE 2K26 CAK is

This is the loader's own contract (`src/shared/cak_validator.cpp`,
`validate_cak`), not a new interpretation. A 2K26 archive is a *protected FDIR
v9* container:

* **Magic / version.** The first 8 bytes are exactly
  `46 44 49 52 09 09 00 81` — ASCII `FDIR`, then version `9.9`, then flag bytes
  `0x00 0x81`.
* **Size.** At least 92 bytes and at most 8 GiB. 92 = 8-byte prefix + 84-byte
  encrypted catalog header.
* **Catalog header.** The 84 bytes at offset 8 are a stateful 32-bit encoding of
  21 little-endian `uint32` words. Word layout used for validation:

  | Word | Meaning | Redundancy that must hold |
  |---|---|---|
  | 0 | file count | `<= 2,000,000` |
  | 1 | folder count | `<= 1,000,000` |
  | 3 | folder-hash table size | `= word1 * 12` |
  | 5 | folder-hash table offset | `>= 92` |
  | 6 | file-hash table size | `= word0 * 12` |
  | 8 | file-hash table offset | `= offset5 + size5` |
  | 9, 11 | file table size, offset | tables contiguous |
  | 12, 14 | folder table size, offset | tables contiguous |
  | 15, 17 | string table size, offset | tables contiguous |
  | 20 | payload start | `<= archive size` |

  The five tables must be contiguous, start at or after byte 92 and end inside
  the file. Those redundancies are what makes the encoding self-checking.
* **Key.** A per-archive 32-bit key. The loader recovers it by trying
  `count = 0..2,000,000`, deriving `key = keyFromFirstMask(headerWord0 ^ count)`
  and accepting the first key whose decoded header has `word0 == count` and
  passes every redundancy above. Recovery succeeds on every genuine 2K26 CAK and
  is how the scanner reports a key without knowing the file's provenance.
* **Tables.** Hash tables are 12 bytes per record (16-hex-char hash + `int32`
  index); file records are `34 + 5 * chunkCount` bytes; folder records are
  `20 + 4 * (childCount + fileCount)` bytes; the string table is itself
  encoded *and* obfuscated, so it is decoded in two passes.
* **Basename.** One direct-child filename ending `.cak`, with no `/`, `\` or
  `:`. The basename participates in native key derivation, so a mounted
  archive must keep the exact name it was baked under. The scanner never
  renames.

The scanner reuses `cak-foundry/electron/cak-reader.js` (via
`animation/tools/aurora-formats/cak.js`) for all decoding. There is no second
parser, and no second opinion on the format.

### Valid *for mounting*

Structural validity is necessary but not sufficient. The scanner calls an
archive mountable when **all** of these hold:

1. The file is a regular, non-symlink direct child of `import\` named `*.cak`.
2. The loader contract above is satisfied (magic, size, header, tables).
3. The catalog lists at least one file entry (`word0 >= 1`).
4. At least one file entry's payload lies physically inside this archive.
   Archives whose entries are all catalog-only references to bytes stored
   elsewhere cannot be mounted as a standalone mod.
5. Adding it keeps the merged manifest inside the loader's limits: at most
   **32** `cakOrder` entries and **16** `packageOrder` entries, each name
   unique case-insensitively, `cakOrder` entries ending `.cak`, `packageOrder`
   entries matching `Custom*.pck`.

Folder count is validated as part of the header (it is redundant with the
folder-hash table size), so a CAK with zero folders cannot pass: `word1 = 0`
forces zero-length folder tables, which the reader accepts only for the
degenerate empty catalog that rule 3 already rejects.

### Rejection classes

Each rejection is reported with two codes: `scanCode`, the scanner's own class
from the table below (which the loader would also refuse, or which this
pipeline declines to list), and `code`, the shared UI vocabulary from
`animation/tools/cak-import-fixes.js`. The classifier's answer is stored on the
entry as `code`, `plain`, `fixable`, `fix` and `why`, so the UI never
recomputes it.

| scanCode | Class | Plain-language reason |
|---|---|---|
| `unreadable` | structural | The file could not be opened or measured — permissions, a lock, or a vanished file. |
| `not-a-regular-file` | structural | A directory or link is using a `.cak` name. The loader requires a regular file. |
| `too-small` | structural | Smaller than 92 bytes, so it cannot even hold the encrypted catalog header — usually an interrupted copy. |
| `too-large` | structural | Larger than 8 GiB, past the archive size the loader will accept. |
| `bad-magic` | structural | The first bytes are not `FDIR`. This is a renamed ZIP/7z, a non-CAK file, or a corrupted header — not a WWE 2K26 archive. |
| `unsupported-version` | structural | `FDIR` is present but the version is not `9.9` — a WWE 2K25/2K19 archive, or a CAK from another tool. It cannot be mounted by this loader. |
| `catalog-unreadable` | structural | No key reproduces a self-consistent catalog header. Truncated header, damaged encoding, or a splice of two files. |
| `catalog-structure` | structural | The header is consistent but a table inside is not: a record points before the payload area, past the end of the file, or names an out-of-range folder/string. The loader would read garbage. |
| `empty-archive` | policy | Structurally fine but lists zero files, so mounting it does nothing. |
| `no-local-payload` | policy | Every entry points at bytes outside this file. It needs companion files the import stage does not provide. |
| `already-listed` | policy | Already present in `manifest.imported.json` (case-insensitive). Not an error; it is skipped so the order stays stable. |
| `limit-exceeded` | policy | Adding it would exceed the loader's 32-CAK manifest limit. |
| `duplicate-name` | policy | Two archives in `import\` resolve to the same manifest name (case-insensitive). Only the first is listed. |

Run-level refusals (nothing is scanned or written):

| Code | Reason |
|---|---|
| `game-running` | `WWE2K26_x64.exe` is running. Archives mount only at startup; close the game first. |
| `protected-install` | The target looks like a real install and `--confirm-staging` was not passed. Staging is a separately authorized action. |
| `import-missing` | `<gameDir>\import` does not exist. Create it and place the `*.cak` files there. |
| `manifest-invalid` | The existing `manifest.imported.json` is not schema version 1 with valid entry names. The scanner refuses rather than overwrite evidence; delete or repair the file deliberately. |
| `path-outside-mods` | Internal guard: a computed write path escaped `mods\`. Reported as a bug, never written. |

### Classifier hand-off

Every rejection is passed to `classify({ file, error, bytes, header, evidence })`
in `animation/tools/cak-import-fixes.js`. The scanner supplies:

* `bytes` — the real file size (from `lstat`, or the archive size once the
  catalog parses).
* `header` — physical magic evidence: `{ magic, major, minor }` from the first
  8 bytes, plus the 21 catalog words when the catalog was readable. Physical
  bytes outrank the scanner's own wording, so a file whose header really is
  FDIR 9.9 is reported as a contradiction rather than as a magic failure.
* `error` — the failure the scanner already proved, in the classifier's
  vocabulary (`CLASSIFIER_ERROR` in the scanner), not free prose.
* `evidence.sourceFolder` — a sibling folder beside the archive (`Foo.cak`
  next to `Foo\` or `Foo.files\`) when the import item ships an unpacked or
  rebuilt source tree. This is what makes `catalog-names` and `wrong-key`
  rebuildable.
* `evidence.intendedName` — the archive's own basename, because the import flow
  deploys the name it was given and the basename derives both the archive and
  payload keys. Never a rename.
* `evidence.identicalDuplicate` — `true` only after SHA-256 comparison with the
  archive already in `mods\` (or the earlier import with the same name). A
  matching filename alone never enables the drop-duplicate fix.
* `evidence.otherMod` / `evidence.table` / `evidence.generation` — passed
  through unchanged when the caller supplies them; the scanner never invents
  them, and it has no registration-table introspection of its own.

Because the scanner has no table view of the loaded mod set, `table-conflict`
is only reported when the caller supplies that evidence; it is not inferred
from manifest order.


### Manifest merge rules

`manifest.imported.json` has exactly the schema of `manifest.json`:

```json
{ "version": 1, "cakOrder": ["a.cak"], "packageOrder": ["Custom_Music.pck"] }
```

* Written as UTF-8 **without a BOM**, newline-terminated.
* `cakOrder` keeps the existing order and appends newly accepted archives in
  case-insensitive filename order. Re-running is idempotent.
* Duplicates are compared case-insensitively, matching the loader's own
  duplicate check.
* `packageOrder` is carried over from the existing imported manifest unchanged;
  the CAK import stage never adds packages.
* The report is written next to the manifest on the same run, so accepts and
  rejects always share one timestamp and one scan pass.

The scanner writes `manifest.imported.json`, never the owner's `manifest.json`.
