# Native fixtures (v116)

Byte copies of three WWE 2K26 reference payloads that the environment/roster
audit listed as missing tracked fixtures. They are read-only inputs for tests;
nothing in a test writes to them.

Source tree (read-only): `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507`

| Fixture | Source | Bytes | SHA-256 | Identifier | Rows |
|---|---|---|---|---|---|
| `belts/BeltDataTable.jsfb` | `Belts\_Jtables\BeltDataTable.jsfb` | 22,536 | `5933F78A20D145B4EC3F56FA4FB3BAE5F2188E9D5D4C19BBA2AC791A7B5A4CC8` | `Belt` | 112 |
| `particle/gamejptclconfig.jsfb` | `Root\Particle\gamejptclconfig.jsfb` | 26,304 | `6B1940D50574B42D24D62648514267F8823B7CA450E3D67C0A1800153B5C7942` | `Part` | 168 (plus a second 42-row vector) |
| `roster/CostumesTable.jsfb` | `Root\Characters\CostumesTable.jsfb` | 33,992 | `AEBCE9A45099EBD6C38EC6C87CA5CEB0BC239867D5881E1EEA773FB4D998DBEC` | `Cost` | 1983 |

Copied 2026-11-11 (America/New_York) by reading the source and writing a new
file, then re-reading both and comparing bytes. Sources were not modified.

## Which copy was chosen

The v116 extraction has two copies of some payloads: a top-level folder and a
nested `Root\` copy. The `Root\` copy is the one that matches the audited row
counts, so it is the one recorded here.

| Requested | Top-level copy | `Root\` copy (used) |
|---|---|---|
| `BeltDataTable.jsfb` 112 rows / 22,536 B | 112 / 22,536 (byte-identical) | 112 / 22,536 |
| `gamejptclconfig.jsfb` 168 rows | 165 rows / 25,800 B | **168 rows / 26,304 B** |
| `CostumesTable.jsfb` 1983 rows / 33,992 B | 1975 rows / 33,856 B | **1983 rows / 33,992 B** |

## Recorded expectation mismatches (reported, not adjusted)

- **`gamejptclconfig.jsfb` size.** The audit note says "168 rows / ~23.7 KB".
  No v116 copy matches both: the 168-row file is 26,304 B (25.7 KiB). The
  23,728-byte payload (bundled skeleton and `bakedfile01.cak`, SHA-256
  `E92E1E61A616DBD5B58DCDE1A18691BAEAD56C6EDDAB537A58E3A675DE1C113A`) has
  **152** rows. Size and row count in that note belong to two different files.
  The fixture pinned here is the 168-row v116 copy.
- **`BeltDataTable.jsfb`.** Both extract locations and the tracked load-order
  audit copy
  (`animation/workflows/victory-6100-2k19/outputs/active-load-order-audit-20261023/left/Belts/_Jtables/BeltDataTable.jsfb`)
  are byte-identical, so the choice of location is not significant. The bundled
  skeleton copy is a different, older file: 20,808 B, 105 rows, SHA-256
  `D22C1A74B541B055259FBC86D210FAF89682C8F76555509C7D1B3327458EDA69`.
- **`CostumesTable.jsfb`.** 1983 rows / 33,992 B matches exactly. For reference,
  the other local copies measured: load-order audit 1,963 rows / 33,660 B; an
  extracted stock snapshot 1,998 rows / 34,232 B.

## Coverage

`umbrella-app/electron/services/native-fixtures.test.js` asserts the sizes,
hashes and row counts above, then:

- `BeltDataTable.jsfb` 112 -> 113 through the generic duplicate writer;
- `gamejptclconfig.jsfb` 168 -> 169 through the generic duplicate writer, with
  the untouched 42-row vector checked by re-walk;
- `CostumesTable.jsfb` 1983 -> 1984 through
  `animation/tools/append-2k26-costume-entry.js`, with all 1,983 existing rows
  compared field-by-field.

Every writer writes to a temp directory that the test deletes, and each test
re-hashes the tracked fixture. Structural only: none of this proves game,
loader or runtime acceptance.
