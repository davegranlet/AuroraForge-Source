# Match-type table comparison evidence

Date: 2026-11-02 (America/New_York)

Scope: the two match-type packages in `D:\release-tests\tools\extracted`:

- `Unlocked Match-Types Mod 2K26` — one payload, `BakeMe/SharedGameplay/MatchTypeData.jsfb` (3,504 bytes).
- `TRIBUTE - New Match Types Mod` — two variants, each with `MatchCreator/MatchCreatorTables.jsfb`,
  `Rules/GameTypeData.jsfb`, `Rules/TagRuleData.jsfb`, and `SharedGameplay/MatchTypeData.jsfb`:
  - **HIAC only** (keeps Underground Handicap): 73,312 / 27,856 / 56,060 / 3,536 bytes.
  - **HIAC + Underground** (replaces Underground Handicap): 73,352 / 27,784 / 56,016 / 3,520 bytes.

Everything below was produced read-only by `animation/tools/diff-jsfb-tables.js`, exposed in the app
through the JSFB Editor "Compare two tables" panel
(`umbrella-app/electron/services/jsfb-editor-service.js` `compareFiles`). No field names are
assigned; offsets, widths, and raw bytes only.

## 1. MatchTypeData.jsfb

| Comparison | Tables | Records | Records changed | Nested vector changes |
| --- | --- | --- | --- | --- |
| HIAC only vs unlocked | 169 → 171 | 36 → 36 | 1 | 3 |
| HIAC + Underground vs unlocked | 169 → 170 | 36 → 36 | 2 | 5 |

The top-level record vector (root field 0, 36 five-field records) is **byte-identical** in all three
files. Every change is inside a record's field-4 vector of two-field sub-tables. The later v116
cross-check below resolves record 5 as `I QUIT`; each nested entry is a one-byte code (`f0`) paired
with an English SDB string ID (`f1`).

| Variant | Record | Field 4 | Change |
| --- | --- | --- | --- |
| HIAC only | 5 | 1 → 3 entries | added `f0=0x12 f1=0x6E0C1079`, added `f0=0x60 f1=0x7FC45CD2` |
| HIAC + Underground | 5 | 1 → 3 entries | added `f0=0x12 f1=0x6E0C1079`, added `f0=0x6A f1=0x7F720823` |
| HIAC + Underground | 11 | 4 → 3 entries | removed `f0=0x6A f1=0xA6BA5D36` |

The `f0` byte values are visible in the structural diff as `12`, `60`, `6A`, and `8E`. The table
uses the corresponding SDB string IDs in `f1`; the hex shown here is the raw little-endian byte
sequence from the file.

Both mods **append** to record 5 and preserve the original entry (`f0=0x8E`, raw `f1` bytes
`C064615F`, SDB text `ONE ON ONE`). Only the
"replaces Underground Handicap" variant also **removes** an entry, from record 11 — which matches the
pack README ("one of the versions replaces the Underground Handicap match for the Underground I
Quit"). This is exactly the shape Aurora's existing `spliceAppend` infrastructure supports, but a
complete user-facing writer still needs coordinated, semantically verified updates to its other
carrier tables.

## 2. GameTypeData.jsfb (156 records in both variants)

One record changed: **record 106**.

| Field | HIAC only | HIAC + Underground |
| --- | --- | --- |
| f1 | `03 00` | `02 00` |
| f3 | `04` | `01` |
| f4 | `CA0186E9` | `C064615F` |
| f9 | `CA0186E9` | `C064615F` |
| f11 | `01` | (absent) |
| f14 | `9D7B7F7D` | `7F720823` |

In the tested package pair, fields `f4` and `f9` hold the same raw SDB ID bytes in each row. The
v116 SDB lookup confirms these are name strings, not opaque hashes. The exact role of these two
fields in the GameTypeData schema remains unknown. The replacement variant's changed values and
match-type behavior must be interpreted in the context of its matching base version; the v116
cross-check documents unrelated version drift.

## 3. TagRuleData.jsfb (157 tables, 156 records in both variants)

| Record | Change |
| --- | --- |
| 18 | f18 added (`01`) |
| 96 | f3 removed (`01`) |
| 106 | f5, f6, f7, f8, f9, f19 removed (`01`) |

Table shape deltas: one `354/92/175` table becomes `354/48/175` (44 bytes smaller), consistent with
the six removed one-byte fields in record 106.

## 4. MatchCreatorTables.jsfb (6,410 tables, 156 records in both variants)

**No record changed at all.** Only the population of small table shapes moved:

| Shape (vtable/object/fields) | HIAC only | HIAC + Underground | Delta |
| --- | --- | --- | --- |
| `4/4/0` | 1,966 | 1,956 | −10 |
| `6/8/1` | 1,049 | 1,048 | −1 |
| `8/8/2` | 3,143 | 3,154 | +11 |

Eleven inline two-field tables replaced ten empty tables and one one-field table, while all 156
top-level records stayed byte-identical. A byte-level diff would have suggested this file was heavily
edited; the structural comparison shows the record layer is untouched.

## 5. What this does and does not establish

Established:

- the three `MatchTypeData.jsfb` files preserve the 36 top-level rows and differ by appends/removals
  inside record field-4 vectors;
- in the v116 control, MatchTypeData field 1/2 on all 36 rows resolve to title/description strings,
  and the I QUIT nested-option `f1` values resolve to English SDB labels;
- the tested variant pair differs in `GameTypeData` record 106, whose field 0 matches the
  `0x6A` option code; the exact behavior of its changed fields remains unresolved;
- `TagRuleData` record 106 loses six boolean-looking fields in the replacement variant;
- `MatchCreatorTables` records are untouched in both variants.

Not established:

- what the one-byte option code means beyond its matching GameTypeData field-0 value;
- the complete GameTypeData/TagRuleData field semantics and all required coordinated edits for a
  new option;
- whether appending an entry is sufficient for the game to accept a new match type.

## 6. Cross-check against the v116 stock carriers (2026-11-07)

Ran Aurora's read-only `animation/tools/diff-jsfb-tables.js` against the v116 reference files at
`D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` and the two extracted Tribute package variants. Full structural reports are in
`.local/tribute-matchtype-stock-v116-compare-20261107/`.

The stock `SharedGameplay/MatchTypeData.jsfb` is 3,456 bytes, SHA-256
`247326966E1C7BEF4FEDBA104E3A5FFD4D6D1D64EBCCECFD1AF4E80071BDEB19` (166 tables, 36 top-level
records). Compared with it:

| Tribute package | MatchTypeData result | Other carrier result |
| --- | --- | --- |
| HIAC only | 36 records remain 36; 4 records differ, with field-4 nested-vector changes; +5 tables / +80 bytes | GameTypeData: 1 record differs; TagRuleData: 17; MatchCreatorTables: 1 |
| HIAC + Underground | 36 records remain 36; 4 records differ, with field-4 nested-vector changes; +4 tables / +64 bytes | GameTypeData: 2 records differ; TagRuleData: 17; MatchCreatorTables: 1 |

This establishes that the tested package outputs do **not** equal a simple, isolated change from the
v116 stock set: multiple carrier records and table shapes differ as well. Those differences may
reflect base-version drift or other package edits; the structural diff cannot assign intent. The
HIAC-only variant's changed MatchTypeData records against v116 are 5, 10, 11, and 13. Therefore,
do not replace current tables with either package and do not use either full package as a v116
template. The earlier same-package-family comparison still establishes that its HIAC addition
preserves the existing top-level record vector and appends within record 5's field-4 vector; it
does not establish that this alone creates a working game match type.

This cross-check does not label fields, prove the mod packages' exact base build, or establish
runtime acceptance. A future authoring operation must begin from the user's current target files,
preserve existing rows/graph, make only schema-supported additions, verify all non-target records
and bytes, and keep any replacement/removal behavior explicit and opt-in. Until the related
identifiers and rule-table changes are understood, the match-type editor remains planned rather
than verified working.

The next evidence step is to identify the exact base version for each package and compare against
that matching stock set; only then can a minimal append-only prototype be evaluated safely.

## 7. v116 `Gameplay/MatchTypes/MatchTypeGroup.jsfb` structure (2026-11-07)

Inspected the read-only v116 file with Aurora's `animation/tools/inspect-jsfb-graph.js` and
`animation/tools/jsfb-append-lib.js` reader primitives:

- File: `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Gameplay\MatchTypes\MatchTypeGroup.jsfb`
- Size: 43,192 bytes; identifier `GAME`; SHA-256
  `3A6FB95579138651951EE4FC7A4710BB79173321184080BB689CEF082CA90982`
- Reader result: 2,251 validated tables, not truncated; root at byte offset 32, with ten root fields
  (field indexes 0–9).
- Root field 1 points through a wrapper table to a four-item vector. Its entries resolve through
  one-field tables to raw u32 values `262466`, `263094`, `263109`, and `262464`.
- Root field 4 points through a wrapper table to a 156-item vector. Each item is a one-field
  wrapper to a nested vector; 154 nested vectors have 9 elements and 2 are empty.
- Queried the four field-1 values against v116 `Sdb/ENG.sdb` with Aurora's `sdb-2k26.js`
  `indexRecords()` reader (version 256; 113,838 records). All four lookups returned no string
  record. This rules out those four values being direct IDs in that English SDB snapshot; it does
  not establish what they identify.

These are structural facts only. They do not establish that the four u32 values are match-type
identifiers or that the 9-element vectors describe selectable match types. In the separate scalar
fields, observed SDB-backed labels include `DEFAULT`, `CATWALK`, and `GARAGE`; they look like arena
or location labels, not the match-type title list. This file is not yet an established
match-type-writer target. Do not edit it based on this structure alone.

## 8. Match-type labels and option IDs resolved through SDB (2026-11-07)

Read v116 `SharedGameplay/MatchTypeData.jsfb` with Aurora's structural reader and resolved the
scalar fields through v116 `Sdb/ENG.sdb` using Aurora's `sdb-2k26.js` codec. The file is 3,456
bytes (SHA-256 `247326966E1C7BEF4FEDBA104E3A5FFD4D6D1D64EBCCECFD1AF4E80071BDEB19`), contains 36
top-level rows, and every row's field 1 and field 2 resolve to an English SDB record. Field 1 is
the visible title and field 2 is its description. This identifies the user-facing match-type list
and its name source, rather than `Gameplay/MatchTypes/MatchTypeGroup.jsfb`.

Top-level record 5 resolves to `I QUIT` (title SDB ID `2027306925`, description SDB ID
`2239858690`). Its field-4 vector in v116 contains one option, `ONE ON ONE` (one-byte code `0x8E`,
name SDB ID `1600218304`). Comparing the two Tribute package variants against this current v116
carrier, that same nested vector has three entries in each variant:

| Variant | Preserved entry | Appended entry | Appended entry |
| --- | --- | --- | --- |
| HIAC only, keep Underground Handicap | `0x8E` / `ONE ON ONE` | `0x12` / `HIAC` (SDB ID `1846284409`) | `0x60` / `BRAWL` (SDB ID `2143575250`) |
| HIAC + Underground, replace Handicap | `0x8E` / `ONE ON ONE` | `0x12` / `HIAC` (SDB ID `1846284409`) | `0x6A` / `UNDERGROUND` (SDB ID `587756159`) |

The pair's second value is therefore an SDB string ID, not an opaque hash. The first value is a
one-byte code; its precise semantics remain unlabeled. Cross-checking v116
`Rules/GameTypeData.jsfb` and `Rules/TagRuleData.jsfb` shows the same one-byte values in field 0 of
records in both tables:

| Option code | SDB label | GameTypeData record | TagRuleData record |
| --- | --- | ---: | ---: |
| `0x8E` | `ONE ON ONE` | 142 | 142 |
| `0x12` | `HIAC` in the Tribute variant | 18 | 18 |
| `0x60` | `BRAWL` in the HIAC-only variant | 96 | 96 |
| `0x6A` | `UNDERGROUND` | 106 | 106 |

This gives a data-backed join from the nested I QUIT option code to corresponding records in both
rule carriers. It does not establish which fields in those rows control each behavior, how to
allocate a new code, or whether new rows can be appended and accepted by the game.

The side-by-side comparison confirms an append-only path for the nested I QUIT option list: both
variants retain the original `ONE ON ONE` option. The package named “HIAC only” also adds the
`BRAWL` option, while the alternate package adds `UNDERGROUND` and is explicitly described as
replacing an existing Underground Handicap behavior. Aurora must preserve the current entries;
the replacement variant is not an acceptable default for an additive editor.

This resolves the match-type title source and one nested option-to-rule-row link. It does not yet
provide a complete safe writer: `GameTypeData` and `TagRuleData` semantics, record cloning rules,
unique-code allocation, all required cross-table updates, and runtime acceptance still need to be
established before implementing a full “add match type” operation.

### Physical-width check for the linked code fields

The structural reader emits a convenience `u32` value even when a field is physically narrower.
For these code fields, use `storageWidth` and `storageBytes`; the `u32` property includes adjacent
bytes and must not be interpreted as the field's stored value. Rechecked against the complete v116
reader reports:

| Carrier / row | Table offset | Field 0 byte offset | Stored width | Stored byte |
| --- | ---: | ---: | ---: | --- |
| `SharedGameplay/MatchTypeData.jsfb`, I QUIT option | 2832 | 2839 | 1 | `8E` |
| `Rules/GameTypeData.jsfb`, row 142 | 3080 | 3086 | 1 | `8E` |
| `Rules/TagRuleData.jsfb`, row 142 | 5984 | 5989 | 1 | `8E` |

The matching `0x8E` bytes are therefore a directly observed one-byte join across these three
records, not a match between the reader's wider convenience integers. In the I QUIT option row,
field 1 starts at byte 2840, has width 4, and stores SDB ID `1600218304` (`ONE ON ONE`). The parent
I QUIT table is at offset 2796; its title and description fields store SDB IDs `2027306925` and
`2239858690`. This strengthens the observed data join, but it still does not identify the other
rule fields, establish a safe new-code allocation rule, or prove runtime acceptance.

The complete v116 option scan is now recorded in `MATCHTYPE-V116-CROSSWALK.md`: all 129 nested
option entries across the 36 visible rows resolve to exactly one `GameTypeData` row and one
`TagRuleData` row by the physically stored one-byte code (127 distinct listed codes; no missing or
ambiguous joins). Twenty-eight other rule codes in each carrier do not appear in those option
vectors. Those unlisted rows are investigative leads, not proven available IDs or proof that a
new option can be activated. The crosswalk records row offsets, labels, and source hashes.

One collision is now clear: v116 code `0x12` already selects `GameTypeData` record 18, whose
resolved fields identify FIRST BLOOD; its paired `TagRuleData` record is also present. The
HIAC-only Tribute package appends an I QUIT option labelled HIAC with that same code, and its
version compared with v116 has GameTypeData record 18 changed so fields 5/10 resolve to HELL IN A
CELL, with other rule fields changed as well. This proves that `0x12` is not a free code in the
v116 files and that the package's mapping cannot be copied as an add-only v116 recipe. Because the
package's exact stock base version is not established, the diff alone cannot say whether every
record-18 change was made by the mod or came from version drift.
