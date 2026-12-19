# REPORT — `audioslotsfiles-teambelthometownsfxetc`

**Date:** 2026-11-10 (America/New_York)
**Worker:** W7
**Decision:** `implement` (format reader/validator; no asset production)

## 1. What was delivered

| Path | Purpose |
|---|---|
| `src/audio-slot-registry.js` | Cleanroom parser, name/formula checker, collision/dangling/missing-id validator, canonical renderer. |
| `src/validate-audio-slots.js` | CLI: `--input <dir> [--categories <json>] [--pck-tool <path>] [--json] [--out <file>] [--skip-packages]`. |
| `tests/audio-slot-registry.test.js` | 13 offline tests, including a real-input test gated on `AURORA_ADDONS_INPUT`. |
| `SPEC.md` | Behaviour and format spec. |
| `RECON.md` | Inventory, hashes, classification, provenance. |
| `PROVENANCE.md` | Cleanroom record. |

The CLI loads the repo's own AKPK inspector
(`animation/tools/build-music-pck.js`) by relative path; no machine path is
baked into shipped code. No archive was written for or derived from the input
and no input file was copied. The CLI test builds a synthetic package in a
temporary directory to exercise the reader; it is deleted afterwards.

## 2. Test command and result

```
$env:AURORA_ADDONS_INPUT="D:\Addons-Torip\decompile"
node --test "C:\nt100-codebasemain\addons\audioslotsfiles-teambelthometownsfxetc\tests\audio-slot-registry.test.js"
```

Result: **13 pass, 0 fail, 0 skipped** (426 ms).

Coverage:

* parse/render byte-exact round trip of the observed XML format;
* BOM, CRLF, XML declaration, blank line, wrong root, bad row, extra attribute;
* slot → id formula for all five categories;
* name grammar, unknown voice, wrong voice/line counts;
* matching registry/package accepted;
* duplicate id within a category;
* cross-category duplicate ids and overlapping spans;
* dangling references in both directions;
* missing ids as gaps in registry and package;
* formula mismatch;
* CLI end-to-end on a synthetic pack (accept + reject);
* real input: all five registries and packages valid, byte-exact render, exact
  XML↔package id-set equality.

## 3. Real-input validation

```
$env:AURORA_ADDONS_INPUT="D:\Addons-Torip\decompile"
node "…\addons\audioslotsfiles-teambelthometownsfxetc\src\validate-audio-slots.js"
```

Result: exit `0`, `VALID`.

```
belt:      rows=6800 slots=200 ids=1097000000..1097006799 expected=1097000000..1097006799 packages=Custom_RingAnnouncer_BS.pck=6800 ok=true
team:      rows=800  slots=200 ids=1098000000..1098000799 expected=1098000000..1098000799 packages=Custom_RingAnnouncer_TS.pck=800 ok=true
hometown:  rows=400  slots=200 ids=1099000000..1099000399 expected=1099000000..1099000399 packages=Custom_RingAnnouncer_HS.pck=400 ok=true
voiceover: rows=200  slots=200 ids=1085000000..1085000199 expected=1085000000..1085000199 packages=Custom_VoiceOver.pck=200 ok=true
sfx:       rows=500  slots=500 ids=1090000000..1090000499 expected=1090000000..1090000499 packages=Custom_SFX.pck=500 ok=true
```

Summary: 5 categories, 8,700 rows, 5 packages, 0 errors, 0 warnings, no
cross-category collisions, no overlapping spans. Full report:
`.local/addons-analysis/audioslotsfiles-teambelthometownsfxetc/validation-report.json`.

## 4. Tooling assessment

* **XML read:** no existing repo parser. `audio-studio-service.js` hardcodes the
  category spans as evidence strings but does not read the files. The new parser
  closes this gap.
* **XML re-emit:** the new renderer is byte-exact on all five real files
  (asserted in the real-input test).
* **AKPK read:** `animation/tools/build-music-pck.js` `inspectAkpkFile` reads
  all five packages with zero errors. Evidence:
  `.local/addons-analysis/audioslotsfiles-teambelthometownsfxetc/pck-inspect/`.
* **AKPK re-emit:** not lossless. `buildMusicPck` re-encodes from WEM files on
  disk; it has no extractor, so it cannot round-trip an existing package. The
  observed RA packages use a two-language section (52 bytes) while the builder
  defaults to one language (20 bytes).
* **JSFB/SDB:** not applicable; the item contains neither, and the registries
  are not tables.
* **Game-side event join:** unproven. `Audio/WwiseEvents.jsfb` holds event names,
  not these ids; the stock `RA_LINES_BS/directory_listing.adb2` does not list
  them. The proven contract is slot → sound id → WEM entry.

## 5. Gaps / not done

* No game launch, no writes to the installed game, mods, sound or CAK slot.
* No production integration into the 3-Series Audio Studio yet. The natural
  next step is to replace the hardcoded category metadata in
  `umbrella-app/electron/services/audio-studio-service.js` with this parser and
  expose the validator in the panel. That is a 3-Series change and is not part
  of this item.
* The exact runtime event join (which Wwise event plays a given custom sound id)
  is not established by this item.
* The validator treats gaps as errors for these five categories because their
  observed ranges are complete. A future partial pack would need a
  `allowPartial` option; none was needed here.

## 6. Next step (owner)

None required for this item. The lead can review `SPEC.md`, run the test command
above, and mark the queue item `done`. Optional follow-up: approve the 3-Series
Audio Studio integration of this validator.
