# SPEC — pad→character control switching

**Item:** `tribute-control-switch-v1-5`
**Spec author:** W1, 2026-11-09
**Evidence:** static analysis of the supplied DLL (Ghidra 12.2 headless) and its
INI; see `RECON.md` for hashes and tooling. No code from the plugin is reproduced.

---

## 1. What is switched

**Local player control**, expressed as the binding between one input pad
(controller) and one **character entity** in the current match:

* a wrestler/manager in **character slot 1..8**,
* the **referee** (character slots `0x30` main, `0x2F` fallback),
* or **all-AI**, which removes the human binding from every character until a
  slot/referee/back command is pressed.

It is not camera control and not a spectator hand-off: the plugin re-binds the
pad that the local player already owns to a different character, and the game's
own per-frame logic then routes input to that character. Commands come from the
keyboard (`GetAsyncKeyState`) and optionally an XInput pad combo.

The INI describes exactly this ("take control of the wrestler/manager in char
slot 1..8", "take control of the referee", "all wrestlers to AI", "return to your
original wrestler"), and the code confirms it (see §2).

## 2. Mechanism (measured)

### 2.1 Character table

The plugin resolves a pointer to the game's **character table** by AOB signature
(`CharTable`). It is an array of 8-byte character pointers indexed by **character
slot id**; the plugin treats index `0x30` as the main referee and `0x2F` as the
second referee. For each non-null pointer it reads a one-byte **character type**
at `+0x4CC8` and accepts referee types `1`, `7`, `0x13` (single-bit mask
`0x00080082`). It cross-checks the table against a separate **slot map** by
requiring `slotmap + 0xF + slotmap[+0x0B] + slotmap[+0x49] == charTable`; if the
two disagree it refuses to resolve the referee instead of writing anywhere.

### 2.2 Pad assignment table

Input routing is represented by a **9-entry table, stride 0x20**, one entry per
wrestler slot (index 0..7) plus one referee entry (index 8). Fields used by the
plugin:

| Offset | Meaning |
|---:|---|
| `+0x00` | character pointer (8 bytes) |
| `+0x08` | "present/active" byte |
| `+0x0C` | **pad id** bound to this entry (uint32) |
| `+0x10` | **human-controlled** byte |
| `+0x11` | the vendor's "EA" flag (byte) |

The plugin resolves **its own pad id once** (an index into this table's pad
field) and keeps it in a global; `-1` means "not resolved". A switch rewrites
the entry so the target character receives that pad id and is marked human; any
other entry that still carried the same pad id is demoted (pad set to `8`, which
the plugin uses as "unassigned", and human cleared). The "one human per pad"
normaliser applies the same field writes with two passes over the nine entries.

### 2.3 Hooks and anchors

Two `DllMain`-installed **inline detours** drive the feature:

* `TickFn` — reads keyboard/pad input, computes the command, snapshots the
  current assignment block, sets the plugin's mode/selection globals and asks
  the patch routine to install the switch;
* `FrameUpdate` — per-frame reconciliation: validates the character table,
  resolves the target (slot/referee/all-AI/back), applies or restores, and
  handles match-end/one-human logic.

Both sites are found by **named AOB signatures** stored as ASCII hex with `??`
wildcards in `.rdata`. The complete set present in this build:

| Name in the binary | Role |
|---|---|
| `CharTable` | character pointer table |
| `SlotMap(FUN_1415C6000)` | slot→char consistency source |
| `SetCharType(FUN_1415C62B0)` | human/CPU type setter |
| `IsHumanControlled` | predicate used before/after a swap |
| `Refresh(char,0,0)` | game refresh call after a change |
| `SimpleSwap(rA,rB,c)` / `FullSwap(mgr,A,B)` | game's own control-swap helpers (tag/entrance states) |
| `GetComponent` / `GrtcRoot(FUN_1417FF550)` | root/component lookup, required for the manager/referee path |
| `Mgr(_DAT_144A4E958)` / `MgrRec(_DAT_144A3F630)` | manager record and manager lookup |
| `TickFn(hook)` / `FrameUpdate(hook)` | the two detour sites |
| `.data2` | private data block referenced by the tick hook |

Anchor behaviour measured in the installer (`FUN_180008b80`):

1. the site must be 16-byte aligned and readable;
2. the 16 bytes must still equal the snapshot taken at startup;
3. a 16-byte atomic compare-and-write is used (Interlocked), with
   `VirtualProtect(RWX)` around it and `FlushInstructionCache` after it;
4. refusal reasons are explicit and leave the game untouched: *site not
   16-byte aligned*, *site unreadable*, *a foreign jump was written there since
   startup (another plugin) - not chaining*, *bytes changed since they were
   verified*, *trampoline allocation/protect failed*, *atomic write failed*.

If an anchor is not resolved the plugin records *GrtcRoot/GetComponent AOB
unresolved* and stays inert; if the game is not in a match it reports
*root null (game: not active)* / *no GRTC component* and does nothing.

### 2.4 Mode values

The plugin stores the current mode in one global. The four user-visible modes are
**1 = slot**, **2 = back**, **3 = referee**, **4 = all-AI**; the selected wrestler
entry index is stored separately (referee is index 8). A snapshot of the
assignment block is kept so "back", match end and unload can restore it. Two
further internal values (5 and 7) are written by the frame-update state machine
during restore/normalise transitions; their exact meaning is not proven and our
engine does not model them.

### 2.5 Match-state guards

Switching is refused while the match is not settled (*match not settled yet
(clock ticked X of Y ms since load)*) and locked after the finish
(*the match is finished (3 count / finish seen)*, *the match is over (game end
hand-over seen)*). On finish the pad is returned to the original wrestler; on
"over" it stays locked until the next match.

## 3. Configuration semantics

INI read next to the plugin with `GetPrivateProfile*`. Section and key names are
case-insensitive; `;` starts a comment. Unknown keys/sections are ignored.
Values are validated by the plugin and **fall back to the default with a
diagnostic** (never fatal):

| Section | Key | Default | Accepted | On bad value |
|---|---|---|---|---|
| `[Keys]` | `Slot1`..`Slot8` | `1`..`8` | `0-9`, `A-Z`, `F1-F9`, `F12`, `None` | default for that slot; F10/F11 always rejected |
| `[Keys]` | `Referee` | `9` | same set | default `9` |
| `[Keys]` | `AllAi` | `0` | same set (`0` is the digit key, not "off"; `None` disables) | default `0` |
| `[Keys]` | `Back` | `F8` | same set | default `F8` |
| `[Keys]` | `Modifier` | `None` | `None`, `Ctrl`, `Alt`, `Shift` | `None` |
| `[Keys]` | `UseNumpad` | `1` | 0/1 | 1 |
| `[Keys]` | `UseTopRow` | `1` | 0/1 | 1 |
| `[Pad]` | `Enabled` | `1` | 0/1 | 1 |
| `[Pad]` | `PadIndex` | `auto` | `auto` or 0..3 | `auto` |
| `[Pad]` | `Modifier` | `RT` | `A,B,X,Y,LB,RB,LT,RT,Back,Start,LS,RS,DPadUp/Down/Left/Right,None` | `RT` |
| `[Pad]` | `Next` | `RS` | same button set | `RS` |
| `[Pad]` | `Prev` | `LS` | same button set | `LS` |
| `[Match]` | `PollNormalize` | `1` | 0/1 | 1 |

Notes established from code/strings:

* F10 and F11 are **never** accepted (reserved by the game/browser); the
  diagnostic is explicit and the slot keeps its default.
* Digit keys are matched on both the top row and the numpad according to
  `UseTopRow` / `UseNumpad`; the modifier must be held for these keys.
* The pad combo is "hold `Modifier`, press `Next`/`Prev`" and cycles
  wrestlers → referee → all-AI.
* `PollNormalize` only acts **after** a switch: after a tag or a pause-menu
  player change it keeps one human per controller.
* `AllAi` is a key value, not a boolean: `AllAi=0` means "press 0".

## 4. Failure modes and expected behaviour

| Situation | Plugin behaviour | Aurora engine |
|---|---|---|
| build mismatch / anchor not found | records *...AOB unresolved*, stays inert | `no_hook` / adapter must not expose commands |
| hook site moved/patched by another plugin | refuses to chain, leaves bytes alone | `check_hook_site` → `changed`/`foreign_jump` |
| character table size changed | detects change and refuses to switch | `table_changed` |
| SlotMap and CharTable disagree | referee resolution refused | `no_referee` (adapter reports no referee) |
| target slot empty/absent | no write | `absent` |
| target ejected mid-match | no write; next tick re-evaluates | `absent` |
| no character holds the pad | reports *no char holds my pad*; does nothing | `no_pad` / `absent` |
| match not settled / finished / over | waits or locks; restores the original on finish | `match_over` |
| invalid config key | default kept, diagnostic written | warning list from `parse_config` |
| cannot leave "nobody controlled" | target must be present; "back" falls back to the tracked/original char and then to the lowest present slot; if no candidate exists the switch is refused rather than clearing the pad | `back` → `no_original`; every plan binds a present target |

The risky window is the game's own tag/entrance transition: while a swap helper
is running the plugin defers (`SimpleSwap`/`FullSwap` paths). Our engine models
this with `requires_refresh` and requires the adapter to commit the whole plan
after the transition completes; a partial commit is not permitted.

## 5. Aurora implementation (this item)

`src/switch_engine.py`:

* **Config**: `parse_config`/`load_config` implement the table in §3, including
  F10/F11 rejection, `None` semantics for `AllAi`, button validation and the
  warning list.
* **Model**: `Entity` (slot, kind, present, human, pad, EA, team, ejected,
  legal, type code), `State` (entities, resolved pad, original/current slot,
  mode, match phase, table size, hook state).
* **Decision**: `decide(state, command, config)` returns a `Plan` with
  `allowed`, a machine-readable `code`, the exact assignment writes, the restore
  set and `requires_refresh`. Rules: fail closed on missing/ejected target,
  unresolved pad, changed table size, finished/over match, missing referee,
  inactive hook.
* **Apply**: `apply(state, plan)` returns a new state; it refuses denied plans
  and refuses a write that targets an unknown slot, so a plan is all-or-none.
* **Hook guard**: `check_hook_site` reproduces the installer preconditions
  (alignment, snapshot equality, foreign-jump classification) as a pure
  function usable by the adapter before it patches anything.
* **CLI**: `validate --ini`, `plan --ini --state --command ...`.

The **native adapter is not implemented** (see `REPORT.md` §6): it needs a live
game to validate pattern hits and the actual swap calls. The engine is written
so the adapter can only commit a complete, allowed plan.

## 6. Explicitly not implemented / not claimed

1. **AOB resolution and inline detours** — requires the game binary and a live
   process to verify; we document the anchors and the installer's checks, we do
   not ship pattern scanners for an unverified build.
2. **Game helper calls** (`SimpleSwap`, `FullSwap`, `Refresh`, `SetCharType`,
   `GrtcRoot`/`GetComponent`, manager records) — same reason; calling them with
   guessed prototypes would be a guess.
3. **XInput polling** — standard `XInputGetState` on a chosen index; trivial but
   pointless without the adapter.
4. **Exact `EA` field meaning** — the vendor's own diagnostics call it "EA";
   we model it as an opaque per-entry flag and only ever clear it on the chosen
   entry (observed behaviour), not as a documented game concept.
5. **The "is the match settled" clock threshold** — observed as a `GetTickCount64`
   comparison against a startup stamp; the exact constant was not proven, so the
   engine takes the phase from the adapter instead of computing it.
