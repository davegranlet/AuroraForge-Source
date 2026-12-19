# Audio fixtures (v116)

Byte copies of three WWE 2K26 audio reference tables used by the Audio Studio's
table editor. They are read-only test inputs: nothing in a test or fixture setup
writes to them. Deep-pass fixtures are copied from here into a temp tree.

Source tree (read-only): `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507`

| Fixture | Source | Bytes | SHA-256 | Rows |
|---|---|---|---|---|
| `MusicList.jsfb` | `Root\Audio\MusicList.jsfb` | 67,128 | `95B9FBF1F4AE32178D27ADDB2A62FDF3EBA09216CA8BFEB948C786AEC917BF39` | 763 |
| `BnkPckData.jsfb` | `Root\Audio\Generated\BnkPckData.jsfb` | 5,492 | `66FCD3D5CA6DD748CE874A47DE601D7BFCAC5C129C1924BE735DC9EFE8BC0B5D` | 62 |
| `Soundtracks.jsfb` | `Root\MSC\Global\Soundtracks.jsfb` | 928 | `E6CF95F5E164EC4E1B82A7DD9B06597E14C8E671A91DA1F38F18A3E6B0B69D15` | 16 |

Copied 2026-11-12 (America/New_York) with `Copy-Item` from the v116
extraction; each destination was re-read and its SHA-256 compared to the source
(match confirmed for all three). Sources were not modified.

Row counts above are what `audio-tables-service` reports for the largest vector
in each table; they are recorded here for future fixture drift checks.

## Coverage

`umbrella-app/scripts/smoke-pages.js` (deep pass for `audio-studio.html`) copies
these three files into a temp tree as `Audio/MusicList.jsfb`,
`Audio/Generated/BnkPckData.jsfb` and `MSC/Global/Soundtracks.jsfb`, then asserts
the page's audio table body shows at least one real row through the real
`audio-tables-service`. Structural only: this does not prove game, loader or
runtime acceptance.
