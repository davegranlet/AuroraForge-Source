# SPEC — `tribute-defeat-the-streak-v1-1`

**Written by:** W2, 2026-11-09, from `TRIBUTE_DefeatTheStreak.dlp`
(SHA-256 `8D2E09BE…6F90B1`) and its INI.
**Method:** Ghidra 12.2 (901 functions), targeted `capstone`, complete `.rdata` string
inventory, `pefile` import/export/section facts.
**Cleanroom:** behaviour and offsets only; no code, string table, resource or asset from the
reference is reproduced in `src/`.

---

## 1. What the mod actually changes  *(question 1)*

It is **not** a stat table, a difficulty multiplier, a slot/appearance change, or a save-file
edit. It is a **scripted match scenario** layered on an existing match:

| Layer | What it does |
|---|---|
| **Gate** | Runs only when the match contains one of the configured Undertaker roster ids, in one of the configured WrestleMania arenas, with a configured match type (default 1 = 1v1 singles, 50 = Extreme Rules), and only in a singles match. A Taker-vs-Taker match is refused unless `Mirror=Both|P1`. |
| **Stage clock** | Five thresholds over match time (entrances excluded): 180 / 360 / 600 / 900 / 1200 s. Crossing a threshold moves to the next stage and, if configured, rewrites the Undertaker's finisher count (`Finisher1Value`…`Finisher3Value`, stages 4–5 reuse the third value). |
| **Health guard** | Below `Guard.ThresholdPercent` (default 20%) the Undertaker is restored to full health, at most `MaxResetsPerWindow` times (default 1) per `WindowSeconds` (default 300 s), and only during the first `UntilSeconds` (default 600 s). |
| **Signature floor** | Keeps the Undertaker's signature meter at or above `FloorPercent` (default 75%) during the first `FloorUntilSeconds` (default 600 s). |
| **Paybacks** | Makes paybacks available without limit for the first `UntilSeconds` (default 600 s). |
| **Run-ins** | At `RunInSeconds` (default 60 s) a scripted run-in of `RunInId` (default 348 = Kane) enters, supporting the Undertaker or the opponent, using scenario `RunInType` (1 = distraction + attack from behind, 4 = ringside distraction + the Undertaker attacks, 0 = let the game choose). A second run-in (`RunIn2Id`, default 246 = Mankind) fires `RunIn2DelaySeconds` (default 180 s) after the first with `RunIn2Type` (default 4). `CalmWaitSeconds` waits for both wrestlers to be standing and free before firing. |
| **Overlay** | Draws `TitleText` (default "DEFEAT THE STREAK") top-right for three seconds when a Streak match starts. This is the *only* part that needs a GPU: the plugin creates its own D3D11 device and compiles two tiny HLSL shaders (`g_atlas`, `g_size`, `SV_Position`, `TEXCOORD`) to blit a text atlas. |

So the answer to "is it a rule, an override, an appearance change or a script?" is: **mostly
a scripted sequence plus timed rule overrides**, with an appearance change limited to a
screen-space title.

## 2. Mechanism  *(question 2)*

### 2.1 No inline hooks; two verified 16-byte patches

The plugin does not install a jump hook anywhere. It carries two patch records and applies
them through one helper (`FUN_1800182f0`, reference RVA `0x182f0`):

```
VirtualProtect(target, 0x10, PAGE_EXECUTE_READWRITE, &old)
compare [target] with 16 expected bytes
if equal: write 16 replacement bytes (two 8-byte stores under a lock)
VirtualProtect(target, 0x10, old)
FlushInstructionCache(GetCurrentProcess(), target, 0x10)
```

The orchestrator (`FUN_1800183c0`, RVA `0x183c0`) adds the states the log strings name:

* `"not prepared"` — the record has no target yet;
* `"bytes changed since they were verified"` — the 16 bytes no longer match, so **nothing is
  written** (this is the build-drift refusal);
* `"atomic write failed"` — the compare passed but the write path failed;
* it stores a timestamp when the patch lands and never retries a finished patch.

**The two records' targets are populated at run time**, not baked into the file: both 0x58-byte
records in `.data` are zero apart from a label pointer. The labels are
`SETUP(0x1418EDB50)` and `ENTER(TickFn)` — see §2.3.

### 2.2 The structures it touches

The plugin's own diagnostic strings name the fields. Treat these as *labels the author chose*;
the meaning is inferred from the surrounding messages, not from a schema dump:

| Offset | Used by the diagnostic | Inference |
|---:|---|---|
| `char table + slot*stride` | `char[%d] id %u session roster %u` | per-slot character record: roster id + "session roster" id |
| `MSRM2 + 0x16B8` | `+0x16B8=%u` | match-state counter (finite range) |
| `MSRM2 + 0x12B8` | `+0x12B8=%u` | second counter |
| `MSRM2 + 0x1274` / `+0x1278` | `+0x1274=%.3f +0x1278=%.3f` | two floats — the most likely health / signature values |
| `MIDL + 0x861` / `+0x864` | `MIDL %s +0x861=%s +0x864=%s` | two byte/enum fields on the run-in manager object the plugin calls `MIDL` |
| `root + 0xB0` | `root+0xB0 null` | run-in list head inside a root object |
| `char + 0x4CC8` | `+0x4CC8=0x%02X`, "he is not held back" | per-character state byte; `0` means "held back" |
| `char + 0x2810` | `+0x2810=%u` | a per-character counter |
| run-in object state | `state %d, not 0 (7 = cancelled/finished)`, `state 0x15` | run-in task states; `0x15` is the "ready to enter" state |

These are recorded as evidence. **Our implementation does not write any of them** (§6 of
REPORT.md): the write path needs the object-discovery chain (`root → +0xB0 → MIDL → task`)
that only exists in a live match, and guessing it would crash match loads.

### 2.3 The run-in call chain

The run-in is driven by calling game code, not by writing fields:

```
root object                     (found from the match)
root + 0xB0                     -> run-in manager  ("MIDL")
MIDL + 0x861 / +0x864           -> run-in slots
controller for the run-in id    -> task
task method 1                   -> RunInEnter
SETUP(0x1418EDB50)              -> absolute VA the SETUP patch label names
ENTER(TickFn)                   -> the ENTER patch label
```

The labels imply the plugin patches the *entry points* the manager will call, once, so the
scripted run-in is entered with its own parameters. `0x1418EDB50` is an absolute VA, i.e.
game RVA **`0x18EDB50`** for an image at `0x140000000`. The plugin resolves game addresses
from the module base at run time.

Roster lookups must happen on the game thread: the plugin logs
`roster %d not in the char table on the game thread` and marshals work accordingly.

### 2.4 Timing  *(is it a poll?)*

Yes — it is interval driven, not event driven. The INI exposes the intervals directly:

| Key | Purpose |
|---|---|
| `Advanced.FlowPollMs` | period while a Streak match is being driven |
| `Advanced.IdleFlowPollMs` | period while idle |
| `Advanced.ReloadPollMs` / `Advanced.HotReload` | re-read the INI while running |
| `Guard.CheckIntervalMs` | health-guard sampling |
| `Signature.FloorIntervalMs` | signature-floor re-assert |
| `Paybacks.IntervalMs` | payback re-assert |
| `Advanced.DiagIntervalMs` | diagnostic dump period |
| `Timer.PauseMode` / `Timer.TimerSource` | which clock is used and whether entrances pause it |

The exact default numbers live in the 15 KB parser (`FUN_180002fc0`); they were not
enumerated offline, and our implementation does not depend on them.

## 3. Configuration  *(question 3)*

### 3.1 Documented keys (shipped INI, with defaults)

| Section / key | Default | Meaning |
|---|---|---|
| `[General] Enabled` | `1` | master switch |
| `[General] UndertakerIds` | `103,210,796,962,346,1339,1412` | roster ids treated as the Undertaker |
| `[General] WrestleManiaArenas` | `165,519,682,890,891,893,940,941,942,943,969` | arena ids the rules apply in |
| `[General] MatchTypeIds` | `1,50` | 1 = 1v1 singles, 50 = Extreme Rules |
| `[General] Mirror` | `None` | Taker-vs-Taker policy: `None` / `Both` / `P1` |
| `[Stages] Stage1..5Seconds` | `180,360,600,900,1200` | stage clock (must be strictly increasing) |
| `[Guard] Enabled` | `1` | health guard |
| `[Signature] FloorEnabled` | `1` | signature floor |
| `[Paybacks] Infinite` | `1` | infinite paybacks |
| `[Display] ShowTitle` | `1` | overlay on/off (`0` at game start = no graphics hooks at all) |
| `[Display] TitleText` | `DEFEAT THE STREAK` | A-Z 0-9 `:` space only, ≤24 chars |
| `[RunIn] Enabled` | `1` | master switch (no records, no writes, no TickFn hook when off) |
| `[RunIn] RunInId` | `348` (Kane) | run-in 1 wrestler |
| `[RunIn] RunInSupport` | `Undertaker` | `Undertaker` / `Opponent` |
| `[RunIn] RunInSeconds` | `60` | run-in 1 match time |
| `[RunIn] RunIn2Enabled` | `1` | second run-in |
| `[RunIn] RunIn2Id` | `246` (Mankind) | run-in 2 wrestler |
| `[RunIn] RunIn2Support` | `Undertaker` | |
| `[RunIn] RunIn2DelaySeconds` | `180` | after run-in 1 *finishes* (1–600) |
| `[RunIn] CalmWaitSeconds` | `120` | wait for both to be standing/free (0 = fire at once) |
| `[RunIn] RunInType` | `1` | scenario 1 = distraction + attack from behind, 4 = ringside distraction + Taker attack, 0 = game picks |
| `[RunIn] RunIn2Type` | `4` | same vocabulary |

### 3.2 Undocumented keys the binary also parses

All are dotted keys in the parser's key table; the shipped INI does not mention them:

`General.RestrictTo1v1`, `General.MatchTypeId` (singular alias), `General.ArenaSource`,
`General.RosterSource`, `General.RequireRosterAgree`,
`Timer.TimerSource`, `Timer.PauseMode`,
`Stages.Finisher1Value`, `Stages.Finisher2Value`, `Stages.Finisher3Value`,
`Stages.StartFinisherLockSeconds`, `Stages.LockIntervalMs`,
`Guard.CheckIntervalMs`, `Guard.UntilSeconds`, `Guard.WindowSeconds`,
`Guard.MaxResetsPerWindow`, `Guard.ThresholdPercent`, `Guard.HealthMetric`,
`Health.HudRefresh`,
`Signature.FloorPercent`, `Signature.FloorUntilSeconds`, `Signature.FloorIntervalMs`,
`Signature.SigMax`,
`Paybacks.UntilSeconds`, `Paybacks.IntervalMs`, `Paybacks.HoldsSigFull`,
`RunIn.Attire`, `RunIn.SetupHook`, `RunIn.EnterHook`, `RunIn.EnterMethod`,
`RunIn.SetupArmMaxSeconds`, `RunIn.RunIn1Id`/`RunIn1Support` (aliases),
`RunIn.EnterMethod2`, `RunIn.RunInTypeByMatch`, `RunIn.RunIn2TypeByMatch`,
`RunIn.ExtremeRulesEntry`, `RunIn.HookLeadSeconds`,
`Hotkeys`,
`Advanced.FlowPollMs`, `Advanced.IdleFlowPollMs`, `Advanced.ArmRetrySeconds`,
`Advanced.HotReload`, `Advanced.ReloadPollMs`, `Advanced.LogLevel`,
`Advanced.DiagIntervalMs`, `Advanced.RequireKnownBuild`.

The `*Hook` / `*Method` / `Hotkeys` keys are the author's development switches for the
run-in call chain; they are the reason the patch labels (`SETUP`, `ENTER`) exist.

### 3.3 Clamps and validation (observed)

* Stage seconds must be **strictly increasing**; otherwise the parser emits
  `Seconds must be later than Stage N` and the value is rejected.
* `Guard.ThresholdPercent` 1–100; `Signature.FloorPercent` 0–100; `Guard.WindowSeconds` ≥ 1.
* `RunInId` is required when run-ins are enabled; if `RunIn2Id` equals `RunInId` the second
  run-in is switched off with a note.
* A roster id that is one of the `UndertakerIds` is "kept, but no run-in record is added
  when that wrestler is already in the match".
* `TitleText`: characters outside `A-Z 0-9 :` and space become spaces, lowercase is
  upper-cased, maximum 24 characters, empty means the default title.
* Unknown keys produce `unknown key [ … ]` and are ignored (the file stays valid).
* `MatchTypeIds` and `General.MatchTypeId` are alternatives; setting both logs
  `ignored: MatchTypeIds is set`.

## 4. Side effects and failure modes  *(question 4)*

| Condition | Observed behaviour |
|---|---|
| Applied in a non-Streak match | The gate never opens: no records are created, no patches applied, no overlay. Nothing to break. |
| Match type is Extreme Rules / DQ off | **Run-in records are never added**: the plugin's own note says run-in records crash No-DQ match loads. Everything else still applies. |
| Target roster slot empty | The run-in is skipped (`roster %d not in the char table on the game thread`), and the second run-in still follows its own schedule. |
| Run-in wrestler is already in the match | No run-in record is added for it. |
| `RunInId` == `RunIn2Id` | Second run-in disabled with a note. |
| Game build drifts | The two 16-byte patches refuse with `bytes changed since they were verified`; nothing is written. `Advanced.RequireKnownBuild` additionally gates on the build. |
| Run-in object still exists when the next one should fire | The next run-in waits (`old run-in object still exists`); `RunInEnter` is not called twice. |
| Match ends mid-stage | Session state only; the next match re-arms (`Advanced.ArmRetrySeconds`). |
| **Persistent writes** | **None observed.** The plugin reads its INI and can re-read it (`Advanced.HotReload`); it imports `WriteFile` (used for file output generally) but no save/profile path appears anywhere in its strings, and none of its diagnostics mention a save. Its state — stage, run-in latches, guard windows — is session state in its own `.data`. |

## 5. What Aurora implements

A **rule/override model**: validated configuration in, a set of permitted actions out, each
with its preconditions, and a fail-closed refusal path. Implemented and tested offline:

* `Config` + `parse_config`: the documented keys and aliases, the same clamps, unknown keys
  noted, `valid` false on a hard rule violation.
* `evaluate_gate`: the six gate refusals with named reasons.
* `stage_at`: the five-threshold clock, exact boundaries.
* `Runner::tick`: health-guard window accounting, signature/payback deadlines, finisher
  override once per stage, run-in schedule (once each, blocked in no-DQ), reset between
  matches.
* `sanitise_title`: the documented title rules.

Not implemented (see REPORT §6): the object-discovery chain and the writes, the run-in call
chain, and the D3D11 overlay.

Config file we read: `TRIBUTE_DefeatTheStreak.ini` next to the plugin (the reference's own
location and format, so an existing user file keeps working), plus our own
`DataCtrlLink.Streak.ini` for the `Mode` switch.
