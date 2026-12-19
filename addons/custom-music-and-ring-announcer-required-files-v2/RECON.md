# RECON — `custom-music-and-ring-announcer-required-files-v2`

**Worker:** W10
**Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Custom Music And Ring Announcer - Required Files V2`
**Output:** `C:\nt100-codebasemain\addons\custom-music-and-ring-announcer-required-files-v2\`
**Evidence:** `.local/addons-analysis/custom-music-and-ring-announcer-required-files-v2/`

## 1. Inventory

14 files, 193,605,915 bytes (184.6 MiB). No PE/CLR binaries, no scripts, no
archives: 7 XML registration lists and 7 Wwise AKPK packages. The pack wraps
its files in a same-named subfolder; the canonical layout is
`<pack>/custom_data_*.xml` plus `<pack>/sound/Custom_*.pck`.

| File | Bytes | SHA-256 (first 16) | Classification |
|---|---:|---|---|
| `custom_data_Music.xml` | 130,021 | `3F04E13043970322…` | registration list |
| `custom_data_RA.xml` | 2,614,895 | `4375B451754C8A25…` | registration list |
| `custom_data_belts.xml` | 594,021 | `CE4C4E044EB03386…` | registration list |
| `custom_data_teams.xml` | 61,221 | `2D1B7E976479B668…` | registration list |
| `custom_data_hometown.xml` | 26,021 | `81450B697B1EF51F…` | registration list |
| `custom_data_sfx.xml` | 21,411 | `7650D0F31A90493A…` | registration list |
| `custom_data_game_mode.xml` | 9,711 | `A731CA7AED071551…` | registration list |
| `sound/Custom_Music.pck` | 10,290,411 | `3DBAFBD73CCD2B6D…` | Wwise AKPK package |
| `sound/Custom_RingAnnouncer_PS.pck` | 144,057,456 | `7A0F978F4CAD53E…` | Wwise AKPK package |
| `sound/Custom_RingAnnouncer_BS.pck` | 27,989,104 | `F860380EBF406A6A…` | Wwise AKPK package |
| `sound/Custom_RingAnnouncer_TS.pck` | 3,290,224 | `F465A46084DD4895…` | Wwise AKPK package |
| `sound/Custom_RingAnnouncer_HS.pck` | 1,643,632 | `62515E726C6C7FD3…` | Wwise AKPK package |
| `sound/Custom_SFX.pck` | 2,057,451 | `52B05E849826A5D9…` | Wwise AKPK package |
| `sound/Custom_VoiceOver.pck` | 820,336 | `DDFB783D414435B6…` | Wwise AKPK package |

Full hashes: `.local/addons-analysis/custom-music-and-ring-announcer-required-files-v2/hashes.json`.

## 2. Method

* Hashed every file before relying on it (SHA-256, read-only).
* Parsed every package header with Aurora's own inspector
  (`animation/tools/build-music-pck.js`, `inspectAkpkFile`) and counted every
  XML row. Script: `.local/addons-analysis/.../scripts/inspect-input.cjs`;
  output: `scan-output.txt`.
* Spot-read the first WEM payload of `Custom_Music.pck` (read-only) to confirm
  the payload codec.
* Read the installed game's stock `sound/music.pck` and `mods/manifest.json`
  read-only to establish the loader contract, and inspected the installed
  `sound/Custom_Music.pck` for comparison.
* Read the loader source (`loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/music_loader`,
  `src/shared/bank_builder.cpp`, `mod_manifest.cpp`, `mod_selection.cpp`,
  `runtime_config.cpp`) and the 3-Series Audio Studio slot catalogue
  (`umbrella-app/electron/services/audio-studio-service.js`).

## 3. Observed facts

* All 7 packages are valid AKPK, flags 1, 20-byte entries, empty bank and
  external tables, block size 4096, and every payload offset is block-aligned.
* `Custom_Music.pck` holds 2,500 sounds, ids `1080000000..1080002499`, language
  `sfx:0`. Its first payload is `RIFF/WAVE`, fmt tag `0x3041` (Wwise Opus),
  48 kHz stereo.
* The other six packages hold the ring-announcer, belt, team, hometown, SFX and
  voiceover bands listed in SPEC section 4. Their id sets equal their XML id
  sets exactly (46,200 rows and 46,200 sound entries in total).
* Stock `sound/music.pck` (installed game, 228,541 bytes) is a bank-only AKPK
  with one bank entry id `0x8FD5129D` — the bank the Aurora loader extracts and
  rebuilds.
* The installed `sound/Custom_Music.pck` is 57,532,416 bytes with 11 sounds
  (ids `1080000000..1080000010`); the manifest lists it in `packageOrder`.
  This confirms partial package coverage is normal and sufficient.
* `Custom_RingAnnouncer_PS.pck` is 144,057,456 bytes, above the loader's 64 MiB
  package bound.

## 4. Dependencies

None shipped in the folder. The pack is passive data; the consuming code is the
third-party Custom Music / Ring Announcer product. Aurora's equivalent is the
`AuroraForge.CustomMusicLoader.ftrib` loader plus the 3-Series Audio Studio.

## 5. Evidence index

| Evidence | Path |
|---|---|
| Input hashes | `.local/addons-analysis/.../hashes.json` |
| Package/XML scan | `.local/addons-analysis/.../scan-output.txt` |
| Validator run (pack + game) | `.local/addons-analysis/.../validator-run.txt` |
| Scanner script | `.local/addons-analysis/.../scripts/inspect-input.cjs` |
