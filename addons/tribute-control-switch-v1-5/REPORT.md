# REPORT — `tribute-control-switch-v1-5`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — policy engine and config semantics implemented and tested;
native adapter explicitly not implemented (needs a live capture, specified not
guessed).

---

## 1. What the plugin actually does (answer to the question set)

**1. What is switched.** Local-player **character control**: which character the
player's pad drives — a wrestler/manager in character slot 1..8, the **referee**
(slots `0x30` main / `0x2F` fallback), or **all-AI**. Not camera, not spectator,
not referee AI. Triggered by configurable keyboard keys (top row and/or numpad,
optional `Ctrl`/`Alt`/`Shift` modifier) or, optionally, an XInput combo (hold
`Modifier`, press `Next`/`Prev` to cycle).

**2. Mechanism.** Two inline detours (`TickFn` for input, `FrameUpdate` for
per-frame reconciliation), installed by atomic 16-byte code writes after
verifying the site's startup snapshot. The plugin resolves the game's character
table (`CharTable`, 8-byte pointers indexed by char slot) and the 9-entry
pad-assignment table (stride `0x20`; char ptr `+0x00`, present `+0x08`, pad id
`+0x0C`, human `+0x10`, "EA" `+0x11`), finds the entry holding its own pad id,
and rewrites that binding to the target char, demoting the previous holder.
Referee candidates are validated against a slot map and a char type byte
(`+0x4CC8`, types 1/7/0x13). Human/CPU transitions and tag/entrance swaps use the
game's own helpers (`IsHumanControlled`, `Refresh`, `SetCharType`,
`SimpleSwap`/`FullSwap`, manager lookups), all located by named AOB signatures.
No game globals are called by raw offset; every anchor is signature-based.

**3. Config.** Fully documented in SPEC §3; every key, default, accepted value
and fallback. Notable: `AllAi=0` is the digit key 0 (not "off"); F10/F11 are
always rejected; bad values fall back to the default and write a diagnostic.
All keys in the shipped INI are read; no undocumented keys were found (unlike
the manager item), and no key is read and ignored except when its feature is
off (`Pad.Enabled=0`).

**4. Failure modes.** Documented in SPEC §4. On a build mismatch the plugin
stays inert (AOB unresolved); on a changed/foreign hook site it refuses to
chain; on a changed char table it refuses to switch; on finish/over it locks
switching and returns the pad; a missing/ejected target is never written. There
is no path that deliberately clears the pad without a valid replacement — "back"
falls back to the tracked/original char and then the lowest present slot.

## 2. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| Config semantics (keys, defaults, clamps, rejected values) | **implement** | `parse_config`, `load_config` |
| Switch policy (slot / referee / all-AI / back, match locks, fail-closed, all-or-none) | **implement** | `decide`, `apply` |
| Game-state model (entities, pad binding, table size, phases) | **implement** | `Entity`, `State`, `state_from_dict` |
| Hook-site preconditions (align, snapshot, foreign jump) | **implement** as pure guard | `check_hook_site` |
| Native adapter: AOB scan + detours + game calls | **not implemented** (documented, needs live capture) | SPEC §5-6 |
| XInput/keyboard polling | specified only | adapter concern |
| One-human normalisation after tag/pause-menu | modelled as a flag, not executed | `poll_normalize` |

The last three are deliberately not guessed: picking pattern matches or calling
game helpers with invented prototypes would be a guess, and the brief says to
spec those rather than ship one.

## 3. Tests — exact command and result

Command (repository root):

```
python -m unittest discover -s addons/tribute-control-switch-v1-5/tests -v
```

Result (full log `.local/addons-analysis/tribute-control-switch-v1-5/unittest-output.txt`):

```
----------------------------------------------------------------------
Ran 35 tests in 0.038s

OK
```

Exit code 0. Offline, non-interactive, no game or addon file touched.

Coverage: config defaults; F10/F11 rejection; `None` disabling a key; lowercase
and whitespace; invalid modifier; valid modifiers; pad index clamp; invalid pad
button; booleans; comments. Engine: slot plan and apply; absent/ejected target;
referee main and fallback; no/wrong referee; all-AI; back from all-AI; back
without original; already-back refusal; finished/over lock; table-size lock;
unresolved pad; inactive hook; denied plan not applicable; all-or-none plan;
idempotent switch. Hook guard: match, misaligned, changed, foreign jump,
unreadable.

## 4. CLI smoke test (real output)

```
python addons/tribute-control-switch-v1-5/src/switch_engine.py validate \
  --ini "D:\Addons-Torip\decompile\TRIBUTE Control Switch v1.5\plugins\TRIBUTE_ControlSwitch.ini"
```

Printed the normalised config with `slotKeys ["1".."8"]`, `referee "9"`,
`allAi "0"`, `back "F8"`, `modifier "None"`, pad `RT/RS/LS`, `padIndex auto`,
`pollNormalize true`, `warnings []`.

A `plan --command slot:2` against a synthetic state returned
`allowed: true`, `targetSlot: 2` and the exact write set:

```
slot 2 pad=0, human=true, ea=0
slot 1 pad=8, human=false
```

Evidence: `.local/addons-analysis/tribute-control-switch-v1-5/cli-validate.txt`,
`cli-plan.txt`, `state.json`.

## 5. Anchors and offsets (for the adapter owner)

* Assignment table: **stride 0x20, 9 entries**; char ptr `+0x00`, present
  `+0x08`, pad id `+0x0C`, human `+0x10`, EA `+0x11`; "unassigned" pad = `8`.
* Character table: pointer array, index = char slot, entry size 8; referee
  slots `0x30` (`+0x180`) and `0x2F` (`+0x178`); char type byte at `+0x4CC8`;
  referee types `1`, `7`, `0x13`.
* Slot-map consistency: `slotmap + 0xF + u32[+0x0B] + u32[+0x49] == charTable`.
* Modes: 1 slot, 2 back, 3 referee, 4 all-AI; selection index 0..7, referee `8`.
* Hook sites: `TickFn`, `FrameUpdate`; 16-byte alignment, snapshot compare,
  atomic 16-byte write, `VirtualProtect` + `FlushInstructionCache`.
* Signature names present in `.rdata`: `CharTable`, `SlotMap`, `SetCharType`,
  `IsHumanControlled`, `Refresh`, `SimpleSwap`, `FullSwap`, `GetComponent`,
  `GrtcRoot`, `Mgr`, `MgrRec`, `TickFn`, `FrameUpdate`, `.data2`.

## 6. Gaps / blocked slice (needs live capture)

**Native adapter** — blocked on a live game process:

1. resolve each AOB in the current 2K26 build and record the resulting RVAs
   (pattern bytes are version-specific; ours are from this 1.5 build);
2. confirm the assignment-table field offsets at runtime (they match the
   decompiled accesses, but only a live read proves the table the game actually
   uses);
3. confirm which game helper performs the swap for each state (normal, tag,
   entrance) and its prototype;
4. decide whether to port the one-human normaliser exactly (two-pass over 9
   entries) or keep it as a policy flag.

Everything above is specified; none of it is guessed in `src/`.

## 7. Lead hand-off

* No shared-file edits. If the queue note needs a description:
  *"native .dlp that rebinds the local pad to another wrestler or the referee;
  implement as policy engine + adapter, do not ship their DLL."*
* If the app exposes this, surface only `plan` results; the adapter should refuse
  to patch when `check_hook_site` fails.
* The config parser can be reused by other plugin items: it already encodes the
  vendor's "reject and fall back" rule.

## 8. Rules compliance

* Input read-only; both files hashed before use. Decompiler output lives only in
  `.local/addons-analysis/...` and is not committed.
* No source, strings, assets or binaries copied. The item folder holds only
  `.md` and `.py`.
* No game launch, no writes to game/mods/sound/CAK, no registry writes.
* No git operations; only this slug's folder and the `.local` evidence folder
  were written.

**Next step (owner):** none required to accept this item. A live-capture session
is the only way to finish the native adapter; schedule it only if the app needs
runtime switching rather than a plan/inspection surface.
