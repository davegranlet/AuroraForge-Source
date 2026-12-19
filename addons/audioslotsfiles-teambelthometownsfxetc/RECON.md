# RECON — `audioslotsfiles-teambelthometownsfxetc`

**Date:** 2026-11-10 (America/New_York)
**Worker:** W7
**Input (read-only):** `D:\Addons-Torip\decompile\AudioSlotsFiles_TeamBeltHometownSFXEtc`
**Output:** `C:\nt100-codebasemain\addons\audioslotsfiles-teambelthometownsfxetc`
**Evidence:** `C:\nt100-codebasemain\.local\addons-analysis\audioslotsfiles-teambelthometownsfxetc`

## 1. What the folder is

Ten files in a double-nested folder. Five are UTF-8 XML slot
registries (`custom_data_<category>.xml`); five are Wwise AKPK audio packages
(`sound/*.pck`). No code, no binaries, no configuration.

```
AudioSlotsFiles_TeamBeltHometownSFXEtc\
  AudioSlotsFiles_TeamBeltHometownSFXEtc\
    custom_data_belts.xml
    custom_data_game_mode.xml
    custom_data_hometown.xml
    custom_data_sfx.xml
    custom_data_teams.xml
    sound\
      Custom_RingAnnouncer_BS.pck
      Custom_RingAnnouncer_HS.pck
      Custom_RingAnnouncer_TS.pck
      Custom_SFX.pck
      Custom_VoiceOver.pck
```

## 2. File inventory (SHA-256 measured before use)

| File | Bytes | SHA-256 |
|---|---:|---|
| `custom_data_belts.xml` | 594,021 | `CE4C4E044EB03386823D3FFD907002D3BFA8FB6BD44EA5A20C2974545979A6B8` |
| `custom_data_game_mode.xml` | 9,711 | `A731CA7AED0715510BAC5CB26F33A7ECDC99460D025527C05A709E24B2650B77` |
| `custom_data_hometown.xml` | 26,021 | `81450B697B1EF51F2BD4169A33DE93BBB5B58E7088C33BE260BF87D4CF04B81A` |
| `custom_data_sfx.xml` | 21,411 | `7650D0F31A90493A8BC735DF5BDC95E242CBA945600228EC3360989C570AD4A7` |
| `custom_data_teams.xml` | 61,221 | `2D1B7E976479B668AC7CA1B81F22E2BCDF722CF12DE9432530BCD8F310532851` |
| `sound/Custom_RingAnnouncer_BS.pck` | 27,989,104 | `F860380EBF406A6AD57533C6BE0F6306070B03A833F06DF6A81FBEB0712728A9` |
| `sound/Custom_RingAnnouncer_HS.pck` | 1,643,632 | `62515E726C6C7FD331122DB62767EEF4F070C382841416981F53FD600DD534DA` |
| `sound/Custom_RingAnnouncer_TS.pck` | 3,290,224 | `F465A46084DD4895550245F87B1BC8AEF25AA9B62512CF6F14C72E76DF874B61` |
| `sound/Custom_SFX.pck` | 2,057,451 | `52B05E849826A5D9D3D4C8B7222CB3973D4E1FC48A5AF2CD915B0499B3958621` |
| `sound/Custom_VoiceOver.pck` | 820,336 | `DDFB783D414435B6F01FB2249713066EC239CA52685D2723B923A112C1B0D89B` |

Total 36,513,132 bytes (34.82 MiB). Every file was hashed read-only; nothing was
written under the input root.

## 3. Classification

| File | Kind | Feeds |
|---|---|---|
| `custom_data_belts.xml` | slot registry (Wwise sound-id span) | `Custom_RingAnnouncer_BS.pck` |
| `custom_data_teams.xml` | slot registry | `Custom_RingAnnouncer_TS.pck` |
| `custom_data_hometown.xml` | slot registry | `Custom_RingAnnouncer_HS.pck` |
| `custom_data_game_mode.xml` | slot registry (voiceover bucket, despite the file name) | `Custom_VoiceOver.pck` |
| `custom_data_sfx.xml` | slot registry | `Custom_SFX.pck` |
| `sound/*.pck` | Wwise AKPK package, one WEM per sound id | runtime audio index |

These are **not** JSFB or SDB tables. The numeric `id` attribute is a Wwise sound
id; the runtime audio index is the matching AKPK package's sound table. The repo's catalogue has two
table-backed audio-slot categories — `Audio/MusicList.jsfb` (music) and
`Audio/RingAnnouncer.jsfb` (the ring-announcer choice list, player-specific
`RA_LINES_PS`) — and neither is fed by these five files.

## 4. Provenance

All ten files are byte-identical to copies in the sibling input folder
`D:\Addons-Torip\decompile\Custom Music And Ring Announcer - Required Files V2`.
That package also contains `custom_data_Music.xml`, `custom_data_RA.xml`,
`Custom_Music.pck` and `Custom_RingAnnouncer_PS.pck`, which are outside this
item. The installed game (`C:\SteamLibrary\steamapps\common\WWE 2K26`) contains
no `custom_data_*.xml`, so these registries are mod-shipped, not stock.

## 5. Measured format facts

* XML: UTF-8, no BOM, LF, no XML declaration, root `<sounds>`, one self-closing
  `<sound id="…" name="…" />` per line, two-space indent, closing `  </sounds>`.
* Every XML id range exactly equals its package's sound-id range; all ranges are
  contiguous with no duplicates and no gaps.
* The `id` equals the slot formula for all 8,700 rows (0 mismatches).
* All five packages parse as valid AKPK with zero reader errors. `BS`/`HS`/`TS`
  carry two languages (`english(us)`, `sfx`); `SFX`/`VoiceOver` carry one
  (`sfx`). Entry size is 20 bytes; bank and external tables are empty.
* `Audio/WwiseEvents.jsfb` contains Wwise event names, not these sound ids; no
  custom id appears in it. The stock `Audio/RA_LINES_BS/directory_listing.adb2`
  does not list the custom ids either. The game-side event join is therefore not
  proven by this item.

## 6. Evidence produced

* `pck-inspect/*.inspect.json` — read-only AKPK inventories from the repo's own
  `animation/tools/build-music-pck.js` inspector.
* `recon-summary.json`, `recon-detail.json` — XML/package id and name analysis.
* `validation-report.json` — full validator report for the real input (valid,
  0 errors, 0 warnings, 5 categories, 8,700 rows, 5 packages).
* `recon-summary.mjs`, `recon-detail.mjs`, `inspect-all.mjs` — read-only analysis
  scripts (evidence only, not shipped code).
