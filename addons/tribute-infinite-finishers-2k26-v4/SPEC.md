# SPEC — `tribute-infinite-finishers-2k26-v4`

Written 2026-11-09 from static evidence, before implementation. No code from the reference is
reproduced; offsets and the RVA are ABI facts a compatible implementation must match.

## Part A — What the reference tool is

A **34 KB console program that attaches to the already-running game process and overwrites one
32-bit float in its memory once per second**. Evidence: imports contain no file API at all, only
`OpenProcess` + `ReadProcessMemory` + `WriteProcessMemory` + toolhelp; the recovered `main` walks a
pointer chain from the game module base and writes `3.0f`; the program's only texts are an attach
banner and a "value forced to 3.0" line.

It is therefore none of the three alternatives in the brief (disk patcher, injector/launcher,
plug-in dropper). It is not even a "front-end for an existing flag": it creates the flag itself by
writing memory.

### A.1 Attach sequence

1. `CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS)`, iterate `PROCESSENTRY32W`, compare
   `szExeFile` with `WWE2K26_x64.exe` using `_wcsicmp`, then
   `OpenProcess(0x1FFFFF /*PROCESS_ALL_ACCESS*/, FALSE, pid)`.
2. `CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, pid)`, iterate `MODULEENTRY32W`, find the module
   named `WWE2K26_x64.exe`, take `modBaseAddr`. (Matched by name, not by index — so the result is
   the main image even though loader modules may precede it.)
3. If either step fails: print, `Sleep(1000)`, retry the whole wait loop. Waiting for the game is
   normal operation, not an error.

### A.2 The gate it changes

| Item | Value |
|---|---|
| Kind | **not** a code patch, **not** a table, **not** a save/profile file |
| Object | one 32-bit **float** counter reached through a pointer chain |
| Start | `moduleBase + 0x4998360` (a global pointer slot in the game image) |
| Chain | 7 hops, each `p = *(u64*)p; p += offset` |
| Offsets, in order | `0x10, 0x368, 0xA0, 0x2F8, 0x1D8, 0x130, 0x8` |
| Write | `WriteProcessMemory(process, p, &value, 4, NULL)`, `value = 3.0f` (`0x40400000`) |
| Cadence | once per `Sleep(1000)` while the game is alive and ESC is not held |

Expanded:

```
p  = base + 0x4998360
p  = *(u64*)p + 0x10
p  = *(u64*)p + 0x368
p  = *(u64*)p + 0xA0
p  = *(u64*)p + 0x2F8
p  = *(u64*)p + 0x1D8
p  = *(u64*)p + 0x130
p  = *(u64*)p + 0x8
*(f32*)p = 3.0
```

### A.3 What "infinite finishers" means mechanically

The game keeps a **per-wrestler finisher counter as a float** (the value it shows as the three
"F" stocks). Using a finisher decrements it. The tool does not remove a limit, does not patch a
comparison and does not reset an event: it **repeatedly restores the counter to its maximum (3.0)**
once per second. Between two writes the player can spend the stock; a second later it is back.
That is why the program says "locked at 3.0" rather than "unlimited".

Consequences that matter for a reimplementation:

- the write is a **float**, so `3.0` is exact (`0x40400000`); a 4-byte store cannot corrupt
  neighbours;
- the counter is written unconditionally, even when it already equals 3.0 — the reference has no
  idempotence check and no read-back;
- replacing the value with something outside the game's expected range (e.g. a large float) would
  be a different capability with a different risk profile, and is not what the reference does.

### A.4 Safety properties the reference lacks

1. **No anchor verification.** The RVA is a constant from a 2026-04-01 build. On the installed
   2026-10-28 build that RVA falls inside `.rodata`, whose on-disk content there is a dense table of
   non-pointer 8-byte values; the first hop yields a non-canonical address, `ReadProcessMemory`
   fails, and the tool silently writes nothing. It is inert, not destructive — but only by luck.
   If the RVA had moved into a *pointer-looking* slot, the tool would write `3.0f` into whatever
   that chain resolved to.
2. **No validation of the final address** (readable? writable? inside the game's own committed
   data? aligned?).
3. **No plausibility check of the current value** (is it a finisher count of 0..3, or is it a
   colour, a timer, a handle?).
4. **No rollback.** It prints "changes released" but never saved the original value.
5. **No logging of a failed hop**, so a broken chain looks identical to "nothing to do".
6. **Process handle is `PROCESS_ALL_ACCESS`** where read + write would suffice.

## Part B — Why Aurora must not reproduce this design

The same visible outcome can be produced safely in-process, and the unsafe parts are exactly the
parts our rules forbid (a blind write to an address derived from a stale constant, with no
verification and no way back).

**Aurora answer: a loader plug-in, not a standalone writer.**

| Property | Reference | Aurora plug-in |
|---|---|---|
| Where it runs | external process, `PROCESS_ALL_ACCESS` | in the game process, our own module |
| Address source | fixed RVA from a dated build | verified anchor, fail-closed on mismatch |
| Chain validation | none | every hop checked: canonical user address, aligned, readable, non-cyclic, depth-bounded |
| Value validation | none | must be a finite float inside the plausible finisher range before any write |
| Write policy | unconditional every second | only when the value differs, only within the allowed range |
| Rollback | none | original value recorded before the first write, restored on disable |
| Failure mode | silent no-op or blind write | refuses to install and logs the reason |

## Part C — What this item implements (offline-testable parts)

1. `src/finisher_model.*`
   - `MemoryReader` interface (testable, no Windows dependency) plus a **sparse snapshot**
     implementation for replaying a captured memory map.
   - `resolve_chain(base, rva, offsets, reader)` with, per hop: canonical-address check, alignment,
     null check, readable check, cycle detection (bounded visited set), depth limit, and a
     per-hop diagnosis. Result is either a target address or the first failing hop with a reason.
   - `evaluate_write(current_value, target=3.0, max=3.0)` → decision `{write|skip|refuse}` with a
     reason: refuse on NaN/inf/out-of-range (not a finisher counter), skip when the value is
     already at or above the target, write otherwise.
   - `Rollback` record: remembers the first observed value and produces a restore decision.
2. `src/main.cpp` — `resolve` and `decide` over a text memory snapshot, so a future capture can be
   replayed offline without the game.
3. `tests/test_finisher.cpp` — chain, policy and rollback behaviour on synthetic maps.

Not implemented (needs the game): the in-process plug-in itself, the anchor for the current build,
and the live read/write calls.

## Part D — What would make this capability real

The mechanism is fully known; the missing piece is a **verified anchor for the installed build**.
The reference gives us the *shape* to search for:

- a global pointer slot in the game's writable data,
- a 7-level chain ending at `+8`,
- whose terminal 4-byte value is a float in `0.0 .. 3.0` and reads exactly `3.0` for a wrestler
  with full stocks.

Aurora should locate that by an anchored signature or by a bounded pointer scan from the game's
data section, then pin the chain per build (the same pattern already used for animation anchors).
That is a game-launch task and is out of scope here.

## Part E — Failure modes to reproduce (fail-closed table)

| Condition | Aurora behaviour |
|---|---|
| Game not running | wait, no writes, log once |
| Module not found | wait, no writes |
| Any chain hop unreadable / null / non-canonical / cyclic | refuse, log the hop index and address, never write |
| Chain deeper than the configured limit | refuse |
| Terminal value not a plausible finisher count (NaN, inf, negative, > 3) | refuse and log the value |
| Terminal value already `>= 3.0` | skip (idempotent), no write |
| User disables the feature | restore the recorded original value once, then stop |
| Original value unknown (never observed) | do not write at all |
