# REPORT — `clips-editor-v3-45`

**Item:** Clips Editor v3.45 (T3 native Qt application)
**Spec author:** W5 · **Implementation:** W24
**Date:** 2026-10-24 (America/New_York)
**Status:** implemented — `.cspc` slice codec + paired-count record reader/writer extension

---

## 1. Implementation (W24)

### 1.1 Modules implemented

| Module | Change |
|---|---|
| `animation/tools/clips-codec/slice-file.js` | **new.** `.cspc` pack/parse, `sliceRecord`, rotation-vector→quaternion helper, align-root/crossfade stubs. |
| `animation/tools/clips-layout.js` | Reads **both** copies of every paired record count and exposes them as `record.counts`. The record model uses the used (second) copy, falling back to the allocation copy when the used copy is zero (legacy/synthetic payloads). The group90 section size stays the allocation (`0x90`); the used extent (`0x94`) is exposed. |
| `animation/tools/clips-tool.js` | Adds `slice` and `slice-info` commands that call `slice-file.js`. No existing logic rewritten. |
| `animation/tools/clips-codec/retime-clips-records.js` | Exports the existing `decodeRecordForSplice` so the slice codec can reuse the canonical decoder. |

`slice-file.js` API:

* `packSlice({trackIds, group38, frames, trailingBlock})` → `Buffer`.
  `frames` is an array of `{bones, extras}`; each `bones` entry is a
  7-element `[x, y, z, qx, qy, qz, qw]` array per track; `extras` is one float
  per group38 channel.
* `parseSlice(buffer)` → `{trackIds, group38, frames, trailing}`. Validates the
  magic, counts, 16-byte alignment and truncation; ignores trailing bytes.
* `sliceRecord(container, recordIndex, startFrame, endFrame)` → `.cspc`
  `Buffer` for an inclusive frame range. Decodes with `decodeRecordForSplice`
  and converts each rotation vector to the quaternion form the slice stores.
* `rotationVectorToQuaternion(rx, ry, rz)` → `{qx, qy, qz, qw}`.
* `alignRootSplice` / `crossfadeSplice` → fail-closed stubs (see §4).

### 1.2 Round-trip results

| Format | Operation | Result |
|---|---|---|
| `.clips` | `clips-tool.js rebuild` on the real TRIBUTE New Motions `1001472.clips` | **63 624 B in/out, byte-identical**, SHA-256 `B13FA628…42196` |
| `.cspc` | `parseSlice(packSlice(x))` | deep-equal to `x` (synthetic, with and without group38/extras) |
| `.cspc` | `sliceRecord` on a real record, then `parseSlice` | 8 tracks, 712 group38, 8 frames; all bone/extra values finite; second pack/parse stable |
| `.clips` | `retimeClips` on a synthetic two-record container | unselected record byte-identical; output re-parses |

### 1.3 Tests added

`animation/tools/clips-codec/slice-file.test.js` (new, 9 tests):

1. pack→parse round-trip (track ids, group38, bone frames, extras).
2. 16-byte alignment padding written zero and validated on parse.
3. bad magic, truncated body, and short-buffer rejection.
4. application trailing block ignored by the parser; optional `trailingBlock` write.
5. `rotationVectorToQuaternion` measured conversion (identity, 1 rad, small-angle branch).
6. `sliceRecord` inclusive range with quaternion bone frames and extra channels.
7. `retimeClips` keeps unselected records byte-identical and re-parses.
8. align-root / crossfade stubs fail closed.
9. real TRIBUTE New Motions `.clips` slice + round-trip (env-gated on
   `AURORA_ADDONS_INPUT`; skips cleanly when unset).

`animation/tools/clips-layout.test.js` (extended, 2 tests):

10. reads the used (second) copy of paired counts and exposes both.
11. falls back to the allocation copy when the used copy is zero.

### 1.4 Exact test command and result

```
node --test animation/tools/clips-layout.test.js \
  animation/tools/reconcile-clips-record-layout.test.js \
  animation/tools/clips-codec/slice-file.test.js \
  animation/tools/clips-codec/retime-clips-records.test.js
```

Without the input root: **33 tests, 32 pass, 0 fail, 1 skipped** (real-fixture
test). With `$env:AURORA_ADDONS_INPUT='D:\Addons-Torip\decompile'`:
**33 tests, 33 pass, 0 fail, 0 skipped.**

`node addons/_tools/verify-cleanroom.mjs clips-editor-v3-45` →
`clean: no banned artefact found`.

### 1.5 Files written

| File | Kind |
|---|---|
| `animation/tools/clips-codec/slice-file.js` | new |
| `animation/tools/clips-codec/slice-file.test.js` | new |
| `animation/tools/clips-layout.js` | modified |
| `animation/tools/clips-layout.test.js` | modified |
| `animation/tools/reconcile-clips-record-layout.js` | modified (`sectionLayout` uses the shared paired-count helper) |
| `animation/tools/clips-tool.js` | modified |
| `animation/tools/clips-codec/retime-clips-records.js` | modified (export only) |
| `addons/clips-editor-v3-45/REPORT.md` | new |
| `.local/addons-analysis/clips-editor-v3-45/w24-implementation-evidence.md` | evidence |

---

## 2. Spec mismatches hit

None in the `.cspc` physical layout: the spec's magic, counts, ids, group38,
16-byte alignment, 28-byte bone frames and extra frames all matched the
decompilation. Three gaps/ambiguities were found and handled:

1. **`sliceRecord` value conversion.** SPEC §6.2 says “decode with
   `decodeRecordForSplice`, take the frame range, write”, but that decoder
   returns 6 channels per track (position + rotation **vector**), while the
   `.cspc` bone frame stores 7 values (position + **quaternion**). The missing
   step is the rotation-vector→quaternion conversion. It is implemented from
   the measured constants (`0.003` threshold, `1 - angle²/6` Taylor branch,
   `sin(angle)/angle`, `qw = cos(angle)`). This is an addition to the spec’s
   implementation plan, not a format mismatch.
2. **Trailing block.** SPEC §2.6 says the writer appends a u32, a u32 length and
   an ASCII decimal string. The first u32 is uninitialized in the decompilation
   and the reader ignores everything after the extra frames, so `packSlice`
   writes no trailing block by default; `trailingBlock: true` appends an
   equivalent block with a zero first u32. The purpose remains unknown.
3. **Extra-channel frame order.** SPEC §7 #6 lists this as inferred. The writer
   and parser decompilation both show **channel-major** order (outer group38
   channel, inner frame); the implementation uses that order and documents it.

## 3. Paired-count gap

SPEC §2.2: “The app reads the second copy; `animation/tools/clips-layout.js`
reads the first.” `clips-layout.parse`/`build` now read both copies. The record
model uses the used copy (second), with a fallback to the allocation copy when
the used copy is zero so legacy and synthetic payloads that only populate the
allocation copy keep working. `record.counts` exposes both copies for every
pair, including `group90: {allocatedWords, usedWords}`. The group90 container
section size remains the allocation (`0x90`); the decoder continues to consume
the whole section and validate the zero padding, which is equivalent to
consuming the extent (`0x94`) for valid files.

## 4. Gaps / not implemented

* **Align-root and crossfade splice modes** are stubs that throw. SPEC §6.3 and
  §7 #2/#3 mark their math as unproven; no controlled owner run has measured
  the root-track delta or the blend curve.
* **group60 skip mask.** SPEC §2.4 describes a per-frame skip bitmap; the
  canonical `decodeRecordForSplice` does not apply it. `sliceRecord` therefore
  inherits that limitation for records with set skip bits (the measured native
  fixtures do not exercise it; the retime/splice tests pass).
* **Retime / splice / inspect-frame CLI commands** from SPEC §6.1 are not part
  of this change; only the `.cspc` commands were added.
* **Trailing-block first u32** remains unmeasured (see §2.2).

## 5. Rules compliance

* Read-only input; the real `.clips` was hashed and read, never copied.
* Cleanroom: no source, strings, icons or assets copied; the cleanroom
  verifier passes.
* No binaries in the repo; no game launch; no git operations; no secrets.
* 3-Series only; no 2-Series change proposed.

**Next step (owner):** none required for this slice. If align-root/crossfade
are wanted, authorise a controlled owner run (slice a known clip, splice with
each mode, diff the decoded tracks) to close SPEC §7 #2/#3 before implementing.
