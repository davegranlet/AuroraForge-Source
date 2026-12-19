# RECON — `tribute-custom-team-nameplates-pack-v2`

**Item:** TRIBUTE — Custom Team Nameplates Pack v2 (T0, video assets)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE - Custom Team Nameplates Pack v2\TRIBUTE - Custom Team Nameplates Pack v2\`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. Inventory

Eight `.bk2` files, 2.0–9.5 MB. Hashes in
`.local/addons-analysis/tribute-custom-team-nameplates-pack-v2/input-hashes.txt`.

| File | Bytes | Frames | Duration |
|---|---:|---:|---:|
| `demolition_nameplate.bk2` | 5 988 592 | 171 | 6.84 s |
| `dudley_boyz_nameplate.bk2` | 8 496 848 | 171 | 6.84 s |
| `DX_nameplate.bk2` | 2 011 544 | 151 | 6.04 s |
| `fatal_influence_nameplate.bk2` | 4 064 192 | 171 | 6.84 s |
| `HardyBoyzTeamNameplate.bk2` | 9 149 092 | 151 | 6.04 s |
| `headbangers_nameplate.bk2` | 6 895 312 | 171 | 6.84 s |
| `nwo_nameplate.bk2` | 4 486 084 | 171 | 6.84 s |
| `rhyo_nameplate.bk2` | 9 508 236 | 171 | 6.84 s |

## 2. Container facts (all eight identical unless noted)

| Field | Value |
|---|---|
| signature / revision | `KB2` + `n` (Bink 2 revision `n`) |
| dimensions | **1920 × 1080** |
| frame rate | **25 / 1** (25.000 fps) |
| video flags | **`0x00140010`** (bit 20 = alpha, bit 18 + bit 4 also set) |
| audio tracks | **0** |
| header | 48 B, then `(frames + 1) × u32` frame index |
| keyframes | 1 (frame 0) |
| index | strictly increasing; sentinel == file length; first frame == header end |
| frame counts | 151 or 171 (see table) |
| average frame size | ~12–61 KB |

Structural verdict: all eight parse cleanly; no truncation, no index
inconsistency, no size-field mismatch. This is a **header/container** result,
not a decode or playback result.

## 3. The DX outlier

`DX_nameplate.bk2` is **not** a different format:

* same 1920 × 1080, 25 fps, revision `n`, flags `0x00140010`, 0 audio tracks;
* same 151-frame length as `HardyBoyzTeamNameplate.bk2`;
* same order of magnitude of largest frame (186 760 vs 191 096 B);
* but average frame size ~13.3 KB vs ~60.6 KB, hence 2.0 MB vs 9.1 MB.

It is a **lower-bitrate / more static** clip, not a different resolution or
length class.

## 4. Stock profile (144 shipped team nameplates)

| Property | Distribution |
|---|---|
| revision | `j` 143, `i` 1 |
| width | 1920 ×144 |
| height | 1080 ×142; 400 ×1; 624 ×1 |
| fps | 30000/1001 ×143; 10000000/333333 ×1 |
| video flags | `0x00100012` ×143; `0x00100010` ×1 |
| audio tracks | 0 ×36, 1 ×94, 32 ×14 |

So the pack differs from the dominant stock profile in **fps (25 vs 29.97)**,
**revision (`n` vs `j`)** and **video flags**; **silence is within stock
behaviour** (36 of 144 stock files have zero audio tracks), and dimensions
match exactly.

## 5. Placement contract (proven from shipped data)

Two files are needed per nameplate:

| Role | Path |
|---|---|
| video | `UI/Assets/movies/superstar_nameplates/nameplate_<id>_<NAME>.bk2` |
| binder | `UI/Projects/ShowAssets/superstar_nameplates/nameplate_<id>_<NAME>.jsfb` |

* The binder is a ~1.4 KB `Scre` show asset. Its **u64 at offset `0x380`** is
  `FNV-1a64(lowercased full path of the video)`.
* Audit of the 142 stock binders: **133 resolve** to a video in
  `superstar_nameplates`; **127** share the basename, **6** use a legacy
  id/name, **9** reference something outside that folder. The hash is
  authoritative; the basename is a convention.
* `<id>` is a superstar id (10xxx) or a **team/stable id (40000+)**. Team ids
  are carried by `Stable/TeamsTable.jsfb`; observed current ids include
  `40005, 40006, 40010, 40049, 40088, 40092, 40102, 40103, 40104, 40112`.
  Asset-only ids such as `40004, 40054, 40079, 40086, 40097` also exist.
* Binder id and video id may differ. Example: binder
  `nameplate_40097_FATAL_INFLUENCE.jsfb` hashes the video path
  `nameplate_10097_FATAL_INFLUENCE.bk2`.
* CAK lookup hashes the **full lowercased path** (`FNV1A64` in
  `CakeRegistryFile.GetFileEntry`); verified against three entries in
  `cak-foundry/app/data/cak-known-paths.json`. Renaming after baking breaks the
  key.

Show nameplates are a separate family: `UI/Assets/movies/nameplates/` plus
`CreateShow/NameplateData.jsfb` ids (31, 32, 34, …). This pack is team
nameplates, so it belongs in `superstar_nameplates`.

## 6. Existing BK2 handling in the repo

* `animation/tools/append-movie-gfx-records.js` and
  `umbrella-app/electron/services/movie-gfx-service.js` handle
  `MovieDataTable` GFXList rows carrying a `bk2Hash`. That is the arena movie
  registry (Titantron/Banner/Stage/Apron/Barricade), not nameplate videos.
* `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeRegistryFile.cs` shows
  the FNV-1a64 path-keyed CAK lookup.
* There is **no Bink decoder, encoder or header parser** in the repository.
  This item adds a header reader only.

## 7. Decision

* **Decline** Bink transcoding/authoring — the codec is licensed and no encoder
  will ship.
* **Implement** a container validator, a placement planner and a binder-hash
  patch (template supplied by the user from their own game data).
* Users must supply their own Bink-encoded video.

Evidence: `.local/addons-analysis/tribute-custom-team-nameplates-pack-v2/`
(`pack-facts.json`, `stock-profile.json`, `binder-audit.json`,
`input-hashes.txt`, `node-test.txt`).
