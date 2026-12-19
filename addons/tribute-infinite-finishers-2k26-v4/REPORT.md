# REPORT — `tribute-infinite-finishers-2k26-v4`

Date: 2026-11-09 (America/New_York). Worker W4. Tier T1. Input read-only.

## Decision

**implement (offline half) + do not reproduce the writer.** The capability is fully specified and the
safety-critical logic is implemented and tested; the blind external memory writer is deliberately
*not* recreated.

## What kind of tool it is (question 1)

A **live external memory writer**, not a file patcher, not an injector, not a plug-in dropper:

- imports contain **no file API at all** and no `CreateProcess`/`LoadLibrary`/`VirtualAllocEx`/
  `CreateRemoteThread`;
- it snapshots processes, finds `WWE2K26_x64.exe`, opens it, snapshots its modules, takes the main
  module base, walks a pointer chain and writes one float every second;
- 34,304 B, console app, MSVC C++, 61 functions, one function with real logic.

So the existing queue uncertainty — "save data, profile data, or runtime memory" — is resolved:
**runtime memory only**.

## The exact gate it changes (question 3)

| Item | Value |
|---|---|
| Object | one **32-bit float**, the per-wrestler finisher stock counter |
| Start | `moduleBase + 0x4998360` |
| Chain | 7 × (`p = *(u64*)p; p += offset`) |
| Offsets | `0x10, 0x368, 0xA0, 0x2F8, 0x1D8, 0x130, 0x8` |
| Write | `3.0f` (`0x40400000`), 4 bytes, `WriteProcessMemory` |
| Cadence | every 1000 ms while the game is alive and ESC is not pressed |

"Infinite finishers" = **restore the stock counter to its maximum once per second**; it is not a
removed limit, not a patched comparison, not a reset event. The game decrements on use, the tool
puts it back.

## Reversibility / safety of the reference

Not reversible: it never reads the original value, so "All changes released" only means "stopped
writing". No anchor verification, no plausibility check on pointer hops, no check that the final
address is writable, no logging when a hop fails, and `PROCESS_ALL_ACCESS` where read+write would do.

**Measured against the installed build:** `0x4998360` now falls inside `.rodata`
(VA `0x461B000`), whose content there is a dense 8-byte table
(`0xA458A450A448A440`, …). Hop 0 therefore yields a non-canonical address and the chain dies. On
the installed 2026-10-28 build this tool is **inert**, not destructive — but only by accident.

## What was built

| File | Purpose |
|---|---|
| `src/finisher_model.hpp/.cpp` | `MemoryReader` abstraction, `SnapshotReader`, validated 7-hop chain resolver (canonical/alignment/null/cycle/depth/readability, per-hop diagnosis), write policy (write/skip/refuse), rollback record, sample+decide |
| `src/main.cpp` | `resolve`, `decide`, `lock` over a text memory snapshot |
| `tests/test_finisher.cpp` | 41 offline checks |
| `tests/fixtures/chain-working.txt`, `chain-stale.txt` | synthetic chain + the installed-build stale case |

Why the loader plug-in shape and not the standalone writer: an in-process plug-in removes the
`PROCESS_ALL_ACCESS` handle and the cross-process writes entirely; it can verify the anchor before
touching anything; it can read the original and restore it; and it fails closed instead of writing
blindly. Full comparison table in `SPEC.md` Part B.

## Exact test commands and results

```powershell
$b = 'C:\nt100-codebasemain\.local\addons-analysis\tribute-infinite-finishers-2k26-v4\build'
clang++ -std=c++17 -O2 -Wall -Wextra -Werror -Isrc -o "$b\test_finisher.exe" `
    tests\test_finisher.cpp src\finisher_model.cpp
clang++ -std=c++17 -O2 -Wall -Wextra -Werror -Isrc -o "$b\finisher-tool.exe" `
    src\main.cpp src\finisher_model.cpp
```

| # | Test | Result |
|---|---|---|
| 1 | `..\build\test_finisher.exe` | **pass** — `41 checks, 0 failures` |
| 2 | `finisher-tool lock tests\fixtures\chain-working.txt 0x140000000 0x4998360 0x10 0x368 0xA0 0x2F8 0x1D8 0x130 0x8` | **pass** — chain resolves to `0x140560008`, value `1.0`, decision `write`, rollback records `1` |
| 3 | same command on `chain-stale.txt` (installed-build case) | **pass (fail-closed)** — refuses at hop 1, "non-canonical user address", exit 3, nothing written |
| 4 | Cleanroom literal grep over `src/`+`tests/` | **pass** — no reference strings |
| 5 | Binary check in addon folder | **pass** — 0 binaries |

## Statically verified vs needs a game launch

Verified: tool class, all imports, the exact chain, offsets, written value, cadence, ESC/exit
handling, absence of any file I/O, and that the hard-coded RVA is stale for the installed build.

Needs a launch: nothing about the reference (it is inert on the current build), and nothing about
our own code (offline logic only). A future in-process plug-in and a re-anchored chain for the
installed build would need a launch.

## Relationship to the existing runtime-signature entry

`animation/tools/runtime-signatures/wwe2k26.json` → `infinite-finishers` is this exact tool. The
entry's open question is answered. Proposed replacement (lead applies; I did not edit shared files):

```json
{
  "id": "infinite-finishers",
  "title": "Infinite finishers",
  "area": "gameplay",
  "status": "unresolved",
  "evidence": "The reference is a 34,304 B standalone console writer that attaches to the running
    game and forces one float finisher counter to 3.0 every second. Chain: moduleBase+0x4998360,
    then 7 x (deref u64, add offset) with offsets 0x10,0x368,0xA0,0x2F8,0x1D8,0x130,0x8; value
    3.0f. No file I/O, no rollback, no anchor verification. On the installed 2026-10-28 build the
    seed RVA falls inside .rodata (non-pointer table), so the chain cannot resolve.",
  "hints": [
    "Mechanism fully known; only a current-build anchor is missing. See addons/tribute-infinite-finishers-2k26-v4/SPEC.md.",
    "Aurora must implement this in-process with hop validation and a recorded original value, not as an external writer."
  ],
  "anchors": []
}
```

Status stays `unresolved` because holding a stale RVA is not a usable anchor.

## Gaps

1. **No current-build anchor.** The reference's RVA is stale. Re-anchoring needs a bounded pointer
   scan in the running game (the terminal value reads exactly 3.0 for a full-stock wrestler, which
   is a strong signature) — a game-launch task.
2. **No runtime component.** The in-process plug-in is specified but not written.
3. **Offsets are from the 2026-04-01 build** and are not verified against the installed build.

**Next step (owner):** none for this item — it is offline and complete. A launch would only be
needed to find the current-build anchor, and that request should come with a prepared scan plan.
