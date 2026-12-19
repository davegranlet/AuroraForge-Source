# RECON — `remastered-hotfixes`

**Item:** Remastered Hotfixes (data set, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\Remastered Hotfixes\Remastered Hotfixes\BakeMe\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Files, hashes and classification

SHA-256 taken from each file; list in
`.local/addons-analysis/remastered-hotfixes/input-hashes.txt`.

| File | Bytes | Class | Stock | Fix pack (`match-editor-error-fix-files`) |
|---|---:|---|---|---|
| `AnimSystem\wwe\wwe.adefs` | 15 105 031 | **changed** | 14 309 652 (`C6D56F23…`) | n/a |
| `Gameplay\GameplayGroup.jsfb` | 287 456 | **changed** | 287 448 (`47512D84…`) | 287 512 (`AE6702C5…`) |
| `Gameplay\MatchTypes\MatchTypeGroup.jsfb` | 43 192 | stock | identical | identical |
| `MatchCreator\MatchCreatorTables.jsfb` | 73 440 | stock | identical | identical |
| `Rules\GameTypeData.jsfb` | 27 928 | stock | identical | identical |
| `Rules\TagRuleData.jsfb` | 56 028 | stock | identical | identical |
| `SharedGameplay\MatchTypeData.jsfb` | 3 456 | stock | identical | identical |

So **five of seven are stock copies** (also byte-identical to the earlier
match-editor fix pack); only the `.adefs` and `GameplayGroup.jsfb` are real
changes. No file is unique to this pack in the stock set.

## 2. `.adefs` variant and delta

Measured with `addons/unique-anim-manager-required-file/src/adefs_variant_report.js`
(imported read-only):

| Fact | Value |
|---|---|
| wrapper / codec | `_rev` v6, **Oodle** |
| payload head | `epyt` **v0** + `jorp` → **project variant** (same family as `wwe.adefs` in the Unique Anim Manager item) |
| expanded payload | 131 497 953 → **144 990 632** (**+13 492 679 B**) |
| first difference | payload offset 618 952 (same argument-collection head as the earlier item) |
| new NUL-bounded names | **54**, 0 removed |
| name sample | `AEW_65212_Pin_Cancel/Elimination/Kickout/Loop/Victory`, `AEW_65224_…`, `AEW_65230_…`, `DEADEYE_65232_Pin_…` |

This is a large additive extension of the project catalog (AEW/DEADEYE pin
sequences), not a small scalar fix.

## 3. `GameplayGroup.jsfb` delta

* vs stock: **+8 bytes**, one root-reference band `+4` from target `286 836`
  (field 1); full record diff: **0 changed, 0 added, 0 removed**.
* Byte detail: one extra 4-byte vector slot (`0x000005F6`) is added, with the
  adjacent count/size words incremented by 4 (count `0x12` → `0x13`).
* vs the match-editor fix pack: **−56 bytes**, no changed records. The fix pack
  adds three objects (+4/+32/+56); this hotfix does not include them, so the two
  are different fixes, not supersets.

## 4. JSFB duplication

The five stock JSFBs are byte-identical to `match-editor-error-fix-files`
(evidenced by hashes above). No re-derivation of that item's diff is needed;
that part is `integrate-existing`.

Evidence under `.local/addons-analysis/remastered-hotfixes/`:
`report.json`, `adefs-report.json`, `diff-gameplay-stock.json`,
`diff-gameplay-vs-fixpack.json`, `node-test.txt`.
