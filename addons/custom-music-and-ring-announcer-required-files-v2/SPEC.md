# SPEC — required files for the custom-music / ring-announcer pack

**Worker:** W10
**Date:** 2026-11-10 (America/New_York)
**Decision:** `integrate-existing` for the custom-music path (Aurora's loader
and 3-Series Audio Studio already cover it). The ring-announcer / SFX /
voiceover packages are third-party content and are **not** covered by our
loader; that gap is recorded in section 7.

## 1. What the pack is

A passive data pack: 7 XML registration lists and 7 Wwise AKPK packages. It
contains no executable, no hook and no game file. Its canonical layout is:

```
<pack>/
  custom_data_Music.xml
  custom_data_RA.xml
  custom_data_belts.xml
  custom_data_teams.xml
  custom_data_hometown.xml
  custom_data_sfx.xml
  custom_data_game_mode.xml
  sound/
    Custom_Music.pck
    Custom_RingAnnouncer_PS.pck
    Custom_RingAnnouncer_BS.pck
    Custom_RingAnnouncer_TS.pck
    Custom_RingAnnouncer_HS.pck
    Custom_SFX.pck
    Custom_VoiceOver.pck
```

The supplied copy wraps these in a same-named subfolder; the validator accepts
either layout.

## 2. File roles

| File | Role | Aurora loader expects it? |
|---|---|---|
| `sound/Custom_Music.pck` | 2,500 WEMs for musicId 3000–5499, ids `1080000000..1080002499` | **Yes** — registered from `mods/manifest.json` `packageOrder`; ids match the loader's bank source band |
| `sound/Custom_RingAnnouncer_PS.pck` | 35,000 WEMs, ids `1095000000..1095034999` | No — third-party ring-announcer content |
| `sound/Custom_RingAnnouncer_BS.pck` | 6,800 WEMs, ids `1097000000..1097006799` | No — third-party belt-announcer content |
| `sound/Custom_RingAnnouncer_TS.pck` | 800 WEMs, ids `1098000000..1098000799` | No — third-party team-announcer content |
| `sound/Custom_RingAnnouncer_HS.pck` | 400 WEMs, ids `1099000000..1099000399` | No — third-party hometown-announcer content |
| `sound/Custom_SFX.pck` | 500 WEMs, ids `1090000000..1090000499` | No — third-party SFX content |
| `sound/Custom_VoiceOver.pck` | 200 WEMs, ids `1085000000..1085000199` | No — third-party voiceover content |
| `custom_data_*.xml` (7 files) | `<sounds>` registration lists naming every custom id | No — our loader does not read XML; the 3-Series Audio Studio models the same slot catalogue |

The XMLs are metadata, not audio. They enumerate the ids that the packages
carry; the game-side consumer is the third-party product, not our loader.

## 3. The custom-music contract our loader implements

Source: `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/music_loader/music_loader.cpp`
and `src/shared/bank_builder.cpp`.

### 3.1 Inputs

1. `<game>/mods/manifest.json` — JSON, `version: 1`, `cakOrder`, `packageOrder`.
   `packageOrder` entries must be direct-child filenames matching
   `Custom*.pck` (case-insensitive, no separators). Only listed packages are
   registered; a package present under `sound/` but not listed is not
   registered by the music loader.
2. `<game>/sound/<Custom*.pck>` — each listed package must be a regular
   non-reparse file, at most 64 MiB (`MaxFileBytes`, also the validator's
   `kMaxPackageSize`), and a valid AKPK. It is registered through the Wwise
   resolver `AddPackage` (game export 351 / 73, vtable slot 4).
3. `<game>/sound/music.pck` — the **stock game package**, not part of this add-on.
   It must contain the stock music bank id `0x8FD5129D`. The loader extracts
   that bank, rebuilds it in memory, and loads it through Wwise export 137.
   If it is missing or lacks the bank, custom music is not loaded.

### 3.2 Bank rebuild profile (compatibility profile, not general Wwise authoring)

The rebuilt bank keeps the stock `BKHD` id `0x8FD5129D` and appends exactly
2,500 custom slots:

| Object | Count | Id base | Notes |
|---|---:|---:|---|
| normal sounds | 2,500 | `1081000000` | target source id `1080000000 + i` |
| loop sounds | 2,500 | `1082000000` | target source id `1080000000 + i` |
| normal actions | 2,500 | `1083000000` | target normal sound |
| loop actions | 2,500 | `1084000000` | target loop sound |
| events | 5,000 | FNV-1a of `Play_MUS_ID_<3000+i>` / `..._LOOP` | case-insensitive FNV-1a 32 |

Slot `i` therefore uses WEM source id `1080000000 + i` and is triggered by
`Play_MUS_ID_<3000 + i>`. A custom package only needs WEMs for the slots that
are actually used; full 2,500-entry coverage is not required (the installed
owner package carries 11).

### 3.3 Package / WEM constraints

* AKPK magic, flags 1, 20-byte sound entries, block size 4096, block-aligned
  payload offsets, empty bank and external tables for these packages.
* Sound ids must be contiguous and inside the category band.
* Payloads are RIFF/WAVE WEM; the observed custom-music codec is Wwise Opus
  (fmt tag `0x3041`, 48 kHz stereo).

### 3.4 Out-of-pack dependencies

`Audio/MusicList.jsfb` (inside a CAK) maps `musicId` 3000+ to title/star/cue and
is built by the 3-Series Audio Studio. It is not part of this required-files
pack and is not read by the loader.

## 4. Required-files profile

| Category | XML | Package | Rows | Id range | Slot base | Label |
|---|---|---|---:|---|---:|---|
| music | `custom_data_Music.xml` | `Custom_Music.pck` | 2,500 | `1080000000..1080002499` | 3000 | `musicId` |
| ringAnnouncer | `custom_data_RA.xml` | `Custom_RingAnnouncer_PS.pck` | 35,000 | `1095000000..1095034999` | 50500 | `RA_ID` |
| belt | `custom_data_belts.xml` | `Custom_RingAnnouncer_BS.pck` | 6,800 | `1097000000..1097006799` | 200 | `RA_ID` |
| team | `custom_data_teams.xml` | `Custom_RingAnnouncer_TS.pck` | 800 | `1098000000..1098000799` | 9500 | `RA_ID` |
| hometown | `custom_data_hometown.xml` | `Custom_RingAnnouncer_HS.pck` | 400 | `1099000000..1099000399` | 1000 | `RA_ID` |
| voiceover | `custom_data_game_mode.xml` | `Custom_VoiceOver.pck` | 200 | `1085000000..1085000199` | 0 | `voiceoverId` |
| sfx | `custom_data_sfx.xml` | `Custom_SFX.pck` | 500 | `1090000000..1090000499` | 0 | `sfxId` |

Total: 46,200 XML rows and 46,200 package sound entries. The 3-Series Audio
Studio (`umbrella-app/electron/services/audio-studio-service.js`) already
carries the same seven-category catalogue, including the `queryBank` names
`music`, `RA_LINES_PS`, `RA_LINES_BS`, `RA_LINES_TS`, `RA_LINES_HS`.

## 5. Format constraints

### 5.1 AKPK package

```
"AKPK" | u32 header_size | u32 flags | u32 languages_size | u32 banks_size
      | u32 sounds_size | u32 externals_size | sections | payloads
```

`header_size` follows the reference convention `24 + languages + banks + sounds`
(the external table is not counted). Tables are `u32 count` followed by 20-byte
entries: `id | block_size | size | start_block | language_id`. Payload offset is
`block_size * start_block`. Empty tables (count 0) are valid. The loader
validates every table and payload range before registration.

### 5.2 Registration XML

```xml
<sounds>
  <sound id="<decimal>" name="<label>" />
</sounds>
```

Ids are decimal registration ids, not Wwise event hashes. Each category's id
set must equal its package's sound-id set exactly, with no duplicates.

### 5.3 `mods/manifest.json`

JSON object, `version: 1`, `cakOrder` (`.cak` names), `packageOrder`
(`Custom*.pck` names). The loader fails closed on unsafe or unknown entries.

## 6. Validator contract

`src/required-files-validator.js` (read-only):

```
node src/required-files-validator.js --pack <dir> [--game <dir>] [--json]
```

* `--pack` checks the profile in section 4: file presence, XML schema and row
  count, id range and duplicates, AKPK validity, sound count and id range,
  block alignment, first-payload WEM magic, and XML↔package id-set pairing.
  A package over the loader's 64 MiB bound is a **warning**
  (`package-exceeds-loader-bound`) and clears `loaderCompatible`.
* `--game` checks the loader contract: manifest presence/version, every
  `packageOrder` entry is a direct-child `Custom*.pck` that exists under
  `sound/` and is a valid AKPK within 64 MiB, and stock `sound/music.pck`
  exists and contains bank id `0x8FD5129D`. Music coverage is reported as
  information, not a requirement.
* Report schema `aurora-forge/required-files-report/v1`, with `findings`
  (`severity`, `code`, `message`, `category`), per-category summaries and a
  top-level `valid` flag. Exit codes: 0 valid, 1 error findings, 2 usage.
* Environment variables: `AURORA_ADDONS_INPUT` (add-on input root) and
  `AURORA_2K26_GAME` (installed game root) for the real-file test. No machine
  path is baked into the code.

## 7. Coverage, third-party content and gaps

**Already covered by Aurora (custom music):**

* Package registration from `packageOrder` — `AuroraForge.CustomMusicLoader.ftrib`.
* Stock bank extraction and the 2,500-slot HIRC rebuild —
  `bank_builder.cpp`.
* AKPK build/validate and WEM Opus muxing — `animation/tools/build-music-pck.js`,
  `animation/tools/build-wem.js`.
* Slot catalogue, ring-announcer choice table, MusicList and manifest editing —
  3-Series Audio Studio.

**Third-party content (never copied):** all 7 packages and all 7 XMLs are the
original author's content. Aurora documents their structure and validates them;
it does not re-host them. A user may import an existing package through the
Audio Studio's `importExistingPackage`, which copies byte-for-byte at user
request and is outside this repository.

**Genuinely missing / not covered:**

* Ring-announcer, belt, team, hometown, SFX and voiceover bank/event
  registration. The third-party product also patches `ra.pck`,
  `game_mode.pck` and `streaming_install.pck`; our loader only handles
  `music.pck`. The Audio Studio can allocate slots and write the
  ring-announcer choice table, but the corresponding bank/event registration
  is a separate capability, not part of this T0 item.
* `Custom_RingAnnouncer_PS.pck` (144,057,456 bytes) exceeds the loader's 64 MiB
  package bound, so our loader cannot register it even if listed. This is a
  hard constraint of `MaxFileBytes` / `kMaxPackageSize`.
* No game-launch verification was performed; loader acceptance and playback
  remain owner-observed.

## 8. Non-goals

No redistribution of any package or XML, no execution of the third-party
product, no game launch, no writes to the installed game/mods/sound/CAK slot,
no 2-Series changes. All integration notes target the 3-Series app.
