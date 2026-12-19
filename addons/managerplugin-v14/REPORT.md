# REPORT — `managerplugin-v14`

Worker W3, 2026-11-09 (America/New_York). One item, two plugins, one spec.

## 1. Decisions

| Plugin | Decision | Scope |
|---|---|---|
| `NoManagerEject.dlp` | **implement** | Complete. Both anchors, both stubs, config, fail-closed, offline-tested. |
| `ManagerBrawl.dlp` | **implement (partial)** | Anchor engine, all three patches, bell-gated role switching, target enforcement and the distraction/attack timers are implemented; the team-reassignment call and the finisher-gauge write are **not** implemented (see §6). |

Neither plugin is `decline`: nothing here bypasses payment, DRM or anti-cheat
(see `RECON.md` §5). Neither is `integrate-existing`: Aurora had no manager
behaviour and no reusable AOB/vtable patch engine before this item.

Why ManagerBrawl is "partial" rather than complete: two of its documented
features call game functions (team reassignment, finisher gauge) that were not
identified from static evidence within the time-box, and inventing a call into
an unknown 2K26 routine would be worse than leaving it out. The targeting rule
set — the v14 headline — is implemented in full.

## 2. What was built

```
addons/managerplugin-v14/
  src/anchor_engine.hpp            pattern parse, unique match, slot scan, fail-closed plan
  src/no_manager_eject_table.hpp   the two eject anchors + slot resolution + plan
  src/manager_brawl_table.hpp      eight anchors, vtable derivation, inline jump + trampoline
  src/target_rules.hpp             pure targeting predicates, nearest-target, fight policy, LCG
  src/win_image.hpp                live module view (section split) + commit with rollback
  src/no_manager_eject.cpp         loader plugin (PluginInit), reference behaviour
  src/manager_brawl.cpp            loader plugin (PluginInit), three hooks + manager state
  tests/test_anchor_engine.cpp     offline tests on an artificial image buffer
  tests/run-tests.ps1              build + run, artifacts into .local
```

Design points that matter to the lead:

* **The engine is pure.** No Windows headers, no globals; it operates on an
  `Image` (buffer + optional section ranges) and emits a `Plan` of byte writes
  with pre-patch bytes recorded. That is what makes the offline test meaningful
  and gives every future T1 item a reusable anchor matcher, as requested.
* **Fail-closed at plugin level.** Every anchor is resolved and every witness
  slot validated before the first write. Any failure discards the whole plan;
  `commit_plan` additionally rolls back already-applied writes if a
  `VirtualProtect` fails mid-way. The reference plugin instead degrades feature
  by feature. We chose the stricter contract; it is documented in `SPEC.md`.
* **Section split mirrors the measured behaviour.** Code signatures are searched
  only in executable sections; vtable slots only in non-executable ones.
* **No file writing.** We read the existing `ManagerBrawl.ini` /
  `NoManagerEject.ini` under `<game>\Plugins` for interoperability, but we never
  create or rewrite them, and we log through `PluginContext::log`.

## 3. Exact patches (as implemented)

### NoManagerEject

| Anchor | Written | Bytes |
|---|---|---|
| `83 FA 4B 0F 94 C0 C3 CC …` (69 B) → transition function → its unique qword slot | 8 | `u64(&false_stub)` |
| `48 89 5C 24 08 … 3C 14 0F 85` (90 B) → AI behaviour → its unique qword slot | 8 | `u64(&false_stub)` |

`false_stub` is a 3-byte `31 C0 C3` (`xor eax,eax; ret`) in a `VirtualAlloc`
page, written by us — not compiler-generated, so the bytes are exact and
testable.

### ManagerBrawl

| Target | Derivation | Written |
|---|---|---|
| AI vtable `+0x28` | anchor B.2.1, `base = site + i32@+9 + 0xD`; requires `[base+0x28]==AI update fn` and `[base+0x48]==secondary fn` | 8 B `u64(&ai_update_hook)` |
| referee vtable `+0x28` | anchor B.2.2, same derivation; requires `[base+0x28]==referee update fn` | 8 B `u64(&referee_hook)` |
| game target picker | anchor B.2.9 | 14 B `FF 25 00 00 00 00` + `u64(&target_hook)` |
| trampoline (0x40 B, our allocation) | first 14 bytes of the picker | 14 stolen bytes + `FF 25 00 00 00 00` + `u64(picker+0x0E)` |

Original bytes are always recorded (`Write::before`) and used for rollback.

## 4. Tests — exact commands and results

```
powershell -ExecutionPolicy Bypass -File addons\managerplugin-v14\tests\run-tests.ps1
```

Result (2026-11-09 19:27 ET): **58 checks, 0 failures**, then both plugin modules
compiled cleanly against the real loader headers. Artifacts:
`.local/addons-analysis/managerplugin-v14/build/`.

The test binary builds with `clang++ -std=c++20 -O2 -Wall -Wextra -Wpedantic
-Werror` and needs no Windows APIs; the two plugin modules are compiled with
`-c` against `loaders\Secure-DataCtrlLink-WWE2K26\src\shared` and
`...\src\core`, which proves the `PluginInit` signature and ABI use without
linking or loading anything.

Covered offline:

* pattern parse (hex/wildcards, separators, invalid input);
* unique / ambiguous / absent match semantics;
* unique pointer-slot resolution and duplicate rejection;
* NoManagerEject: 2 writes, exact replacement bytes, ambiguous-anchor,
  missing-reference and disabled-entry cases all fail/skip correctly;
* ManagerBrawl: vtable derivation, both witness checks, the three-displacement
  meter read, the exact 14-byte inline jump, trampoline reconstruction and
  resume address, witness-mismatch and missing-picker fail-closed paths;
* targeting rules (all three refusals plus the allowed cases), nearest-legal
  selection with exclusions, and the percentage roll boundaries.

Not covered by tests (needs the game): whether the hooks are safe to call at the
real call sites, whether `[controller+0x10]` is the character pointer on this
build, and whether writing the role byte mid-match is accepted by the engine.

## 5. Statically verified vs needs a game launch

**Statically verified (from the input binaries and PE data):**

* both files are plain PE32+ DLLs, no CLR, no TLS callbacks, no debug directory,
  no exports; `DllMain`-only entry;
* the nine anchor strings in `ManagerBrawl` (eight referenced, one orphan) and
  the two in `NoManagerEject`;
* the exact derivation arithmetic for the vtable base, bell byte and the three
  meter displacements;
* the 14 stolen bytes at the target picker are rip-free prologue — the
  trampoline relocation is sound;
* the config keys, defaults (including the undocumented `[Advanced]` section),
  the `PopupSeconds` dead read and the per-second/3-minute retry loops;
* the whole patch plan, byte for byte, on an artificial image.

**Needs a game launch (not attempted, no game was started):**

* that each anchor still matches the *installed* 2K26 build (our offsets come
  from the reference plugin's own signatures, not from a hash of the live exe);
* that the AI-update and referee-update call sites tolerate our detours;
* that `[controller+0x10]` is the character object in the AI update;
* that role writes and target substitution produce the intended in-ring result;
* coexistence with other plugins patching the same referees/vtables.

## 6. Remaining gaps

1. **Team reassignment.** The reference gives a fighting manager team
   `ManagerTeam` (47) through a game call we did not identify. Our manager keeps
   its original team, so the referee may still count the manager as a legal
   participant.
2. **Finisher gauge.** `StartFinishers` is read and never applied. The accessor
   chain is documented in `SPEC.md` B.2.4 (and our code resolves the three
   displacements), but the write is not performed.
3. **Distraction/attack actions.** We decide and log the rolls and switch roles,
   but we do not issue the game's distract/bait/climb-in commands.
4. **Own-superstar link for a manager that never fought.** Our link comes from
   `[wrestler+0x1798] == manager id` over characters we have seen; the reference
   additionally falls back to a spatial search at ringside.
5. **`NoManagerEject` popup.** Not reproduced (the reference reads the key and
   ignores it).
6. **Anchor freshness.** All addresses/offsets are the reference plugin's
   measurements carried into our own spec. On a new game build our fail-closed
   path disables everything rather than mis-patching — correct but not
   self-healing; a future task can add per-build anchor tables.

## 7. Lead hand-off / integration note

Nothing outside `addons/managerplugin-v14/` was modified. To ship:

1. **Add the source to the loader tree** (copy, do not symlink):
   * `src/anchor_engine.hpp` → `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/`
   * `src/no_manager_eject*.hpp|.cpp` → `.../src/plugins/no_manager_eject/`
   * `src/manager_brawl*.hpp|.cpp`, `src/target_rules.hpp` → `.../src/plugins/manager_brawl/`
   * `src/win_image.hpp` → `.../src/shared/`
2. **Build lines** to append to `build.ps1` (same flags as the other plugins):

```powershell
& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'plugins\no_manager_eject\no_manager_eject.cpp') `
    '-o' (Join-Path $PluginBuildDir 'AuroraForge.NoManagerEject.ftrib')
if ($LASTEXITCODE -ne 0) { throw 'NoManagerEject plugin build failed' }

& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'plugins\manager_brawl\manager_brawl.cpp') `
    '-o' (Join-Path $PluginBuildDir 'AuroraForge.ManagerBrawl.ftrib')
if ($LASTEXITCODE -ne 0) { throw 'ManagerBrawl plugin build failed' }
```

3. **Addon registry** (`src/core/addon_registry.hpp`) — the array is
   `std::array<ApprovedAddon, 19>`; bump to 21 and append:

```cpp
    {"Aurora Forge No Manager Eject", "AuroraForge.NoManagerEject.ftrib", "<sha256 after first build>"},
    {"Aurora Forge Manager Brawl", "AuroraForge.ManagerBrawl.ftrib", "<sha256 after first build>"},
```

4. **Do not** copy the `.ini` files into the release. Defaults live in the code;
   the ini path is read only if the user has one from the original plugin.
5. **Load order:** `NoManagerEject` should load before `ManagerBrawl` so the
   referee stubs are in place before managers start fighting. Both validate
   their own slots before writing, so a later `ManagerBrawl` load will not
   clobber the eject slots (they are different slots in different objects) —
   but if a future build makes them the same slot, the second loader fails its
   witness check and stays inert instead of corrupting the first.

Lead decisions (2026-11-09, after review): the two `.ftrib` are accepted and will
be **staged as one pair**; **plugin-level fail-closed is the standing policy** for
this item (keep it, do not add per-feature degradation).
6. **Owner-facing status line:** "Two native plugins are reimplemented and tested
   offline; runtime acceptance needs one manager-enabled match with a
   player-controlled manager after the lead stages them."

## 8. Next step (owner)

None needed from the owner yet. The lead decides whether to stage
`AuroraForge.NoManagerEject.ftrib` and `AuroraForge.ManagerBrawl.ftrib`; if it
does, the game test is one manager-enabled match (player-controlled manager,
one AI manager) to confirm: no ejection, managers fight after the bell delay,
and illegal targets refused.
