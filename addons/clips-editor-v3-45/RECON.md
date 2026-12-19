# RECON — `clips-editor-v3-45`

**Item:** Clips Editor v3.45 (native Qt application, T3)
**Input (read-only):** `D:\Addons-Torip\decompile\Clips Editor v3.45\` — 44 files, 21 binaries, 20 DLLs, 23 `.qm`
**Recon date:** 2026-11-09/10 (America/New_York)
**Worker:** W5
**Evidence:** `.local/addons-analysis/clips-editor-v3-45/` (Ghidra export, PE dump, string dump, hash list, analysis scripts)

## 1. Contents and hashes

44 files, 48,099,584 bytes. Full SHA-256 list in
`.local/addons-analysis/clips-editor-v3-45/input-hashes.txt`.

| Group | Count | Notes |
|---|---:|---|
| `Clips Editor.exe` | 1 | 12,354,560 B, SHA-256 `D4F5DE22BF0FC82F1AF95FD6EDEB84A105462BE19015E92AE3DBE842D9D845B6` |
| Qt5 DLLs | 6 | Qt5Core, Qt5Gui, Qt5Widgets, Qt5Svg, Qt5WinExtras, D3Dcompiler_47 |
| Qt platform/style/image/icon plugins | 14 | `platforms/qwindows.dll`, `styles/qwindowsvistastyle.dll`, `imageformats/*`, `iconengines/qsvgicon.dll` |
| `libEGL.dll`, `libGLESv2.dll` | 2 | Qt OpenGL runtime |
| `translations/*.qm` | 23 | Qt locale catalogs (declined, UI-only) |

No `.pdb`, no export directory, no resources other than the Qt manifest/resources.

## 2. PE facts (`Clips Editor.exe`)

| Field | Value |
|---|---|
| Machine / subsystem | x64 / Windows GUI |
| Image base / entry | `0x140000000` / `0x140088FC0` (CRT startup) |
| Sections | `.text` 0x8DE47, `.rdata` 0xB0513E, `.data` 0x4DD0, `.pdata`, `.rsrc`, `.reloc` |
| Imports | KERNEL32, USER32, GDI32, SHELL32, Qt5Widgets (792 fns), Qt5Gui, Qt5Core, Qt5Svg, Qt5WinExtras, MSVCP140, VCRUNTIME140/140_1, api-ms-win-crt-* |
| Exports | none |
| Version string | `Release Build v3.45.1.6.8573` (ASCII at file `0x98D48`) |

The `.rdata` section is 11.5 MB: it holds the compiled Qt resources (icons, `.qss`
stylesheets, GLSL shaders) and the app's own string table.

## 3. Real entry point and module map

The PE entry point is only the MSVC CRT startup. The application `main` is
**`FUN_1400384d0` @ `0x1400384d0`** (Ghidra, 1335 B): it constructs
`QApplication`, sets organization/application name (`ClipsEditor_Fred` /
`ClipsEditor`), constructs the main window via `FUN_14003c950`, opens any `.clips`
path passed on the command line, then runs `QApplication::exec()`.

RTTI typeinfo names in `.data` name the app's own classes: `ClipsEditor`,
`ClipsEditorUI`, `ClipsDataModel`, `ClipOpenDelegate`.

| Module | Function | Address | Role |
|---|---|---|---|
| `main` | `FUN_1400384d0` | `0x1400384d0` | Qt bootstrap, CLI open |
| `ClipsEditor` (main window + UI) | `FUN_14003c950` | `0x14003c950` | window, menus, dialogs, handlers |
| `ClipsEditorUI` | generated UI vtable | — | form layout |
| `ClipsDataModel` | `FUN_140023350` | `0x140023350` | load `.clips` into the 200-byte record model |
| `ClipOpenDelegate` | — | — | list delegate |
| Container reader | `FUN_140019640` | `0x140019640` | `.clips` header + record table |
| Container writer | `FUN_140027810` | `0x140027810` | `.clips` save |
| Record reader | `FUN_140002350` | `0x140002350` | one record header + sections |
| Record writer | `FUN_140025770` | `0x140025770` | one record serialize |
| Group90 track decoder | `FUN_140003480` / `FUN_140003320` | — | bone transforms |
| Group90 scalar decoder | `FUN_140003030` | `0x140003030` | extra/shape-key channels |
| Timing-group parser | `FUN_140002da0` / `FUN_1400041e0` | — | keyframe schedule |
| Slice writer (`.cspc`) | `FUN_140034730` | `0x140034730` | frame-range export |
| Slice parser / splice / rebuild | `FUN_140031cb0` | `0x140031cb0` | 10,866 B core |
| Root-motion align | `FUN_1400043f0` | `0x1400043f0` | subtract root transform |
| Add / Inject / Remove handlers | `FUN_140048190` / `FUN_140049b60` / `FUN_14004b760` | — | model edits |
| Export handler | `FUN_140048c90` | `0x140048c90` | `.clip` export |
| Config read / write | `FUN_14001d7b0` / `FUN_14001e2b0` | — | `%APPDATA%\ClipsEditor\clips_editor_config.txt` |
| Oodle decompress wrapper | `FUN_14003ed30` | `0x14003ed30` | dynamic `oo2core_9_win64.dll` |

## 4. Features observed in the binary

* Open / save `.clips` (multi-record container).
* Add clip(s) from `.clip`; remove clip(s); inject clip(s) matched by record id.
* Export clip(s) as `.clip` (single raw record).
* Clip info panel: Clip Hash (record id), Clip ID (u16), FPS, Bone Count,
  Shape Key Count, Keyframe Count.
* Slice a clip by inclusive frame range to `.cspc`; import `.cspc` slices.
* Splice slices into a clip with three modes: **Append (no align)**,
  **Append + Align Root** (default), **Crossfade (blend)**.
* Root-motion alignment/removal on the decoded bone tracks.
* 3D OpenGL preview: skinned mesh, 209-bone uniform array, per-actor visibility,
  skin recolor, GLSL 330 shaders.
* Animation-directory browser: locates `ratanim.adefs` / `wwe.adefs` under
  `AnimSystem` and decompresses them with Oodle.
* Config dialog: baking directory, game directory; `QSettings` key `recentDir`.

## 5. String evidence (minimal quotes)

The app's own strings confirm the feature set: `Clips Editor`,
`Release Build v3.45.1.6.8573`, `File is invalid Clips container.`,
`Clip Hash: `, `Clip ID: `, `Frames Per Second: `, `Bone Count: `,
`Shape Key Count: `, `Keyframe Count: `, `Clip Slice (*.cspc)`,
`Not a Valid Clip Slice!.`, `Begin frame must be less than or equal to End frame.`,
`Append (no align)`, `Append + Align Root`, `Crossfade (blend)`,
`Failed to Rebuild Frames!.`, `Multi-file injection uses hashes to find and update the corresponding clip(s).`,
`clips_editor_config.txt`, `baking_directory`, `game_directory`,
`oo2core_9_win64.dll`, `OodleLZ_Decompress`.

These are behaviour labels only; no string, resource, icon or translation is
reproduced in our implementation.

## 6. Tooling reused

* `animation/tools/clips-layout.js` — container parse/build, FNV-1a64 name id.
* `animation/tools/clips-tool.js` — `list/validate/extract/inject/rebuild/patch-group90/compare`.
* `animation/tools/clips-codec/*` — full Group90 decode/encode, timing groups,
  entropy modes, retime, splice, descriptor fitting.
* `animation/tools/clips-native-inspect.js` — read-only native decoder mirror.
* `animation/tools/adefs-file.js`, `adefs-payload.js` — Oodle `.adefs` reading.

No prior Aurora work implements the `.cspc` slice container, the align-root /
crossfade splice modes, or a root-motion writer.
