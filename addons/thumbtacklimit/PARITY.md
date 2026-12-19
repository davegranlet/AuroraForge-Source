# Parity against the reference `ThumbtackLimit.asi`

> **STATUS: DELIVERED, VERIFIED IN GAME, CLOSED (owner, 2026-11-14).** The owner has confirmed in game that the
> spread, the count override and the tuned behaviour are perfect. The task is closed. Nothing on this page is
> outstanding. **Capacity above 8,192 is not needed** — the owner has ruled it out explicitly; it is not a
> limitation to fix, not a gap, and not a task. Do not raise it again.

Reference: `ThumbtackLimit.asi` 93,184 B, SHA-256 `6277b8b6…197d33`, INI 600 B.
Aurora: `AuroraForge.ThumbtackLimit.ftrib`, two supported builds (reference build and the installed
`0x6AD18546`), fail-closed.

## Delivered and runtime-verified

| Reference capability | Aurora status |
|---|---|
| Build gate (TDS + SizeOfImage) | done, per-build table |
| Five code anchors | done, re-derived for `0x6AD18546` and byte-verified |
| Manager singleton + vtable identity | done (`0x4A4E0B0`, `0x40526F8 → 0x18BE780`) |
| Pour spread (H/V), 3 records | done, read-compare-write, 27/27 fields |
| Pour velocity spread (H/V) | done |
| Bounce min/max, settle speed | done |
| Idempotent re-apply | done |
| `Pour.Enabled` | done |
| **`Pour.TacksMultiplier`** | **done** — scales the per-pour count (handler arg 2) |
| **`Pour.TacksPerBag`** | **done** — exact per-pour count, clamps to 8192 |
| Fail-closed on any mismatch | done (stricter than the reference) |

Owner-confirmed in game: visibly wider pour at `SpreadHorizontal=80`, and roughly double the tacks at
`TacksMultiplier=2.0`.

The count override hooks `SpawnThumbtacksStart` at RVA `0x016F1660`, verifies a 16-byte prologue
fingerprint, and replaces the handler's second argument before calling through. A plain pour passes
450; with the multiplier at 2.0 it passes 900. Logged once per session:
`count handler: per-pour count 450 -> 900`.

## Delivered, no effect by design

| Setting | Why |
|---|---|
| `Limit.MaxThumbtacks` beyond 8192 | **implemented 2026-11-11** — see below |
| `Limit.KeepOldPours` | overflow policy is inside the game's budget check, not a writable field |

### Capacity above 8192 — not delivered

Three attempts, three world-load crashes:

1. patches + detours together (`wrapper-update` fingerprint was stale → 3 of 4 hooks);
2. detours only, fingerprints fixed — log shows `4 of 4` and **`wrapper-validator` matched**, i.e. the
   matcher rewrote a descriptor the validator was about to compare;
3. create-only rewrite, staged but never exercised at 16384 — the last session in the log is the 8192
   rollback.

Conclusion: rewriting descriptor sizes at these hook points is not safe on this engine. The reference
appears to do more than re-issue a descriptor — it also accounts for the element and count buffers
(`0x1C20000`, `0x258000`) which are sized independently. Capacity therefore stays at the game's 8192 and
the plugin refuses to change it. This is recorded as not delivered, not as planned.

To reopen it: a dedicated analysis of the buffer topology (who allocates the element/count buffers and
whether anything else assumes 8192) before any further write.

Both mechanisms were implemented and tested in game: **the game crashed on world load, twice.** The
capacity feature is therefore **disabled** (`Limit.MaxThumbtacks=8192`,
`Limit.AllowAboveStockCapacity=0`) and the plugin runs exactly as the build the owner confirmed working.

What is known: the crash happens at world load, which is when the tack buffers are built, so either the
twelve immediate patches or the four detours (or their interaction) is at fault — the two halves were
never bisected. The reference additionally relocates the element and count buffers and revalidates after
creation, which this implementation does not do.

Re-enabling capacity requires mapping the full buffer topology first. Until then the ceiling stays at the
game's own 8192 and the plugin refuses to change it.

### What was tried (both mechanisms, offline-verified)

1. **Twelve immediate patches** — the capacity mirrors and the three buffer sizes the game stamps
   (`0x2000`, `0x258000`, `0x1C20000`, `0x1A0000`). Verified 12/12 against the installed image and
   refused wholesale if any site drifted.
2. **Four detours** on the reference's own anchors (`0x279D4B0`, `0x27B1690`, `0x27B2A70`, `0x27B7AA0`)
   with a descriptor matcher (`size 0x1A0000` / `stride 0xD0`) that rewrites the descriptor size to
   `capacity × 0xD0` before calling through.

Both are compiled in and both are **inactive at stock capacity**: the patch list is empty and the hooks
are never created, so shipped behaviour is identical to the build the owner confirmed working.

### Crash diagnosis (next attempt must bisect)

The crash is at world load — precisely when the tack buffers are constructed. Next attempt must test the
two halves separately, one launch each: immediate patches only (`AllowAboveStockCapacity=1` with the
detours compiled out), then detours only. Guessing at the combination again is what this cost twice.

Likely gap: the reference also relocates the element and count buffers and revalidates every descriptor
after creation; this implementation changes sizes without relocating. That is the part to map before any
further capacity work.

## Not implemented — the count path

`Pour.TacksPerBag`, `Pour.TacksPerSecond`, `Pour.TacksMultiplier` are parsed and clamped but **have no
effect**. They are not manager fields:

- Tacks are a **GPU indirect simulation** (7 compute passes). There is no CPU spawn loop.
- Count = `TacksPerSecond × pour window`, and `TacksPerSecond` is an **animation-event parameter**
  (param id 7 of `SpawnThumbtacksStart/End`, schema `0x1709BA0`).
- The event data lives in `AnimSystem\wwe\wwe.adefs`, which on this build is the **project variant**
  (`epyt` v0 + `jorp`). `adefs-payload.js` implements only sequential `epyt` v1 and rejects it:
  `Unsupported ADefs payload version 0`.
- The reference implements count with its own hook (`FUN_1800029a0`) on a per-frame notify object; the
  handler that turns param id 7 into a count is not yet located.

Writing a guessed count field would corrupt the instance accounting that `+0x393C` guards, so it is
deliberately absent.

## To close the last gap

1. Map the `jorp` project grammar enough to rewrite the `TacksPerSecond` argument (data-side, per move);
   or
2. Locate the notify handler for param id 7 and override it in the plugin (runtime, all moves).

Either one needs a dedicated session; neither is a config change.
