# `.moveset25` static analysis

Date: 2026-11-02 (America/New_York)

Scope: `D:\release-tests\tools\extracted\Tribute_Moveset_Converter\Tribute_Moveset_Converter` —
one 5,700-byte `TestExample.moveset25`, one 167,936-byte `TributeMovesetConverter.exe`, and a
README that documents the tool's behaviour but not the format.

The exe is a **native x64 PE32+ executable** (machine `0x8664`, six sections, CLI header RVA 0), not
a .NET assembly, so the "decompile managed metadata" route from the plan does not apply. Nothing in
the folder was executed. The analysis below comes from
`animation/tools/moveset25-inspect.js` (+ test), which reads the bytes and reports only observable
structure.

## 1. What the sample shows

| Observation | Value |
| --- | --- |
| Size | 5,700 bytes |
| SHA-256 | `05E7F3FE88788813CB9A0CBBC544619387EBF2605B8221C49DA29C293862E9DD` |
| Header word @0x00 | 200 (`0xC8`) |
| Header word @0x04 | 200 (`0xC8`) |
| Header words @0x08..0x13 | all zero |
| Bytes @0x14..0x23 | `00000000 85940FAD FD9C36C6 E3C38794 3CA6C9D2` |
| Distinct u32 values | 0 ×2,914; `0xFFFFFFFF` ×1,516; `0x200` ×58; `0x20000` ×58; `0xFF000000` ×41; `0xFFFF0000` ×40; `0xFF` ×39; `0xFFFF` ×39 |
| Zero runs ≥ 8 bytes | 79 runs, 3,117 bytes total (54.7% of the file) |
| Block entropy (512-byte blocks) | 6.17 in the first block, varying after |
| Byte autocorrelation | strongest at stride 4 (ratio 0.795); no spike at any larger stride |

Aligned in-range u32 words (a value that could be an offset or a count) are clustered between
0x1104 and 0x1640, and include repeated `512` at 0x390, 0x1130, 0x1160, 0x116c, 0x1190, 0x1220,
0x122c, 0x1280, 0x12a4, 0x12b0, 0x12d4, and 0x1490, plus `2` at 0x1104, 0x11c4, 0x1224, 0x1254,
0x1290, 0x12a8, 0x12fc, 0x1308, and 0x1338. Two values near the end (3585 at 0x1630, 3018 at 0x1640)
are close to the file size, which is what a trailing offset table would look like — but that is a
hypothesis, not a reading.

## 2. What is not established

- **No schema.** Nothing in the file is self-describing. There is no magic string, no version field
  that matches a known 2K25 container, and no field that can be tied to a documented meaning.
- **The two 200 words are unexplained.** A count, a version pair, and a format tag are all equally
  consistent with the bytes.
- **The 16 bytes at 0x14 are an identifier candidate, not a proven one.** They are reported in both
  byte orders. No identifier table is available to match them against, so the GUID reading is
  unverified.
- **No record stride is proven.** The autocorrelation peaks at stride 4 and shows no larger spike,
  so a fixed record size cannot be inferred. The regular 8-byte zero runs between 0x740 and 0xbc0
  are consistent with fixed-size records, but the size cannot be derived from them.
- **No input/output pair exists.** The README says the tool writes JSON to an `Ouput` folder, but no
  output sample ships. Without at least one pair, a decoder cannot be validated at all, and a
  guessed decoder would be worse than none.

## 3. Why no converter was built

The plan's own gate is explicit: implement a clean-room converter only after an input/output pair
exists. With one input, no output, and a native exe, any decoder Aurora shipped would be a guess
presented as a reader. The honest deliverable is the static report above plus the tool that
reproduces it.

## 4. What would unblock it

1. One user-created `.moveset25` and the JSON the reference tool produced from it. A single pair
   would let Aurora test a candidate decoder for exact agreement and, more importantly, for
   disagreement on a controlled edit.
2. Failing that, several `.moveset25` files from the same 2K25 build that differ by one known change,
   so the differing bytes can be located directly.
3. Native disassembly of `TributeMovesetConverter.exe` to find where it reads the two header words
   and the identifier. That is a bounded task, but it is reverse engineering a third-party binary for
   format knowledge only, and it needs owner sign-off before Aurora invests in it.

Until one of those lands, the package adapter preserves `.moveset25` as a source reference and marks
it unsupported, which is what the implementation plan already specifies.
