# REPORT — `tribute-jiggleforce-required-files`

Date: 2026-11-10 (America/New_York). Worker W14. Tier T0. Input read-only.

## Decision

**implement** — Aurora now owns a read-only compatibility validator for this content pack, plus a
written contract for how the pack relates to the JiggleForce plug-in. No capability existed
before: `animation/tools/mcd-2k26.js` inspects the container surface only, and the repo had no
reader for the simulated-parameter stream or the MBfD skinning binding.

The item is a **format/asset pack**, so the deliverable is format support, not a re-host. Nothing
from the pack is redistributed.

## What was learned

1. **The plug-in does not read the pack.** The two halves are content/runtime: the pack is a BakeMe
   character-model overlay; the plug-in drives the game's live records
   (`addons/tribute-jiggleforce-v1-2/RECON.md` §6).
2. **The pack is a stock model plus a chest re-weight.** Pack and stock files have identical total
   sizes and identical `MDL!` chunk sizes. All byte differences are inside the `MBfD` sub-stream.
3. **The MCD embeds a nine-record simulated-parameter table.** Indices 0..8, one per Jig bone, with
   the same six floats the plug-in's 28-byte record carries after `active`. The table is identical
   to stock and identical across male/female characters.
4. **The content delta is the Pec binding.** `H_Pec_Jig_L/R` references inside `MBfD` rise from
   ~13–26 (stock) to ~255–476 (pack). Gut/Lat/Quad Jig references are unchanged.
5. **A prop model has none of it.** `9416_DM_Sword.mcd` has no Jig bones, no sim stream and no
   MBfD Jig references — a clean negative control.

Full layout and offsets: `SPEC.md`.

## What was built

| File | Purpose |
|---|---|
| `src/mcd_pack_validate.js` | Read-only validator: container, name table, nine-record sim stream, MBfD Jig-bone references. CLI `validate <file.mcd> [--json]`, exits 0/1. |
| `tests/mcd_pack_validate.test.js` | 10 offline checks with synthetic in-memory MCDs built by our own writer. |
| `SPEC.md` | The contract, the measured container/stream layout, the stock delta and the compatibility rules. |
| `RECON.md` | Inventory, hashes, method, evidence layout. |

Deliberate non-duplication: no second MCD container parser was written for the container surface —
the validator reuses the facts already documented in `animation/tools/mcd-2k26.js` and adds only
the stream/skinning layer. No code was taken from any reference (the input set contains no code).

## Exact test commands and results

| # | Test | Result |
|---|---|---|
| 1 | `node --test addons/tribute-jiggleforce-required-files/tests/mcd_pack_validate.test.js` | **pass** — `tests 10, pass 9, fail 0, skipped 1` (the real-file test skips when `AURORA_ADDONS_INPUT` is unset) |
| 2 | `node addons/tribute-jiggleforce-required-files/src/mcd_pack_validate.js validate "<pack>\BakeMe\Characters\1031_Nikkita_Lyons\1031_Default_Attire\1031_Attire.mcd"` | **pass** — `COMPATIBLE`, 9/9 Jig bones, 9 sim records, all nine referenced in MBfD |
| 3 | same command on repo prop `9416_DM_Sword.mcd` | **pass (negative control)** — `INCOMPATIBLE`, `E_JIG_BONES` + `E_SIM_COUNT` + `E_SIM_INDEX` + `E_SIM_BONE` |
| 4 | `node addons/_tools/verify-cleanroom.mjs tribute-jiggleforce-required-files` | **pass** — no banned extension, no large blob, no input-root literal in code |

Test 1 covers: valid synthetic pack, non-MCD input, wrong version, missing Jig bone, eight sim
records, duplicate sim index, sim record bound to a non-Jig bone, MBfD missing a Jig bone, absent
MBfD. Every fixture is a synthetic `Buffer` built in the test; no `.mcd` file is in the repo.

## Statically verified vs needs a game launch

**Statically verified:**

- The container header, the `TEXT` name table, the `BONE` section, the nine-record sim stream and
  the `MBfD` payload bounds, on five characters plus stock counterparts.
- The exact stock delta: byte-identical except `MBfD`, with the Pec Jig binding added.
- The validator accepts a real pack file and rejects a prop model.

**Needs a game launch (not attempted, per rules):**

- That the game actually loads the nine-record table into the model's 28-byte in-memory records.
- That the plug-in's gender detection reads those records (the thresholds do not obviously match
  the table; see Gaps).
- That the re-weighted Pec binding produces the intended visible effect.

## Gaps and follow-ups

1. **Game loader not decompiled.** The projection from the MCD's 65-byte record to the plug-in's
   28-byte in-memory record is inferred from field order and value ranges, not proven. The
   plug-in's gender thresholds (`addons/tribute-jiggleforce-v1-2/SPEC.md` Part B.4) do not match
   the MCD table's Pec gains (11.0 vs the expected 5.0–6.0), so the game must transform the values
   or the plug-in reads a different source. Resolving this needs the game's model loader.
2. **No writer.** The pack's re-weighting is a skinning edit. A future Aurora tool could produce an
   equivalent re-weight from a stock model; that is a mesh-editing task, not a format task, and is
   out of scope here.
3. **Record tail and trailing byte semantics unknown.** The six tail floats and the final byte were
   measured but not interpreted; the validator does not depend on them.
4. **Only five characters were deeply sampled.** The inventory (268 files) and the consistent
   structure across male/female and attire/baseModel suggest the rest are uniform, but a full sweep
   was not run.

## Cleanroom statement

- **No code copied.** The input set contains no source code; `src/` and `tests/` are newly written
  JavaScript. The layout was measured from the files and from the already-published plug-in spec.
- **No assets copied.** No `.mcd`, `.dds`, `.mtls` or any other binary from the input set is in the
  repository. The only fixtures are synthetic buffers generated by the test.
- **No input path in shipped code.** `src/` and `tests/` contain no absolute machine path; the
  optional real-file test reads `AURORA_ADDONS_INPUT` from the environment.
- **No secrets.** The pack contains no credentials, tokens or endpoints.
- **No git operations.** No commit, push or staging was performed.

## Hand-off

- The contract and layout are in `SPEC.md`; the validator is
  `src/mcd_pack_validate.js` with `node --test addons/tribute-jiggleforce-required-files/tests/mcd_pack_validate.test.js`.
- The lead can mark the queue item `done` with this folder as evidence.
- Reusable output for the programme: the nine-record signature (§4.3) and the MBfD Jig-reference
  counting method are directly reusable for any future JiggleForce content check.

**Next step (owner):** none needed for this item. It is offline-only and validated without a game
launch. If the runtime half is ever wanted, the only owner action is a single game launch with the
plug-in installed, and the exact test would be stated at that point.
