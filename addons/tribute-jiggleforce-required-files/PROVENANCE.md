# PROVENANCE — `tribute-jiggleforce-required-files`

Date: 2026-11-10 (America/New_York). Worker W14.

## Inputs read (read-only, never modified)

| Path | Use | SHA-256 |
|---|---|---|
| `D:\Addons-Torip\decompile\TRIBUTE JiggleForce Required Files\TRIBUTE JiggleForce Required Files\BakeMe\Characters\1031_Nikkita_Lyons\1031_Default_Attire\1031_Attire.mcd` | container, name table, sim stream, MBfD delta | `733986E0D9C8362262CD44EF1A9D41AD84B79ED6F9D3F414586473641DBC5763` |
| `…\1034_Tiffany_Stratton\1034_Default_Attire\1034_Attire.mcd` | cross-check (female, attire) | `968424FF07086CEC752792B70E11730D6D735D6DA8AA80576566E1CA6A491962` |
| `…\1215_Bull_Nakano\BaseModel\baseModel.mcd` | cross-check (male, base model) | `D2B6432A93E17F74F5B7E00A967AAE44D7CF57D015712C60E389DDD1E788EE1D` |
| `…\1399_Chyna\BaseModel\baseModel.mcd` | cross-check (smallest file) | `6EE7275BB6C962F522CA2A03661CC2CA2B9890646CC4F89F33AF7B1ED9C3833A` |
| `…\1036_Maxxine_Dupri\1036_Default_Attire\1036_Attire.mcd` | cross-check | `74BEA5D81C465401EA20C84DC95A25C4F2280575852CAECB49EEA9090AB2667C` |
| `…\1034_Tiffany_Stratton\BaseModel\baseModel.mcd` | cross-check | not retained (structure identical to the above) |
| `…\1031_Nikkita_Lyons\BaseModel\baseModel.mcd` | cross-check | not retained (structure identical to the above) |
| Stock counterparts under `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root\Characters\…` | delta baseline | `CBF3D662…`, `4FAABFA6…`, `6239088C…`, `7825E4AB…`, `049153F1…` (full hashes in `RECON.md` §2) |
| `C:\nt100-codebasemain\umbrella-app\app\skeletons\14000-base\BakeMe\Props\9416_Sword\9416_DM_Sword.mcd` | negative control (prop, no Jig bones) | `991E40D6C1334E8E5101200B3D7F6EC85D8CA4ED2FDABFB7111EAFB4A926BAEA` |
| `addons/tribute-jiggleforce-v1-2/SPEC.md`, `RECON.md`, `REPORT.md` | the plug-in half's contract and the 28-byte record model | — |
| `animation/tools/mcd-2k26.js` | existing container facts (reused, not copied) | — |

No file under the input root was created, renamed, moved or deleted. No game was launched and no
game file was written.

## What was learned (documented in RECON/SPEC)

- The pack is a BakeMe character-model overlay: 268 `.mcd` files, `MCD!` v4, no code.
- The MCD container sections (`TEXT`, `BONE`, `MBfD`, `MTL!`, `LODs`, `HPL!`, `WDF!`) and the
  name-table layout.
- The nine-record simulated-parameter stream: 65-byte records, indices 0..8, one per Jig bone,
  with the same six floats as the plug-in's 28-byte record plus index/name/parent/tail fields.
- The pack's exact content delta versus stock: `MBfD` skinning re-bound to the Pec Jig bones.
- That a prop model has none of the character-only structures.

## Cleanroom statement

- **No code was copied.** The input set contains no source code. `src/` and `tests/` are newly
  written JavaScript; the layout was measured from the files and from the already-published
  Aurora plug-in spec.
- **No assets were copied.** No `.mcd`, `.dds`, `.mtls`, `.ycl` or other binary from the input set
  is in the repository. The test fixtures are synthetic buffers generated in memory by our own
  writer; no real model file is committed.
- **No strings or icons were copied.** The only shared tokens are game asset names (the nine
  `H_*_Jig_*` bone names) and format tags (`MCD!`, `TEXT`, `BONE`, `MBfD`), which are
  interoperability identifiers, not creative content.
- **No secrets.** The pack contains no credentials, tokens or endpoints; none were printed.
- **No binary or asset from the input set is in git.** The only build output is the validator
  script itself; analysis scripts live under `.local/addons-analysis/`, which is excluded.

## Verification performed on our own output

- `node --test addons/tribute-jiggleforce-required-files/tests/mcd_pack_validate.test.js` —
  `tests 10, pass 9, fail 0, skipped 1`.
- CLI on a real pack file: `COMPATIBLE`, nine records, all nine Jig bones referenced.
- CLI on a prop model: `INCOMPATIBLE` with the expected structural errors.
- `node addons/_tools/verify-cleanroom.mjs tribute-jiggleforce-required-files` — clean.

## Authorship / scope note

The reference is a community content pack distributed for offline use. This item exists to give
Aurora Forge its own understanding and validation capability; it does not republish, re-host,
recompile or wrap the original files. No DRM, payment or anti-cheat circumvention was involved or
investigated.
