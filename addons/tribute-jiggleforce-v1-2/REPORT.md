# REPORT — `tribute-jiggleforce-v1-2`

Date: 2026-11-09 (America/New_York). Worker W4. Tier T1. Input read-only.

## Decision

**implement** — capability delivered as an Aurora-owned configuration compiler/validator plus a
game-anchor verifier, both offline and tested. The per-frame runtime override is specified but
**not** implemented in this pass (it needs an Aurora plug-in and a game launch; see Gaps).

Rationale: the user-visible, failure-prone part of this add-on is its tuning model, not its patch
site. Reimplementing the vtable-copy trampoline would reproduce an author-specific mechanism whose
observable effect is "gain scaled, blend floored, inert bones switched on" — which our configuration
compiler now computes deterministically, and which our anchor verifier proves is still addressable
on the installed build.

Not a DRM/payment/anti-cheat bypass: the plug-in contains no such code, no network I/O and no
entitlement checks. Nothing to decline on those grounds.

## What was built

| File | Purpose |
|---|---|
| `src/jiggle_config.hpp/.cpp` | INI model: comment stripping, strict numeric parsing, `[Male]`/`[Female]` inheritance, clamps, hotkey resolution, gender profile selection, unknown/obsolete-key diagnostics, deterministic text + JSON |
| `src/jiggle_pattern.hpp/.cpp` | Wildcard byte-pattern parser and scanner (longest-fixed-run anchored, overlapping matches, match limit) |
| `src/jiggle_anchors.hpp/.cpp` | 14 game anchors with roles, required/unique flags, fail-closed report, text + JSON |
| `src/main.cpp` | `validate`, `compile`, `scan` commands |
| `tests/test_jiggle.cpp` | 80 offline checks, no game or Windows API |
| `tests/fixtures/*.ini` | Our own fixtures (defaults, gendered, broken) |

Deliberate non-duplication: no PE header parser was written (the loader tree already ships
`dlp_inventory`), no JSFB/MCD reader was touched, and no loader-tree file was modified.

## Exact test commands and results

Build (LLVM-MinGW `clang version 22.1.8`, output outside the repo):

```powershell
$b = 'C:\nt100-codebasemain\.local\addons-analysis\tribute-jiggleforce-v1-2\build'
clang++ -std=c++17 -O2 -Wall -Wextra -Isrc -o "$b\test_jiggle.exe" `
    tests\test_jiggle.cpp src\jiggle_config.cpp src\jiggle_pattern.cpp src\jiggle_anchors.cpp
clang++ -std=c++17 -O2 -Wall -Wextra -Isrc -o "$b\jiggle-tool.exe" `
    src\main.cpp src\jiggle_config.cpp src\jiggle_pattern.cpp src\jiggle_anchors.cpp
```

| # | Test | Result |
|---|---|---|
| 1 | `..\build\test_jiggle.exe` | **pass** — `80 checks, 0 failures` (exit 0) |
| 2 | `jiggle-tool validate "<input>\plugins\TRIBUTE_JiggleForce.ini"` | **pass** — exit 0, no warnings, resolved profile as documented (shared gut 0.5 / pec 1.5, male all 1.0, female gut 0.5 / pec 2.0, `MinBlend` 0.8 inherited by both genders). Evidence: `.local\...\validate-reference-ini.txt` |
| 3 | `jiggle-tool compile tests\fixtures\gendered.ini --json` | **pass** — schema `aurora-forge/jiggle-config/v1`, 9 effective values per profile |
| 4 | `jiggle-tool validate tests\fixtures\broken.ini` | **pass** — 4 warnings (`Enabled`, `Hotkey`, `PecScale`, unknown key), 4 infos (`Mask` bits, `Scale` clamped, `MinBlend` clamped, obsolete key), exit 0 |
| 5 | `jiggle-tool scan "C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe"` | **pass** — `SUPPORTED: 14/14 required anchors present`, 7.2 s, exit 0. Evidence: `.local\...\scan-game-2026-10-28.txt` |
| 6 | Cleanroom literal grep over `src/` + `tests/` for distinctive original strings | **pass** — no hits other than the words "character"/"char.ctor" in our own code |

Test 5 is the significant one: the anchor set still resolves on the **installed 2026-10-28 build**
(1,027,510,048 B), which is *newer* than the plug-in's pinned build (986,790,176 B,
TDS `0x6AB5B298`). Every required anchor is unique except `sim.record.clear`, which is expected to
occur three times and is marked non-unique.

## Statically verified vs needs a game launch

**Statically verified (evidence in this folder + `.local` evidence):**

- `.dlp` is a plain PE32+ DLL with no CLR and **no exports**; entry point is a real `DllMain` that
  starts a worker thread and never calls the host (loader contract, SPEC Part A).
- Full configuration model, defaults, clamps, comment rule, inheritance and gender thresholds.
- The 28-byte simulated-record layout, the nine parameter ids, the per-bone default gains, and the
  exact write algorithm (`active`/`blend`/`gain`).
- The installation mechanism (private code copy + vtable slot `0x61` redirect + pointer swap for
  the duration of the call) and the background object-scan table.
- All 14 anchors present and uniquely located in the installed executable.
- Our implementation: 80/80 checks, including our own reproduced semantics on the reference INI.

**Needs a game launch (not attempted, per rules):**

- That the resolved values produce the expected visual effect in-game.
- That the reference plug-in's scan loop actually recognises models on this newer build (we proved
  the *code shapes* exist, not that its object recogniser still matches).
- Any Aurora runtime replacement: it does not exist yet, so nothing to launch.

## Gaps and follow-ups

1. **Runtime override not implemented.** Next step for that is an Aurora plug-in using
   `plugin_interface.hpp`, constructing the override from `aurora::jiggle::Profile::effective` and
   gating on `verify_anchors()`. Do not hard-code object offsets: re-derive them from the
   accessor anchor or verify them explicitly.
2. **Loader binary not inspected.** Tribute's host loader was inferred from image structure and
   packaging rules, not decompiled. If a later item needs certainty, `Tribute 26 v1.7.4` is the
   place to look; nothing here blocks on it.
3. **INI path resolution** (own-module path → `.ini`) is observed but not fully resolved to the
   exact suffix rewrite; not needed for our implementation.
4. **Version mismatch** (folder `v1.2`, build reports `1.5`) recorded in `RECON.md` §1, unresolved.
5. **`.mcd` content pack** is out of scope here and remains its own queue item; this plug-in does
   not read it (RECON §6).

## Proposed shared-file changes (for the lead, not applied)

`addons/README.md`, section "What the `.dlp` container actually is" — append:

```markdown
`.fptable`, when present, is a reserved `0x100`-byte zero-filled writable section used by the
author's MSVC framework as a lazy function-pointer cache (measured 2026-11-09 on all six `.dlp`
files that carry it: identical geometry, no relocations into it, referenced only by in-image CRT
code). It is **not** part of the loader contract: `AltAttireRenderLimitUnlocker.dlp`,
`WEngine.DataCtrl.Link.dlp` and every MinGW build load without it. Ignore it in later items.
```

`inventory/addons-decompile/WORK-QUEUE.json` — mark `tribute-jiggleforce-v1-2` done; the lead owns
that edit. No other shared file was touched.

## Hand-off

- Reusable loader-contract text: `SPEC.md` Part A (intended to be lifted into a programme-wide
  document).
- `.fptable` question for the whole `.dlp` family: answered, `RECON.md` §3.
- Verified anchor offsets and the tool to re-verify them on any future build:
  `jiggle-tool scan <exe>`.
- No binaries, no copied code, no game writes, no git operations.

**Next step (owner):** none needed for this item. It is offline-only and validated without a game
launch. If the lead wants the runtime half, the only owner action required later is a single
launch with an Aurora plug-in installed, and the exact test would be stated at that point.
