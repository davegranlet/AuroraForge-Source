# Static inventory: `D:\release-tests\tools\extracted`

Date: 2026-11-01 (America/New_York)

## Scope and evidence boundary

This report inventories the complete supplied folder without executing unknown binaries. It uses recursive file enumeration, extension and size analysis, PE version resources, readable documentation/source/configuration, ZIP member listings, and printable binary strings. Runtime behavior is not claimed unless the package's own documentation states it. The source folder remained read-only.

The supplied tree contains **2,881 files**, **6,035,773,656 bytes**, and **33 top-level packages**. A SHA-256 manifest covering all **1,209 executable, library, script, configuration, documentation, and archive files** is stored beside this report as `EXTRACTED-TOOLS-STATIC-MANIFEST.csv`.

Most folders are content packs, not authoring tools. The true tool families are Clips Editor, Director Hub, DISCOVERY Arena Toolkit, DISCOVERY Blender plugins, Havok Blender Addon, Prop Profile Generator, Quick-Port, SoundFactory, Tribute Moveset Converter, and several runtime plugins. The animation, arena, prop, commentary, voiceover, match-type, and motion folders are valuable compatibility fixtures but should not be represented as editors.

## Primary authoring and runtime tools

| Package | Static identity and observable operations | Inputs / outputs | Dependencies | AuroraForge disposition |
| --- | --- | --- | --- | --- |
| Clips Editor v3.45 | Native Qt 5/OpenGL application. Strings expose CLIPS container open/save, clip list/search by ID/hash, clip metadata, FPS/bone/keyframe counts, frame stepping and preview, add/remove, export/import, slice export/import/splicing, single or multi-file hash-based injection, frame rebuild, and ADefs/event export/injection. | `.clips`, clip slices, definition/event data (`wwe.adefs` string is present) | Qt5Core/Gui/Widgets/Svg/WinExtras, OpenGL/ANGLE | Aurora already has CLIPS codecs/builders/replacers. Build an Aurora Clips Editor UI on those codecs; use this binary only as an independent comparison oracle. Do not bundle it. |
| DirectorHub 1.2 Hotfix | WWE 2K26 build 25071347 runtime camera/capture plugin. README confirms regular entrances, CAE, matches, winning motions, Highlight Reel, freecam, HUD hiding, motion pause, screenshots, configurable keys, saved camera presets, preset cycling, and scoped 60-FPS handling. | CakeHook `.dlp` or Simple ASI `.asi`; INI preferences; screenshots | CakeHook or Ultimate ASI Loader 9.7.0 | Aurora can make this work as an optional externally supplied addon through loader/plugin installation, but build/version validation is mandatory. An Aurora-owned replacement needs current-build camera, HUD, time-scale and screenshot hooks plus preset persistence. |
| DISCOVERY Quality of Life Skip | `NoIntroNews.asi`; documentation says it skips intro/news behavior and is installed in the game's `scripts` folder. | Runtime ASI | Compatible ASI loader | Support as an external addon with hash/version reporting. An Aurora-owned equivalent requires a small current-build startup-state hook; do not assume compatibility after game updates. |
| DISCOVERY Arena Toolkit 4.0 | Blender 5.0.1 addon. ZIP contains Python plus `Meta.Blender.dll` and `Particle.Blender.dll`. Documentation and source expose lighting import/create/edit/export, light presets and mirroring, WWE `.inst` crowd import/export plus EA XML import, particle-set and arena-scene JSFB import/export, scene layers, model/material/collision/physics references, transforms, trons/channels, lighting/particles/audience, stadium spotlights, and ring/floor/entrance guides. | `.jsfb`, `.inst`, EA `.xml`, `.obj`, `.pkfx`; exports scene/particle JSFB and WWE crowd INST | Blender 5.0.1; bundled .NET bridge assemblies | Major clean-room Aurora parity target. Existing Aurora format/profile code is insufficient for full scene/light/particle/INST parity. Implement documented schemas and Blender UI using Aurora-owned code; retain this addon as reference only unless licensing permits direct use. |
| DISCOVERY DOR Plugin | Five readable Blender Python modules. Implements Day of Reckoning 1/2 YMG import/export, TEX/YCg helpers, armature/weight/material creation, DOR1 face profiles and lighting presets, DOR2-to-DOR1 mouth/face retargeting, texture/mod export, and TEV-style material preview. | `.ymg`, associated texture/YCg data, Blender meshes/armatures/materials | Blender Python | Not a WWE 2K26 editor, but reusable product-scope inspiration. Keep separate from the 2K26 tool hub unless Aurora explicitly supports GameCube DOR formats. |
| DISCOVERY YCL Plugin | Blender addon wrapper plus compiled `ycl_native.pyd`. Static interface indicates YCL import/export support; implementation is mostly native and not inspectable from the Python wrapper alone. | `.ycl` | Blender/Python ABI matching the Pyd build | Aurora currently has YCL fixtures but no proven general YCL codec. Either interoperate with an installed compatible plugin or implement a clean-room reader/writer from corpus comparisons and round-trip tests. |
| Havok Blender Addon v3.0.9 | Readable Blender Python wrapper around `hkLib.dll`; modules provide HKT import, collision/shape handling and HKT export. A `customCollision.bin` fixture is included. | `.hkt`, Blender collision objects | Blender; native `hkLib.dll` | Offer optional external-plugin discovery first. Aurora-owned parity requires an audited Havok serialization layer and legal distribution review; do not silently redistribute the native DLL. |
| Prop Profile Generator 2K26 v1.3 | Blender addon with full Python source and asset catalog. Loads/spawns prop models, provides ring/EC/HIAC/ramp/placed-prop snapping, line and wheel placement tools, selection/unlist/general operations, UI catalog/properties, and profile export. Includes 61 OBJ, 31 GLB and prop metadata/assets. | Blender objects and prop catalog; exports prop profile data | Blender | High-priority Aurora Blender companion. Aurora has profile-text encoding but needs the complete visual placement, snapping, catalog and exporter workflow. Reimplement with Aurora-owned source and test against `.propmaps`/profile fixtures. Do not bundle supplied models without explicit rights. |
| Quick-Port by Vynx.dev | Single Blender Python addon. Static source exposes body and mouth preparation, skeleton selection/storage, armature modifier/parenting, PWM heat-seek and weight transfer, attire/hair/Lambert quick-port steps, AP constraint retargeting, manual tools and update checks. | Blender meshes, armatures, vertex groups | Blender and named PWM operators/workflows | The included license permits personal use but forbids redistribution/modification/publication. Do not copy or bundle it. Build an independent Aurora Quick-Port addon implementing equivalent user outcomes from Blender APIs and Aurora skeleton maps, with separate tests. |
| SoundFactory 1.07 | .NET 8/Avalonia application (`SoundFactory.dll`) described internally as a game-audio/custom-music tool. Static metadata exposes PCK/BNK browsing, extraction/replacement, playback/preview, file-ID/name recovery, codec detection, WEM decode, WAV/MP3/OGG conversion, Wwise-assisted and legacy WEM generation, PCK creation/add-slot, BNK HIRC patching, custom music/MusicList/BnkPckData operations, titantron cache/audio association, profiles, transcription and YouTube/LLM-related optional services. Data contains WWE 2K18/19/21/24/25/26 profiles and legacy Wwise templates. | `.pck`, `.bnk`, `.wem`, WAV/MP3/OGG/AIFF, MusicList/WwiseIds/BnkPckData JSFB, legacy PAC audio | .NET 8, Avalonia, NAudio, ManagedBass, Concentus, NVorbis, LibVLC/vgmstream, optional Wwise, Whisper | Aurora Audio Studio already builds WEM/PCK/MusicList/CustomMusic CAK. Missing parity is general PCK/BNK browsing, replacement, HIRC patching, robust decode/playback, name recovery and richer profiles. Implement those in Aurora-owned services; vgmstream can be an explicitly licensed optional decoder if notices/source obligations are satisfied. |
| Tribute Moveset Converter | Native C++ application. README says it batch-converts `.moveset25` files in its directory to JSON. Strings expose nlohmann JSON, `moveset.json`, signatures, finishers, catching finishers, mixed-tag finishers and table finishers. One sample `.moveset25` is included. | `.moveset25` -> JSON in `Output` | MSVC runtime | Build an Aurora parser by differential/static format analysis against the included sample and known profile schema. Do not wrap this executable as the production implementation. |
| Tribute Infinite Finishers 2K26 V4 | Small native process-memory utility. Strings show it waits for `WWE2K26`, opens the process and locks Player 1 finishers at `3.0`. PDB path identifies an internal `WWE_MemEditing_Tests` project. | Live WWE2K26 process memory | Current executable layout/permissions | Treat as a runtime cheat/plugin, not an editor. Aurora-owned version should be an optional loader addon with build signatures, fail-closed addressing and clear offline-only labeling. |
| Tribute Squash Match 26 v2.0 / v2.1 | CakeHook `.dlp` plugins with extensive INI configuration. Squash session/cooldown, opponent list, health thresholds, finisher/signature/payback control, up to eight extra slots, hot reload/hotkeys and configurable on-screen timer are documented. v2.1 changes the extras interval from 50ms to 250ms. | `.dlp`, INI, wrestler-ID text list | CakeHook/current build | External addon compatibility can be supported now through loader packaging. Aurora parity requires a build-safe gameplay-state plugin; configuration schema can be independently reproduced. |
| Restored Commentary plugin | `WEngine.DataCtrl.Link.dlp` plus CommentaryList JSFB and very large PCK payloads. This is a runtime/data package, not a general commentary editor. | `.dlp`, `.jsfb`, `.pck` | DataCtrl.Link/CakeHook ecosystem | Use as a fixture to extend Aurora Audio Studio with commentary registration/PCK profiles. Never redistribute supplied commentary audio without rights. |

## Content and compatibility packages

| Top-level package | Contents and observed purpose | Useful AuroraForge test target |
| --- | --- | --- |
| Animation pack #1 2K26 | 23 CLIPS, 24 ADefs, 26 JSFB | Bulk animation payload import, dependency scan, registration and collision testing. |
| Animation pack #2 2K26 | 30 CLIPS, 30 ADefs, 37 JSFB plus textures/prop assets | Animation-plus-prop dependency import. |
| Animation pack #3 2K26 | 35 CLIPS, 35 ADefs, 36 JSFB, prop assets/YCL | Animation, prop, YCL and presentation dependency import. |
| Animation pack #4 2K26 | 35 CLIPS, 35 ADefs, 37 JSFB plus textures/material assets | Animation and full prop/material dependency import. |
| Animation Packs Port | 94 CLIPS, 92 ADefs, 94 JSFB plus 71 DDS and model/material assets | Large cross-package import/collision corpus. |
| Gorilla Modding Animations Pack 2 | Five entrances, props, native-path payload, IDs 856/864/905/907/908, copy/backup/restore scripts and prop registration metadata | Best fixture for an Aurora “Import Prepared Motion Pack” workflow: inspect IDs, back up, merge payload, register props/entrances, audit and bake. Do not copy its assets into Aurora releases. |
| Hidden Arenas Unlocked | Seven `.arenaprofile` files and a tiny arena patch ZIP | Arena-profile import/parser fixture. |
| Jeff Hardy Painted Chair | Prop model/material/textures/HKT and `.propmaps` | Prop profile and asset dependency fixture. |
| Justin Roberts Project | `ra_1.pck` replacement | Announcer PCK inspection/replacement fixture; not an editor. |
| Lyra Valkyria 24 / Seth Rollins 22 restored entrance | Single JSFB registration/presentation payload | Registration diff fixture. |
| Realistic Tables | Table prop MCD/MTLS/DDS/HKT/YCL and JSFB | Prop/YCL/Havok dependency fixture. |
| Restored Entrance Motions | Single JSFB payload | Registration diff fixture. |
| Restored Entrance Props V2 | ADefs, prop assets and `.propmaps` | Entrance-prop dependency fixture. |
| New Match Types / Unlocked Match Types | MatchCreator-style JSFB payloads; README names I Quit HIAC/Underground variants and hidden Underground match types | Match-type table diff and focused editor fixture. |
| Tribute New Motions Mod | 25 CLIPS, 25 ADefs, 36 JSFB | Prepared motion package importer fixture. |
| Tribute Voiceover Mod | ADefs, CLIPS, JSON, WEM, PCK and `.move` package | Move-voiceover/audio event dependency fixture. |
| Restored Commentary sound package | Three PCKs totaling about 3.9 GB | Read-only PCK stress corpus. |

## Primary binary hashes

The complete list is in the CSV manifest. High-value entry points are:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `Clips Editor.exe` | 12,354,560 | `D4F5DE22BF0FC82F1AF95FD6EDEB84A105462BE19015E92AE3DBE842D9D845B6` |
| `DirectorHub.dlp` | 1,034,240 | `C96BA2314C8ED2035F2FD33729816FCC7B1090D18202A99D1CF78F45E50616B8` |
| `DirectorHub.asi` | 1,044,992 | `12526C4D65E28BC9BE63FCA989507AD3E03B5A08EF30EE3757B6D37F003D78E5` |
| `NoIntroNews.asi` | 162,304 | `FD1274AC96A83506836761998D2EB95A2C9BEC47C6620C9EBB5612CCD39F9ABA` |
| `DISCOVERY_Arena_Toolkit_4.0_Install.zip` | 3,898,500 | `93358A45A7FBD91389AA1140B9BB9340AF7DC894A29888D0EE378EA37AEB2F57` |
| `ycl_native.pyd` | 2,899,968 | `ADECE70988535C0CA1FA14236B42F49D55F41B2B0E40E2410F2255F6FAD7313A` |
| `hkLib.dll` | 591,872 | `41219D222B068FB0E6DD57C2D63E35C3EB07D3A21483B658DFDD75643E2B3CEB` |
| `vynx_2k26_quick_port.py` | 54,154 | `D427D6A0185EECD8B8C4E485DC5FE05C758E2295E31208B3C406A5807650DDB9` |
| `SoundFactory.exe` | 252,416 | `522DE2B68E1CF5241E0D858097FF776245A7B7AA8296E88645E38E3E430D042A` |
| `SoundFactory.dll` | 3,514,880 | `9B61EE36783B0EE8208DB4DCBFD461BD1433FBF62314D2F17BD6EE6D17AAAA71` |
| `TributeMovesetConverter.exe` | 167,936 | `55B820B908939313AAF0F7F88C1E7F13E8AA387A9714DBA73B8C26FEF37E6A30` |
| `TRIBUTE INFINITE FINISHER 2K26.exe` | 34,304 | `BCCD512C9400507285F6BFBC4DBC9CD5BA5AF05D20A8E37F14A0DFF19018F12D` |
| `TRIBUTE_SquashMatch.dlp` v2.1 | 397,312 | `BD5CC2E627A58EDD32FD860868E9910B1A2DE707B7CE3701E410699F0503D6B8` |

## Recommended implementation order

1. **Prepared package importer:** accept any supplied native-layout folder, inventory it, block forbidden Hide content, detect IDs/dependencies/collisions, copy into `ModsGoHere`, preserve backups and produce a manifest. This immediately makes the animation, prop, match-type, commentary and voiceover packs usable with Aurora's own Foundry.
2. **Clips Editor surface:** expose Aurora's existing CLIPS codec, record list/search, metadata, preview/export/import/slice/injection and validation in the umbrella app.
3. **Audio Studio expansion:** add PCK/BNK browse/extract/replace, WEM preview/decode, file-ID/name recovery and commentary/voiceover profiles while retaining Aurora-owned WEM/PCK builders.
4. **Prop Profile Blender addon:** reproduce catalog, placement/snapping and export using Aurora-owned code and the existing profile writer; do not ship the supplied prop meshes.
5. **Arena Toolkit:** implement scene, lighting, particle and INST schemas incrementally with round-trip fixtures; start read-only and unlock export per proven format.
6. **Moveset25 importer:** reverse the included sample into a documented Aurora JSON schema, add round-trip/known-field tests, then expose conversion in the app.
7. **Optional external-addon manager:** install user-supplied ASI/DLP/Blender addons with hashes, version constraints, backups and uninstall receipts. This provides compatibility without redistributing third-party binaries.
8. **Aurora runtime replacements:** only after current-build signatures and failure-safe hooks exist, implement Director Hub, skip-intro, infinite-finisher and squash-match functionality as separate optional Aurora addons.

## Legal and distribution boundary

Static study and compatibility work do not grant redistribution rights. Quick-Port is explicitly proprietary and forbids redistribution/modification. Other packages without visible licenses must also be treated as all-rights-reserved. Aurora production code should be independent, based on observed behavior, documented formats and Aurora's own tests. User-supplied third-party tools can be discovered or launched as external tools, but should not be copied into the Aurora installer without explicit permission and complete third-party notices.

## Exact next action

Use the inventory to build the prepared-package importer first. It provides immediate safe support for most supplied content packs and establishes the common dependency/collision/provenance layer needed by the later focused editors.
