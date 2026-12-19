# SPEC — BK2 validator + team-nameplate placement planner

**Item:** `tribute-custom-team-nameplates-pack-v2`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `.local/addons-analysis/tribute-custom-team-nameplates-pack-v2/`.

---

## 1. Scope

**In scope**

* Read-only Bink 2 container facts: signature/revision, size, frame count,
  dimensions, fps, video flags, audio track headers, frame index, keyframes.
* Compatibility gate against the stock team-nameplate profile.
* Placement plan for a team nameplate: video path, binder path, binder hash.
* Targeted binder patch: write the FNV-1a64 video path into a caller-supplied
  `Scre` template.

**Out of scope (declined)**

* Decoding, transcoding or encoding Bink video/audio.
* Shipping a Bink encoder.
* Creating teams or editing `Stable/TeamsTable.jsfb`.
* Writing `.bk2` files.

Users supply their own Bink-encoded video.

## 2. Container grammar

Bink 2 only (`KB2` + revision letter). Header fields:

```
0x00  char[4]  'KB2' + revision
0x04  u32      file size - 8
0x08  u32      frame count
0x0C  u32      largest frame size
0x10  u32      frame count again
0x14  u32      width
0x18  u32      height
0x1C  u32      fps dividend
0x20  u32      fps divisor
0x24  u32      video flags
0x28  u32      audio track count
+4             Bink 2 extra field
audio          u32 max-decoded (n), {u16 rate,u16 flags} (n), u32 id (n)
index          (frameCount + 1) u32; bit 0 = keyframe; last = file length
```

Hard structural errors: `E_NOT_BINK2`, `E_TRUNCATED_HEADER`,
`E_TRUNCATED_AUDIO`, `E_TRUNCATED_INDEX`, `E_SIZE_FIELD`, `E_FRAME_COUNT`,
`E_FRAME_COUNT_MISMATCH`, `E_DIMENSIONS`, `E_FPS`, `E_AUDIO_TRACKS`,
`E_FRAME_ORDER`, `E_FIRST_FRAME`, `E_SENTINEL`, `E_LARGEST_FRAME`.

## 3. Compatibility profile

Measured over the 144 shipped team nameplates:

| Field | Expected |
|---|---|
| dimensions | 1920 × 1080 |
| fps | 30000 / 1001 |
| revision | `i` or `j` |
| video flags | `0x00100012` |
| audio | not gated (0, 1 and 32 tracks all occur in stock) |

Deviation policy:

* default (lenient): `E_DIMENSIONS`, `E_FPS`, `E_REVISION`,
  `E_VIDEO_FLAGS` are **warnings**; container errors still fail;
* `strict: true`: those four become **errors**;
* `I_SILENT` is always informational (36/144 stock files are silent).

The gate cannot prove playback. It proves that the bytes are a well-formed
Bink 2 container and reports profile deviations.

## 4. Placement grammar

```
video   UI/Assets/movies/superstar_nameplates/nameplate_<videoId>_<SLUG>.bk2
binder  UI/Projects/ShowAssets/superstar_nameplates/nameplate_<teamId>_<SLUG>.jsfb
```

* `SLUG` = uppercase A–Z, 0–9, non-alphanumerics collapsed to `_`.
* `teamId` is required, normally 40000–49999; outside that range is a warning.
* `videoId` defaults to `teamId`; a different value is allowed for legacy
  splits (binder 40097 → video 10097).
* Binder hash = `FNV-1a64(lowercase(videoPath))`, written as a little-endian
  u64 at offset `0x380`.
* The CAK keys on the full lowercased path, so the plan must be baked under its
  final basename.

## 5. API

`src/bk2_header.js`

```js
parse(buffer) -> { ok, errors, facts }
```

`src/nameplate_placement.js`

```js
validateNameplate(buffer, { strict, profile })
  -> { ok, errors, warnings, facts }

planPlacement(name, teamId, { videoId })
  -> { ok, errors, warnings, slug, target, binder }

nextTeamId(existingIds) -> number

patchBinder(template, videoPath) -> Buffer   // caller-supplied Scre template
```

`patchBinder` verifies the `Scre` identifier at bytes 4–7 and writes only the
8-byte hash slot.

## 6. Binder evidence

142 stock binders audited:

* 133 resolve at `0x380` to a shipped `superstar_nameplates/*.bk2`;
* 127 share the basename;
* 6 use a legacy id/name (e.g. 40097 → 10097, 40049 → `40049_1_FINN_JD`);
* 9 reference something outside that folder.

The rule is therefore empirical, not universal; the planner records the hash
but a bake step must verify the resolved path when replacing an existing binder.

## 7. Limits

* No decode; corrupt bitstreams inside a valid container are not detected.
* Revision `n` and 25 fps are not represented in the stock set; acceptance by
  the game runtime is unverified.
* Team creation is out of scope; `teamId` must already exist.
* Binder templates are caller-supplied; none ship in this repository.
