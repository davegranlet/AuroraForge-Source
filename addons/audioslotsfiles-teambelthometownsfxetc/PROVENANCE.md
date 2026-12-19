# PROVENANCE — `audioslotsfiles-teambelthometownsfxetc`

**Date:** 2026-11-10 (America/New_York)
**Worker:** W7

## 1. Sources read (read-only)

Input root: `D:\Addons-Torip\decompile\AudioSlotsFiles_TeamBeltHometownSFXEtc`

| File | SHA-256 |
|---|---|
| `custom_data_belts.xml` | `CE4C4E044EB03386823D3FFD907002D3BFA8FB6BD44EA5A20C2974545979A6B8` |
| `custom_data_game_mode.xml` | `A731CA7AED0715510BAC5CB26F33A7ECDC99460D025527C05A709E24B2650B77` |
| `custom_data_hometown.xml` | `81450B697B1EF51F2BD4169A33DE93BBB5B58E7088C33BE260BF87D4CF04B81A` |
| `custom_data_sfx.xml` | `7650D0F31A90493A8BC735DF5BDC95E242CBA945600228EC3360989C570AD4A7` |
| `custom_data_teams.xml` | `2D1B7E976479B668AC7CA1B81F22E2BCDF722CF12DE9432530BCD8F310532851` |
| `sound/Custom_RingAnnouncer_BS.pck` | `F860380EBF406A6AD57533C6BE0F6306070B03A833F06DF6A81FBEB0712728A9` |
| `sound/Custom_RingAnnouncer_HS.pck` | `62515E726C6C7FD331122DB62767EEF4F070C382841416981F53FD600DD534DA` |
| `sound/Custom_RingAnnouncer_TS.pck` | `F465A46084DD4895550245F87B1BC8AEF25AA9B62512CF6F14C72E76DF874B61` |
| `sound/Custom_SFX.pck` | `52B05E849826A5D9D3D4C8B7222CB3973D4E1FC48A5AF2CD915B0499B3958621` |
| `sound/Custom_VoiceOver.pck` | `DDFB783D414435B6F01FB2249713066EC239CA52685D2723B923A112C1B0D89B` |

Also read for provenance and comparison:

* `D:\Addons-Torip\decompile\Custom Music And Ring Announcer - Required Files V2`
  — all ten files above are byte-identical to copies in this sibling package.
* `C:\SteamLibrary\steamapps\common\WWE 2K26` — searched recursively; contains no
  `custom_data_*.xml`.
* `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Audio`
  — `WwiseEvents.jsfb`, `RingAnnouncer.jsfb`, `RA_LINES_BS/directory_listing.adb2`,
  `bank_config.audioquery`.
* Repo sources: `animation/tools/build-music-pck.js`,
  `animation/tools/aurora-formats/audio.js`,
  `umbrella-app/electron/services/audio-studio-service.js`,
  `addons/custom-music-and-ring-announcer-required-files-v2/src/required-files-validator.js`.

No file under the input root was written, moved, renamed or deleted.

## 2. What was learned

* The XML files are Wwise sound-id slot registries, not JSFB/SDB tables.
* The `id` attribute is the Wwise sound id and equals
  `base + (slot - slotBase) * span + voice * linesPerVoice + line`.
* The `name` attribute encodes the slot id, announcer voice and line text.
* Each registry's id set exactly equals its package's sound-id set.
* `custom_data_game_mode.xml` is the voiceover bucket despite its file name.
* The registries are mod-shipped (absent from the installed game) and belong to
  the "Custom Music And Ring Announcer V2" required-files pack.
* The repo can read the AKPK packages but has no XML parser and no lossless
  AKPK re-emitter.

## 3. What was written

Only under the two authorised paths:

* `C:\nt100-codebasemain\addons\audioslotsfiles-teambelthometownsfxetc\`
  — `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`, `src/`, `tests/`.
* `C:\nt100-codebasemain\.local\addons-analysis\audioslotsfiles-teambelthometownsfxetc\`
  — read-only analysis scripts, AKPK inspect JSON, recon JSON, validation report.

## 4. Cleanroom confirmation

* **No source, strings, icons, translations or assets were copied** from the
  input set. The implementation was written from the measured format described
  in `SPEC.md`.
* The only literals in `src/` are format tokens (`RA_ID`, `VOICEOVER`, `SFX`,
  `Mike Rome`, `Alicia Taylor`, file names, numeric bases) that are part of the
  format itself, and the category table that `audio-studio-service.js` already
  records as format facts.
* **No decompiler output** was used; the input contains no code to decompile.
* **No binaries or assets** from the input set were copied into the repo. The
  only `.pck` files touched were read in place by the repo's inspector.
* **No archive was written for or derived from the input.** The CLI test builds a
  synthetic package in a temporary directory to exercise the reader; it is
  deleted afterwards.
* **No game launch**, no writes to the installed game, `mods`, `sound` or the
  live CAK slot.
* **No secrets** were read or printed.
* **3-Series only:** no 2-Series change is proposed; the only integration note
  targets the 3-Series Audio Studio.

## 5. Verification

`node addons/_tools/verify-cleanroom.mjs audioslotsfiles-teambelthometownsfxetc`
→ `clean: no banned artefact found`.

`node --test addons/audioslotsfiles-teambelthometownsfxetc/tests/audio-slot-registry.test.js`
(with `AURORA_ADDONS_INPUT` set) → **13 pass, 0 fail**.
