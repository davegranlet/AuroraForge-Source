# PROVENANCE — `the-moveset-gigapack-v1`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `The Moveset Gigapack V1` (T0, `format-or-assets`)
**Input (read-only):** `D:\Addons-Torip\decompile\The Moveset Gigapack V1\`

---

## 1. What was read

| Path | How | Notes |
|---|---|---|
| 216 `*.json` under the five creator folders | parsed in place with `node`; schema probe, id probe, coverage histogram | 0 parse failures; ~12.6 MB read, nothing copied |
| `GTEO2K Team\Alan_Angels_moveset_GTEO2KTeam.json` | read in full as the sample (58,606 B) | not copied |
| `umbrella-app\docs\not-tribute\EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` | read in full | prior analysis; cited, not re-derived |
| `animation/tools/moveset-json-2k26.js` | read in full (92 lines) | the existing importer this item maps onto |
| `animation/tools/moveset-2k26-names.json` | read (401 slot names) | the importer's vocabulary |
| `Root\MoveData\CAMMoveData.jsfb` (3,764,816 B) | read as a flat u32 stream, for id membership | game data, read-only |

Evidence at `.local/addons-analysis/the-moveset-gigapack-v1/`: `schema-probe.js`, `schema.txt`
(408 keys with types/ranges), `ids-probe.js` (id space + move-table cross-check),
`gen-slot-table.js` (the vocabulary generator). Not committed.

## 2. What was learned

Written up in SPEC.md:

1. The complete schema: 403 move slots + 5 AI arrays; the five coverage classes that date the
   exports; the exact element shapes of the AI arrays.
2. That the files carry **no identity field** — the name and folder are the identity.
3. Two id dialects: move ids ≤ 0xFFFF (97.9 % present in the game's `CAMMoveData`) and an unknown
   space above 0xFFFF confined to `ComboChain_*`.
4. That the repository already imports this JSON, and that it is **two slots short** of the corpus
   (11 of 216 files blocked).
5. That no binary pair exists in the extract, so the `.moveset25` stop stands.

## 3. What was written

Our own: `src/slot-table.js` (generated vocabulary), `src/moveset-schema.js` (validator,
id-space rules, importer coverage), `tests/moveset-schema.test.js` (20 checks), and the four
documents.

`src/slot-table.js` is **generated from the corpus** by `gen-slot-table.js`, which lives in the
evidence folder. It contains 403 slot names and 5 array descriptors — the format's vocabulary, the
same category as an INI key list. No values, no wrestler names, no per-file data.

## 4. Statement on copying

* **No JSON file from the corpus is copied anywhere.** The tests read them in place and skip when the
  corpus is absent; the fixtures in the test are built by the test itself.
* No `.moveset25`/`.moveset26` binary is copied or referenced as data.
* The only vocabulary reproduced is the slot-name list, which a validator must know to say "this key
  is not a slot". It is derived mechanically and contains no authored text.
* Wrestler names appear only in file paths in the evidence folder, never in `src/` or `tests/`.

## 5. Authorship / scope check

The pack is a data collection of move ids for a single-player game. It contains no code, no payment
check, no DRM and no anti-cheat interaction. Reproducing the *ids* would be pointless (they are the
game's own); the capability is the schema and the validation, which is what was implemented.

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only.
* The game extract was read (`CAMMoveData.jsfb`) and nothing written to the game, `mods`, `sound` or
  the CAK slot.
* Writes were limited to `C:\nt100-codebasemain\addons\the-moveset-gigapack-v1\` and
  `.local\addons-analysis\the-moveset-gigapack-v1\`.
* No file in `animation/tools`, the loader tree, `inventory/`, `docs/private/` or another addon's
  folder was modified. The two-slot vocabulary gap is reported, not patched.
* No git operation was performed.
* No game was launched; no process or window was monitored.
* No secret, token or key was read or printed.
