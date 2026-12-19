# REPORT — `tribute-cas-editor-v1-0`

**Item:** `TRIBUTE Cas Editor v1.0` (T2, .NET tool)
**Worker:** W23 · **Date:** 2026-11-10 (America/New_York)
**Status:** implemented — TCAW codec, attire model/JSON codec, editor operations, CLI, tests.
**Decision:** implement (format-capability gap; SPEC §9.1–9.3).

---

## Implementation (W23)

### Spec discrepancy found (recorded, not guessed)

`SPEC.md` §2.1 lists `uniqueId` at offset 12 and `nameLen` at 16. Those offsets overlap the
preceding fields (`slotId` 8..9, `cawType` 10..13) and cannot be produced by the field order in
the same table. The self-consistent sequential packing is `uniqueId@14`, `nameLen@18`,
`displayName@19`, `headerEnd = 39 + nameLen`; this is what the codec implements. The spec's own
AAD/invariant rule and the reference writer's field order agree with the sequential packing. See
`.local/addons-analysis/tribute-cas-editor-v1-0/W23-implementation-notes.md` §1.

### Modules

| Module | Contents |
|---|---|
| `src/tcaw.js` | `.tcaw` reader/writer: header/AAD layout, `MixA`/`MixB` key derivation checked against the documented constant, AES-256-GCM (12-byte nonce, 16-byte tag), zlib inner, `CINT` member table, exact-length checks, atomic write, diagnostic error codes. |
| `src/attire-model.js` | Attire document model + JSON codec: 2 attires × 2 layers (4 outfit slots), 60-piece layers, 4 colours (`#BBGGRRAA`) + 4 materials (0..16), occupancy `id != -1 && partsNo != 0`, schema 1/2 detection, shape/appearance normalisation, strict invariant checks that refuse, canonical 2-space JSON with null omission and shortest float32 formatting. |
| `src/operations.js` | swap/add/remove, copy-between-packs (first occupied piece with matching category, preserving id/colours/materials/scales), appearance edit, occupied listing. Explicit preconditions (`PIECE_NOT_FOUND`, `LAYER_FULL`, `BAD_ATTIRE`, …). |
| `src/pack-service.js` | Open/save `.tcaw` and folder export, header/meta/filename/document precedence, member preservation, atomic container write, folder writes only `<base>.attire.json`. |
| `src/cli.js` | `inspect`, `validate`, `roundtrip`, `edit` (dry-run default), `selftest`. JSON output; exit 0/1/2. The container key is never printed. |

### Round-trip results

Generated fixture (8 members, ids 1–8; 2 attires × 4 layers; 4 pieces, 4 occupied):

| Metric | Value |
|---|---:|
| file length | 406 B |
| inner / compressed | 813 B / 339 B |
| input SHA-256 | `D39C93F2E4AD4AB2BDAECC0A67DAAE34A2D4567DC4255C9F61BCB9B4D9103031` |
| round-trip SHA-256 | `D39C93F2E4AD4AB2BDAECC0A67DAAE34A2D4567DC4255C9F61BCB9B4D9103031` |
| byte-identical | **yes** |

The fixture is built by `tests/helpers/make-fixture.js`, which does **not** import `src/tcaw.js`.
A second test re-compresses and re-encrypts with the same nonce and is also byte-identical. A
third test proves the writer's own output reads back with every member byte-identical.

### Invariant coverage

| SPEC invariant | Implementation | Test |
|---|---|---|
| `headerEnd + compressedLen + 16 == fileLength` | `parsePackBuffer` (`BAD_FILE_LENGTH`) | truncation + trailing byte rejected |
| CINT consumed exactly | `parseInner` (`INNER_OVERRUN`, `INNER_TRAILING`) | overrun + trailing byte rejected |
| Empty pack rejected | `writePack`/`readPack` (`EMPTY_PACK`) | write and read both refused |
| Member 3 required; other members preserved | `openPack` / `savePack` | missing member refused; save keeps 1,2,4–8 byte-identical |
| zlib fills exactly `uncompressedLen` | `decompressInner` (`ZLIB_SIZE_MISMATCH`) | short/long output rejected |

Additional container checks: bad magic/version/flags, `uncompressedLen` 0 or >256 MiB, GCM
ciphertext/tag tampering, member id outside 1..8, 255-byte display-name truncation, atomic write
(no `.tmp` left behind).

Attire invariants: 2×2 shape padding, >2 attires/layers refused, >60 pieces refused, duplicate
or out-of-range `pieceIndex` refused, >4 colours/materials refused, invalid colour strings
refused, material clamping warning, empty appearance lists normalised to null, schema detection,
`#BBGGRRAA` parse/format, occupancy rule, save precedence.

### Test command and result

```
node --test addons/tribute-cas-editor-v1-0/tests/*.test.js
```

```
tests 57
pass 56
fail 0
skipped 1   # gated real-sample test; AURORA_TCAW_SAMPLE unset
```

Cleanroom: `node addons/_tools/verify-cleanroom.mjs tribute-cas-editor-v1-0` → `clean: no banned
artefact found`. No game launch, no git, no binaries in the repo; fixtures are generated under
the OS temp directory at test time.

### Gaps / unknowns

* **No real `.tcaw` sample exists in the input set.** All fixtures are generated from the spec.
  A gated test reads `AURORA_TCAW_SAMPLE` when set. The first real pack must be validated
  byte-for-byte against a known-good file before this codec is called production-ready.
* The reference tool's zlib stream may differ from Node's. A normal re-save of a real pack
  changes container bytes (fresh nonce + fresh zlib stream) even though the decrypted members are
  identical; `roundtrip` preserves the exact payload and is byte-identical for any valid input.
* The catalogue/preview pipeline is declined per SPEC §9.4; the CLI takes catalog choices from
  the operations file and has no built-in catalog reader.
* `cawType` values, category indices and the `#BBGGRRAA` colour order are implemented per spec
  but unconfirmed against a real pack.
* Members 4–8 are opaque and preserved verbatim; their payload formats remain unknown.

### Cleanroom statement

No source, function body, string table, icon, BAML or PNG from the input set was copied. The
implementation was written from `SPEC.md`; the only constants taken from the evidence are
interoperability facts (magic numbers, member ids, the derived container key, material names).
No binary from the input set is in the repository.

---

## Next step (owner)

None required for this implementation task. When a real `.tcaw` becomes available, set
`AURORA_TCAW_SAMPLE` to its path and re-run the test command to validate the codec against a
known-good pack.
