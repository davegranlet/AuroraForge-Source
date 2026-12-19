# SPEC — `directorhub-2-0`

Written 2026-11-09 from static evidence: `pefile` 2024.8.26, `capstone` 5.0.7, Ghidra
12.2 (2,459 functions), our own PE/CSV tooling. No decompiled body is reproduced here;
identifiers quoted are format/ABI names and short log strings needed to prove a point.

Anchors are **RVAs in `DirectorHub.dlp`** (image base `0x180000000`), function extents
from `.pdata`. Every claim below is tagged `observed` (read out of the binary/data) or
`inferred` (concluded from observed parts, stated as such).

---

## Part A — The capability

"Director Hub" is a **match/entrance/cutscene direction and camera toolkit**, not a mod
manager. It attaches to the running game only when a feature that needs it is first used
(README §Troubleshooting; `UI hooks dormant until their owning Director Hub feature is
used`). Six subsystems, all in one binary:

### A.1 Free camera / camera presets  `observed`

- Per-context camera capture and re-apply: entrance, Create-An-Entrance, live match,
  Highlight Reel (`Entrance free camera: `, `Match free camera: `, `FreeHR camera-thread
  hook activated by user action: `, `capture scene=`, `engine mode=`).
- Presets are stored as *pose* records (eye/target/flags), validated for sanity
  (`one or more values are not finite`, `one or more vector components are outside the
  generic safety range`, `eye and target are implausibly far apart`, `view angle is
  outside the verified FreeHR range`) and persisted to `DirectorHub.presets.ini`
  (`Schema=WWE2K26_FreeHR_Presets_1`, `[PresetStore]`, `NextId must be greater than every
  preset ID`, atomic replace: `preset INI saved atomically`, `unable to atomically
  replace preset INI`). Anchor: `0x85740` (2,159 B, preset store), `0x13160` (562 B,
  camera-mode state).
- Camera work happens in two backends: a **camera vtable** swap (`camera vtable slot
  conflict`, `vtable protection change failed`, `third-person camera`,
  `spectator camera (before)/(after)`) and a Highlight-Reel camera-thread hook.

### A.2 Motion pause  `observed`

Per-context pause of the *animation* while the game keeps rendering, in entrances,
matches, wins, Create-An-Entrance and cutscenes. It does not pause the engine; it
suspends the scene's motion (`RTCS motion paused: motion=%u`, `RTCS motion resumed:
motion=%u`, `actor stop motion`, `actor animation rate`, `RTCS motion pause ignored:
native pause is already owned`). In cutscenes this goes through the cutscene manager
(§A.4); in live play through a match-pause loop-end dispatcher (`match pause: native
loop-end dispatcher`, `match pause: winning guard preparation`).

### A.3 Actor / HUD / crowd visibility  `observed`

- Actor visibility backends are chosen per game build, with explicit
  implemented / research-pending / unavailable states:
  `Actor visibility backend: `, `(implemented)`, `(research pending)`, `(unavailable)`,
  `WWE2K26Build25071347ActorMaskBackend`, `WWE2K26Build25071347SharedActorRenderBitBackend`,
  `character render-hide bit already in use`, `visibility verification failed`.
  Two independent mechanisms exist — an actor-mask call (`native actor-mask call failed`,
  `actor-mask verification failed`) and a per-character render-hide bit.
- Scoped groups: `show all match actors`, `stand match actors`, single-actor and
  scene-actor variants; entrance-specific backend and HUD hook are separate
  (`Entrance HUD hook activated by user action: `, `Entrance actor cleanup: `).
- Safety: every hide is reverted on scene end and on worker shutdown, and a failed
  restore **fails closed** (`Actor visibility restore failed closed`,
  `Worker-shutdown actor visibility restore failed closed`, `Automatic actor visibility
  restore failed closed`). Hidden actors are always shown again for replays.

### A.4 Cutscene playback — the "Cutscene Theatre"  `observed`

The core of the product, and the part Aurora cares about. It plays *arbitrary* cutscenes
from a live match:

1. **Scene selection** comes from the shipped catalog (`DirectorHub.cutscenes.csv`,
   Part C). No catalog, no Theatre (`catalog not found: %s`).
2. **Cast gate** before any native call: the scene's `cast_count` must be satisfiable by
   the live roster (`play rejected: cutscene %u needs %u wrestlers, %zu live wrestler IDs
   found`, `RTCS setup started: motion=%u requestedCast=%u suppliedCast=%u
   registeredCast=%u`; anchor `0x22A40`, `0x22D10`). Entrance scenes additionally need the
   match's own entrance data (`play rejected before native setup: scene %u has no required
   native entrance profile`).
3. **Playback** uses the game's own cutscene runtime. Observed symbols in the binary:
   `yCRtcsManager::StartPlayCutscene`, `CreateRtcsVideoCutscenePlaySetting`,
   `Rtcs2PlaySettings`, plus a state machine over `StartSetup / StartTerm / IsEndSetup /
   IsEndTerm / IsPauseMenuActive` with explicit states `Playing`, `Ending`,
   `Terminating`, `Ended` (`RTCS transition to Ended`, `RTCS transition to Terminating`).
   Anchor `0x24B40` (3,577 B) is the play/pause/skip controller; `0x29040` (1,507 B) is
   Theatre init.
4. **Skip** is a fast-forward plus native end request, with a timeout and a refusal path
   (`RTCS skip was not accepted within %llu ms`, `RTCS skip cancelled: the movie never
   reached a playing state`, `RTCS fast-forward stalled: … ending with the native skip`).
5. **Hand-back** to live play is the risky part and is where most of the log vocabulary
   is spent: re-showing scene-hidden actors, restoring the match pause state, restoring
   camera ownership, and reconciling the manager's reference count
   (`RTCS hand-back: %s, %zu wrestler(s) shown and in control`, `manager release refused
   final free: prior reference count=%ld`, `CRef count-out reconciliation failed;
   Cutscene Theatre disabled`). A failure here disables the Theatre until restart
   (`play rejected: an earlier scene was abandoned; restart the game to use Cutscene
   Theatre`).
6. **Promo microphone** (`observed`): promo cutscenes need a prop attached to each
   speaker's right wrist; the tool creates/binds/detaches those props itself
   (`promo microphone preload completed: %zu prop(s)`, `native prop diagnostic after
   setup: … changedMicrophoneCandidates=%zu`, `promo wrist postcondition failed`).
   If the prop bridge is unavailable, playback still runs
   (`Promo microphone bridge unavailable; base cutscene playback remains enabled`).

### A.5 Loop GFX  `observed`

Keeps the arena's video screens/titantrons advancing during live play. Implemented as a
channel state machine, not a boolean: `Loop GFX: no advancing frames; channels
[gate,manager,slot,busy,frame]` (anchor `0x13160`). README warns not to stack it with a
separate titantron-pause mod, which implies both write the same arena video state.

### A.6 Screenshots, HUD, overlay  `observed`

`F7` overlay with its own D2D/DWrite/GDI+ text renderer (`Cutscene Theatre text renderer
unavailable; using GDI text`, `DWriteCreateFactory`, `GdiplusStartup`,
`AlphaBlend`), screenshot capture to a configurable folder (`Screenshots SaveFolder is
empty; using Pictures\Director Hub`), and a per-monitor-DPI aware Theatre window.

### A.7 How it finds the game  `observed`

- Build identity is pinned twice: a fast identity tuple, then a full SHA-256 of the
  on-disk executable (`On-disk build 25975975 SHA-256 verified: `, `The build 25975975
  identity tuple matched, but on-disk SHA-256 verification failed; all future camera
  operations must fail closed`, `This executable is not allowlisted; all future camera
  operations must fail closed`; anchor `0x2F750`).
- Hook targets are named and signature-verified, never blind RVAs:
  `HighlightReelMenu::processInput fixed-RVA signature mismatch`, `WWEApp::Process
  prologue changed since preparation`, `native signature mismatch: %s at RVA 0x%llX`,
  `installed WWEApp::Process lifecycle hook at RVA 0x%llX` (anchors `0x264D0`, `0x26A20`,
  and the generic installer at `0x271F0`, 6,492 B).
- An unsupported build leaves the tool inactive: `unsupported build`, `unsupported build
  or native signature mismatch` (build-selection function at `0x89AE0`, 10,064 B).

**Capability summary.** Director Hub = *camera authoring + scene visibility control +
a data-driven cutscene player with cast accounting and safe hand-back*. It is the only
tool in the input set that drives the game's cutscene runtime from a catalog.

---

## Part B — Why three artefacts (the reusable part)

### B.1 Same program, two host contracts  `observed`

`src/build-delta.js` over the two payloads:

| | |
|---|---|
| Section layout | identical (7 sections, same names/order) |
| Import DLLs / functions | identical sets |
| Exports | none in either |
| `.fptable`, `.data`, `.pdata`, `.rsrc`, `.reloc` | byte-identical |
| `.text` | +4,608 B in the `.asi` |
| `.rdata` | +1,024 B in the `.asi` |
| Prose-string Jaccard | 0.9933 |
| Build timestamps | 17 s apart (one build run) |

Unique to the `.asi`: a standalone frame-pacing owner. Unique to the `.dlp`: a single
string about *requesting* native timing from the host. Both builds import
`DINPUT8.DLL!DirectInput8Create` and nothing from a CakeHook host.

**Rule for the remaining `.asi`/`.dlp` items:** two builds of one product are the *same
program with a different host contract* when (a) the section layout matches, (b) the
import/export sets match, (c) prose-string Jaccard > 0.95, and (d) the differing strings
belong to one subsystem. `src/build-delta.js` computes exactly those four facts, so this
judgement is now mechanical instead of hand-waved.

### B.2 What a bundled proxy can be  `observed`

Three distinct proxy roles now measured in this programme:

| Role | Binary | Size | Export surface | What it actually does |
|---|---|---|---|---|
| CakeHook rendezvous host | `datactrllink-v3-0\dinput8.dll` | 77,312 | `DirectInput8Create`, `InitHook`, `get/setGlobalCKGuiLink` | publishes the process-wide link another plug-in consumes |
| **ASI loader** | **this `dinput8.dll`** | **1,178,624** | **844 names incl. `IsUltimateASILoader`** | **loads `scripts\*.asi` before the game runs; no rendezvous at all** |
| CakeHook plug-in host | `cakehook-3-0-2` (`cakehook.dlp`) | — | none | a *second* loader for `plugins\*.dlp` |

Consequence: "a `dinput8.dll` is in the package" says nothing about which contract is in
play. The discriminator is the export table — presence of `IsUltimateASILoader` versus
`getGlobalCKGuiLink` / `getGlobalModMenuApiV3`. Aurora already has a proxy and an ASI
story (`loaders/Secure-DataCtrlLink-WWE2K26`); this item adds no new loader capability,
only the classification rule.

### B.3 Standalone versus hosted: what actually differs  `observed`

| Concern | `.dlp` (CakeHook hosted) | `.asi` (standalone) |
|---|---|---|
| Where it lives | `Plugins\` | `scripts\` |
| Loaded by | CakeHook's plug-in loader, or the Tribute loader | the ASI-loader proxy |
| Frame rate | defers to the host: `CakeHook present or loading (timing reserved)`, `Theatre/Highlight Reel native timing requests: ` | owns it: `Standalone native entrance 60 FPS request`, `native mode request set to 60`, `ready; active scenes only` |
| Conflict handling | reserves timing, writes nothing | yields if someone else intercepts: `External timing interception detected: standalone FPS control relinquished for this session`, `external Sleep interception (provider unverified)`, `FPS ownership unavailable or reserved for another provider` |
| Config / data | identical files, identical hashes | identical files, identical hashes |

The standalone build's frame-rate work is a *scoped* limiter/request, not a global cap, and
it is written to be abandonable — that is the design constraint any Aurora equivalent must
copy: own the timing only if nobody else does, and give it back on demand.

---

## Part C — The catalog format (`DirectorHub.cutscenes.csv`)

Shipped data, not user-editable configuration. Observed properties of the shipped file:

| Property | Value |
|---|---|
| Size / digest | 1,461,564 B, `6FF0E8C1…C8DF3` (identical in both trees) |
| Encoding | UTF-8, **no BOM**, CRLF line endings, `\n`-free |
| Header | 1 line, 14 columns, lower-case snake_case |
| Rows | 8,474 (+ header) |
| Quoting | RFC 4180 quoting (the tokeniser tracks a quote state and doubles quotes), no embedded commas in the shipped data |

### C.1 Columns

| # | Column | Meaning | Domain |
|---|---|---|---|
| 1 | `physical_cdef_id` | CdefDatabase record id = `phase * 100000 + motionId` | 7 digits, `1000100`…`1427073` |
| 2 | `logical_motion_id` | the scene, i.e. the CsaDatabase motion key | 3–5 digits, 3,618 distinct |
| 3 | `end_frame` | last frame | 44…13,692; **equals** `duration_frames` in all 8,474 rows |
| 4 | `duration_frames` | CdefDatabase definition size in frames | same |
| 5 | `cast_count` | wrestlers the scene needs | 0…8 (0 in 23 rows) |
| 6 | `category` | scene class | 8 values: Entrance 6,168 / Victory 1,141 / Promo 546 / Universe 280 / Career 279 / Orion 34 / Showcase 14 / Championship 12 |
| 7 | `variant` | match-type flavour | 13 values: Default, Chamber, MITB, Wargames, Underground, Ladder, Cage, Dusty, Casket, Presentation, Rumble, Ambulance, Gauntlet |
| 8 | `cast_shape` | formation | Single 7,033 / Tag 1,038 / Trio 241 / Stable 153 / Title 9 |
| 9 | `label` | derived display name, unique per row | `<category> / <variant> / <cast_shape> - Cutscene <motion> [CDEF <cdef>]` |
| 10 | `source` | provenance of the join | always `CdefDatabase+CsaDatabase` |
| 11 | `mapping_kind` | how the physical record maps to the scene | `explicit_segment` 4,944 / `explicit_direct` 3,525 / `explicit_redirect` 5 |
| 12 | `csa_path_hash` | CsaDatabase field 0, 64-bit id | `0x` + 16 hex |
| 13 | `csa_entry_index` | row index in the CsaDatabase root vector | 0…3,617, dense, 3,618 distinct |
| 14 | `csa_vector_index` | position within the scene's cast-phase vector | 0…4, dense per scene |

### C.2 Structure (verified, not assumed)

- **One scene owns 1, 2 or 5 physical records** — 2,335 scenes have one, 92 have two,
  1,191 have five. The phase prefix (`10`…`14`) is the cast slot, and
  `csa_vector_index` is the record's position inside its own group (so a 2-record scene is
  `0,1`, not `3,4`).
- **`physical_cdef_id = phase * 100000 + logical_motion_id`** in 8,469 of 8,474 rows. The
  five exceptions are exactly the `explicit_redirect` rows: physical ids `1001832`…`1401832`
  are motion 1832's slot re-used to play motion 1880. So the CSV's natural key is the
  **(physical_cdef_id, logical_motion_id) pair**, not either column alone.
- **`csa_path_hash` is derived, not arbitrary.** It equals FNV-1a64 of
  `cutscene/cutsceneassembly/<logical_motion_id>.jsfb` for **all 8,474 rows** — the same
  rule Aurora already implements in `animation/tools/csa-2k26-id.js`. This is an
  independent third-party confirmation of our own CsaDatabase field-0 interpretation.
- `csa_entry_index` is dense 0…3,617 with one value per scene, i.e. the CsaDatabase
  ordering at the time the catalog was generated.
- `duration_frames` differs between the phases of one scene (motion 100:
  242/842/646/2190/2350), so it is a per-record value, not a per-scene one.

### C.3 How the reference reader consumes it  `observed`

- Path: `DirectorHub.cutscenes.csv` **next to the binary** (`.dlp` or `.asi`); missing file
  is fatal for the Theatre only (`catalog not found: %s`).
- Header gate: requires a motion id, a cdef id, a cast count and a category column
  (`catalog header is missing motion_id, cdef_id, cast_count, or category`). Names are
  lower-cased before matching, and each field accepts a candidate set:
  `physical_cdef_id | cdef_id | physical_id | cutscene_id`,
  `logical_motion_id | motion_id | logical_id | cutscene_no`,
  `duration_frames | duration_or_end_frame | end_frame | duration`,
  `cast_count | assignable_cast_count`, `category | source_category`,
  `variant | match_variant`, `cast_shape | shape`, `source | asset_source`. Missing
  category falls back to `Uncategorized`. Anchors: probes at `0x160A0`, `0x16130`,
  `0x161B0`; resolver at `0x16650`; whole loader at `0x16BD0` (6,000 B) with the path
  resolver at `0x15BF0`.
- Integrity: the digest is pinned (`catalog SHA-256 mismatch: got %s, expected %s`) and the
  totals are pinned (`catalog completeness check failed: expected %zu rows and %zu logical
  cutscenes`), so a user *cannot* substitute their own catalog without a plugin rebuild.
  Per-row problems are tolerated and counted (`catalog loaded: %zu logical cutscenes, %zu
  physical CDEF rows, %zu rejected rows`), i.e. bad rows are dropped, not fatal.
- Runtime lookup is by **motion id** (`video helper could not resolve logical motion %u`,
  `expired play request for motion %u`), with `cast_count` as the cast request.

**Verdict:** shipped data with a build-pinned digest, not configuration. User-authored
content lives in `DirectorHub.playlists.ini` / `.presets.ini` (names, playlists,
shortcuts) and never rewrites IDs or catalog rows.

---

## Part D — What Aurora already has, and the gap this item fills

| Need | Aurora today | Verdict |
|---|---|---|
| Read/write CsaDatabase, CdefDatabase | `animation/tools/append_2k26_csa_entry.js`, `append_2k26_cdef_entry.js`, `csa-2k26-id.js`, `compare_2k26_csa_rows.js` | **have** — same field layout, same FNV rule |
| Cutscene assembly packaging | `build_2k26_cutscene_assembly*.js`, `cutscene-package-view.js` | have |
| Cutscene registry (motion ids, categories) | `CURRENT-STATE` registry work, `fix-2k26-cutscene-f7.js` | have, per-entry |
| Camera tracks / camera-to-root math | `build-source19-camera-clips.js`, `analyze-victory-camera-to-root.js`, `verify-shared-camera-contract.js` | have, offline |
| Runtime camera control / cutscene playback | none (needs a live process) | **missing, and out of scope here** — specified only |
| **A whole-catalog view: "which scenes exist, what does each need, is my export consistent?"** | **nothing** | **this item** |

The smallest useful missing piece was therefore not the hook — it is the **catalog**:
everything Aurora builds (motion ids, pair ids, cast count, duration) is exactly the data
this CSV holds, and we had no reader, no consistency checker, and no way to answer "does
this scene exist, what cast does it need, is its CsaDatabase identity right?" from an
export a user produces.

### D.1 Implemented here

`src/catalog.js` — reader, schema resolver, validator, resolver CLI:

- RFC 4180 CSV reader (BOM, CRLF/LF, quotes, doubled quotes, unterminated-quote detection).
- Case-insensitive column resolution against the measured candidate sets; canonical names
  preferred, aliases reported as `header_alias`.
- Per-row typing with rejected-row accounting (never fatal).
- Structural checks: phase rule (`cdef = phase*100000+motion`), redirect tolerance,
  physical-id uniqueness except redirect reuse, score of dense phase vectors, one CSA entry
  and one hash per scene.
- **Independent derivation check:** recomputes FNV-1a64 of
  `cutscene/cutsceneassembly/<motion>.jsfb` and compares with `csa_path_hash`.
- Optional build profile (`--profile`) supplying expected row/logical counts and digest —
  expectations are the caller's, never hardcoded, so the tool is build-agnostic.
- `resolve --motion <id>` / `--cdef <id>` reproduces the Theatre's lookup (all records of
  a scene, with cast/frames/category).

`src/build-delta.js` — structural PE delta (Part B): section table with per-section raw
digests, import/export symmetric difference, string-set delta and Jaccard, and the
four-fact "same program, different host contract" verdict. Reusable for every remaining
`.asi`/`.dlp` pair.

Not implemented, deliberately: hooks, the overlay, the Theatre window, the free camera,
frame-pacing ownership. Those need a live process and a launch, which this item is not
authorised to do.

### D.2 Integration note (3-Series only)

- `src/catalog.js` is dependency-free and mirrors `animation/tools` conventions
  (CommonJS, `require.main` CLI). Proposed (not performed — `animation/tools` is out of
  this worker's write scope): move to `animation/tools/cutscene-catalog.js` and have the
  editor call `loadCatalog()` on a user-supplied export, surfacing
  `header_missing_required`, `cdef_phase_rule`, `csa_hash_mismatch` and
  `cdef_duplicate` as pre-flight errors before any registry write.
- `src/build-delta.js` is a **3-Series mod-manager** facility: "this plug-in pair is one
  program in two host flavours" is exactly the fact the manager needs before telling a
  user which folder to install.
- 2-Series 2.2.7 takes no new features; nothing here targets it.

---

## Part E — Failure modes worth copying

| Condition | Reference behaviour | Aurora rule |
|---|---|---|
| Catalog missing | Theatre disabled, rest of tool unaffected | treat catalog as optional capability |
| Catalog digest/count mismatch | refuse the catalog loudly | compare against a caller-supplied profile, never a baked constant |
| One bad row | drop it, count it, continue | same: warn, do not abort |
| Wrong game build | stay inert (`unsupported build`) | fail closed, never guess an offset |
| Signature drift at a hook | report "inert", do not patch | same — the hook pre-screen in `cakehook-3-0-2` already encodes it |
| Actor restore fails | restore fails **closed**, feature off until restart | same |
| Scene abandoned mid-play | Theatre off until restart | same |
| Second timing provider present | relinquish pacing | same |

---

## Part F — Open questions

1. `cast_count` is not a field of either database as Aurora reads them; it is presumably
   derived from the cutscene assembly's cast vector. Not proven — the reference computes it
   offline at catalog-generation time (`source` column says so), and nothing in the binary
   recomputes it.
2. `mapping_kind` semantics are clear only for the 5 `explicit_redirect` rows (donor slot
   serving another scene). `explicit_direct` vs `explicit_segment` is a generator-side
   distinction; the reader treats both as "play this physical record".
3. The exact delimiter/predicate of the reference's column resolver (exact match on a
   lower-cased name versus containment) is consistent with exact match against the four
   candidates per field, which is what our reader implements. It was not possible to
   distinguish the two from static evidence alone; exact match is the narrower and safer
   assumption.
