# REPORT — `cae-entrance-lights-pyro-unlocker`

**Decision: `implement`** — the reading/diffing half reuses existing tooling
(`integrate-existing`), and the missing decision/verification layer is implemented and tested.
The append write path also **works** after the lead-authorised fix to the shared reference
collector (§6).
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)

---

## 1. What was built

```
addons/cae-entrance-lights-pyro-unlocker/
  RECON.md                 files, hashes, container, section inventory, capability check
  SPEC.md                  the diff as the spec, reversibility, planner contract
  REPORT.md                this file
  PROVENANCE.md            what was read, what was learned, nothing copied
  src/unlock-plan.js       section reader, planner, appender, verifier
  tests/plan.test.js       13 checks (synthetic file + real-file integration that skips)
```

No `.jsfb` is copied into the repository; the input is read from its original location.

## 2. The four questions

1. **What is unlocked.** Not a flag: the shipped file is a rebuilt `EntranceListData.jsfb` that
   **appends** 204 records to section 4, 10 to section 5 and 1,080 to section 6, and **rewrites**
   section 8 (754 → 770, order changes from record 52, one stock record replaced, 17 new).
   Sections 1, 2, 3 and 7 are byte-identical to stock.
2. **Stock diff possible?** **Yes** — the v116 reference tree holds the stock file
   (`FE5704DF…37697`), and the diff is record-exact. This is the strongest possible form of the
   answer: no schema guessing was needed for the changed sections.
3. **Reversibility.** The artefact is a full replacement. An **in-place append** is structurally
   possible for sections 4, 5 and 6 (stock records are a byte-identical prefix and carry no file
   offsets). Section 8 cannot be reproduced by append. We do not ship the replacement, and we do
   not reproduce its specific added records (they are not derivable from a rule — the 64-bit
   column is not FNV-1a64 of any obvious name pattern).
4. **Aurora capability.** Readers reused (`jsfb-append-lib`, `aurora-formats/jsfb.js`). The
   missing piece — deciding whether an append is legal and proving the result — is implemented in
   `src/unlock-plan.js`.

## 3. Test command and result

```
cd addons/cae-entrance-lights-pyro-unlocker
node tests/plan.test.js
```

**Result: `13 checks, 0 failures`, exit 0** (with the stock reference present; without it the
real-file block prints `SKIP:` and 9 checks run).

Coverage:

| Area | Assertions |
|---|---|
| synthetic JSFB (built by the test, no game data) | parses; section count and record counts |
| section summary | ids read, records reported offset-free |
| planner | id continuation, duplicate-in-file refusal, duplicate-in-request refusal, missing section, non-positive add, template out of range |
| verifier | accepts an unchanged file; detects a changed record |
| real stock file | parses with the documented counts `[0,2080,2080,2080,76,9,88,304,754]`; sections 4/5/6 records are offset-free; section 6's heterogeneity is reported as a note |

## 4. Verified statically

* Both hashes; the container layout (root `u32` + `"Entr"`, 9 root fields → wrappers → vectors).
* Section inventory and per-section record counts for both files.
* That sections 1, 2, 3, 7 are record-identical; that 4, 5, 6 are pure appends; that 8 is a
  rewrite (753/754 stock signatures survive, divergence at index 52).
* That records of sections 4, 5, 6 carry no file offsets (byte-identical across two different
  layouts).
* Id continuity for sections 5 (`0…8 → 0…18`) and 6 (`1,101…223 → 1,101…1303`), and that
  section 4's ids are sparse.
* Our planner and verifier, by test.

## 5. Round-trip result (as requested)

* **Parse:** complete, both files.
* **Re-emit:** **not available in our tooling.** No whole-file JSFB writer exists; the model is
  splice-based ("everything outside the spliced region stays byte-identical"), so a
  parse→emit→compare-bytes proof cannot be produced. This is a tooling gap, reported rather than
  papered over. It does not affect the append case, because the records involved carry no
  offsets.
* **Append (now working).** After the shared-tool fix in §6:

| Case | Counts | Stock records byte-identical | Result |
|---|---|---|---|
| section 5 + 1 | 9 → 10 | **7471 / 7471** | verifyRefs ok, verifyAppend ok |
| section 6 + 1 (explicit template) | 88 → 89 | **7471 / 7471** | verifyRefs ok, verifyAppend ok |
| section 5 + 10 sequential | 9 → 19 | **7471 / 7471** | verifyRefs ok |

Output sizes: +44 bytes for the section-5 record, +48 for the section-6 record, +440 for the
ten-record run. SHA-256 of the one-record section-5 output:
`0DB47DD983D4D3D16B9B79EC8F7DD36B5E465A83BC098A119FF3521E5298AE56`.

## 6. The shared-tool fix (what changed and why)

`animation/tools/jsfb-clone-append.js` — `collectRefs`, plus two new private helpers. Lead
authorised; no other file in `animation/tools` was touched.

**The rule now used to decide that a 4-byte field is a uoffset** (and must therefore be
rewritten on a shift):

1. the raw value is non-zero, and the target is **forward** (`target > field position`);
2. the target is **outside the object the field belongs to** (`target >= table.at + table.osize`)
   — a table never points into its own bytes, and this is what kills small scalar ids whose
   "target" is a few bytes past their own field;
3. **exactly one** of these validates: a table, a vector whose every non-zero slot resolves
   forward to a table or a printable string, or a length-prefixed printable string;
4. a table candidate must also be **4-byte aligned** with `vsize ≤ 512` and `osize ≤ 4096`. A
   real table starts with a 4-byte soff, so it is always 4-aligned; without this,
   `tableAt`'s permissive validation accepted false tables *inside* real records, and repairing
   their "vtable" wrote over the record (this was the actual corruption source).

No interpretation → scalar, never rewritten. More than one → **ambiguous**: `collectRefs`
returns the list, and `appendClone`/`appendRecord` refuse rather than guess. A partially
resolving vector is treated as an inline vector of scalars (data, not pointers), because that is
the common case and rewriting it would corrupt the file.

**Also fixed in the addon's appender** (not the shared tool): `appendRecord` was copying the
vtable with `buf.copy(out, at, vt, vtSize)` — the 4th argument is an end offset, so it copied
nothing. It now uses `spliceAppend` (chunk at EOF) rather than `spliceAppendAt`, because
consecutive `spliceAppendAt` calls overlap their chunks.

**Verification of the fix itself:** `node animation/tools/jsfb-clone-append.test.js` → 4 tests
pass (2 pre-existing + 2 added: "no ambiguous references on a scalar-heavy file" and "one row
appended, every existing row byte-identical"). Full `animation/tools` suite: **160 pass / 20
fail before and after, byte-identical failure set** — all 20 are pre-existing failures unrelated
to JSFB (missing fixtures and integration tests) and none is in the JSFB family.

## 7. Remaining gaps

**G1 — section 8 unexplained.** We know *that* it changed; we do not know *why* (re-sort vs
re-generation). Not reproduced. It is the only part of the reference artefact that is not an
append.

**G2 — no authoring UI.** The capability is a library. Exposing it belongs in the **3-Series**
surface: per the owner decision of 2026-11-09, 2.2.7 is the final feature release of the
2-Series and receives bug fixes only. A 2-Series entry point must not be added.

**G3 — no in-game verification.** Per the rules, no game launch. Whether extra records actually
appear in the entrance editor is unverified; the format work stands on its own.

**G4 — record content is the user's.** We append a clone of a chosen template with the caller's
field values. We deliberately do not reproduce the reference's specific added records (their
hashes are not derivable from a rule), which is the correct behaviour for an operation rather
than a content pack.

## 8. Files written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`,
`src/unlock-plan.js`, `tests/plan.test.js`, plus analysis scripts and the section/record dumps
under `.local/addons-analysis/cae-entrance-lights-pyro-unlocker/` (not committed). No `.jsfb`
and no other binary from the input set exists under `addons/`.
