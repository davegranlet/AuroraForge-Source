# PROVENANCE — `mediaimporter-v1-1-0`

**Worker:** W11  
**Date:** 2026-11-09 (America/New_York)  
**Item:** `MediaImporter v1.1.0` (T0, `port-from-source`)  
**Input (read-only):** `D:\Addons-Torip\decompile\MediaImporter_v1.1.0\MediaImporter_v1.1.0\`

---

## 1. What was read

| Path | How | SHA-256 (first 12) |
|---|---|---|
| `MusicImporter/program/README.txt` | full read (behaviour, limits, file list) | — |
| `INSTALL.txt` | full read (three pipelines, dependencies, use) | `4C7816CEB66B` |
| `MusicImporter/program/mi/dds.py` | full read — DDS header/DXT5 contract | `E95EC5C2F0EB0` |
| `MusicImporter/program/mi/bink.py` | full read — Bink header layout, RAD encoder boundary | `F471CF3E1AE8` |
| `MusicImporter/program/mi/gfx.py` | full read — pieces, path rule, FNV id, RAD command | `A9F3734FAC0F` |
| `MusicImporter/program/mi/gfxbuild.py` | full read — layout sizes, regions, sabers | `75564E37D94B` |
| `MusicImporter/program/mi/media.py` | probe, `image_rgba`, GFX_PRESETS, extensions | `16AA3B04769E7` |
| `MusicImporter/program/mi/pipeline.py` | full read — WAV/Wwise/cover path | `CA2CBB25C74D` |
| `MusicImporter/program/mi/pack.py` | full read — AKPK slot/id rule, placeholder | `4033A6F66F13` |
| `MusicImporter/program/mi/tribute.py` | full read — cover name/hash, job hand-off | `ED7D9CE3EE1F` |
| `MusicImporter/program/mi/config.py` | settings and folder discovery | `EBE8918F4F25` |
| `MusicImporter/program/mi/tools.py` | external-tool runner behaviour | `0E46FD3DCF27` |
| `MusicImporter/plugin.json`, `MusicImporter.TributePlugin.dll`, `ArenaMusic.dlp` | hashed and classified only; **not decompiled** | `B7118FC4AD83`, `4BAA84CD0C58`, `956B680DE60A` |
| `install.ps1`, `installer_common.ps1`, `Install Media Importer.bat` | hashed; installer behaviour taken from `INSTALL.txt` | — |

Full hash list: `.local/addons-analysis/mediaimporter-v1-1-0/input-hashes.txt`.

Nothing under the input folder was written, moved or deleted. The .NET assembly was **not**
decompiled: the conversion contracts are fully specified by the readable Python engine, so no
disassembly was needed.

## 2. What was learned

Written up in `SPEC.md`:

1. **Album art** is a 512 × 512 DXT5 (BC3) DDS with one mip level (262,144-byte payload,
   262,272-byte file), produced from a fit-and-cropped image.
2. **Custom music slots**: AKPK file id `1080000000 + N` is slot `N`, which plays as music id
   `3000 + N`; a slot ≤ 4096 bytes is the stock placeholder. Cover name `mi_<id>`, asset path
   `ui/assets/jukebox/album_art/mi_<id>.tex`, hash = FNV-1a64 of the lower-case path.
3. **GFX pieces**: Titantron 2048×1024, Stage 2048×2048, Apron 660×240, Banner 2048×64,
   Barricade 3174×120, Nameplate 1920×1080; all 30 fps; Nameplate does not loop.
4. **GFX placement**: `BakeMe_GFX\Movies\<safe name>\<Piece>.bk2`; the game id is FNV-1a64 of
   the lower-case forward-slash relative path.
5. **Bink header** layout (`BIK`/`KB2` + revision, then file size, frames, max frame, frames,
   width, height, fps num/den, flags, audio tracks; alpha = `0x100000`).
6. **Licensed boundaries**: Bink encoding needs RAD Video Tools; Wwise authoring needs Wwise.
   Aurora already owns the Opus WEM muxer (`build-wem.js`) and the AKPK builder
   (`build-music-pck.js`), so only the contract layer was missing.

## 3. What was written

Our own:

* `src/mediaimporter_contract.py` — a from-scratch planner, image→DDS wrapper and validator.
  It uses the repository's existing `texconv.exe` for the BC3 encode and shells out to
  `animation/tools/build-music-pck.js --inspect` for AKPK. It contains no code from the
  input set.
* `tests/test_contract.py` — 15 offline tests with synthetic fixtures (a hand-written TGA,
  a hand-built DDS header, a hand-built Bink header, and a package built by our own tool).
* `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`.

## 4. Statement on copying

* **No `.py`, `.pyd`, `.dll`, `.exe`, `.dlp`, `.zip`, `.dds`, `.bk2`, `.wem`, `.pck` or other
  binary/asset from the input set was copied anywhere.** The tests never read the input set.
* No source function, docstring, UI string, icon, translation or error message is reproduced.
  The format facts in `SPEC.md` are restated in our own words and cross-checked against
  Aurora's own readers (`tdb.js`, `dds-meta.js`, `texture-2k26.js`, `build-music-pck.js`).
* The source's pure-Python DXT5 encoder was **not** ported; the BC3 encode is done by the
  repository's existing DirectXTex `texconv.exe`, and the output is validated structurally.
* The bundled Python runtime, ffmpeg, deno, WebView2 DLLs, `ArenaMusic.dlp` and the TRIBUTE
  plugin DLL are neither used at runtime nor shipped.
* No DRM, payment or anti-cheat bypass is implemented; nothing here touches the game,
  `mods`, `sound`, the live CAK slot, or the network.
