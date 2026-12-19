# Cutscene fixtures (v116)

Byte copies of two WWE 2K26 cutscene tables, added beside the existing
`CutsceneFallbackData.jsfb` so the Cutscene Editor's registry/cast/fallback read
path can be exercised with real data. They are read-only test inputs: nothing in
a test or fixture setup writes to them.

Source tree (read-only): `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507`

| Fixture | Source | Bytes | SHA-256 | Rows |
|---|---|---|---|---|
| `CutsceneNoRegistry.jsfb` | `Root\Cutscene\CutsceneNoRegistry.jsfb` | 103,416 | `585CA0EC5AFFA627C3F8904730A88266AC932EEDF1407AA45781F7E80A150064` | 2353 |
| `CutsceneCastData.jsfb` | `Root\Cutscene\ListData\CutsceneCastData.jsfb` | 28,240 | `6AAC349EDC0FE5BDB3122DC91466F48A831B0171ED7E282A9B0DD34E305F4C7E` | 321 |
| `CutsceneFallbackData.jsfb` (already tracked) | `Root\Cutscene\ListData\CutsceneFallbackData.jsfb` | 14,204 | see existing file | 170 |

The fallback file was already present and is reused unchanged; only the two new
files are recorded above.

Copied 2026-11-12 (America/New_York) with `Copy-Item` from the v116
extraction; each destination was re-read and its SHA-256 compared to the source
(match confirmed for both). Sources were not modified.

## Coverage

`umbrella-app/scripts/smoke-pages.js` (deep pass for `cutscene-editor.html`)
copies these files into a temp tree as `Cutscene/CutsceneNoRegistry.jsfb` and
`Cutscene/ListData/` list tables, then asserts the registry grid shows at least
one real row through the real `cutscene-service`. ENG.sdb falls back to the
bundled reference SDB, as it does in the app. Structural only: this does not
prove game, loader or runtime acceptance.
