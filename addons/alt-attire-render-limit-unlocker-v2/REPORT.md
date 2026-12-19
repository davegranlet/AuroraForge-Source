# REPORT — `alt-attire-render-limit-unlocker-v2`

**Worker:** W5 · **Date:** 2026-11-09 (America/New_York)
**Input:** `D:\Addons-Torip\decompile\Alt Attire Render Limit Unlocker v2\...\AltAttireRenderLimitUnlocker.dlp`
SHA-256 `01E69947692E8A9AA2BB0E6289504E528556576717FCEFCB948E1E4207BB883A`, 406,016 bytes (re-hashed before use, unchanged).

## 1. Decision

**`implement`** — implemented in this folder, ready for lead integration into the loader tree.
No DRM/payment/anti-cheat involvement, no unsafe behaviour, no binary redistribution.

## 2. What the item is

A single-purpose native plugin with no configuration file. It raises the range check that
converts a per-attire list index into a one-byte attire class id, from ten alternate attires
(`0x14..0x1D`) to 51 (`0x14..0x46`). The reference implementation does this with a vtable slot
swap plus a stack-unwind register rewrite; Aurora does it with two one-byte immediate rewrites
at the comparisons that encode the same bound. Full argument, bytes and addresses in
[SPEC.md](SPEC.md).

| Item | Value |
|---|---|
| Stock byte | `0x09` (limit = ten class ids) |
| Reference addon's effective limit | index `< 0x33`, i.e. `0x32` (50) |
| Aurora replacement | `0x32` (default, parameterised) |
| Site A (render path) | pattern at RVA `0x18F795B`, patch RVA `0x18F7965` (`3C 09` → `3C 32`) |
| Site B (mapping path) | pattern at RVA `0x18F75CD`, patch RVA `0x18F75D9` (`66 83 F8 09` → `66 83 F8 32`) |
| Location method | unique byte-pattern scan with `?` wildcards, never a fixed RVA |

## 3. Implementation

| File | Role |
|---|---|
| `src/attire_limit.hpp` | data-driven anchor table (pattern text, patch offset, stock byte), `Plan`/`Status` types, limits |
| `src/attire_limit.cpp` | pattern parser, `find_matches` (memchr-accelerated, wildcard aware), two-phase `plan_patches`, `apply_patches`, `describe` |
| `src/plugin_entry.cpp` | Aurora loader entry (`PluginInit`), module-size check, `VirtualProtect` per byte, `FlushInstructionCache`, logging; fail-closed |
| `tests/test_attire_limit.cpp` | 11 offline scenarios over artificial buffers |
| `tests/probe_installed_exe.cpp` | optional read-only probe against the installed `WWE2K26_x64.exe` |
| `tests/build-and-run.ps1` | builds into `.local/addons-analysis/.../build`, never into the repo |

Design points:

- **Fail closed.** `plan_patches` verifies *both* anchors (each must match exactly once) and
  *both* stock bytes before it queues a write. `apply_patches` and the plugin entry write only
  when the plan status is `applied`.
- **Idempotent.** The compared byte is a wildcard inside the anchor pattern, so an
  already-patched image is still recognised and reported as `already_applied`.
- **No hooking.** Nothing is resident, nothing is executed inside game frames, no vtable or
  code page other than the two immediate bytes is touched.
- **Parameterised limit** (`1..=0xEB`), default `0x32` to match the reference behaviour. `0xEB`
  is the hard ceiling because the class id is a byte with base `0x14`.
- **Two-phase so tests can assert "nothing was written"**, which is the property that matters
  when a game build moves.

## 4. Tests — exact commands and results

### 4.1 Unit tests (offline, no game file needed)

```
powershell -NoProfile -File addons\alt-attire-render-limit-unlocker-v2\tests\build-and-run.ps1
```

Result 2026-11-09:

```
test: anchor found, exact rewritten bytes
test: wildcard bytes are free
test: missing anchor is fail-closed
test: ambiguous anchor is fail-closed
test: unexpected byte at one site blocks both writes
test: already applied is idempotent
test: limit is parameterised
test: limit range is enforced
test: empty image is rejected
test: pattern parser
test: describe() reports status

53 checks, 0 failure(s)
```

What the checks prove: both anchors are found at the expected offsets; the rewrite produces
exactly `0x32` at exactly the two intended bytes and **no other byte differs**; wildcard
positions are free; a missing, duplicated or foreign-byte anchor leaves the buffer
byte-identical; a second application is a no-op; the limit is a parameter; out-of-range limits
are rejected.

### 4.2 Anchor probe against the installed build (read-only)

```
powershell -NoProfile -File addons\alt-attire-render-limit-unlocker-v2\tests\build-and-run.ps1 -Probe
```

Result 2026-11-09:

```
scanning 1027510048 bytes: C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe
anchor 'attire class-id render bound': 1 hit(s) 0x18F6F5B
  patch byte at 0x18F6F65 = 0x09 (stock 0x09)
anchor 'attire index to class-id bound': 1 hit(s) 0x18F6BCD
  patch byte at 0x18F6BD9 = 0x09 (stock 0x09)
PASS: production anchors match this build
```

The probe uses the production anchor table and matcher, so the shipped code — not a parallel
script — was exercised against `WWE2K26_x64.exe`
`7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`. Both patterns are unique.

### 4.3 Compile check of the loader entry

```
clang++ -std=c++17 -fsyntax-only \
  -I addons\alt-attire-render-limit-unlocker-v2\src \
  -I loaders\Secure-DataCtrlLink-WWE2K26\src\shared \
  addons\alt-attire-render-limit-unlocker-v2\src\plugin_entry.cpp
```

Result: clean, no diagnostics. The entry only uses `PluginContext`, `secure_dcl::log` through
the existing field and Win32 headers — no new loader dependency.

### 4.4 Cleanroom check

```
rg -n -i "PLH::|vtable hook|hook already present|map/set too long|invalid hash bucket" addons\alt-attire-render-limit-unlocker-v2
```

Only documentation hits (a short evidence quote in RECON/SPEC). **Zero hits in `src/` or
`tests/`.** No decompiled function body, string table, resource or asset was copied.

## 5. Static verification vs needs a game launch

| Claim | Status |
|---|---|
| Both anchors exist once in the installed build | **statically verified** (probe) |
| Stock byte is `0x09` at both sites | **statically verified** (probe) |
| Instruction encodings accept `0x32` without re-encoding (`cmp al, imm8`, `cmp ax, imm8`) | **statically verified** (disassembly) |
| Both sites are inside one function and are the write/read side of the same window | **statically verified** (disassembly + control flow) |
| Planner writes exactly two bytes and nothing on mismatch | **unit tested** |
| The patch actually raises the number of selectable/rendered attires | **needs a game launch** |
| No downstream consumer rejects class ids above `0x1D` | **needs a game launch** |
| No crash in the attire/preview flow with more than ten modded attires | **needs a game launch** |

Nothing in this report claims runtime behaviour. Static reasoning cannot establish that the
game's data actually contains more than ten attire records for a character, and cannot prove
that no other code path hard-codes `0x1D`; both are runtime questions.

## 6. Integration note for the lead (not applied — loader tree is read-only for workers)

1. Create `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/alt_attire_limit/` and move these
   three files there:
   - `addons/alt-attire-render-limit-unlocker-v2/src/attire_limit.hpp`
   - `addons/alt-attire-render-limit-unlocker-v2/src/attire_limit.cpp`
   - `addons/alt-attire-render-limit-unlocker-v2/src/plugin_entry.cpp`
   (`plugin_entry.cpp` includes `attire_limit.hpp` by bare name; nothing else to change.)
2. `loaders/Secure-DataCtrlLink-WWE2K26/build.ps1` — add to the plugin source list next to the
   existing entries at line ~131:
   ```powershell
   (Join-Path $SourceDir 'plugins\alt_attire_limit\attire_limit.cpp') `,
   (Join-Path $SourceDir 'plugins\alt_attire_limit\plugin_entry.cpp') `,
   ```
3. `loaders/Secure-DataCtrlLink-WWE2K26/src/core/addon_registry.hpp` — add one
   `ApprovedAddon` row for the produced `AuroraForge.AltAttireLimit.ftrib` (product name
   "Aurora Forge Alt Attire Range", plus its SHA-256) and bump the array size.
4. If the loader's profile system gates plugins per game build, enable it only for the
   `WWE 2K26` profile — the anchors are build-specific by design.

Suggested shared-file change (as a snippet only, since it is lead-owned): the `kApprovedAddons`
array size and the `build.ps1` plugin list, both shown above.

## 7. Remaining gaps / risks

1. **Runtime behaviour unverified.** The patch is expected to raise the selectable/rendered
   alternate-attire count from 10 to 51, but only a game session can confirm it.
2. **Downstream class-id consumers.** The reference addon produces the same extended class ids
   (`0x14..0x46`) in the caller register, so the risk is shared, but it is not proven that no
   other code path assumes `<= 0x1D`.
3. **Data capacity.** Neither implementation can create attire records. With stock data the
   patch is a no-op in effect; it only matters once a mod supplies more than ten alternate
   attires for a character (which is the addon's stated purpose).
4. **Build drift.** Anchors are build-specific. On a new game build the plugin logs
   `anchor-missing` and patches nothing; the RVA table in SPEC.md must then be re-derived.
5. **Default limit choice.** `0x32` is copied from the reference addon's acceptance bound, not
   independently justified by an in-game data structure. If the lead prefers a smaller value
   (e.g. 20 → class ids `0x14..0x28`), it is a one-argument change and needs no new anchors.
6. **Two-byte non-atomic apply.** Two separate `VirtualProtect`/write pairs; a failure between
   them leaves one byte patched. The log identifies it and the remedy is a game restart (the
   image is reloaded), so no permanent state is created.

## 8. Proposed queue entry

```
status: done
owner: W5
decision: implement
evidence: addons/alt-attire-render-limit-unlocker-v2/{RECON,SPEC,REPORT,PROVENANCE}.md,
          .local/addons-analysis/alt-attire-render-limit-unlocker-v2/
tests: powershell -NoProfile -File addons\alt-attire-render-limit-unlocker-v2\tests\build-and-run.ps1 -Probe
       -> 53 checks / 0 failures, anchor probe PASS
gaps: needs game launch; loader integration is lead-owned
```

## 9. Next step (owner)

No owner action is needed for this item. The deliverable is complete and offline-verified.
Game verification is optional and only meaningful after the lead integrates the plugin and the
owner has a character with more than ten alternate attires loaded; if the owner wants that test
later, the lead will stage it and ask for one launch.
