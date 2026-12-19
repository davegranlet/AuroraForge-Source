# RECON — `attire-parts-removal-2k26-v9-7`

**Item:** Attire Parts Removal 2K26 V9.7 (T0, format-or-assets)
**Input (read-only):** `D:\Addons-Torip\decompile\Attire Parts Removal 2K26 V9.7\`
**Worker:** W8
**Date:** 2026-11-10 (America/New_York)
**Decision:** `implement` (HPL mask planner) — the capability is a data edit, not an
asset pack.

## 1. Inventory

12 files, 129 700 100 B total. No PE, no .NET, no script, no config.

| Path under input | Bytes | SHA-256 |
|---|---:|---|
| `BakeMe\AnimSystem\wwe\wwe.adefs` | 14 309 873 | `B419AEB7338396143C292864C87483439E348456B73FB123A4DD60EC4A242DC0` |
| `BakeMe\Characters\109_Hollywood_Hogan_2002\Default_Attire\Attire.mcd` | 12 946 252 | `848E1586C3878F2E97795A6F82127BA05945D33CE6043201DA7D797B824ED5D3` |
| `BakeMe\Characters\123_Rey_Mysterio_2019\123_Default_Attire\123_Attire.mcd` | 2 395 144 | `C6851A4019BDC1448B2C5A0D0AA7A7E68BFEFEEF3F40BBF0497111ACAD645A35` |
| `BakeMe\Characters\1506_Flammer\Default_Attire\Attire.mcd` | 10 253 336 | `F806BCDDF8AFD8BC6D032A84911B1DEC1175F67E89381EB67AA009860E76A6E0` |
| `BakeMe\Characters\210_Undertaker_BigEvil_2003\210_Default_Attire\210_Attire.mcd` | 13 123 524 | `50C071AFE9BE46236405BFF0C02150905D09B83DD287A607B9EABEE4CAED990A` |
| `BakeMe\Characters\246_Mankind\246_Default_Attire\246_Attire.mcd` | 10 750 572 | `9F0BD6A6D1B7667539D175FFF4A8257EC4E0EFCB2430475AA6FEEE5EB82C74A0` |
| `BakeMe\Characters\312_CM_Punk\312_Default_Attire\312_Attire.mcd` | 17 846 908 | `6750BE62BD6540B5F7E0F799F06DA06C1401A7573A59EC62349368F0BC44A99E` |
| `BakeMe\Characters\337_Vader\337_Default_Attire\337_Attire.mcd` | 14 175 272 | `A49B7E613D2AFF7AD655A9B0AFF06B4B01FE25E615C05A625F3E0A46355A7F70` |
| `BakeMe\Characters\343_Brock_Lesnar\Default_Attire\Attire.mcd` | 19 417 836 | `9B3F5342B02E8F263AD89B8D29DEEE6FD8B0E51B071101DE492360ED7F760EE2` |
| `BakeMe\Characters\927_Raquel_Rodriguez\927_Default_Attire\927_Attire.mcd` | 8 286 264 | `31684DDE18A381FC6473B10CB408EB461854527C687DD04905108CF2068B175D` |
| `BakeMe\Characters\958_Hulk_Hogan_2002_nWo\958_Default_Attire\958_Attire.mcd` | 12 237 452 | `058F85EFF4B02A2BF5F434E7B1DA32A0F3AF69E8063F53A241548E2EC3C97270` |
| `BakeMe\Gameplay\GameplayGroup.jsfb` | 290 264 | `6BD610FBE3764EAEFFE371F08E42661F3704D610BE474A8CCD7F96BB06777353` |

Classification: `data` / T0 / `format-or-assets`. The queue note ("no code, needs
format support or our own equivalent assets") is correct in spirit but the
capability is narrower than "equivalent assets": the pack is a **data edit** to a
format Aurora can now read and write.

## 2. Reference controls used

Read-only, from `AURORA_2K26_EXTRACT` (`…\aurora-full-extract-v116-20260903-221507\Root`):

| File | Bytes | SHA-256 |
|---|---:|---|
| `Characters\246_Mankind\246_Default_Attire\246_Attire.mcd` | 8 187 260 | `43E4FDD2B0522D9DB0827EDC3EE06CEAF2477573F9F930CC9FD7F06FB357CD9E` |
| `AnimSystem\wwe\wwe.adefs` | 14 309 652 | `C6D56F234607112BBB90EA3E90B605F924A712A6E2499C23D49F5427C261256C` |
| `Gameplay\GameplayGroup.jsfb` | 287 448 | `47512D8402D447E9ABEFAB5285DE2123CD090E28F3C26D72B7C8E46C2C199E22` |

The stock tree is v116; the pack's `MDL!` payload is a different build/re-export
(bone names differ by one, payload ~2× larger). That difference is **not** the
mod: every other sub-stream is byte-identical.

## 3. Existing Aurora tooling reused

| Need | Tool |
|---|---|
| MCD container facts / part names | `animation/tools/mcd-2k26.js` (read-only) |
| JSFB record differ | `animation/tools/diff-jsfb-tables.js` |
| Sub-stream envelope walk (CTG) | `addons/blender-addon-v2-10-3/src/ctg.js` `findMcdSubstream` |
| Cleanroom gate | `addons/_tools/verify-cleanroom.mjs` |

No existing Aurora tool decoded the HPL sub-stream; `blender-addon-v2-10-3`
explicitly listed it as a future slice.

## 4. Evidence scripts

`.local/addons-analysis/attire-parts-removal-2k26-v9-7/`:

* `analyze-hpl-diff.js` — per-character stock→pack HPL diff (LOD/flag/mesh counts and index ranges)
* `compare-substreams.js` — SHA-256 of every MCD sub-stream, stock vs pack
* `find-mesh-names.js` — mesh-name occurrences and context inside the MDL payload
* `diff-adefs-strings.js` — printable-string set diff of the two adefs files
* `disasm-hpl.py` — capstone disassembly of the reference DLL's HPL immediate sites
* `jsfb-diff.json` — output of `diff-jsfb-tables.js`

## 5. Files produced

`SPEC.md`, `RECON.md`, `REPORT.md`, `PROVENANCE.md`, `src/attire-parts-removal-plan.js`,
`tests/attire-parts-removal-plan.test.js`. No input file, binary or asset was copied.
