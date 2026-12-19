# SPEC — external media import contract

**Item:** `mediaimporter-v1-1-0`  
**Spec author:** W11, 2026-11-09  
**Evidence:** the readable Python engine, the two READMEs, `INSTALL.txt`, and measurements of
the formats (see `RECON.md` / `PROVENANCE.md`). This is our own restatement of observed
behaviour, not a transcription of their code.

---

## 1. Scope

MediaImporter v1.1.0 imports **music**, **GFX video** and **arena music** into WWE 2K26.
Only the first two carry a provable format/placement contract that Aurora can own without
their GUI, installer or bundled binaries:

* **Music**: audio → Wwise Opus `.wem` → `Custom_Music.pck` slot → music list row + album art.
* **GFX**: video/image → Bink `.bk2` at a fixed piece size → `BakeMe_GFX\Movies\<name>\` →
  GFX list row.

Aurora already owns the codecs and containers around both pipelines (`build-wem.js`,
`build-music-pck.js`, `edit-2k25-music-list.js`, `append-movie-gfx-records.js`,
`jewel-dds.js`, `texture-2k26.js`). The missing layer is the **contract**: exact dimensions,
formats, mip counts, frame rates, path rules and hashes, plus a validator that refuses
inputs which do not satisfy them. This SPEC defines that layer.

## 2. Album-art DDS contract (implemented)

The soundtrack's album art is a **512 × 512 DXT5 (BC3) DDS with one mip level**.

| Field | Value |
|---|---|
| Magic | `DDS ` (`0x20534444`) |
| Header | 124 bytes after the magic (128 bytes total for a legacy-fourCC file) |
| Width × height | 512 × 512 |
| Pixel format | legacy fourCC `DXT5` (`DDPF_FOURCC`), block size 16 bytes per 4×4 block |
| Mip levels | 1 |
| Payload | `ceil(512/4) × ceil(512/4) × 16` = **262,144** bytes |
| File size | `128 + 262,144` = **262,272** bytes |

Source image handling: the picture is decoded with ffmpeg and **fit-and-cropped** to
512 × 512 (`scale=512:512:force_original_aspect_ratio=increase,crop=512:512`), then encoded
to BC3. The block encoder is Microsoft DirectXTex `texconv.exe` — the same tool
`animation/tools/jewel-dds.js` already uses. The source's own pure-Python DXT5 encoder is
**not** copied; only the structural contract is reproduced.

Validation rules (all must hold):

1. Magic and header size are exact.
2. Width/height are 512/512, depth is 1.
3. fourCC is `DXT5` and the pixel-format flags mark a fourCC.
4. Mip count is exactly 1 (the `DDSD_MIPMAPCOUNT` flag is *not* required for a single level).
5. Payload length is exactly 262,144 bytes and the file is exactly 262,272 bytes.
6. If the linear-size field is non-zero it must equal the payload length.

## 3. Music placement contract (implemented)

`sound\Custom_Music.pck` is a Wwise **AKPK** package. Its stream table holds one entry per
slot; the entry's file id and the in-game music id are related by fixed bases:

| Rule | Value |
|---|---|
| Slot `N` WEM source id | `1080000000 + N` |
| Slot `N` music id | `3000 + N` |
| Empty-slot placeholder | size ≤ 4096 bytes |
| Album-art cover name | `mi_<music id>` |
| Album-art asset path | `ui/assets/jukebox/album_art/mi_<music id>.tex` |
| Album-art asset hash | FNV-1a64 of the lower-case asset path |

The AKPK container itself is already read by `animation/tools/build-music-pck.js --inspect`;
the wrapper in `src/mediaimporter_contract.py` reuses it and adds the slot→music-id and
placeholder rules. No second AKPK parser is written.

## 4. GFX contract (placement + validation implemented; encoding declined)

### 4.1 Pieces

| Piece | Width × height | FPS | Loops |
|---|---|---|---|
| Titantron | 2048 × 1024 | 30 | yes |
| Stage | 2048 × 2048 | 30 | yes |
| Apron | 660 × 240 | 30 | yes |
| Banner | 2048 × 64 | 30 | yes |
| Barricade | 3174 × 120 | 30 | yes |
| Nameplate | 1920 × 1080 | 30 | **no** (plays once) |

### 4.2 Path and id

* File location: `<TRIBUTE>\BakeMe_GFX\Movies\<safe name>\<Piece>.bk2`.
* Relative path used for the id: `Movies/<safe name>/<Piece>.bk2` with forward slashes.
* The game's video id is **FNV-1a64 of the lower-case relative path**.
* Safe-name rule: characters `<>:"/\|?*` become spaces, leading/trailing spaces and dots are
  trimmed, whitespace runs collapse to one space, the result is capped at 60 characters, and
  an empty result becomes `GFX`.

### 4.3 Bink header (read-only)

`.bk2` files may be Bink 1 (`BIK` + revision) or Bink 2 (`KB2` + revision). The first 44
bytes are:

| Offset | Type | Meaning |
|---|---|---|
| 0 | 4 bytes | magic (`BIK`/`KB2` + revision char) |
| 4 | u32 | file size |
| 8 | u32 | frame count |
| 12 | u32 | max frame size |
| 16 | u32 | frame count (repeated) |
| 20 | u32 | width |
| 24 | u32 | height |
| 28 | u32 | fps numerator |
| 32 | u32 | fps denominator |
| 36 | u32 | flags (bit `0x100000` = alpha) |
| 40 | u32 | audio track count |

Validation: width/height must equal the piece's contract, fps must be 30 ± 0.5, and the
header file size may not exceed the bytes present.

### 4.4 Encoding — declined

Bink encoding is done by **RAD Video Tools** (`radvideo64.exe binkc …`), a licensed external
codec that is not ours. This item stops at header/layout validation and does not invoke,
bundle or reimplement it. The GFX layout geometry (screen regions, saber strips, tiling) is
documented here only to the extent needed to state the output size; the region composer is
not part of this slice.

## 5. Audio — existing capability

The source converts audio to 48 kHz stereo WAV and then to Wwise Opus `.wem`. Aurora already
owns `animation/tools/build-wem.js` (ffmpeg → Opus packets → WEM container) and
`animation/tools/build-music-pck.js` (AKPK). No new audio codec is needed and none is
implemented here.

## 6. Failure modes

* Missing `texconv`/`ffmpeg` → the converter reports the tool it needs; tests skip cleanly.
* Missing RAD Video Tools → GFX encoding is not attempted; validation still works.
* A DDS with the wrong fourCC, dimensions, mip count or truncated payload is refused with a
  specific error.
* A Bink header with the wrong piece dimensions or fps is refused.
* A music id below 3000, or a slot below 0, is refused.
* The input folder is never written; all outputs go to a caller-chosen path.

## 7. What Aurora does instead

* One Python contract module + CLI (`src/mediaimporter_contract.py`) that plans, converts and
  validates; no GUI, no installer, no bundled binaries or media.
* Reuses the repository's existing tools: `texconv.exe` for BC3, `build-music-pck.js` for
  AKPK, `build-wem.js`/`edit-2k25-music-list.js`/`append-movie-gfx-records.js` for the rest
  of the pipeline.
* Stops at validation for licensed codecs (Bink/RAD, Wwise-authoring).
