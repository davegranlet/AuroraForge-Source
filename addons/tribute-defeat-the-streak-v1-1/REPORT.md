# REPORT — `tribute-defeat-the-streak-v1-1`

**Decision: `implement`** — the rule/override model (validated config → permitted actions
with preconditions) is implemented and tested; the live write path is not, and is documented
as such.
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)

---

## 1. What was built

```
addons/tribute-defeat-the-streak-v1-1/
  RECON.md                 files, hashes, PE facts, evidence map
  SPEC.md                  what it changes, mechanism, offsets, config, side effects
  REPORT.md                this file
  PROVENANCE.md            what was read, what was learned, nothing copied
  src/
    streak_model.hpp       config model, gate, stages, runner (state machine)
    streak_model.cpp       gate, stage clock, action decisions
    streak_config.cpp      INI parser (section-relative and dotted keys) + clamps
    plugin.cpp             loader adapter: validate, explain, stand down
  tests/
    test_core.cpp          63 offline checks
```

## 2. The four questions, answered

1. **What it changes.** Not a stat table or a slot change: a five-stage scripted scenario
   (health guard, signature floor, infinite paybacks, finisher-count override) plus two
   scripted run-ins and a screen-space title. Detail: `SPEC.md` §1.
2. **Mechanism.** No inline hooks. Two **verified 16-byte patches** applied by one helper
   (`VirtualProtect(RWX)` → compare 16 expected bytes → write 16 replacement bytes →
   restore → `FlushInstructionCache`), with `bytes changed since they were verified` and
   `atomic write failed` refusals; plus direct calls into game code at absolute VAs
   (the patch labels are `SETUP(0x1418EDB50)` and `ENTER(TickFn)`). It is **interval
   driven** (`Advanced.FlowPollMs`, `Guard.CheckIntervalMs`, `Signature.FloorIntervalMs`,
   `Paybacks.IntervalMs`, …). Offsets the plugin's own diagnostics name: `+0x4CC8`,
   `+0x2810`, `+0x16B8`, `+0x12B8`, `+0x1274`, `+0x1278`, `+0x861`, `+0x864`, `+0xB0`,
   run-in states `0`/`0x15`/`7`. Detail: `SPEC.md` §2.
3. **Config.** 20 documented keys with defaults (§3.1) plus ~45 undocumented keys the
   binary parses (§3.2), with the observed clamps (§3.3): strictly increasing stages,
   percentage ranges, run-in id required, same-id second run-in disabled, title
   sanitisation.
4. **Side effects.** Non-Streak match: gate never opens, nothing happens. Extreme Rules /
   DQ off: run-in records are never added (their note says they crash No-DQ match loads).
   Empty slot: that run-in is skipped. Build drift: the 16-byte patches refuse. **No
   persistent writes observed** — no save/profile path anywhere in the strings; all state is
   session state.

## 3. Test command and result

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
        src/streak_model.cpp src/streak_config.cpp tests/test_core.cpp ^
        -o <evidence>\build\test_core.exe
& <evidence>\build\test_core.exe
```

**Result: `63 checks, 0 failures`, exit 0.** Artifact SHA-256
`1911FFFD81A951A6D4E4760750FE9936F6A78299FA85B4EC7D97586DCF8C151F`.

Coverage: shipped-INI parse and defaults; four validation failures (non-increasing stages,
zero guard threshold, floor > 100, run-in without id, bad boolean, id 0); notes (same
run-in id, unknown keys); title rules (upper-casing, substitution, truncation); gate
accepted + all six refusals + mirror policy; stage boundaries at 179/180/359/360/1200/99999;
guard window accounting (one reset per window, none after the deadline; max-resets
honoured); signature/payback expiry at 600 s; finisher override once per stage with stage
4–5 clamping; run-in schedule (each fires exactly once, blocked when DQ is off, master
switch); reset between matches; gate refusal blocks every rule and names itself.

Plugin build (also run, exit 0):

```
clang++ ... -shared -static -static-libgcc -static-libstdc++ ^
        <loader>\shared\logging.cpp src\plugin.cpp src\streak_model.cpp src\streak_config.cpp ^
        -luser32 -o <evidence>\build\AuroraForge.DefeatTheStreak.ftrib
```

PE32+ x64, exports `PluginInit` + `StreakStop`. SHA-256
`3B9F3CFFE6E23E8C7C85593E511F28A83296A6D5D13FF849877AB9226317EA19` (diagnostic; the lead
must regenerate the release hash).

Clean-room check: `rg -F` for `TRIBUTE_DefeatTheStreak`, `0x1418EDB50`, `Kane`, `Mankind`,
`MSRM2`, `MIDL` over `src/` and `tests/` → 0 hits outside the docs.

## 4. Verified statically

* Both hashes, the PE facts, the absence of exports (so the `.dlp`-loader contract holds),
  and the MSVC/static-CRT build.
* That the 16-byte patch engine refuses on drift and on a failed write, and that it is
  driven by two runtime-populated records labelled `SETUP(0x1418EDB50)` / `ENTER(TickFn)`.
* The full configuration surface: 20 documented keys with defaults, ~45 undocumented keys,
  and the clamps the parser enforces.
* The gate's inputs, the five stage thresholds, the guard/signature/payback deadlines, the
  run-in schedule and the no-DQ prohibition — all from the INI, the parser's messages and
  the plugin's own diagnostics.
* Our own model: every rule, boundary and refusal above, by test.

## 5. Needs an owner game launch (not verified)

1. That the object-discovery chain (`root → +0xB0 → MIDL → task → RunInEnter`) resolves on
   the installed build.
2. What `MSRM2 +0x1274/+0x1278` actually hold (health/signature is an inference from the
   guard semantics, not a schema).
3. That the two 16-byte patches do what their labels imply.
4. That the overlay draws.

Nothing here is claimed, and our build does not perform any of it.

## 6. Remaining gaps

**G1 — no live write path.** The writes (`char + 0x4CC8`, `MSRM2 + 0x1274/+0x1278`, finisher
count, run-in task creation) and the two patches need object discovery and a calling
convention that only exist inside a running match. Guessing them risks exactly the crash the
reference warns about for no-DQ run-in records. Our plugin therefore validates and explains,
and stands down.

**G2 — overlay not implemented.** A D3D11 device + HLSL blit is straightforward but pointless
until G1 exists and would need its own hook study.

**G3 — poll defaults not enumerated.** The exact `Advanced.*IntervalMs` defaults live in the
15 KB parser; our model takes intervals from config where relevant and does not depend on
them otherwise.

**G4 — no runtime test**, per the rules.

**What one launch would buy:** a diagnostic dump of the plugin's own `Advanced.DiagIntervalMs`
lines (which name every offset and object state) would close G1 quickly, because the offsets
are already labelled — only the *object* addresses are missing.

## 7. Integration note (shared files — proposed, not edited)

```cpp
// addon_registry.hpp: 19 -> 20
{"Aurora Forge Defeat The Streak", "AuroraForge.DefeatTheStreak.ftrib",
 "<sha256 of the canonical release build>"},
```

```powershell
# build.ps1
& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'shared\logging.cpp') `
    (Join-Path $RepoRoot 'addons\tribute-defeat-the-streak-v1-1\src\plugin.cpp') `
    (Join-Path $RepoRoot 'addons\tribute-defeat-the-streak-v1-1\src\streak_model.cpp') `
    (Join-Path $RepoRoot 'addons\tribute-defeat-the-streak-v1-1\src\streak_config.cpp') `
    '-I' (Join-Path $RepoRoot 'addons\tribute-defeat-the-streak-v1-1\src') `
    '-luser32' '-o' (Join-Path $PluginBuildDir 'AuroraForge.DefeatTheStreak.ftrib')
```

Ship layout keeps the reference's own file so existing users' INIs work:
`<game>\plugins\TRIBUTE_DefeatTheStreak.ini` (rule file) and
`<game>\DataCtrlLink.Streak.ini` (our `Mode` switch).

## 8. Files written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`, `src/{streak_model.hpp,
streak_model.cpp, streak_config.cpp, plugin.cpp}`, `tests/test_core.cpp`, plus evidence under
`.local/addons-analysis/tribute-defeat-the-streak-v1-1/` (Ghidra export, test binary,
diagnostic plugin; not committed). No binary from the input set is in the repo.
