# REPORT — `custom-music-and-ring-announcer-required-files-v2`

**Worker:** W10
**Date:** 2026-11-10 (America/New_York)
**Decision:** `integrate-existing` (custom-music path). The ring-announcer /
SFX / voiceover half of the pack is third-party content and is **not** covered
by our loader; see Gaps.

## 1. Answer to the brief

**Which files does our loader already expect?**

* `sound/Custom_Music.pck` — yes. The AuroraForge.CustomMusicLoader registers
  every `Custom*.pck` named in `mods/manifest.json` `packageOrder`. The input
  package's 2,500 WEM ids (`1080000000..1080002499`) match the loader's bank
  source band exactly.
* `sound/music.pck` — yes, but it is **not** part of this pack. It is the stock
  game package; the loader reads it, extracts bank id `0x8FD5129D`, rebuilds it
  with 2,500 slots and reloads it. Verified against the installed game's stock
  file (228,541 bytes, one bank entry `0x8FD5129D`).
* The 7 `custom_data_*.xml` files — no. Our loader does not read XML. The
  3-Series Audio Studio already models the same seven-category slot catalogue.

**Which are third-party content?** All 7 packages and all 7 XMLs. They are the
original author's audio and registration data. Nothing was copied into the
repository; the validator only reads them.

**What is genuinely missing?**

* For custom music: nothing. Loader, bank rebuild, AKPK/WEM tooling, slot
  catalogue, MusicList and manifest editing already exist in Aurora.
* For the full ring-announcer / SFX / voiceover feature: bank/event
  registration beyond `music.pck`. The third-party product also patches
  `ra.pck`, `game_mode.pck` and `streaming_install.pck`; our loader does not.
  The Audio Studio allocates those slots and writes the ring-announcer choice
  table, but the corresponding bank/event registration is a separate capability.
* `Custom_RingAnnouncer_PS.pck` (144,057,456 bytes) is above the loader's 64 MiB
  package bound and cannot be registered by our loader even if listed.

## 2. Deliverables

| File | Purpose |
|---|---|
| `RECON.md` | inventory, hashes, method, observed facts |
| `SPEC.md` | required-files spec: roles, loader contract, profile, format constraints, validator contract, gaps |
| `src/required-files-validator.js` | read-only validator CLI + library |
| `tests/required-files-validator.test.js` | 10 offline tests, incl. an env-gated real-file test |
| `REPORT.md` | this file |
| `PROVENANCE.md` | cleanroom record |

Validator scope: pack profile (XML↔package pairing, id bands, AKPK validity,
block alignment, WEM magic, row counts, duplicates), loader contract
(manifest `packageOrder`, package presence/size/validity, stock `music.pck`
bank id), JSON report and exit codes. It never writes to the pack or the game.

## 3. Tests

```
node --test addons/custom-music-and-ring-announcer-required-files-v2/tests/required-files-validator.test.js
```

Result: **10/10 pass** (9 synthetic + 1 env-gated real-file test). With
`AURORA_ADDONS_INPUT` and `AURORA_2K26_GAME` set, the real test passes too:
the supplied pack is structurally valid and the installed game satisfies the
loader contract.

Real CLI run (evidence: `.local/addons-analysis/.../validator-run.txt`):

```
pack ...: VALID (1 finding(s), loaderCompatible=false)
  [warning] package-exceeds-loader-bound: Custom_RingAnnouncer_PS.pck: 144057456 bytes ...
game C:\SteamLibrary\...\WWE 2K26: VALID (0 finding(s))
  stock music.pck: bankIds=0x8fd5129d musicBankId=true
  music coverage: Custom_Music.pck ids 1080000000..1080000010 (11 entries)
```

Cleanroom check: `node addons/_tools/verify-cleanroom.mjs custom-music-and-ring-announcer-required-files-v2`
→ `clean: no banned artefact found`.

## 4. Gaps / unresolved

* RA/SFX/voiceover bank/event registration is not implemented by our loader.
* The 64 MiB package bound blocks the 144 MB RA package.
* No game launch: loader acceptance and playback are owner-observed and were
  not tested here.
* The validator checks the stock bank id in the AKPK bank table; the deeper
  `BKHD`/`HIRC` rebuild check lives in the loader (`bank_builder.cpp`) and was
  not duplicated.

## 5. Hand-off

**Next step (owner):** none required for this item. The lead can mark the queue
item `done` with the evidence above. If the full ring-announcer feature is
wanted later, that is a new T1/T2 capability (patch `ra.pck` / `game_mode.pck`
banks and events) and needs its own item and owner authorization.
