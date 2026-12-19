# PROVENANCE — `updated-arena-profiles-mattfick-attitude-and-chucket-aaa`

**Worker:** W4 — 2026-11-09 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Updated Arena Profiles - MattFick Attitude And Chucket AAA\Arena Profiles\`
**Confirmation:** nothing was copied from the add-on set into this repository.
No `.arenaprofile`, no binary, no asset, no author source and no author text was
committed. The only artifacts added are our own documentation, our own test file,
and analysis output outside Git (`.local/`).

## 1. Sources read

| Source | Read | Purpose |
|---|---|---|
| the 38 `.arenaprofile` files in the input folder | all, hashed first (SHA-256 list in `.local/.../input-hashes.txt`) | format, widths, EOL, values, round-trip |
| `animation/tools/aurora-formats/profile-text.js` | full | existing reader/writer/validator under test |
| `animation/tools/aurora-formats/detect.js` | full | format detection evidence |
| `animation/tools/aurora-formats/profile-text.test.js` | full | regression baseline |
| `umbrella-app/electron/services/profile-text-editor-service.js` | full | product save route used in the capability proof |
| `umbrella-app/electron/services/format-inspector-service.js` | `arenaprofile` case | confirms shipped inspector route |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-IMPLEMENTATION-PLAN.md` §7 | relevant section | prior programme record of the format |
| `CODE-REVIEW-2026-11-04/tool-forensics-full-read.md` §7 | relevant section | prior project measurement (45 samples, text sidecar) |
| `tool-forensics/2026-10-30/zipd/decompiled-tribute-components/AddArenaSlot.cs` | read-only evidence | field order, option domains, importer tolerance |
| `animation/tools/append_2k26_arena_entry.js`, `animation/tools/jsfb-append-lib.js` | read-only | reading stock `Arena/ArenaData.jsfb` ids for the stock comparison |
| `cak-foundry/app/data/cak-known-paths.json` | queried | resolving FNV-1a64 path hashes to stock paths |
| reference extract `...\Root\Arena\ArenaData.jsfb` and `Arena\Main` | read-only | stock ids and absence of stock `.arenaprofile` |
| `D:\Addons-Torip\decompile\UPDATE FOLDER OCT 28 2026\...\Arena\ArenaData.jsfb` | hash only | confirmed it is the stock file, so not a second data point |

Project-history search: `node scripts/repo-knowledge/aurora-project-history-search.js
"arenaprofile ProfileStart arena profile text editor"` exceeded the tool timeout
without output; the same evidence was then located directly with `rg` in
`CODE-REVIEW-2026-11-04/` and `tool-forensics/`, whose hits are listed above.
Recorded here so the negative search is not repeated blindly.

## 2. What was learned

* The format is a flat, positional CSV sidecar, one record, ASCII, optional final
  newline, three valid widths (55/56/57) because of two optional trailing fields.
* The 57 field positions, their types and their option domains (evidence:
  observed values plus the Tribute decompiler's editor order).
* Path hashes are FNV-1a64 over lowercased game-relative paths; one exact match
  was proven against the known-path dictionary.
* The 38 files are two author families: MF (36 Attitude-Era slots, ids 382–418)
  and AAA (2 AAA 2026 slots, ids 1 and 13).
* The reference extract has no stock `.arenaprofile`; stock `ArenaData` has no
  record for any pack id, but skips exactly the 382–420 block the MF ids occupy.
* Aurora's existing reader/writer is byte-lossless on all 38, including through
  the product save-as-copy route. No missing field required implementation.

Decompiler output was used as **evidence** for field order and option labels, not
as source. No function body, string table or resource was copied. The enum labels
in `SPEC.md` are interoperability facts needed to describe valid values; they are
not code and are not accompanied by any author implementation.

## 3. What was written

* `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`
* `tests/arena_profile_roundtrip.test.js` — our own synthetic fixtures plus
  environment-gated real-file checks
* `.local/addons-analysis/updated-arena-profiles-mattfick-attitude-and-chucket-aaa/`
  — analysis scripts, hashes, JSON/markdown evidence, test log

Nothing else in the repository was modified: not `WORK-QUEUE.json`, not
`addons/README.md`, not `addons/_tools/**`, not `animation/tools/**`, not
`docs/private/**`, not the loader tree, not another addon folder.

## 4. Handling of external inputs

* All external paths enter the test through `AURORA_ADDONS_INPUT` and
  `AURORA_2K26_EXTRACT`; no machine path is baked into shipped code or the test.
* The test skips cleanly when either variable is unset (verified: 5 pass,
  2 skipped).
* Input files were hashed before parsing and were only opened read-only.
* No game launch, no write to the installed game, `mods`, `sound`, bake tree or
  live CAK slot; no git operation.
