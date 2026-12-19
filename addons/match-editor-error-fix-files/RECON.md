# RECON — `match-editor-error-fix-files`

**Item:** Match Editor Error Fix Files (JSFB data fix set, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\Match Editor Error Fix Files\BakeMe\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files and hashes

SHA-256 from the files; full list in
`.local/addons-analysis/match-editor-error-fix-files/input-hashes.txt`.

| Path | Bytes | SHA-256 | vs v116 stock |
|---|---:|---|---|
| `Gameplay\GameplayGroup.jsfb` | 287 512 | `AE6702C55A0BD530DAA210E738555DECE9DED769EDC495EAC89DF04316FD17BC` | **different** (+64 B) |
| `Gameplay\MatchTypes\MatchTypeGroup.jsfb` | 43 192 | `3A6FB95579138651951EE4FC7A4710BB79173321184080BB689CEF082CA90982` | identical |
| `MatchCreator\MatchCreatorTables.jsfb` | 73 440 | `62E6AE66E493ACCA0879976E25CA61528EEF10D3596662DDE9F2298B8F98DA2E` | identical |
| `Rules\GameTypeData.jsfb` | 27 928 | `1EFCA504F01B5F7CC62F4128DA790AA65A8D0242A862A2E1DD8AC7AC21852DFB` | identical |
| `Rules\TagRuleData.jsfb` | 56 028 | `55B1F026741C5BD3BCAE4F27B180A4DE2783603F34FB62C847B3DE1E97500389` | identical |
| `SharedGameplay\MatchTypeData.jsfb` | 3 456 | `247326966E1C7BEF4FEDBA104E3A5FFD4D6D1D64EBCCECFD1AF4E80071BDEB19` | identical |

Stock reference: `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root`
(`GameplayGroup` there is 287 448 B, `47512D8402D447E9ABEFAB5285DE2123CD090E28F3C26D72B7C8E46C2C199E22`).

## 2. Classification

* **Data fix set:** six JSFB tables, no code, no README, no SDB.
* **Not a full replacement set:** five of six files are byte-identical to v116
  stock. Only `GameplayGroup.jsfb` differs.
* **No executable, no DRM/anti-cheat/payment content.**

## 3. Stock source and tooling

| Need | Module |
|---|---|
| JSFB header/root parse | `animation/tools/aurora-formats/jsfb.js` (over `jsfb-append-lib.js`) |
| Structural table/vector diff | `animation/tools/diff-jsfb-tables.js` |
| Same-width write + byte guard | `animation/tools/jsfb-field-editor.js` |
| Prior art (copied into this item) | `addons/tribute-new-match-types-mod/src/matchtype_plan.js` pattern |

## 4. Measured facts

* All six files parse. `GameplayGroup` reports identifier `GpGr`, root at
  `0xA4`, 74 root fields, 1 315 record-vector entries, table walk hits the
  10 000-table report cap (`truncated: true`); the other five are not truncated.
* Zero-change write through the existing field editor is byte-identical for
  **all six** files (hash compare in `parse-report.json`).
* Stock vs fix for `GameplayGroup`: **+64 bytes**, same table count at the cap,
  same record count (1 315), **0 changed records** in the record vector.
* Root-reference shifts form four bands: `0`, `+4`, `+32`, `+56`, i.e. three
  insertions before referenced objects plus trailing change(s).
* Root field 0 points to a 28-byte record that changed:
  stock `[1123024896, 17, 544, 520, 48, 4]` → fix
  `[1123024896, 17, 552, 528, 56, 4]` (three size/count words +8).
* A 12-byte record changes from `{152, 4}` (vtable `0x460EC`) to `{0}` (vtable
  `0x460A8`).
* A new 28-byte table appears at `0x18B8`: `f0=105`, `f1=105050`,
  `f2=12-byte {0x5FBA7D84, 0xA6568438, 0}`, `f3=0x7039260D`, referenced from a
  vector slot at `0x15C0`.

## 5. Files produced

`src/gameplay_fix_report.js` (read-only describe/validate),
`tests/gameplay_fix_report.test.js`, and the four Markdown documents.
Evidence: `diff-gameplaygroup.json`, `parse-report.json`, `node-test.txt`,
`input-hashes.txt` under `.local/addons-analysis/match-editor-error-fix-files/`.
