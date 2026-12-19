# RECON — `mediaimporter-v1-1-0`

**Worker:** W11  
**Date:** 2026-11-09 (America/New_York)  
**Item:** `MediaImporter v1.1.0` (T0, `port-from-source`)  
**Input (read-only):** `D:\Addons-Torip\decompile\MediaImporter_v1.1.0\MediaImporter_v1.1.0\`  
**Output:** `addons/mediaimporter-v1-1-0/`  
**Evidence:** `.local/addons-analysis/mediaimporter-v1-1-0/` (input hashes, CLI demo, test output)

---

## 1. Measured inventory (2026-11-09)

| Fact | Value |
|---|---|
| Files | 1,896 |
| Bytes | 372,086,524 |
| `.py` | 1,524 (mostly the bundled CPython 3.12 runtime) |
| `.pyd` / `.pyi` | 72 / 104 |
| `.exe` / `.dll` | 15 / 12 |
| `.dlp` | 1 (`ArenaMusic.dlp`) |
| `.zip` | 1 (`python312.zip`) |
| Installer | `install.ps1`, `installer_common.ps1`, `Install Media Importer.bat`, `INSTALL.txt` |

Top level:

```
MusicImporter/
  program/
    mi/                 25-module Python engine (the readable source)
    runtime/deno/deno.exe
    runtime/ffmpeg/ffmpeg.exe
    README.txt
  runtimes/win-x64/     deno.exe, ffmpeg.exe
  ArenaMusic.dlp
  Microsoft.Web.WebView2.Core.dll, Microsoft.Web.WebView2.Wpf.dll
  MusicImporter.TributePlugin.dll, .deps.json, plugin.json
```

## 2. Classification

| Part | Class | Disposition |
|---|---|---|
| `program/mi/*.py` (25 modules) | readable Python source | **read** — this is the capability evidence |
| `MusicImporter.TributePlugin.dll` | .NET assembly (TRIBUTE plugin/GUI) | **not needed** for the conversion contract; GUI/installer declined |
| `ArenaMusic.dlp` | Tribute plugin container (arena music playback) | **declined** — runtime plugin, not a format we need |
| `Microsoft.Web.WebView2.*.dll` | third-party UI dependency | **declined** — never shipped |
| bundled `python.exe`, `ffmpeg.exe`, `deno.exe`, `.pyd`, `python312.zip` | runtime/binaries | **declined** — never shipped; we use system ffmpeg and our own tools |
| `install.ps1` / `installer_common.ps1` / `.bat` | installer | **declined** — no installer capability |

The Python source was sufficient: no decompilation of the .NET assembly was required. The
assembly only hosts the TRIBUTE panel and the job/export hand-off; the conversion contracts
live in `dds.py`, `bink.py`, `gfx.py`, `gfxbuild.py`, `media.py`, `pack.py`, `tribute.py`,
`pipeline.py` and `config.py`.

## 3. Dependencies named by the source

* `ffmpeg` — probe/decode/encode (bundled copy; we use the system one).
* `yt-dlp` — downloads (not bundled; the source shells out to it).
* `Sound Factory` (`SoundFactory.exe`) — writes `.wem` into `Custom_Music.pck` slots.
* `Wwise` (Sound Factory's console) — Opus conversion (we already own `build-wem.js`).
* `RAD Video Tools` (`radvideo64.exe`) — Bink encoder for GFX. **Licensed external codec.**
* TRIBUTE Remastered — plugin host, music list/soundtrack, GFX list.

## 4. What the product does (from `INSTALL.txt` / `README.txt`)

Three pipelines:

1. **Music** — links/files → download → loudness → 48 kHz stereo WAV → Wwise Opus `.wem` →
   Sound Factory slot in `sound\Custom_Music.pck` → TRIBUTE music list + soundtrack + cover.
2. **GFX** — video/image → cut/animation → layout on the six GFX templates → Bink 1 `.bk2` in
   `<TRIBUTE>\BakeMe_GFX\Movies\<name>\<Piece>.bk2` → TRIBUTE GFX list + wrestler assignment.
3. **Arena Music** — a `.dlp` game plugin plus playlists; plays custom songs in matches.

## 5. Prior knowledge

No prior addon item covered media import. Existing Aurora tools that already own parts of
the pipeline were found by targeted search (`animation/tools`): `build-wem.js`,
`build-music-pck.js`, `edit-2k25-music-list.js`, `append-movie-gfx-records.js`,
`jewel-dds.js`, `texture-2k26.js`, and the bundled `umbrella-app/app/tools/texconv/texconv.exe`.
The gap is the **contract layer** (dimensions, formats, placement, hashes) and a validator,
not the codecs.

## 6. Input hashes

Full hash list: `.local/addons-analysis/mediaimporter-v1-1-0/input-hashes.txt`.
Nothing under the input folder was written, moved or deleted.
