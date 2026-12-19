# REPORT — Meta2_Release_Build (Discovery Meta / Meta.Editor)

**Item:** `meta2-release-build` · **Decision:** implement the bounded slice B1–B5 (SPEC §8)
**Spec author:** W17 · **Implementation:** W22 · **Date:** 2026-11-10 (America/New_York)

---

## Implementation (W22)

### What was built

The generic JSFB capability Aurora did not own: a schema-database reader, a `.fbs`
schema parser, and a schema-driven FlatBuffers reader/writer that replaces the
per-table hardcoded offsets in the existing appenders.

| File | Role |
|---|---|
| `src/meta-schema-db.js` | AES-256-CBC/PKCS7 + XOR-`0xA1` decrypt, parse the 1,589-entry schema table, JSON export, synthetic-fixture encryptor, input-root locator |
| `src/meta-fbs-parse.js` | `.fbs` → schema IR: tables/structs/enums/unions, field vtable ids (explicit `(id:)`, deprecated, union type+value slots), struct layout, fixed-length arrays `[T:N]` |
| `src/meta-jsfb-codec.js` | generic FlatBuffers reader/writer over the IR: negative-soff vtables, vtable dedup, strings, scalar/string/table/struct vectors, fixed arrays, enums, unions and vectors of unions; layout-preserving emit; JSON dump; in-place edit |
| `src/cli.js` | `dump-schema-db`, `list-tables`, `dump-jsfb`, `edit-jsfb` (dry-run by default) |
| `tests/` | 26 tests: synthetic fixtures + env-gated real-file checks |

Reuses `animation/tools/jsfb-append-lib.js` for header/table/vector primitives
(`readHeader`, `tableAt`, `u32`, `u16`, `i32`). No FlatSharp, no generated classes,
no code or schema text copied from the input.

### Round-trip results (hard gate)

**Parse → emit is byte-identical on every file the codec can parse.**

| Module | Result |
|---|---|
| `meta-schema-db.js` | Real `Meta.Properties.db`: 1,589 entries, 5 groups, `num2=80`, group 4 = 1,166 entries / 190 names / 100 identifiers. Synthetic encrypt→decrypt→parse fixture passes. |
| `meta-fbs-parse.js` | All 1,589 real `.fbs` schemas parse (tables/structs/enums/unions; 888 table union members, 0 struct members). Synthetic IR assertions pass. |
| `meta-jsfb-codec.js` | **16/16 targeted real files byte-identical** (Entr, Vict, Book, Comm, Scen, Aren, Musi, Char, Cost, Team, StLo, Matc, Game, TagR, Powe, Dram; 2,014,428 bytes total). Synthetic negative-soff/dedup/shared-string/union fixture byte-identical. |
| `meta-jsfb-codec.js` (sample) | 400-file sample from `AURORA_2K26_EXTRACT`: 129 strict + 166 loose parses, **0 round-trip failures**. 187 files have no group-4 identifier in the DB; 84 strict / 47 loose failures are schema-coverage gaps, not writer failures. |

### Test command and result

```
$env:AURORA_ADDONS_INPUT="D:\Addons-Torip\decompile"
$env:AURORA_2K26_EXTRACT="D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root"
node --test tests/*.test.js
# tests 26 · pass 26 · fail 0 · skipped 0
```

Without the env vars the same command reports `pass 20 · skipped 6` (real-file
checks skip cleanly). `node addons/_tools/verify-cleanroom.mjs meta2-release-build`
reports `clean: no banned artefact found`.

### CLI examples

```
node src/cli.js dump-schema-db <Meta.Properties.db> --out schema-db.json
node src/cli.js list-tables <Meta.Properties.db> --group 4
node src/cli.js dump-jsfb <file.jsfb> --db <Meta.Properties.db> --group 4
node src/cli.js edit-jsfb <file.jsfb> --db <Meta.Properties.db> --group 4 \
    --schema-name CutsceneAssembly_WWE2K26 --set root.u0.u2=2 --out out.jsfb --write
```

`edit-jsfb` is a dry run unless `--write` is passed, and refuses to overwrite its
input. In-place edits cover scalars and same-length strings; a string length change
or a structural change is rejected with a clear message (a rebuild is future work).

### Gaps and limitations

1. **Schema accuracy is the binding constraint, not the codec.** The recovered `.fbs`
   files are Meta2's reverse-engineered view. Some real tables carry vtable slots the
   schema does not describe, and some union member values are absent from the schema's
   member list. Strict validation rejects those files; the codec itself round-trips
   every file it can parse (0 failures in the 400-file sample).
2. **Auto-detection is best-effort.** `dump-jsfb`/`edit-jsfb` pick the first candidate
   schema (by 4-char identifier, group 4) that passes strict validation. Use
   `--schema-name` or `--schema <file.fbs>` to force a specific schema.
3. **Fixed-length arrays** (`[T:N]`, found in one 2K23 schema) are parsed, resolved and
   written, but no 2K26 real file exercises them; the coverage is synthetic.
4. **Struct-in-union** is implemented (uoffset to a struct) but no schema in this set
   uses it (0 of 888 union members).
5. **Rebuild/canonical emission is not implemented.** The writer is layout-preserving:
   it replays the original offsets and preserves unknown/padding bytes as raw spans.
   This is what makes unchanged round-trips byte-identical and in-place edits safe, but
   it means structural edits (add/remove vector elements, grow a string) need a future
   canonical FlatBuffers builder.
6. **`.dat` codec and CAK routing (B4/B5) were not built** — they are outside the four
   ordered steps in the W22 task and remain a follow-up.

### Cleanroom

No source, decompiled code, strings, schemas, `.fbs` text, `.dat` data or assets from
the input were copied into `addons/meta2-release-build/`. The recovered schemas and
decoded data remain under `.local/addons-analysis/meta2-release-build/` (never
committed). The AES key/IV and XOR constants are format constants recorded in
`SPEC.md` §3.2, not credentials. No binaries or assets were added. The input tree was
treated as read-only; no Meta2 binary was executed; no game was launched.

**Next step (owner):** none required for this slice. A follow-up could add the `.dat`
codec + CAK routing (B4/B5) and a canonical builder for structural edits.
