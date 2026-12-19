# PROVENANCE — `tribute-jiggleforce-v1-2`

Date: 2026-11-09 (America/New_York). Worker W4.

## Inputs read (read-only, never modified)

| Path | Use | SHA-256 |
|---|---|---|
| `D:\Addons-Torip\decompile\Tribute Jiggle Force v1.2\Tribute JiggleForce v1.2\plugins\TRIBUTE_JiggleForce.dlp` | static analysis only | `AD0D0B436357ED1BB84F19F8CA10832E47CB570B8A98CC9556291A244148F278` |
| `…\plugins\TRIBUTE_JiggleForce.ini` | configuration semantics, read as a user document | `845FC9C86A8585C90F899D79C0F2BEC081E6277CD16A27793D03E0C229E5C4AA` |
| `D:\Addons-Torip\decompile\TributePluginManager\TributePluginManager\app\manager_core.py` | packaging/loader context (read only; no code taken) | — |
| `D:\Addons-Torip\decompile\**\*.dlp`, `*.plgn` (14 files) | cross-item measurement of PE sections, exports, entry points | hashes not retained; sizes and section lists recorded in `RECON.md` §3 |
| `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` | anchor verification only (read, never written) | 1,027,510,048 B, dated 2026-10-28 |

No file under `D:\Addons-Torip` was created, renamed, moved or deleted. The installed game
directory was read only; no game process was started.

## What was learned (documented in RECON/SPEC)

- What a `.dlp` is in practice and the loader contract it implies (no exports, real `DllMain`,
  background thread, self-contained).
- What `.fptable` is (reserved zero-filled `0x100`-byte scratch table for lazily resolved function
  pointers, not part of the loader contract), measured across the whole `.dlp` set.
- The configuration model: keys, defaults, clamps, comment rule, gender inheritance and the three
  gender-detection thresholds.
- The game-side data model: 28-byte simulated-parameter records, nine parameter ids, default gains,
  and the exact write algorithm.
- The installation mechanism: private code copy, vtable slot `0x61` redirection, pointer swap for
  the duration of a call, background object scan with a 0xE8-stride slot table.
- That the code shapes the feature needs still exist, uniquely, in the installed game build.

## Cleanroom statement

- **No code was copied.** `src/` and `tests/` are newly written C++17. Decompiler output was used
  as evidence only; no function body, control-flow transcription or naming scheme was carried over.
- **No text or strings were copied.** The INI's prose comments, the binary's diagnostic strings and
  its embedded INI template were not reused. The only shared tokens are **configuration key names**
  (`Mask`, `GutScale`, `MinBlend`, …) and the nine bone labels (`Gut_C`, `Pec_L`, …),
  which are interoperability identifiers a user must type and a game asset name respectively. Our
  own diagnostics, labels and comments are written independently.
- **Byte patterns are measurements of the game, not the plug-in.** The 14 anchor patterns describe
  code shapes in `WWE2K26_x64.exe`. The candidate set was observed in the reference binary's data
  table, then **every pattern we ship was independently located by our own scanner in the installed
  executable** (14/14, unique except one deliberately non-unique anchor). Patterns that occur only
  as the reference plug-in's own patch payload (and therefore never in the game) were **excluded**.
- **No resources, icons, translations or assets** were read out or reused.
- **No binary or asset from the input set is in the repository.** The only build outputs are two
  executables written to `.local/addons-analysis/tribute-jiggleforce-v1-2/build/`, which is
  excluded from version control. Nothing was copied into `addons/`.
- **No secrets**: the plug-in contains no credentials, tokens or endpoints; none were printed.

## Verification performed on our own output

- `80 checks, 0 failures` in `tests/test_jiggle.cpp` (config model, inheritance, clamps, comment
  stripping, hotkey table, pattern engine, anchor verifier incl. empty/synthetic images).
- Cleanroom grep for distinctive original literals over `src/` + `tests/`: no hits.
- CLI end-to-end: reference INI validated without warnings; installed exe scanned 14/14.

## Authorship / scope note

The reference is a community plug-in distributed for offline use. This item exists to give Aurora
Forge its own capability; it does not republish, recompile, wrap or redistribute the original. No
DRM, payment or anti-cheat circumvention was involved or investigated.
