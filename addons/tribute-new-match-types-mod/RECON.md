# RECON — `tribute-new-match-types-mod`

**Item:** TRIBUTE — New Match Types Mod (JSFB data pack, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE - New Match Types Mod\TRIBUTE - New Match Types Mod\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files and hashes

SHA-256 taken from the files (`Get-FileHash -Algorithm SHA256`); full list in
`.local/addons-analysis/tribute-new-match-types-mod/input-hashes.txt`.

| Path (relative) | Bytes | SHA-256 |
|---|---:|---|
| `README.txt` | 610 | `FEC5945CC6CC97616ADBA45BA189643C690396E48C1A2ADB04FAA405070EC5DF` |
| `I QUIT HIAC ONLY - KEEP UNDERGROUND HANDICAP\BakeMe\MatchCreator\MatchCreatorTables.jsfb` | 73 312 | `6A58F0B13560DD089813E9701BD44420BFEA10B2C60FC4C766A4770C9AB405EA` |
| `…\Rules\GameTypeData.jsfb` | 27 856 | `483ACB13367F63A6C832EE8CF36BD734E572D99B8000DC9B5A679672236A957F` |
| `…\Rules\TagRuleData.jsfb` | 56 060 | `14184070F362317414EF1799A986E43751D2D995C301D7652210EA40B931CBB8` |
| `…\SharedGameplay\MatchTypeData.jsfb` | 3 536 | `582EAD07E720DFF3023140C3821A8402C2A092392D7721FC7E5080734F143CE5` |
| `IQUIT HIAC AND I QUIT UNDERGROUND - REPLACES I QUIT HANDICAP\…\MatchCreatorTables.jsfb` | 73 352 | `FE5DDFC75EB67300070B4B009C5B9E895C9D5EEEC0739416873C6864ABC6C98D` |
| `…\Rules\GameTypeData.jsfb` | 27 784 | `F7A53FE44BE663A506A6D057A40F5C8A22DA7DA2D2E6ACD9958EEEE9560EB368` |
| `…\Rules\TagRuleData.jsfb` | 56 016 | `44EFBDAA97BD6CAEA5A846822854672D3589B632AF5CADCD4739E9A2AF6A1B7F` |
| `…\SharedGameplay\MatchTypeData.jsfb` | 3 520 | `1386A22266E412349DBD44579E2152917AB2683B0D72AEC334632E6284E87444` |

Nine files, two variants. No code, no archives, no `.sdb` (the pack relies on the
game's existing `ENG.sdb`).

## 2. Classification

* **Asset/data pack:** four JSFB (FlatBuffers) tables per variant, each a full
  standalone table, not a diff file.
* **Install model (from README):** paste the chosen `BakeMe` over the Tribute
  `BakeMe` and rebake with CakeView. It overwrites four shared tables.
* **No executable, no loader plugin, no payment/DRM/anti-cheat logic.**

## 3. Stock comparison inputs (read-only)

| Stock file | Bytes | Source |
|---|---:|---|
| `Rules\GameTypeData.jsfb` | 27 928 | `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` |
| `Rules\TagRuleData.jsfb` | 56 028 | same |
| `MatchCreator\MatchCreatorTables.jsfb` | 73 440 | same |
| `SharedGameplay\MatchTypeData.jsfb` | 3 456 | same (`247326966E1C7BEF4FEDBA104E3A5FFD4D6D1D64EBCCECFD1AF4E80071BDEB19`) |

Repository fixtures `animation/tools/fixtures/matchtype/{Rules,MatchCreator}` hold
the first three and are byte-identical to the extract copies used here; the
fixtures are used by the tests so they can run without the game extract.

## 4. Existing Aurora tooling used (no new parser)

| Need | Module |
|---|---|
| FlatBuffer table/vector walk, structural diff | `animation/tools/diff-jsfb-tables.js` |
| Same-width field read/write with byte-identity guard | `animation/tools/jsfb-field-editor.js` |
| Header/root inspection | `animation/tools/aurora-formats/jsfb.js` (wrapper over `jsfb-append-lib.js`) |
| Additive row append (existing proven operation) | `animation/tools/append-2k26-matchtype-entry.js` / `jsfb-clone-append.js` |
| SDB string lookup for name ids | `animation/tools/sdb-2k26.js` |

Prior project analysis of this same pack exists in
`inventory/6th-tools/tribute-new-match-types.md` and
`inventory/6th-tools/matchtype-additive-implementation.md`; its conclusions were
re-measured here rather than trusted (numbers below match).

## 5. Files produced by this item

* `src/matchtype_plan.js` — planner/classifier over the existing diff + field
  editor (does not parse JSFB itself).
* `tests/matchtype_plan.test.js` — offline tests; input-dependent tests skip.
* `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`.

Evidence (not committed): `evidence.json`, diff JSONs, `node-test.txt`,
`plan-A-gametype.json` under `.local/addons-analysis/tribute-new-match-types-mod/`.
