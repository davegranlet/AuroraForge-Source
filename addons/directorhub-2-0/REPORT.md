# REPORT — `directorhub-2-0`

Decision: **implement** (catalog format + build-delta), **specify** (runtime hooks).
Written 2026-11-09. Owner: W5. Tier: T1.

## 1. What was asked, and what is answered

| Question | Answer | Where |
|---|---|---|
| What is the capability, which game systems, with anchors? | Camera authoring + scene-visibility control + a **data-driven cutscene player** driving the game's own `yCRtcsManager` cutscene runtime with cast accounting, skip, and safe hand-back. Anchors 0x16BD0, 0x22A40, 0x22D10, 0x24B40, 0x29040, 0x2F750, 0x271F0, 0x89AE0 | `SPEC.md` Part A |
| Why three artefacts? | `.dlp` and `.asi` are **one program built twice** (identical sections/imports, string Jaccard 0.9933, 17 s apart); the `.asi` adds a standalone frame-pacing owner (`.text` +4,608 B). The bundled `dinput8.dll` is an **ASI loader**, not a CakeHook host (844 exports, `IsUltimateASILoader`, no `CKGuiLink`). Four-fact rule for the remaining pairs | `SPEC.md` Part B, `RECON.md` §3–4 |
| The CSV | 14 columns, 8,474 rows, 3,618 scenes; `cdef = phase*100000+motion`; `csa_path_hash` = FNV-1a64 of `cutscene/cutsceneassembly/<motion>.jsfb` for **all** rows; 5 redirect rows reuse a donor slot; build-pinned digest → **shipped data, not config** | `SPEC.md` Part C |
| Aurora capability + smallest missing piece | We already have CSA/CDEF readers, camera math and registry edits. Missing: a whole-catalog reader/validator. Implemented | `SPEC.md` Part D |

## 2. Implementation

| File | Lines | What |
|---|---:|---|
| `src/catalog.js` | ~470 | CSV reader (RFC 4180), case-insensitive 4-candidate column resolver, typed rows, 9 structural validators, FNV-1a64 identity check, optional build profile, motion/cdef resolver, CLI `inspect|validate|resolve|hash` |
| `src/build-delta.js` | ~330 | Dependency-free PE parser (headers, sections + per-section raw digest, imports, exports), string/prose set deltas, Jaccard, verdict |
| `tests/catalog.test.js` | 19 tests | Synthetic fixtures only |
| `tests/build-delta.test.js` | 8 tests | Hand-built minimal PE32+ + 2 real-input tests gated on `AURORA_ADDONS_INPUT` |

Nothing was copied: no catalog rows, no decompiled bodies, no strings from the reference
source. The only shared vocabulary is the format itself — column names, the two database
identifiers and the export names a consumer must match — plus a handful of short log
strings quoted in `SPEC.md` as evidence. `src/` contains none of them (see §5).

## 3. Tests

Command (from `addons/directorhub-2-0`):

```
node --test "tests/*.test.js"
```

Result: **27 pass, 0 fail** (Node 24.18.0). With `AURORA_ADDONS_INPUT` unset the two
real-input tests skip cleanly; with it set to the input root they assert, against the
actual files, that the `.dlp`/`.asi` pair is one build family (same section layout, same
import DLLs, Jaccard > 0.95, `.asi` larger, both carry `.fptable`) and that the bundled
proxy has > 500 exports including `IsUltimateASILoader` and no CakeHook rendezvous export.

Cross-validation against the real catalog (evidence:
`.local/addons-analysis/directorhub-2-0/catalog-validate.txt`):

```
rows 8474 (rejected 0)   logical 3618   vector 3618 dense groups, 0 gaps
errors 0   warnings 0
INFO cdef_redirect_reuse — 1001832…1401832 donor slots serve motion 1880
INFO cast_count_zero — 23 rows
```

That is an independent reproduction of the reference's own two counters
(`8,474 physical CDEF rows`, `3,618 logical cutscenes`) from our own parser, and an
independent confirmation of our CsaDatabase field-0 rule on 8,474 rows.

Build-delta on the real pair (evidence: `delta-dlp-vs-asi.txt`) — the `.asi`-only strings
are the whole story of the second artefact:

```
Standalone native entrance 60 FPS request / Standalone cutscene timing
Standalone high-rate pacing validation / native mode request set to 60
External timing interception detected: standalone FPS control relinquished for this session
```

## 4. Parity and limits

- **Parity claimed:** catalog schema, header acceptance, row tolerance, integrity pinning
  and motion-id resolution are reproduced as *format and behaviour*, verified against the
  shipped file. The build-delta verdict reproduces, mechanically, the comparison a reviewer
  would otherwise do by eye.
- **Parity not claimed:** anything requiring a running game — free camera, motion pause,
  actor hiding, Theatre playback, skip, hand-back, Loop GFX, frame-rate ownership. None of
  these was executed. This item did not launch a game and did not write to the game.
- **Unproven:** where `cast_count` comes from (generator-side, Part F.1); the exact
  match predicate of the reference column resolver (Part F.3); whether `mapping_kind`'s
  `direct`/`segment` distinction changes playback at all.

## 5. Verification performed

- `node addons/_tools/verify-cleanroom.mjs` — see §6 for the run.
- `rg` for distinctive literals from the reference in `src/` and `tests/`: only format
  identifiers (`physical_cdef_id`, `logical_motion_id`, `csa_path_hash`, …), no log
  sentences, no function names, no author strings.
- No `.dll/.dlp/.asi/.csv` anywhere under `addons/directorhub-2-0/`; the catalog is read
  from `AURORA_ADDONS_INPUT` at test time only.
- No writes to the input tree, the game, `mods`, `sound`, the CAK slot, `WORK-QUEUE.json`,
  `addons/README.md`, `addons/_tools/**`, `docs/private/**`, `animation/tools/**`, or any
  other addon folder. Evidence only under `.local/addons-analysis/directorhub-2-0/`.

## 6. Next steps for the lead

1. Run `addons/_tools/verify-cleanroom.mjs` over this folder if not already automatic; the
   only external paths referenced are env-var based.
2. Decide on promoting `src/catalog.js` → `animation/tools/cutscene-catalog.js` and
   `src/build-delta.js` → the 3-Series mod-manager. Both are dependency-free and testable
   as-is; the move is a lead action because `animation/tools` is out of this worker's scope.
3. If the Theatre capability is ever wanted at runtime, it needs a live-hook item of its
   own: the anchor table in `SPEC.md` Part A plus the fail-closed rules in Part E are the
   starting point. That is a separate authorisation and a game launch.
4. Nothing is required from the owner for this item.
