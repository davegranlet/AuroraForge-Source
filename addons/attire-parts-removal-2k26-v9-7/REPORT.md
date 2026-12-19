# REPORT — `attire-parts-removal-2k26-v9-7`

**Worker:** W8 · 2026-11-10 (America/New_York)
**Decision:** `implement` — the pack is a data edit to the 2K26 `.mcd` `HPL!`
sub-stream, and Aurora now has a cleanroom planner for it.

## 1. Answer to the brief

**What form does the "parts removal" take?** A **bake tree of replaced model
files** (10 attire `.mcd`s plus `wwe.adefs` and `GameplayGroup.jsfb`). There is no
JSFB row marking parts hidden and no plugin.

**What mechanism does the game use?** A **mask field**: the `HPL!` sub-stream
inside each attire MCD. It is a per-LOD × per-scene (Ring/Entrance) list of vertex
indices for named meshes (`M_Body`, `M_Head`, and for CM Punk `M_R_Kneepad`). It is
not a material flag and not a missing submesh — the mesh geometry and the `WDF!`
vertex blocks are byte-identical between stock and pack.

**What does the pack change?** Only the `HPL!` content. For most characters it
deletes every `M_Body`/`M_Head` entry; for Undertaker it deletes a small subset;
for Vader it is unchanged; for Lesnar it is the canonical 12-byte empty form. All
other sub-streams (`HCYW`, `HYWA`, `OCYW`, `OYWA`, `WDF!`) are byte-identical
(SHA-256 equal). The `MDL!` payload differs because the pack is a newer build /
re-export, not because geometry was removed.

**Is an in-place edit possible?** Yes. The mask is a self-contained sub-stream.
`planAttirePartsRemoval` replaces the `HPL!` entry and copies every other entry
byte-for-byte. Stock `246_Mankind`: HPL 100 460 B → 108 B (pruned) or 428 B
(pack-style empty markers); the 8.2 MB geometry is untouched.

## 2. Implementation

`src/attire-parts-removal-plan.js` — cleanroom, no copied code or assets:

* `parseMcd` — container walker (`tagLen`, `contentSize`, tag, content; `END!` terminator).
* `parseHpl` / `encodeHpl` — mask document reader/writer, name padding measured
  from the content start, index order preserved.
* `planAttirePartsRemoval({ mcd, removals, partMap, keepEmptyMeshes })` — resolves
  removals, applies them, re-encodes, rebuilds the MCD.
* Refusals: no HPL entry, malformed HPL, unknown part name, unknown mesh, unknown
  vertex. No partial edits are emitted.

The part→vertex mapping is authored data and is **not** derivable from the MCD;
the planner takes it as a `partMap` and refuses an unresolved name rather than
guessing.

## 3. Tests

Command (repo root):

```
$env:AURORA_2K26_EXTRACT='D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root'
$env:AURORA_ADDONS_INPUT='D:\Addons-Torip\decompile'
node --test addons/attire-parts-removal-2k26-v9-7/tests/*.test.js
```

(From the item directory, `node --test` is equivalent.)

Result: **15 pass, 0 fail, 0 skip** (13 unit + 2 real-file integration).

| Test | Result |
|---|---|
| HPL encode/parse round-trip | pass |
| MESH name padding alignment | pass |
| MCD entry parse (MDL first, HPL found) | pass |
| mesh-level removal empties every LOD/flag | pass |
| vertex-level removal drops only requested indices | pass |
| part name resolves through part map | pass |
| refuse: no HPL sub-stream | pass |
| refuse: unknown part / mesh / vertex | pass |
| rebuild preserves every non-HPL entry byte-for-byte | pass |
| integration: stock 246 MCD → 108 B HPL, geometry length unchanged | pass |
| integration: `keepEmptyMeshes` → 428 B (pack-style) | pass |
| integration: pack HPL already empty, re-encode is byte-identical | pass |

Without the env vars the two integration tests skip cleanly; the unit tests always run.

## 4. Parity evidence

* `compare-substreams.js` — every non-HPL sub-stream SHA-256 equal between stock and
  pack `246_Attire.mcd`.
* `analyze-hpl-diff.js` — the exact per-LOD/flag/mesh index removals the pack makes.
* Integration test: the planner's re-encode of the pack's already-empty HPL is
  byte-identical to the input (`extractHpl(result.mcd).equals(extractHpl(mcd))`).

## 5. Remaining gaps

1. **Runtime polarity unverified.** The reference calls the listed vertices
   "masked"; the planner treats them as hidden. No game launch was performed
   (owner-only). A runtime check is the only way to confirm the hide/show polarity
   and the visual effect.
2. **Part→vertex map is authored.** The MCD does not contain it. The planner
   refuses unknown part names; a production part map must be built per attire.
3. **Pack `MDL!` build delta unexplained.** The pack's geometry payload is a
   different build/re-export from the v116 reference. It is not needed for the
   removal effect and is out of scope.
4. **`wwe.adefs` / `GameplayGroup.jsfb` deltas unexplained.** JSFB records are
   unchanged; the adefs is 221 B larger. Not the mechanism; not pursued.
5. **CAK integration not done.** The planner emits a modified MCD buffer; wiring it
   into the Aurora bake/CAK pipeline is a follow-up (3-Series only).

## 6. 3-Series note

All integration targets the 3-Series app. Nothing here proposes a 2-Series change
or touches the 2-Series updater channel.
