# PROVENANCE — `custom-music-and-ring-announcer-required-files-v2`

**Worker:** W10
**Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Custom Music And Ring Announcer - Required Files V2`
**Output:** `C:\nt100-codebasemain\addons\custom-music-and-ring-announcer-required-files-v2\`

## 1. What was read

| Source | How | What was learned |
|---|---|---|
| 7 `custom_data_*.xml` (3,457,301 B) | full text read, row census | `<sounds>` root, `<sound id name />` rows, per-category id ranges and counts, zero duplicates |
| 7 `sound/Custom_*.pck` (190,148,614 B) | Aurora AKPK inspector (header region only), first-payload spot read | valid AKPK, 20-byte entries, 4096 block alignment, empty bank/external tables, exact sound-id bands, Wwise Opus WEM magic |
| Installed game `sound/music.pck` | read-only inspect | stock bank-only package, bank id `0x8FD5129D` |
| Installed game `sound/Custom_Music.pck`, `mods/manifest.json` | read-only inspect | owner package is 57.5 MB / 11 ids; manifest `packageOrder` lists it |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/music_loader/music_loader.cpp` | read | registration path, `music.pck` extraction, Wwise export ordinals |
| `loaders/.../src/shared/bank_builder.cpp`, `mod_manifest.cpp`, `mod_selection.cpp`, `runtime_config.cpp` | read | AKPK validator, bank rebuild profile, manifest rules, 64 MiB package bound |
| `umbrella-app/electron/services/audio-studio-service.js` | read | 3-Series slot catalogue already models all seven categories |
| `animation/tools/build-music-pck.js` | read/run | reused as the validator's AKPK inspector |

Hashes for every input file are recorded in
`.local/addons-analysis/custom-music-and-ring-announcer-required-files-v2/hashes.json`.
Scan and validator output are in the same evidence folder and are not committed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | inventory, hashes, method, observed facts |
| `SPEC.md` | required-files spec, loader contract, profile, validator contract |
| `REPORT.md` | decision, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/required-files-validator.js` | our own read-only validator, built on Aurora's AKPK inspector |
| `tests/required-files-validator.test.js` | our own synthetic fixtures; real-file test is env-gated |

## 3. Cleanroom confirmation

* **No package, XML, WEM or any other asset copied.** All 14 input files were
  read only; the validator and tests contain no audio, no XML rows and no
  package bytes.
* **No source copied.** The validator was written for this item. It reuses
  Aurora's own `animation/tools/build-music-pck.js` inspector and documents the
  loader's published contract; it contains no third-party code.
* **No strings or labels redistributed.** Category names, id bases and counts
  are format facts; the original row labels are not embedded anywhere.
* **Read-only input respected.** Nothing under the input root, the reference
  extract or the installed game was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **No DRM / anti-cheat bypass.** The item is passive data; the validator only
  reads it.
* **Authorship.** Community content pack; we document its structure and provide
  a validator, not the content.
* **3-Series only.** Integration notes target the 3-Series app
  (`umbrella-app`); the 2-Series line is bug-fix-only and is not touched.
