# SPEC — Clips Editor v3.45 (cleanroom behaviour and formats)

**Item:** `clips-editor-v3-45` (T3 native Qt application)
**Spec author:** W5, 2026-11-09/10 (America/New_York)
**Evidence:** `RECON.md`, `.local/addons-analysis/clips-editor-v3-45/export/` (Ghidra 12.2 decompilation of `Clips Editor.exe`, SHA-256 `D4F5DE22…D9D845B6`), PE dump, string dump, hash list, measurement scripts.
**Implementation agent:** must be a different agent (handoff §2.3).

---

## 1. What the app is

A Windows x64 Qt5 desktop editor for WWE 2K25/2K26 `.clips` motion containers.
It opens a `.clips` file, decodes every record's bone/shape-key animation, shows
a 3D skinned preview, and can add, remove, inject, export, slice, retime and
splice motion. It is a single-purpose motion editor, not a general asset tool.

The real entry point is `main` @ `0x1400384d0` (not the PE entry `0x140088FC0`,
which is only the MSVC CRT startup). `main` builds a `QApplication`, sets the
app/org name, constructs the `ClipsEditor` main window (`0x14003c950`), opens any
`.clips` path given on the command line, and runs the Qt event loop.

Module map (Ghidra names, app class in parentheses):

| Module | Address | Role |
|---|---|---|
| `main` | `0x1400384d0` | Qt bootstrap, CLI open |
| `ClipsEditor` / `ClipsEditorUI` | `0x14003c950` | window, menus, dialogs, handlers |
| `ClipsDataModel` | `0x140023350` | load `.clips` into 200-byte record structs |
| Container reader | `0x140019640` | `.clips` header + record table |
| Container writer | `0x140027810` | `.clips` save |
| Record reader | `0x140002350` | one record header + five sections |
| Record writer | `0x140025770` | one record serialize |
| Group90 bone decoder | `0x140003320` → `0x140003480` | per-bone position + rotation-vector |
| Group90 scalar decoder | `0x140003030` | extra / shape-key channels |
| Timing-group parser | `0x140002da0`, `0x1400041e0` | keyframe schedule + interpolation |
| Slice writer (`.cspc`) | `0x140034730` | frame-range export |
| Slice parser / splice / rebuild | `0x140031cb0` | 10,866 B core |
| Root-motion align | `0x1400043f0` | subtract root transform from all tracks |
| Add / Inject / Remove | `0x140048190` / `0x140049b60` / `0x14004b760` | model edits |
| Export | `0x140048c90` | `.clip` export |
| Config | `0x14001d7b0` / `0x14001e2b0` | `%APPDATA%\ClipsEditor\clips_editor_config.txt` |
| Oodle wrapper | `0x14003ed30` | dynamic `oo2core_9_win64.dll` |

## 2. File formats

### 2.1 `.clips` container

| Offset | Size | Field |
|---|---:|---|
| `0x00` | 16 | reserved, must be zero |
| `0x10` | 4 | record count |
| `0x14` | 4 | record count (must equal `0x10`) |
| `0x18` | 16 × count | record table |

Each table entry is 16 bytes: `id` u64, `length` u32, `offset` u32. The first
payload begins at `align16(0x18 + 16*count)`; the app's writer aligns subsequent
payloads to 8 bytes. In every native fixture measured (277 files, 200k+ records)
records are contiguous and every record length is a multiple of 8, so no
inter-record padding exists. The payload at `offset` begins with the same `id`
as the table entry. File size equals the end of the last payload.

### 2.2 `.clips` record

A record is a `0xA0`-byte header followed by five sections. All integers are
little-endian; the app's reader supports a big-endian mode flag but every real
fixture is little-endian.

| Offset | Size | Field | Notes |
|---|---:|---|---|
| `0x00` | 8 | id | u64; equals the container table id |
| `0x08` | 2 | clip id | u16; shown as "Clip ID" |
| `0x0A` | 2 | reserved | zero in 100,172 records scanned |
| `0x0C` | 4 | fps | IEEE-754 float bits (60.0 in samples) |
| `0x10`–`0x1F` | 16 | reserved | zero |
| `0x20` | 4 | track count (allocated) | bones |
| `0x24` | 4 | track count (used) | **app reads this copy** |
| `0x28`–`0x37` | 16 | reserved | zero |
| `0x38` | 4 | group38 count (allocated) | shape keys / extra channels |
| `0x3C` | 4 | group38 count (used) | **app reads this copy** |
| `0x40` | 4 | field A | preserved by the app |
| `0x44` | 4 | frame count | shown as "Keyframe Count" |
| `0x48` | 4 | field C | `0x7FFFFFFF` in samples |
| `0x4C` | 4 | field D | `0x80000000` in samples |
| `0x50`–`0x5F` | 16 | reserved | zero |
| `0x60` | 4 | group60 count (allocated) | per-frame skip bitmap |
| `0x64` | 4 | group60 count (used) | **app reads this copy** |
| `0x68`–`0x77` | 16 | reserved | zero |
| `0x78` | 4 | descriptor count (allocated) | `trackCount*6 + group38Count` |
| `0x7C` | 4 | descriptor count (used) | **app reads this copy** |
| `0x80`–`0x8F` | 16 | reserved | zero |
| `0x90` | 4 | group90 section size (u64 words, allocated) | **our parser reads this copy** |
| `0x94` | 4 | group90 bit extent (u64 words, used) | **app reads this copy** |
| `0x98` | 4 | field E | preserved by the app |
| `0x9C` | 4 | group90 bit offset | start of the extra-channel data |
| `0xA0` | 8 × trackCount | track ids | u64 bone ids |
| … | 4 × group38Count | group38 values | u32 |
| … | 8 × group60Count | group60 bitmap | u64 |
| … | 8 × descriptorCount | group78 descriptors | u64 |
| … | 8 × group90SectionWords | group90 bitstream | u64 |

The five sections are contiguous and in that order. Section starts are derived
from the counts, so `descriptorCount = trackCount*6 + group38Count` and
`group90SectionWords*8 + descriptorCount*8 + … = recordLength - 0xA0`.

**Paired counts.** Every section count appears twice. The first copy is the
allocation; the second is the used extent. They are equal for tracks, group38,
group60 and descriptors in all 30,697 native records measured. For group90 they
differ when the bitstream has padding: `0x90` is the allocated word count (the
section size) and `0x94` is `ceil(usedBits/64)`. The app reads the second copy;
`animation/tools/clips-layout.js` reads the first and validates coverage. Both
are needed: the game section size is the allocation, the decoder consumes the
extent.

### 2.3 Group78 descriptor and quantized value

Each descriptor is a u64:

| Bits | Field |
|---|---|
| 0–7 | signed exponent; scale = 2^exponent |
| 8–15 | bit width (0 = constant / rest only) |
| 16–31 | unused (zero in all fixtures) |
| 32–63 | IEEE-754 float offset ("rest") |

The app computes `(exponent + 127) << 23` as an integer and reinterprets it as
a float, which is exactly `2^exponent` (disassembly `0x1400031E3`–`0x1400031F6`).
A value is `mantissa * 2^exponent + offset`, where `mantissa` is the
LSB-first unsigned integer of `width` bits read from the group90 bitstream.

### 2.4 Group90 bitstream

LSB-first bit packing across the u64 words. Layout:

1. **Bone prefix** — for each track in order, two 3-channel groups (position,
   rotation-vector). Each group starts with a timing schedule: up to 15 runs,
   each a 1-bit stepped flag, a 1-bit explicit-length flag and an optional
   16-bit length, followed by an 8-bit entropy mode. The mode selects a bit
   width from a 256-entry table (`animation/tools/clips-codec/width-table.js`).
   Dense groups store one quantized value per frame per channel; entropy
   groups store keyframes plus per-quantum codes and linearly interpolate.
2. **Extra channels** — `group38Count` descriptors, one per shape key, dense
   per-frame values, read from the bit offset at `0x9C` to the bit extent.
3. **group60** is a u64 bitmap skip mask: a set bit suppresses the write for
   that frame (the app leaves its `-1.0` sentinel).
4. The bit extent is `ceil(usedBits/64)` words (`0x94`); the remaining bits up
   to the allocated section size (`0x90`) are zero padding.

The bone prefix ends exactly at `0x9C` — `animation/tools/clips-codec/parse-clips-record.js`
asserts this and passes.

### 2.5 `.clip`

A single raw record payload (the same bytes as one record in a `.clips`). The
app's Add/Inject/Export handlers treat it as a standalone record; there is no
header, magic or length prefix.

### 2.6 `.cspc` (clip slice)

Written by `0x140034730`, consumed by `0x140031cb0`. All little-endian.

| Offset | Size | Field |
|---|---:|---|
| `0x00` | 4 | magic `CPSC` (`0x43505343`) |
| `0x04` | 4 | track count |
| `0x08` | 4 | frame count |
| `0x0C` | 4 | group38 count |
| `0x10` | 8 × trackCount | track ids |
| … | 4 × group38Count | group38 values |
| … | pad | zero bytes to 16-byte alignment |
| … | 28 × trackCount × frameCount | bone frames |
| … | 4 × group38Count × frameCount | extra-channel frames |

Each bone frame is 7 u32 float-bit values written in the app's frame-struct
order: `0x00, 0x04, 0x08, 0x10, 0x14, 0x18, 0x0C`, i.e. **x, y, z, qx, qy, qz,
qw**. Each extra frame is one u32 float-bit value.

The writer appends a trailing block after the extra frames (a u32, a u32 length
and an ASCII decimal string equal to `frameCount * trackCount`). The reader
ignores everything after the extra frames, so the block is not needed for
consumption; its exact purpose is an open unknown.

The import handler validates only `size >= 4` and the first four bytes `CPSC`.

### 2.7 Config

`%APPDATA%\ClipsEditor\clips_editor_config.txt`, plain `key=value` lines:
`baking_directory=<path>`, `game_directory=<path>`. Created on first run with
empty values. `QSettings` (native `.ini` under `%APPDATA%\ClipsEditor_Fred\ClipsEditor.ini`)
stores `recentDir`.

## 3. Capability map

| App feature | Aurora equivalent | Status |
|---|---|---|
| Open/save `.clips` | `clips-layout.js` parse/build, `clips-tool.js rebuild` | **owned** (byte-identical rebuild) |
| Record read/write | `clips-layout.js`, `clips-codec/parse-clips-record.js` | **owned** |
| Group90 decode/encode | `clips-codec/*` (timing, entropy, dense, bit reader/writer) | **owned** (bit-exact round-trip) |
| Inject by id | `clips-tool.js inject` | **owned** |
| Export `.clip` | `clips-tool.js extract` | **owned** |
| Add / remove records | — | **gap** (model only) |
| Retime / resample | `clips-codec/retime-clips-records.js` | **owned but not exposed** in `clips-tool.js` |
| Splice (insert at frame) | `clips-codec/retime-clips-records.js spliceClips` | **owned but not exposed** |
| Splice mode: append + align root | — | **gap** |
| Splice mode: crossfade / blend | — | **gap** |
| Root-motion removal writer | `analyze-root-*.js` (read-only analysis only) | **gap** |
| Slice to `.cspc` / import `.cspc` | — | **gap** |
| Clip info panel | `clips-tool.js list` | **owned** |
| Animation directory browser (`.adefs`) | `adefs-file.js`, `adefs-payload.js` | **owned** (integrate) |
| Oodle decompression | `AuroraCakHelper` / Oodle wiring | **owned** |
| 3D skinned preview | — | **declined** (UI-only) |
| Qt window, menus, dialogs, translations | — | **declined** (UI-only) |

## 4. The `.clips` slice: layout, invariants, validation

### 4.1 Invariants the app enforces

* Container: first 16 bytes zero; `count@0x10 == count@0x14`; the table is read
  with that count. The app does **not** reject `count == 0`.
* Record table: the lookup requires the table `id` to match and `length != 0`.
* Record parse: the reader seeks to computed section starts and reads
  `count` entries; a short file throws `read_value failed`.
* The app does **not** validate: payload id == table id, offset/length within
  the file, section coverage, trailing bytes, duplicate ids, or a minimum
  record length.

### 4.2 What our parser validates that the app does not

`animation/tools/clips-layout.js` rejects: non-zero header, mismatched counts,
`count == 0`, truncated table, payload range outside the file, payload id not
repeated, section coverage mismatch, and trailing bytes after the last payload.
It is therefore stricter and safe to use as a gate before any write.

### 4.3 Format facts our tooling already relies on

* The container rebuild is byte-identical for native files (first payload
  16-byte aligned, no inter-record padding, record lengths multiples of 8).
* The group90 decode is bit-exact (`clips-codec.integration.test.js` V1/V2).
* The bone prefix bit length equals `record[0x9C]`; the extra bit extent is
  `sum(width_i * frameCount)`; tail padding is zero and at most 63 bits.
* `retime-clips-records.js` writes `0x90 = allocatedWords`,
  `0x94 = ceil(usedBits/64)`, `0x9C = boneBits`, `0x44 = frameCount`.

## 5. Declined (UI-only)

The following are not capabilities Aurora needs and are declined:

* The Qt window, menus, dialogs, splitter layouts, stylesheets and icons.
* The 23 `.qm` translation catalogs and every localized string.
* The OpenGL skinned-mesh preview (shaders, 209-bone uniform array, recolor,
  actor visibility, orbit camera).
* The config dialog and `QSettings` recent-directory plumbing.
* The exact widget-level error message text and message-box flow.

These are presentation, not motion data. Aurora's equivalent is a CLI/editor
operation over the same formats.

## 6. Implementation plan (for a different agent)

All work is 3-Series only. Reuse `animation/tools/clips-layout.js` and
`animation/tools/clips-codec/*`; do not write a second container or group90
parser.

### 6.1 Expose the existing retime/splice through the canonical CLI

* Extend `animation/tools/clips-tool.js` with:
  * `retime <input.clips> <targetFrames> <indexes> --out <output.clips>
    [--start-frame N] [--end-frame N]` → wrap `retimeClips`.
  * `splice <target.clips> <targetIndex> <slice.clips> <sliceIndex>
    --at <frame> --out <output.clips>` → wrap `spliceClips`.
  * `inspect-frame <input.clips> <recordIndex> <frameIndex>` → wrap
    `inspectRecordFrame`.
* Keep the existing safety boundary: refuse to overwrite, re-parse before
  writing, report changed descriptors and bit extents.
* Evidence: extend `clips-tool.test.js` with a pure round-trip test and an
  env-gated real-fixture test (`AURORA_2K26_EXTRACT` / repo fixture), asserting
  unselected records stay byte-identical and the output re-parses.

### 6.2 Add the `.cspc` slice reader/writer

* New `animation/tools/clips-codec/slice-file.js`:
  * `packSlice({trackIds, group38, frames})` → Buffer (magic, counts, ids,
    group38 values, align 16, bone frames as x,y,z,qx,qy,qz,qw, extra frames).
  * `parseSlice(buffer)` → the same structure; validate magic, counts, 16-byte
    alignment and exact length; ignore the trailing block.
  * `sliceRecord(container, recordIndex, startFrame, endFrame)` → `.cspc`
    (decode with `decodeRecordForSplice`, take the frame range, write).
* Evidence: a round-trip test `parseSlice(packSlice(x))` deep-equals `x`; a
  test that a real record sliced to a frame range re-imports to the same decoded
  values; a test that a hand-built `.cspc` with a bad magic is rejected.

### 6.3 Add the align-root and crossfade splice modes

* Extend `animation/tools/clips-codec/retime-clips-records.js`:
  * `spliceClips(..., { mode: 'append' | 'align-root' | 'crossfade', blendFrames })`.
  * `align-root`: decode the root track (`J_Root` = `0x1F4DA262FC146772`) and
    the anim origin (`J_anim_origin` = `0x11558A1746547CA2`), compute the root
    delta at the splice point and remove it from every track (the app's
    `0x1400043f0` behaviour: quaternion conjugate + translation subtraction).
  * `crossfade`: linear/slerp blend of the last `blendFrames` of the target with
    the first `blendFrames` of the slice.
* Evidence: tests that (a) append mode reproduces the current insert behaviour,
  (b) align-root makes the root position at the splice point continuous,
  (c) crossfade produces a monotone blend and preserves endpoints; each test
  must show the output re-parses and the unselected records are byte-identical.

### 6.4 Add add/remove record commands

* Extend `clips-tool.js` with `add <input.clips> <record.clip> --out …` and
  `remove <input.clips> <index> --out …`, reusing `clips-layout.build` and the
  record parser. Preserve table order and re-parse before writing.
* Evidence: pure tests that add/remove a record and re-parse; a test that the
  remaining records are byte-identical; a test that a duplicate id is rejected.

### 6.5 Root-motion removal as a first-class writer

* New `animation/tools/clips-codec/remove-root-motion.js` implementing the
  app's align-root math as a standalone record operation, reusing
  `decodeRecordForSplice` and `encodeDenseGroup`.
* Evidence: a test that the root track becomes constant after the operation and
  that a known translation is removed from a synthetic two-track clip; an
  env-gated real-fixture test.

### 6.6 Verification

* Run `node --test animation/tools/clips-tool.test.js
  animation/tools/clips-codec/*.test.js`.
* Run `node addons/_tools/verify-cleanroom.mjs clips-editor-v3-45` (must pass).
* `rg` the new source for distinctive app literals; only behaviour labels may
  appear in docs, never in code.
* No game launch, no writes outside `addons/clips-editor-v3-45/` and
  `animation/tools/`.

## 7. Unknowns and the evidence that would close them

| # | Unknown | Closing evidence |
|---|---|---|
| 1 | The `.cspc` trailing block (u32, u32 length, ASCII `frameCount*trackCount`) is ignored by the reader; its purpose is unclear. | A focused Ghidra pass on `0x140034730`'s tail plus a sample `.cspc` captured from the app (owner-run) would confirm whether it is a checksum, a debug string or a second copy. |
| 2 | The exact align-root algorithm (which tracks are adjusted, the quaternion convention, the treatment of the anim-origin track). | A controlled owner run: slice a known clip, splice with "Append + Align Root", and diff the decoded root/child tracks before and after. Our `analyze-root-*.js` tools can measure it. |
| 3 | The crossfade blend length and curve (linear vs slerp, fixed vs proportional). | A controlled owner run with two slices of different lengths and a diff of the blended frames. |
| 4 | Whether the game reads `0x90` or `0x94` as the group90 section size (we assume `0x90` for size, `0x94` for extent). | A targeted runtime observation is not needed for offline work; a synthetic container with `0x90 != 0x94` accepted by the app's own reader (already measured) and by our parser is sufficient evidence for the writer. |
| 5 | The app's big-endian mode flag (`stream+0xD8`) is never set in real files; no big-endian fixture was found. | A big-endian `.clips` fixture, if one exists, would settle it. Low priority. |
| 6 | The `.cspc` extra-channel frame order for clips with `group38Count > 0` was inferred from the parser/writer symmetry, not from a real `.cspc` file. | One real `.cspc` sample (owner-run export) parsed by our reader and diffed against the source record. |

## 8. Decision

**implement** — the capability slice Aurora must own is motion clip
authoring/retiming/timing/export, which is largely present in
`animation/tools/clips-codec/*` but not exposed as editor operations, plus the
`.cspc` interchange format and the align-root/crossfade splice modes. No
UI-only surface is in scope.
