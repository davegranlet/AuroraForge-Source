# AuroraForge audio compatibility for the extracted reference tools

Date: 2026-11-01 (America/New_York)

Scope: the audio-related folders in `D:\release-tests\tools\extracted`
(`SoundFactory 1.07 Repackage`, `TRIBUTE Restored Commentary Mod 2K26`,
`TRIBUTE Restored Commentary Mod 2K26 - SOUND`, `Tribute Voiceover Mod v7.6`,
`Justin Roberts Project - Disco Release`).

Nothing in that tree was executed. Every package was inspected read-only; the
only bytes written anywhere were synthetic fixtures in temporary folders.

## 1. AKPK package layout (proven, not guessed)

Six real `.pck` files were inspected with the new Aurora reader. All six are
Wwise `AKPK` packages and all six parsed with zero errors, including three
multi-gigabyte commentary archives. The last entry of every package ended
exactly at the file size, which is strong evidence that the block/size fields
are read correctly.

| Reference package | Bytes | Sound entries | Entry size | Languages |
| --- | --- | --- | --- | --- |
| `Custom_lines_pses_5.pck` | 828,890,514 | 3,251 | 20 | english(us) id 1, sfx id 0 |
| `Custom_lines_psms_5.pck` | 179,271,662 | 3,283 | 20 | english(us) id 1, sfx id 0 |
| `Custom_lines_ps_17.pck` | 2,915,333,720 | 25,599 | 20 | english(us) id 1, sfx id 0 |
| `ra_1.pck` | 944,054,608 | 33,473 | 20 | english(us) id 1, sfx id 0 |
| `Custom_SFX.pck` | 2,146,304 | 500 | 20 | sfx id 0 |
| `Custom_VoiceOver.pck` | 2,236,416 | 200 | 20 | sfx id 0 |

Header (28 bytes fixed):

```
0x00  "AKPK"
0x04  u32 header_size          = 24 + languages_size + banks_size + sounds_size
0x08  u32 flags                (observed 1)
0x0C  u32 languages_size
0x10  u32 banks_size
0x14  u32 sounds_size
0x18  u32 externals_size
0x1C  language section (languages_size bytes)
      bank section (banks_size bytes)
      sound section (sounds_size bytes)
      external section (externals_size bytes)
      payload area
```

Language section: `u32 count`, then `count` × (`u32 string_offset`,
`u32 language_id`), then null-terminated UTF-16LE strings. `string_offset` is
relative to the start of the section. Observed: `english(us)` = id 1,
`sfx` = id 0.

Entry tables: `u32 count`, then `count` entries. A 20-byte entry is
`id | block_size | size | start_block | language_id`; a 24-byte entry inserts a
`size_hi` after `size_lo` and moves `start_block` to +16. Payload offset is
`block_size * start_block` when `block_size` is non-zero, otherwise
`start_block`.

Note on `header_size`: the reference packages store
`24 + languages + banks + sounds`, while Aurora's own builder historically
stored that value plus the 4-byte external table. The loader
(`loaders/Secure-DataCtrlLink-WWE2K26/src/shared/bank_builder.cpp`) only uses
`header_size` to decide whether an external-size field exists at 0x18 and never
uses it as a payload offset, so both conventions validate. The reader reports a
mismatch as an error instead of silently trusting either value.

## 2. What Aurora now does with a package

`animation/tools/build-music-pck.js` gained `inspectAkpk(buffer, options)` and
`inspectAkpkFile(filePath)`:

- reports the header, the language list, and every bank/sound/external entry
  with id, size, block size, and payload offset;
- reads only the header region from disk (bounded to 64 MiB), so a 2.9 GB
  commentary archive is inspected without loading its payload;
- reports errors instead of guessing, and never writes to the package.

CLI: `node build-music-pck.js --inspect <file>`.

`umbrella-app/electron/services/audio-studio-service.js` gained:

- `inspectPackage(path)` — read-only inventory for the Audio Studio panel;
- `importExistingPackage(path, { overwrite })` — validates the package, copies it
  byte-for-byte into `<game>\sound`, verifies the SHA-256 of the copy, keeps a
  timestamped backup of any replaced file, refuses to replace a different
  package without an explicit overwrite, appends the package to the existing
  `manifest.json` `packageOrder` without reordering owner entries, and writes a
  `audio-package-import-<stamp>.json` receipt.

It never decodes, rewrites, or renames a package.

## 3. Bank/query configuration contract

`SoundFactory 1.07 Repackage/Data/Games/WWE2K25/bank_config.audioquery` is JSON
with unquoted keys, tab indentation, and trailing commas. Each bank entry is:

```json
{
  "Indexing": {
    "Name": "LINES_PSMS",
    "Description": "Player-Specific Move-Specific Booth Commentary",
    "Index Order": 3,
    "Folders": [ { "Language": "English", "Folderspec": "audio/lines_psms" } ],
    "Indexes": [ [ "A", "V" ] ]
  },
  "Query": { "Query Type": "filespec", "Result Cache": true }
}
```

`animation/tools/audio-query-reader.js` reads that subset with a small
recursive-descent parser (no `eval`, so an untrusted file cannot execute code)
and reports 20 categories for the reference file:

| Index | Bank | Description | Audio folder |
| --- | --- | --- | --- |
| 0 | LINES | Booth Commentary | audio/lines |
| 1 | LINES_PS | Player-Specific Booth Commentary | audio/lines_ps |
| 2 | LINES_MS | Move-Specific Booth Commentary | audio/lines_ms |
| 3 | LINES_PSMS | Player-Specific Move-Specific Booth Commentary | audio/lines_psms |
| 4 | LINES_SS | Scene-Specific Booth Commentary | audio/lines_ss |
| 5 | LINES_PSES | Player-Specific Scene-Specific Booth Commentary | audio/lines_pses |
| 6 | LINES_BS | Belt-Specific Booth Commentary | audio/lines_bs |
| 6 | LINES_TS | Team/Stable-Specific Booth Commentary | audio/lines_ts |
| 6 | LINES_TSES | Team/Stable-Specific+Scene-Specific Booth Commentary | audio/lines_tses |
| 6 | LINES_TSMS | Team-Specific+Move-Specific Booth Commentary | audio/lines_tsms |
| 7 | RA_LINES | Ring Announcer | audio/ra_lines |
| 8 | RA_LINES_PS | Player-Specific Ring Announcer | audio/ra_lines_ps |
| 9 | RA_LINES_BS | Belt-Specific Ring Announcer | audio/ra_lines_bs |
| 9 | RA_LINES_HS | Hometown-Specific Ring Announcer | audio/ra_lines_hs |
| 9 | RA_LINES_SS | Scene-Specific Ring Announcer | audio/ra_lines_ss |
| 9 | RA_LINES_TS | Team/Stable-Specific Ring Announcer | audio/ra_lines_ts |
| 10 | SSVO_LINES | Superstar VO Commentary | audio/ssvo_lines |
| 11 | SSVO_LINES_PS | Player-Specific Superstar VO Commentary | audio/ssvo_lines_ps |
| 12 | CROWDCHANTS_LINES | Crowd Chants | audio/crowdchants_lines |
| 13 | CROWDCHANTS_LINES_PS | Player-Specific Crowd Chants | audio/crowdchants_lines_ps |

`readEventNames(filePath)` indexes a plain event-name catalog. The reference
`Data/Games/WWE2K26/wwise_event_names.txt` holds 2,675 names (2,666 `Play_*`,
9 `Stop_*`).

## 4. What Aurora deliberately does not do yet

- No commentary/voice-event authoring: the reference banks are addressed by ID
  at runtime and the 2K26 event catalog contains no line events, so no
  bank-to-event join is proven. The reader reports both sides without inventing
  a link.
- No `.bnk`/HIRC authoring, no WEM decoding of imported packages, no SoundFactory
  project support, and no redistribution of any reference asset.
- The voiceover packages use WEM id bands 1085000000–1085000199 and
  1090000000–1090000499, which are outside Aurora's custom-music band
  (1080000000 + slot). A future voice-event editor must respect those bands
  instead of assuming the music range.

## 5. Tests

- `animation/tools/aurora-formats/audio.test.js` — inventory of a built package,
  streaming file inspection of a sparse package, 24-byte entries, multi-language
  lists, and invalid-input reporting.
- `animation/tools/audio-query-reader.test.js` — tolerant JSON subset, bank
  normalization and index-order sorting, unreadable/unusable files, event-name
  indexing with duplicates and families, combined layout report.
- `umbrella-app/electron/services/audio-studio-service.test.js` — inspection,
  idempotent import, conflict guard, overwrite with backup, BOM-free manifest,
  and refusal of a broken package.
