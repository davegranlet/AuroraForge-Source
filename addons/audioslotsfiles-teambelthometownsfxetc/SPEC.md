# SPEC — audio slot registries (`custom_data_<category>.xml`) and their AKPK packages

**Date:** 2026-11-10 (America/New_York)
**Worker:** W7
**Status:** measured from the read-only input; cleanroom implementation in `src/`

## 1. Scope

This spec covers the ten files in
`D:\Addons-Torip\decompile\AudioSlotsFiles_TeamBeltHometownSFXEtc`:

* five XML **slot registries** (`custom_data_belts.xml`,
  `custom_data_teams.xml`, `custom_data_hometown.xml`,
  `custom_data_game_mode.xml`, `custom_data_sfx.xml`);
* five Wwise **AKPK packages** under `sound/`.

A slot registry reserves a span of Wwise sound ids and gives each id a readable
name. The matching package carries one WEM per sound id. The registry and the
package are two views of the same id set.

These files are not JSFB tables and not SDB records. They are external
registration lists; the runtime audio index is the AKPK package's sound table.
The repo's catalogue has two table-backed audio-slot categories —
`Audio/MusicList.jsfb` (music) and `Audio/RingAnnouncer.jsfb` (the
ring-announcer choice list, player-specific `RA_LINES_PS`) — and neither is fed
by these five files.

## 2. File roles and mapping

| Registry file | Category key | Slot label | Package | base id | slot base | slots | voices | lines/voice | span |
|---|---|---|---|---:|---:|---:|---:|---:|---:|
| `custom_data_belts.xml` | `belt` | `RA_ID` | `Custom_RingAnnouncer_BS.pck` | 1097000000 | 200 | 200 | 2 | 17 | 34 |
| `custom_data_teams.xml` | `team` | `RA_ID` | `Custom_RingAnnouncer_TS.pck` | 1098000000 | 9500 | 200 | 2 | 2 | 4 |
| `custom_data_hometown.xml` | `hometown` | `RA_ID` | `Custom_RingAnnouncer_HS.pck` | 1099000000 | 1000 | 200 | 2 | 1 | 2 |
| `custom_data_game_mode.xml` | `voiceover` | `VOICEOVER` | `Custom_VoiceOver.pck` | 1085000000 | 0 | 200 | 1 | 1 | 1 |
| `custom_data_sfx.xml` | `sfx` | `SFX` | `Custom_SFX.pck` | 1090000000 | 0 | 500 | 1 | 1 | 1 |

`span = voices * linesPerVoice`. The full reserved id range is
`[base, base + slotCount * span - 1]`.

Naming quirk: `custom_data_game_mode.xml` does **not** feed a game-mode table.
Its ids are `1085000000..1085000199` and its names are `VOICEOVER 0..199`; it is
the voiceover bucket and pairs with `Custom_VoiceOver.pck`.

## 3. XML schema

### 3.1 Physical format (observed)

```
<sounds>\n
  <sound id="1097000000" name="RA_ID 200 (Mike Rome) And This For" />\n
  ...
  </sounds>\n
```

* UTF-8, **no BOM**.
* LF line endings (no CR).
* No XML declaration.
* Root element `<sounds>` on its own line.
* One self-closing `<sound … />` per line, indented with two spaces.
* Closing `  </sounds>` (two spaces) followed by a final LF.
* Attributes are double-quoted, in the order `id` then `name`.
* A space precedes `/>`.

The parser reports (does not repair) BOM, CRLF, an XML declaration, blank lines,
wrong indent, wrong root/closing tag, non-self-closing rows, duplicate
attributes, unexpected attributes, missing `id`/`name`, and non-decimal ids.

### 3.2 Row schema

| Attribute | Type | Meaning |
|---|---|---|
| `id` | decimal unsigned integer, safe range | Wwise sound id |
| `name` | non-empty string | slot label + slot id + voice + line text |

No other attributes are valid. Duplicate `id` values are invalid.

### 3.3 Renderer

`renderSoundRegistry(rows)` emits the canonical physical format above. For a
well-formed input file, `render(parse(text)) === text` byte for byte. This is
proven by the real-input test for all five files.

## 4. Name grammar

Multi-voice categories (`voices > 1`):

```
<slotLabel> <slot> (<voiceName>) <lineText>
```

Single-voice categories (`voices = 1`):

```
<slotLabel> <slot>
```

* `<slotLabel>` is `RA_ID`, `VOICEOVER` or `SFX` (category-specific).
* `<slot>` is the decimal slot id.
* `<voiceName>` is one of the category's `voiceNames`:
  `Mike Rome` (voice 0) or `Alicia Taylor` (voice 1).
* `<lineText>` is a human-readable label. It is **not** a Wwise event name and is
  not interpreted; only its position in the file carries meaning.

A name that does not match the grammar is a `name-error`. An unknown voice name
is a `name-error`. A slot with the wrong number of voices or lines is a
`name-error`.

## 5. Slot → sound id formula

```
span         = voices * linesPerVoice
wwiseId      = base + (slot - slotBase) * span + voice * linesPerVoice + line
line         = 0 .. linesPerVoice-1   (position within the slot+voice group)
voice        = 0 .. voices-1          (Mike Rome = 0, Alicia Taylor = 1)
```

The XML `id` must equal `wwiseId`. This was verified for all 8,700 rows with zero
mismatches. Examples:

| Category | slot | voice | line | id |
|---|---:|---:|---:|---:|
| belt | 200 | 0 (Mike Rome) | 0 | 1097000000 |
| belt | 200 | 1 (Alicia Taylor) | 16 | 1097000033 |
| belt | 399 | 1 | 16 | 1097006799 |
| team | 9500 | 0 | 0 | 1098000000 |
| team | 9699 | 1 | 1 | 1098000799 |
| hometown | 1000 | 0 | 0 | 1099000000 |
| hometown | 1199 | 1 | 0 | 1099000399 |
| voiceover | 0 | 0 | 0 | 1085000000 |
| voiceover | 199 | 0 | 0 | 1085000199 |
| sfx | 0 | 0 | 0 | 1090000000 |
| sfx | 499 | 0 | 0 | 1090000499 |

The runtime event join is not proven here: the Wwise event catalog contains no
line events, and neither `Audio/WwiseEvents.jsfb` nor the stock
`RA_LINES_BS/directory_listing.adb2` references these ids. The proven contract is
slot → sound id → WEM entry in the matching package.

## 6. Package schema (AKPK sound table)

Each `sound/<package>.pck` is a Wwise AKPK package. The relevant part is the
sound entry table:

```
"AKPK" | header_size u32 | flags u32 | languages_size u32 | banks_size u32
| sounds_size u32 | externals_size u32
language section | bank table | sound table | external table | payload area
```

Sound table: `u32 count`, then `count` entries of 20 bytes
(`id | block_size | size | start_block | language_id`) or 24 bytes (with
`size_hi`). Payload offset is `block_size * start_block` when `block_size` is
non-zero, else `start_block`.

For these five packages:

| Package | Sounds | id range | Languages | Entry size | Banks/externals |
|---|---:|---|---|---:|---|
| `Custom_RingAnnouncer_BS.pck` | 6,800 | 1097000000..1097006799 | `english(us)`, `sfx` | 20 | empty |
| `Custom_RingAnnouncer_TS.pck` | 800 | 1098000000..1098000799 | `english(us)`, `sfx` | 20 | empty |
| `Custom_RingAnnouncer_HS.pck` | 400 | 1099000000..1099000399 | `english(us)`, `sfx` | 20 | empty |
| `Custom_VoiceOver.pck` | 200 | 1085000000..1085000199 | `sfx` | 20 | empty |
| `Custom_SFX.pck` | 500 | 1090000000..1090000499 | `sfx` | 20 | empty |

The package id set must equal the registry id set exactly. The repo's reader
`animation/tools/build-music-pck.js` (`inspectAkpkFile`) validates the header,
section sizes, entry geometry and payload bounds.

## 7. Validation rules

`validateSlotRegistry({ categories, xml, packages })` checks:

1. **XML presence and well-formedness.** Missing file, wrong root, bad rows,
   BOM/CRLF/declaration/blank-line deviations.
2. **Id integrity.** Decimal ids, no duplicates, no gaps, exact expected range.
3. **Name grammar.** Every name matches the category grammar; voice and line
   counts match the category.
4. **Formula.** Every row's `id` equals the formula-derived id for its
   slot/voice/line.
5. **Slot collisions.**
   * duplicate ids within a category;
   * duplicate ids across categories;
   * overlapping reserved spans between categories.
6. **Dangling references.**
   * `declaredNotPackaged`: registry id with no WEM in the matching package
     (registered but no audio);
   * `packagedNotDeclared`: package sound id with no registry row (audio not
     registered).
7. **Missing audio ids.**
   * gaps in the registry id sequence;
   * gaps in the package id sequence;
   * wrong package id range or sound count.
8. **Package validity.** The package must parse as a valid AKPK with no reader
   errors and no duplicate ids.

Severity: all of the above are errors. Format deviations that do not change the
parsed model (BOM, CRLF, XML declaration, inconsistent indent) are warnings.

## 8. Report schema

`aurora-forge/audio-slot-registry-report/v1`:

```
{
  schema, root, valid,
  categories: [{
    key, file, package, present, ok, rows, slots,
    idMin, idMax, expectedIdMin, expectedIdMax,
    format: { bom, crlf, declaration, indent, trailingNewline },
    parseErrors, warnings,
    duplicateIds:  { count, items, truncated },
    idGaps:       { count, items, truncated },
    slotGaps:     { count, items, truncated },
    nameErrors:   { count, items, truncated },
    formulaMismatches: { count, items, truncated },
    packages: [{ name, file, present, valid, errors, soundCount,
                 idMin, idMax, duplicateIds, idGaps }],
    references: {
      declaredNotPackaged: { count, items, truncated },
      packagedNotDeclared: { count, items, truncated }
    }
  }],
  collisions: { duplicateIdsAcrossCategories, overlappingSpans },
  summary: { categories, rows, packages, errors, warnings },
  errors: [], warnings: []
}
```

## 9. Tooling assessment (read / re-emit)

| Artifact | Read by existing repo tooling | Lossless re-emit |
|---|---|---|
| `custom_data_*.xml` | **No.** No repo parser exists; `audio-studio-service.js` only hardcodes the category spans as evidence strings. | **Yes, with the new renderer.** `render(parse(text)) === text` for all five real files. |
| `sound/*.pck` (AKPK) | **Yes.** `animation/tools/build-music-pck.js` `inspectAkpkFile` reads all five with zero errors. | **No.** `buildMusicPck` is a re-encoder: it reads WEM files from disk and rebuilds the header/tables/payload layout. It cannot read an existing package back (no WEM extractor), so it cannot round-trip an arbitrary package. The observed RA packages use a 52-byte two-language section; the builder's default is a 20-byte one-language section. |
| JSFB / SDB | **Not applicable.** The item contains no JSFB or SDB; the registries are not tables. `Audio/RingAnnouncer.jsfb` belongs to a different category. | — |

No archive was written for this item. The packages were inspected read-only.

## 10. Edge cases and failure modes

* **Wrong file name / category mapping.** `custom_data_game_mode.xml` is the
  voiceover bucket; mapping it to a game-mode table is wrong.
* **Partial registrations.** A registry may legitimately declare a subset in
  another pack; this validator treats gaps as errors for the five measured
  categories because their observed ranges are complete.
* **Extra audio.** A package with ids outside the category range is reported as
  `packagedNotDeclared` plus a range error.
* **Duplicate + gap.** A duplicate id and a compensating gap still fail on
  duplicate count, gap count and range.
* **Unknown voice name.** Reported as a name error; the row is excluded from
  formula grouping.
* **Large finding lists.** Finding arrays are capped at 100 items; `count` and
  `truncated` preserve the totals.
