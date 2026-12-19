# REPORT — `mediaimporter-v1-1-0`

**Decision: `implement` the media contract layer; `integrate-existing` for the codecs and
containers we already own; `decline` the GUI, installer, bundled binaries and licensed
encoders.**  
**Worker:** W11  
**Date:** 2026-11-09 (America/New_York)

---

## 1. Capability and chosen slice

MediaImporter v1.1.0 imports external music, video and images into WWE 2K26. The provable
slice chosen here is the **conversion/placement contract**:

1. **Image → DDS** — the 512 × 512 DXT5 album-art texture, produced with ffmpeg +
   DirectXTex `texconv.exe` and validated structurally.
2. **GFX placement + Bink validation** — the six piece sizes, 30 fps, loop flags,
   `BakeMe_GFX\Movies\<name>\<Piece>.bk2` path rule, FNV-1a64 video id, and a Bink 1/2
   header reader/validator.
3. **Music placement** — AKPK slot → music id (3000 + N), WEM source id (1080000000 + N),
   placeholder threshold, album-art name/path/hash, read through Aurora's own AKPK reader.

**3-Series only.** This is new capability; it targets the 3-Series app and proposes no
2-Series change, updater-channel change, or 2-Series patch.

## 2. Decision per slice

| Slice | Decision | Reason |
|---|---|---|
| Image → 512×512 DXT5 DDS + validator | **implement** | pure format contract; codec already owned (`texconv.exe`); no GUI |
| GFX piece sizes / fps / loop / path / hash | **implement** | pure data rules, fully provable offline |
| Bink header read + validation | **implement** | read-only header, no codec |
| Bink `.bk2` **encoding** | **decline** | needs RAD Video Tools, a licensed external codec; stop at validation |
| Wwise Opus audio | **integrate-existing** | `animation/tools/build-wem.js` already muxes Opus WEM |
| AKPK package | **integrate-existing** | `animation/tools/build-music-pck.js` already builds/inspects |
| Music list / soundtrack / GFX rows | **integrate-existing** | `edit-2k25-music-list.js`, `append-movie-gfx-records.js` |
| GUI, installer, WebView2, bundled Python/ffmpeg/deno, `ArenaMusic.dlp` | **decline** | not a capability; other people's binaries/assets |
| TRIBUTE job/export + cover `.tex` baking | **future** | needs the TRIBUTE dev-kit protocol; not a codec |

## 3. Files written

```
addons/mediaimporter-v1-1-0/
  RECON.md                     measured inventory and classification
  SPEC.md                      the contract (DDS, AKPK, GFX, Bink header)
  REPORT.md                    this file
  PROVENANCE.md                what was read/learned/written; nothing copied
  src/mediaimporter_contract.py  planner + converter wrapper + validators + CLI
  tests/test_contract.py       15 offline tests, synthetic fixtures only
```

Evidence (never committed): `.local/addons-analysis/mediaimporter-v1-1-0/`
(`input-hashes.txt`, `cli-demo.txt`, `test-output.txt`).

## 4. Test command and result

```
cd C:\nt100-codebasemain
python -m unittest discover -s addons/mediaimporter-v1-1-0/tests -v
```

**Result: `Ran 15 tests … OK`, exit 0.** No game launch, no network, no input-set file read
by the tests; all fixtures are synthetic and created in a temporary directory.

| Group | Coverage |
|---|---|
| FNV-1a64 | standard test vectors (`""`, `"a"`, `"foobar"`) + parity with `animation/tools/aurora-formats/tdb.js` |
| Placement | safe-name rules, GFX plan (six pieces, dims, fps, loop, path), path-normalized hash, slot/music-id/cover plan |
| DDS | valid 512×512 DXT5/1-mip fixture passes; wrong fourCC, wrong dims, wrong mips, truncated payload and bad magic are each refused |
| Image → DDS | end-to-end synthetic TGA → ffmpeg → texconv → validated 262,272-byte DDS; re-validated from disk |
| Bink | Bink 1 and Bink 2 headers parse; piece dims/fps validated; Nameplate loop flag; bad magic refused |
| AKPK | builds a package with the existing `build-music-pck.js`, then reads slots 0/1 → music ids 3000/3001 through the wrapper |

Tool-dependent tests skip cleanly when ffmpeg, texconv or node are absent.

## 5. CLI demo

```
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py album-art-plan 3000
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py music-slot-plan 5
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py gfx-plan "My Set" --pieces Titantron Nameplate
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py validate-dds <file.dds>
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py validate-bink <file.bk2> --piece Titantron
python addons/mediaimporter-v1-1-0/src/mediaimporter_contract.py inspect-music-pack <Custom_Music.pck>
```

Output captured in `.local/addons-analysis/mediaimporter-v1-1-0/cli-demo.txt`.

## 6. Verified statically

* The DDS offsets (magic, 124-byte header, fourCC at 84, data at 128/148) match
  `animation/tools/aurora-formats/dds-meta.js` and `texture-2k26.js`.
* The FNV-1a64 implementation matches `animation/tools/aurora-formats/tdb.js` for GFX and
  album-art paths.
* The AKPK slot rule matches `animation/tools/build-music-pck.js` (file id base 1080000000,
  block size 4096) and the observed placeholder threshold.
* The GFX piece table matches the source's measured `GFX_PRESETS` and the observed
  BakeMe_GFX header facts; the Nameplate loop exception is explicit.
* No string, icon, translation or asset from the input set appears in `src/` or `tests/`.

## 7. Remaining gaps

* **G1 — Bink encoding.** Requires RAD Video Tools (licensed). We read and validate only.
* **G2 — GFX layout composer.** The screen-region/saber/tiling composer is not reimplemented;
  only the output-size contract is owned. A future slice could reuse ffmpeg filters.
* **G3 — TRIBUTE hand-off.** Writing music-list/soundtrack rows, GFX rows, wrestler
  assignment and baking cover `.tex` files belongs to the TRIBUTE dev-kit protocol and is
  not part of this slice. Aurora's existing MusicList/MovieDataTable tools cover the file
  formats but not the plugin protocol.
* **G4 — Sound Factory slot replacement.** Writing `.wem` into an existing pack slot is an
  external Sound Factory operation; we build and inspect AKPK ourselves.
* **G5 — Byte parity.** The source's pure-Python DXT5 encoder is not reproduced; our output
  is validated structurally (format/dims/mips/size), not byte-identical to theirs.

## 8. Hand-off

No owner action is required for this item. The lead can review and mark the queue item done.

**Next step (owner):** none needed; optionally ask for a future slice on the GFX layout
composer or the TRIBUTE job/export protocol.
