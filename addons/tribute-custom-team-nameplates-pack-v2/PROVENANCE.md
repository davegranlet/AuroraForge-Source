# PROVENANCE — `tribute-custom-team-nameplates-pack-v2`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE - Custom Team Nameplates Pack v2\TRIBUTE - Custom Team Nameplates Pack v2\`
**Output:** `C:\nt100-codebasemain\addons\tribute-custom-team-nameplates-pack-v2\`

## 1. What was read

| Source | How | What was learned |
|---|---|---|
| 8 pack `.bk2` files | SHA-256 + header parse | all structurally valid KB2 revision `n`, 1920×1080, 25 fps, 0 audio |
| 144 stock team nameplate `.bk2` files | header parse | stock profile: 1920×1080, 30000/1001, revision `j`, flags `0x00100012`, audio 0/1/32 |
| 142 stock `Scre` binders | u64 at `0x380` + FNV-1a64 | binder stores the lowercased video path hash; 133 resolve, 127 same basename |
| `Stable/TeamsTable.jsfb` | read-only field walk | team ids in the 40000 range (40005…40112) |
| `CakeRegistryFile.cs` / `cak-known-paths.json` | read-only | CAK lookup is FNV-1a64 of the lowercased full path |
| `append-movie-gfx-records.js`, `movie-gfx-service.js` | read-only | existing `bk2Hash` handling is for arena GFX, not nameplate videos |

Evidence under `.local/addons-analysis/tribute-custom-team-nameplates-pack-v2/`:
`input-hashes.txt`, `pack-facts.json`, `stock-profile.json`,
`binder-audit.json`, `node-test.txt`, `node-test-noenv.txt`.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | our container facts, stock profile, placement contract |
| `SPEC.md` | grammar, profile policy, API, limits |
| `REPORT.md` | decisions, measurements, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/bk2_header.js` | our read-only header/index parser |
| `src/nameplate_placement.js` | our profile gate, planner and binder-hash patch |
| `tests/nameplate_validator.test.js` | synthetic + env-gated real data |

## 3. Cleanroom confirmation

* **No `.bk2` copied into the repository.** Videos were read in place only.
* **No binder copied.** `patchBinder` takes a caller-supplied template at
  runtime; tests use a synthetic buffer.
* **No code copied.** The header grammar is implemented from the public Bink
  container description; placement facts come from read-only inspection of the
  user's own game extract.
* **No strings/assets redistributed.** No video/audio payload is included.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or
  the game extract was written, renamed or deleted.
* **Licensed codec respected.** No Bink encoder/decoder is implemented or
  shipped; transcode/authoring is declined.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community nameplate pack; we validate and plan placement, we
  do not rehost the videos.
* **3-Series only.** All integration notes target the 3-Series app.
