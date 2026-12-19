# YCL chunk-layout analysis

Date: 2026-11-02 (America/New_York)

Scope: the `.ycl` files in `D:\release-tests\tools\extracted`. Two samples exist:

| Sample | Bytes | Chunks |
| --- | --- | --- |
| `Realistic Tables/BakeMe_NewTable/Props/0005_table/0005_table.ycl` | 368 | 3 |
| `Animation pack #3 .../Chris Masters/Props/2946_Triple_H_Jacket/2946_Triple_H_Jacket.ycl` | 801,792 | 5 |

Both were read with `animation/tools/ycl-inspect.js` (+ test). Nothing was written. No third-party
`ycl_native.pyd` was loaded or bundled.

## 1. Container layout (established by two independent samples)

```
0x00  u32 0
0x04  u32 32                 header size
0x08  u32 file size
0x0C  u32 chunk count
0x10  four further u32 words, meaning not established
0x20  chunk table, contiguous, ending exactly at the file size
```

Each chunk is a 16-byte header followed by its payload, where the declared size covers both:

```
u32 type | u32 flags | u32 size | u32 count
```

Both samples walk cleanly: the chunk sizes sum to exactly `file size - 0x20`, and the walk ends at
the file size with no slack. That is the strongest evidence available without an oracle, and it is
what makes the reader safe.

## 2. Observed chunks

| Sample | # | Type | Flags | Size | Count | Payload evidence |
| --- | --- | --- | --- | --- | --- | --- |
| table | 0 | 0x01 | 0x40 | 208 | 1 | one short printable run |
| table | 1 | 0x17 | 0x20 | 64 | 1 | `C_001` |
| table | 2 | 0x19 | 0x20 | 64 | 1 | `root` |
| jacket | 0 | 0x05 | 0x30 | 82,016 | 1 | binary |
| jacket | 1 | 0x05 | 0x30 | 67,040 | 1 | binary |
| jacket | 2 | 0x05 | 0x30 | 652,208 | 1 | binary |
| jacket | 3 | 0x17 | 0x20 | 176 | 4 | `S_Jacket`, `2946_Triple_H_Jacket`, `Jacket_chain`, … |
| jacket | 4 | 0x19 | 0x20 | 320 | 9 | `bone01` … `bone09` |

Two invariants hold across both samples:

- the chunk table always ends with a `0x17` chunk followed by a `0x19` chunk;
- for those two chunks, `count` equals the number of strings found in the payload (1/1 and 4/9).

That makes `0x17` and `0x19` name tables of some kind. It does not establish their entry size, their
field order, or which one is the object-name table versus the bone table.

## 3. What is not established

- The layout **inside** any chunk. Entry sizes are not `size / count` (64/1 = 64 for the table but
  176/4 = 44 and 320/9 ≈ 35.6 for the jacket), so the payload is not a flat array of equal records.
- What `type`, `flags`, and `count` mean. `flags` is 0x20 for the name chunks in both samples and
  0x30 or 0x40 elsewhere, which is suggestive but not a reading.
- The four words at 0x10..0x1F. They differ between samples (65536 vs 1,703,937) and are reported,
  not interpreted.
- Whether the three `0x05` chunks in the jacket file are compressed. Their payloads are high-entropy
  and contain no readable strings, but that is an observation, not a codec identification.
- Any relationship to the collision bodies the reference Blender plug-in authors. No oracle exists.

## 4. Status in Aurora

`animation/tools/aurora-formats/ycl.js` now reports `chunk-layout-read-only` with the full chunk
table, and remains `writable: false`. A file that does not match the container layout reports
`unsupported-no-oracle` with the specific header mismatch, exactly as before.

No writer was added. The plan's gate for a writer is a no-change rebuild plus a targeted
single-field differential, and neither is possible while the in-chunk layout is unknown.

## 5. What would unblock a writer

1. Two `.ycl` files for the same object that differ by one known change, so the differing bytes can
   be located inside a chunk.
2. A no-change round trip from the reference tool, which would at least prove its encoder's output
   layout.
3. Enough samples to fix the entry size of the `0x17` and `0x19` chunks; three or four more name
   chunks with different counts would settle it.
