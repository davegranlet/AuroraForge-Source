# REPORT — `tribute-custom-team-nameplates-pack-v2`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — validator + placement planner implemented; transcode/authoring declined.

---

## 1. Decision

| Slice | Decision |
|---|---|
| Bink decode / transcode / encode | **decline** — licensed codec, no encoder ships |
| Container validation | **implement** |
| Team-nameplate placement plan | **implement** |
| Binder hash patch | **implement** (caller-supplied `Scre` template) |
| Video authoring / rehosting | **decline** |

Users must supply their own Bink-encoded `.bk2`. Nothing here decodes or writes
video.

## 2. Container facts (all eight)

| File | Bytes | Frames | Duration | W×H | fps | Rev | Flags | Audio |
|---|---:|---:|---:|---|---|---|---|---:|
| `demolition_nameplate.bk2` | 5 988 592 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `dudley_boyz_nameplate.bk2` | 8 496 848 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `DX_nameplate.bk2` | 2 011 544 | 151 | 6.04 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `fatal_influence_nameplate.bk2` | 4 064 192 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `HardyBoyzTeamNameplate.bk2` | 9 149 092 | 151 | 6.04 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `headbangers_nameplate.bk2` | 6 895 312 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `nwo_nameplate.bk2` | 4 486 084 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |
| `rhyo_nameplate.bk2` | 9 508 236 | 171 | 6.84 s | 1920×1080 | 25/1 | n | 0x00140010 | 0 |

All eight are structurally valid: size field matches, index strictly
increasing, sentinel equals file length, first frame equals header end, one
keyframe. **This is container validity, not a playback claim.**

## 3. The DX outlier

`DX_nameplate.bk2` is the same format and same 151-frame length as
`HardyBoyzTeamNameplate.bk2`; only the average frame size differs
(~13.3 KB vs ~60.6 KB), i.e. lower bitrate / more static content. It is **not**
a different resolution, fps or duration class.

## 4. Stock comparison

144 shipped team nameplates: 1920×1080 (142), fps 30000/1001 (143), revision
`j` (143) / `i` (1), flags `0x00100012` (143), audio tracks 0 (36) / 1 (94) /
32 (14).

Against that, the pack deviates in **fps (25 vs 29.97)**, **revision (`n`)** and
**video flags (`0x00140010`)**. Silence is within stock behaviour. Whether the
2K26 runtime accepts revision `n` / 25 fps is **not established**; the validator
reports it as a warning, and `strict` mode rejects it.

## 5. Placement contract

* Video: `UI/Assets/movies/superstar_nameplates/nameplate_<videoId>_<NAME>.bk2`
* Binder: `UI/Projects/ShowAssets/superstar_nameplates/nameplate_<teamId>_<NAME>.jsfb`
* Binder is a ~1.4 KB `Scre` asset; u64 at `0x380` =
  `FNV-1a64(lowercase(video path))`.
* Team ids come from `Stable/TeamsTable.jsfb` in the 40000+ range. Observed:
  40005, 40006, 40010, 40049, 40088, 40092, 40102, 40103, 40104, 40112.
* Binder id and video id may differ (40097 binder → 10097 video). The planner
  supports this explicitly.
* CAK keys on the lowercased full path (`FNV1A64`), so the final basename must
  be used at bake time.

Binder audit: 133/142 resolve at `0x380` to a shipped video; 127 share the
basename, 6 are legacy renames, 9 point outside the folder. The hash is the
contract; the basename is a convention.

Pack mapping: only `fatal_influence_nameplate.bk2` has a shipped counterpart
(video id 10097, binder 40097). The other seven need a team id from the user's
`TeamsTable`/slot manager plus a binder clone.

## 6. Validator scope

`validateNameplate(buffer, {strict})`:

* hard-fails on non-BK2, truncated header/audio/index, size-field mismatch,
  frame-count mismatch, zero/oversized dimensions, zero fps, too many audio
  tracks, non-monotonic index, wrong first-frame/sentinel, oversized frame;
* reports `E_DIMENSIONS`, `E_FPS`, `E_REVISION`, `E_VIDEO_FLAGS` as warnings
  (errors in `strict`);
* reports `I_SILENT` informationally.

`planPlacement(name, teamId, {videoId})` returns the two target paths and the
binder hash; `nextTeamId(ids)` suggests the next free 40000-range id;
`patchBinder(template, videoPath)` writes the hash into a caller-supplied
template.

## 7. Files written

| File | Purpose |
|---|---|
| `src/bk2_header.js` | read-only BK2 container parser/validator |
| `src/nameplate_placement.js` | profile gate, placement planner, binder patch |
| `tests/nameplate_validator.test.js` | synthetic + env-gated real data |
| `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md` | this record |

No `.bk2` or binder is copied into the repository.

## 8. Tests — exact command and result

```
node --test addons/tribute-custom-team-nameplates-pack-v2/tests/nameplate_validator.test.js
```

With `AURORA_ADDONS_INPUT` and `AURORA_2K26_EXTRACT` (the `…\Root`):

```
tests 8
pass 8
fail 0
cancelled 0
skipped 0
```

Exit 0 (`…/.local/addons-analysis/tribute-custom-team-nameplates-pack-v2/node-test.txt`).
Without env vars: `pass 6 / skipped 2`, exit 0 (verified).

## 9. Gaps

1. No decode: a well-formed container with a corrupt payload is not detected.
2. Revision `n` / 25 fps acceptance by the 2K26 runtime is unverified.
3. The pack ships only videos; seven of eight need team ids and binder clones.
4. Binder `0x380` rule has 9/142 stock exceptions; a bake step must verify the
   resolved path.
5. Team names are not resolved from the SDB (hash-keyed), so mapping is by
   filename and known stock ids only.

## 10. Lead hand-off (3-Series only)

* No shared edits; placement facts come from read-only inspection of the
  extract and existing CAK/GFX code.
* Queue note: *“8 BK2s structurally valid, 1920×1080/25fps/rev n/silent; DX is a
  bitrate outlier only; stock is 29.97/rev j; validator + placement planner
  added; no Bink encoder.”*
* Follow-up worth queueing: confirm runtime acceptance of revision `n` and
  25 fps, or re-encode users' source to the stock profile outside Aurora Forge.
* 2-Series is bug-fix-only; integration is 3-Series.

## 11. Rules compliance

* Input read-only; hashes recorded before analysis; no `.bk2` copied.
* No game launch, no game/mods/sound/CAK writes, no git operations.
* Writes limited to this slug's folder and `.local/addons-analysis/<slug>/`.

**Next step (owner):** none required. Use the test command in §8; feed
`planPlacement` a team id from the user's `TeamsTable` when packaging.
