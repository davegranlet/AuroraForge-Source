# Workspace provisioning — base files from the player's own game

Date: 2026-11-08. Scope: offline, read-only against the game install.

## What it does

When a workspace is created, Aurora Forge copies the base `.jsfb` files the
editors need out of the player's own WWE 2K26 installation into
`<Project>/ModsGoHere/`, using the game-relative paths the editors already
expect. The user does not extract, rename, or place anything by hand.

The required list is the catalogue's own `modsGoHere.requiredBaseFiles`
(`umbrella-app/app/data/not-tribute-2k26.json`), so the editors and the
provisioner cannot drift apart.

## How the game files are found

- Archives scanned: `bakedfile*.cak` in the configured game folder.
- Lookup key: FNV-1a-64 of the lowercase game-relative path (the CAK path hash).
- A path can exist in several archives. The installed game mounts them in
  ascending index order, so a later archive overrides an earlier one; patches
  also carry a newer mtime. The provisioner ranks candidates by
  `(mtime, mount index)` and keeps the newest, reporting which archive each file
  came from.
- The archive catalogue is cached in the app's user-data folder and invalidated
  per archive by size + mtime, so a repeat run is near-instant.

## Verification before a file is placed

Every extracted file must pass:

1. Extracted size equals the archive catalogue's expanded size.
2. Format header check:
   - `.jsfb` — sane root offset and a four-character identifier. The identifier
     is **not** always `Game` (`Audio/MusicList.jsfb` uses `Musi`), so the check
     is container-shape based.
   - `.sdb` — version 0 or 256 and a record table that fits the file.
3. SHA-256 is recorded in the report.

A file that fails is deleted from staging and reported; nothing unverified is
placed in `ModsGoHere`.

## Safety

- The game folder is never written to.
- Existing files are kept unless `overwrite` is explicit; an identical file is
  reported as `identical` and not rewritten.
- Symlinked targets are refused.
- Staging happens in `<Project>/.aurora-provision-staging` and is deleted
  afterwards.
- The report is written to `<Project>/PROVISION-REPORT.json`, **beside**
  `ModsGoHere`, because `ModsGoHere` must mirror game paths only.

## Result states

`provisioned`, `identical`, `kept`, `missing-from-game`, `unsupported`,
`failed`, `refused`.

## The shared SDB is decoded, not skipped

The game stores `Sdb/*.sdb` in an encrypted container, not as a raw SDB. The
provisioner runs the staged `.sdb` through `sdb-container-2k26.js` (cake v9.9
rotate layer + ChaCha20, whole-entry) before the format check, so the file that
lands in `ModsGoHere/Sdb/ENG.sdb` is a raw 2K26 SDB the editors can read.

Verified on the installed build: 7,264,709 bytes, version 256, **113,992
records**, and id `1496815575` resolves to `CREATE A CHAMPIONSHIP`.

If the decoder is unavailable (for example a build that did not bundle
`animation/tools`), the file is reported `unsupported` rather than written in a
form the editors cannot read.

## Measured result (installed build, 2026-11-08)

Against `C:\SteamLibrary\steamapps\common\WWE 2K26`:

- **19 of 19** required files provisioned and validated, including the decoded
  shared `Sdb/ENG.sdb`.
- Total scan + extract + decode time: ~9 seconds with a cold index.
- `Audio/MusicList.jsfb` from the live build opens in Aurora's own reader with
  774 rows.
- `Sdb/ENG.sdb` opens with 113,992 records; `CREATE A CHAMPIONSHIP` resolves.

## Related tool changes

`AuroraCakHelper` (both the foundry and app copies) had to learn multi-chunk
payloads. It previously decompressed the whole stored buffer as one block, so
any payload stored in more than one chunk (for example
`MoveData/CAMMoveData.jsfb`, 4 chunks, and `Roster/CharMoveSetDataTable.jsfb`,
7 chunks) failed. It now decompresses one 1 MiB block at a time and keeps a
single-chunk fast path.

## Commands

```text
node --test umbrella-app/electron/services/workspace-provision-service.test.js
```

The UI path is the "Create ModsGoHere Workspace" action; if no game folder is
configured the app asks for it once, then provisions.
