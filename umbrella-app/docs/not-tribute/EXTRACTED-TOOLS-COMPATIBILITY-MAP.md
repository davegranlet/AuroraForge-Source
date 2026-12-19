# AuroraForge compatibility map for `D:\release-tests\tools\extracted`

Date: 2026-11-01 (America/New_York)

## Scope and decision rule

This report maps the 33 top-level packages in the supplied extracted folder to
the current AuroraForge codebase. The packages were treated as read-only
reference inputs. No unknown executable, ASI, DLP, DLL, PYD, or installer was
run. Production functionality must remain Aurora-owned; third-party binaries
may be independent references or optional user-supplied interoperability
targets, but are not silently embedded or rebranded.

Compatibility labels:

- **Use now**: Aurora already understands the relevant output or can package it.
- **Partial**: Aurora has significant reader/writer infrastructure, but lacks
  part of the focused workflow.
- **Adapter**: the external tool produces a documented format that Aurora can
  lawfully consume with a small new import/export layer.
- **New implementation**: no equivalent Aurora-owned operation exists yet.
- **Content only**: the folder is a mod payload/sample, not a software tool.

## Executive result

The supplied collection is not 33 missing tools. It contains:

- 12 animation or entrance content packs;
- 7 game-data/content mods;
- 5 Blender authoring tools or add-ons;
- 4 runtime plugins/loaders;
- 3 standalone desktop converters/editors;
- 2 large audio/content packages.

Aurora can already package and audit almost every game-native payload in the
collection. The strongest existing overlaps are CAK/ModsGoHere packaging,
CLIPS/ADEFS manipulation, entrance/victory registration, SDB names, custom
music WEM/PCK/MusicList creation, arena profile text, props profile text, DDS,
and general JSFB inspection. The material gaps are focused UIs, full arena
scene authoring, YCL/HKT authoring, `.moveset25` conversion, runtime camera/QOL
plugins, match-rule writers, and commentary/voice-event authoring.

## Package-by-package map

| Supplied package | What it actually provides | Aurora status | Existing Aurora evidence | Required Aurora action |
| --- | --- | --- | --- | --- |
| `Animation pack #1 2K26 By JOEMASHUPS` | Replacement entrance `.clips`, `.adefs`, and JSFB payloads | Content only / use now | `electron/archive-repackager.js`; `services/not-tribute-service.js`; CLIPS/ADEFS tools under `animation/tools`; `readPackRegistration` | Aurora reports the pack's documented replacement mapping (6 wrestler → entrance pairs) and imports the payload. Aurora never claims these are new additive slots without registration evidence. |
| `Animation pack #2 2K26 By JOEMASHUPS` | Same, plus prop/texture/particle dependencies | Content only / partial | CAK Foundry, DDS Converter, `adefs-*`, `clips-*`, generic folder audit | Same wizard plus dependency graph for `.mcd`, `.mtls`, `.dds`, `.hkt`, `.pkfx`, and referenced JSFB paths. |
| `Animation pack #3 2K26 By JOEMASHUPS` | Replacement entrance assets, including audio sample | Content only / partial | Entry Studio, Audio Studio, Foundry | Import as payload copies; do not automatically treat included WAV as registered game audio. |
| `Animation pack #4 2K26 By JOEMASHUPS` | Replacement animations plus prop/material/Havok assets | Content only / partial | Foundry, DDS, CLIPS/ADEFS | Add `.jmtl`/HKT dependency reporting; no current HKT writer is available. |
| `Animation Packs Port By JOEMASHUPS & HotavioH` | Large ported entrance pack with documented pose issues | Content only / use now for packaging | Existing entrance conversion and clip-comparison tools; `readPackRegistration` | Import, hash, collision-check, and report the pack's 24 documented replacements plus its known-issues note. Do not present it as proof of Aurora conversion fidelity. |
| `Clips Editor v3.45` | Standalone CLIPS GUI: record inspection, export/inject, timing/frame manipulation, actor preview, rebuild/splice | Partial | Aurora CLIPS page/service; frame-range slice export and ordered multi-slice splice; focused tests in `clips-editor-service.test.js` and `retime-clips-records.test.js` | Aurora supports one-record `.clips` slice interchange, not Tribute `.cspc`; interactive bone/shape-key and curve/keyframe editing, actor preview, and broader rebuild behavior remain open. Do not ship the supplied executable. |
| `DirectorHub-1.2-Hotfix` | Current-build runtime freecam, HUD controls, pause, screenshots, presets, scoped FPS behavior | Compatibility report delivered; no Aurora plug-in | `readRuntimeAddons` classifies the `.dlp`, `.asi`, and `dinput8.dll` and reads the INI as text (5 sections, 13 keys). No hook, no bundle, no install. | Aurora's own freecam plug-in still requires current-build signatures and an independent UI contract. Required capabilities: mode detection, freecam, pause, HUD toggle, preset capture/cycle, screenshots, safe hook failure, version profile. |
| `DiscoAddon - DOR Plugin` | Blender import/build tools for Day of Reckoning 1/2 YMG/TEX/YCG, including facial profiles | Out-of-scope for 2K26; adapter candidate for older-game roadmap | No equivalent DOR writer in AuroraForge | Keep as a separate future legacy-game project. Source is readable, but ownership/license must be respected. Do not mix DOR formats into the 2K26 editor surface. |
| `DISCOVERY - Quality of Life Skip` | Runtime ASI that skips intro/news flow | Aurora plugin built; not installed | `src/plugins/qol_skip/qol_skip.cpp`; `AuroraForge.QoLSkip.ftrib` SHA-256 `a8b25fb4…742de`; anchors in `animation/tools/runtime-signatures/wwe2k26.json` | The intro-skip path is fully located and implemented as a fail-closed Aurora plugin: it verifies three anchors against the running image and patches nothing if any miss. Not installed, because enabling it needs a new `dinput8.dll` and the current build carries an unrelated uncommitted `mod_selection.cpp` change. Evidence: `EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md`. |
| `DISCOVERY_Arena_Toolkit_4.0` | Blender lighting, crowd `.inst`, particle, arena scene JSFB import/export, placement guides | Partial; read-only steps delivered | `animation/tools/arena-scene/scene-report.js`; `aurora-formats/inst.js`; `append_2k26_arena_entry.js`; `analyze-arena-named-node-context.js`; arena branding page | The audience `.inst` container is fully established and readable (98/98 native samples validate). The arena scene structure is established and reported (identifier `Game`, 7 root fields, a 1..32 entry layer vector at field 2, a 1..2 entry vector at field 3; 94/99 candidate files match). The layer-to-content mapping is not established — layer positions do not carry a fixed meaning across arenas — so no writer or Blender add-on exists yet. Evidence: `EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md`. |
| `dot.DISCOVERY - YCL Plugin` | Blender YCL cloth links and collision-body authoring; native PYD core | Read-only chunk reader delivered | `animation/tools/ycl-inspect.js`; `aurora-formats/ycl.js` reports `chunk-layout-read-only` | Two samples establish the container and chunk table (header 0x20 bytes, contiguous 16-byte chunk headers, sizes summing exactly to the file). The in-chunk layout is not established, so the adapter stays `writable: false`. Do not bundle or rebrand `ycl_native.pyd`. Evidence: `EXTRACTED-TOOLS-YCL-EVIDENCE.md`. |
| `Gorilla Modding - Animations Pack 2` | Five entrance payloads, prop dependencies, scripted copy installer, Tribute slot-registration instructions | Content only / use now | Entry Studio, registration appenders, ModsGoHere, Foundry, `readPackRegistration` | Aurora reports the pack's documented slots (856, 864, 905, 907, 908 with character counts and actor types), cross-checks each against the payload motion IDs present, and imports the payload. Aurora's own writers still perform any new registration; the supplied installer is never invoked. |
| `Havok_Blender_Addon_v3.0.9` | Blender HKT shape import/export and Havok type wrappers | New implementation or optional interoperable addon | Aurora can carry `.hkt` payloads but has no proven HKT parser/writer | First audit license and supported HKT versions. Preferred Aurora route: independent HKT reader/writer with fixtures and round-trip tests; otherwise document this as an optional external prerequisite, not an Aurora tool. |
| `Hidden Arenas Unlocked` | Seven plain-text `.arenaprofile` files | Adapter / use now | `aurora-formats/profile-text.js` already parses, validates, edits, and encodes `ProfileStart` arena profiles | Add a focused Arena Profile UI and import-to-project action. The profile parser is ready; field names and conversion into native ArenaData still require proven labels. |
| `Jeff Hardy Painted Chair` | Prop model/material/textures/HKT/config plus binary `.propmaps` asset record | Content only / partial | CAK Foundry, DDS, `propmaps.js`, Prop Map Editor | Aurora can inspect, edit, duplicate, delete, and import-merge `.propmaps` records using an Aurora-owned `Asse` FlatBuffer reader/writer. HKT and prop dependency validation, Tribute's related weapon-wheel/match-creator update, and game acceptance remain open; `.propmaps` is distinct from text `.propsprofile`. |
| `Justin Roberts Project - Disco Release` | Replacement `RA_1` announcer PCK/archive | Use now for inspect/import | `audio-studio-service.js` `inspectPackage`/`importExistingPackage`; `animation/tools/build-music-pck.js` `inspectAkpkFile` | Aurora hashes, inventories (33,473 sounds, 944,054,608 bytes), and imports the package byte-for-byte into `<game>\sound` with a receipt. Aurora cannot author ring-announcer bank content. |
| `Lyra Valkyria 24 and Seth Rollins 22 Restored Entrance Motions` | One registration/list JSFB payload | Content only / use now for audit/package | JSFB inspector, Entry Studio, Foundry | Import and compare rows; do not overwrite a current list blindly. Add field-aware merge when the exact table is confirmed. |
| `prop_profile_generator_2k26 v1.3` | Blender prop catalog, snapping/line/wheel placement, import/export of text `.propsprofile` | Adapter, backend already exists | `aurora-formats/profile-text.js` has explicit `PROP`/`propsprofile` parse, validate, set, encode support | Add an Aurora Prop Profile editor and optional Aurora Blender addon. Reuse the established `PROP,id,x,y,z,rx,ry,rz,state;` interchange contract, not third-party code/assets unless their license permits. |
| `Quick-Port_Vynx.dev` | Blender workflow helpers for skeleton parenting, AP collections, constraints, weight transfer and port preparation | Partial concept; external dependency | Aurora has skeleton maps and conversion research but no equivalent Blender workflow tool | Build an Aurora Blender “Character Port Prep” addon from independently specified operations. It must not copy proprietary code and must replace its dependency on the PWM/WWE2K_MDL Heat Seek function with an Aurora-owned weight-transfer workflow. |
| `Realistic Tables` | Replacement table prop assets, collision/HKT, YCL, textures, JSFB | Content only / partial | Foundry, DDS, YCL inspector only | Package/audit now; editing requires the missing YCL and HKT authoring capabilities. |
| `Restored Entrance Motions Mod 2K26` | Restored entrance registration/list data | Content only / use now for comparison | Entry Studio and JSFB tools | Add safe table merge/diff and additive conversion into an Aurora project; never wholesale overwrite without collision review. |
| `Restored Entrance Props Mod 2K26 V2` | ADefs plus prop/material/HKT/JMTL/DDS and binary `.propmaps` | Content only / partial | ADefs tools, Foundry, DDS | Same prop-map/HKT/JMTL gaps as above; asset pack importer can already be built around ModsGoHere. |
| `SoundFactory 1.07 Repackage` | General WWE audio application, Wwise project data, event/bank metadata, media preview/extraction dependencies | Partial (category reader + package intake delivered) | `audio-studio-service.js`; `build-wem.js`; `build-music-pck.js`; `edit-2k25-music-list.js`; `aurora-formats/audio.js`; `animation/tools/audio-query-reader.js` | Aurora reads the `bank_config.audioquery` category contract (20 banks, audio folders, languages) and indexes the 2K26 event catalog (2,675 names), and inspects/imports existing `.pck` packages. Still missing: bank/HIRC authoring, commentary and ring-announcer content creation, event-name browser over live banks, loop/preview workflow, legacy-game libraries. Do not bundle SoundFactory. Evidence: `EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md`. |
| `TRIBUTE - New Match Types Mod` | Replacement MatchCreator/Rules/SharedGameplay/PropsSet JSFB payloads | Content only; comparison evidence delivered | `diff-jsfb-tables.js`; `jsfb-editor-service.js` `compareFiles`; generic JSFB inspection and ModsGoHere packaging | v116 cross-check resolves all 36 `MatchTypeData` title/description SDB references and confirms record 5 is I QUIT. Its field-4 option pairs contain a physically one-byte code plus an SDB string ID; a complete scan joins all 129 listed options (127 distinct codes) to one row each in both `GameTypeData` and `TagRuleData`. The tested packages append HIAC and another option while preserving ONE ON ONE. However, the package variants also differ from v116 across other carriers, the exact rule-field semantics and matching package base remain unresolved, and no safe authoring operation exists yet. Evidence: `EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md`, `MATCHTYPE-V116-CROSSWALK.md`; v116 diffs are in `.local/tribute-matchtype-stock-v116-compare-20261107/`. |
| `TRIBUTE INFINITE FINISHERS 2K26 V4` | Standalone executable with behavior not documented in supplied text | Compatibility report delivered; no Aurora plug-in | `readRuntimeAddons` classifies the 34,304-byte `.exe` with its SHA-256 and marks it non-installable. | Statically decompile/document the decision point before any Aurora equivalent; determine whether it patches save/profile data or runtime memory. Not attempted. |
| `TRIBUTE New Motions Mod 2K26 v1.2` | New/restored motion assets and registrations | Content only / partial | Entry Studio, CLIPS/ADEFS, Foundry | Add pack import, dependency validation, collision-aware registration, and archive proof. |
| `TRIBUTE Restored Commentary Mod 2K26` | Commentary list/registry JSFB, loader DLP, and separate sound archives | Partial / new implementation | Loader/manifest infrastructure and audio inspection exist | Need commentary ID/table editor, RA archive reader/writer, and an Aurora loader addon only if runtime redirection is required. Do not copy the supplied DLP. |
| `TRIBUTE Restored Commentary Mod 2K26 - SOUND` | Three multi-gigabyte sound PCK/archive files | Use now for inspect/import | `inspectAkpkFile` streaming header reader; `importExistingPackage` | Aurora inventories each package without loading its payload (3,251 / 3,283 / 25,599 sounds) and can install it byte-for-byte with a hash receipt. Authoring still depends on the missing commentary bank workflow. |
| `TRIBUTE Squash Match 26 v2.0` | Runtime DLP with INI/list-configured squashable wrestlers | Compatibility report delivered; new implementation needed for parity | `readRuntimeAddons` reports the `.dlp`, the 5-section INI, and the 112-ID squashables list (176..1482, no duplicates or junk). | Independently reverse the runtime decision point, create a current-build Aurora addon, validate IDs, and provide fail-closed config. Not reproducible through MatchCreator tables alone unless later evidence proves it. |
| `Tribute Voiceover Mod v7.6` | WEM/PCK audio, ADefs/move-definition JSON, clips and move backup payloads | Partial (package intake + category reader delivered) | WEM/PCK build, ADefs decode/encode pieces, CLIPS, audio inspection, `inspectAkpkFile` | Both packages import byte-for-byte (500 and 200 sounds; WEM id bands 1085000000 and 1090000000, outside the custom-music band). A Voice Event Editor still needs event-ID assignment, ADefs event editing, and bank/PCK registration. |
| `Tribute_Moveset_Converter` | Converts binary `.moveset25` profiles to Tribute 26 JSON | Static analysis done; no decoder | `animation/tools/moveset25-inspect.js`; Character moveset slot appender exists, but no `.moveset25` decoder | The exe is native x64 (not managed), so decompilation of metadata is not an option. The sample is fully characterised statically (header words, identifier candidate, value histogram, zero runs, stride correlation) but no schema is proven and no input/output pair exists, so no reader was written. Evidence and unblock conditions: `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md`. Intake preserves `.moveset25` as an unsupported source reference. |
| `Unlocked Match-Types Mod 2K26` | Single match-type JSFB payload | Content only / reference fixture | Generic JSFB inspect/package; `diff-jsfb-tables.js`; `compareFiles` | Used as the base control for the match-type comparison. Compare against stock and the larger New Match Types pack to label fields before writing. |

## Existing Aurora components to reuse

### Archive, project and safety layer

- `umbrella-app/electron/cak-reader.js`
- `umbrella-app/electron/archive-repackager.js`
- `umbrella-app/electron/services/cak-collision-service.js`
- `umbrella-app/electron/services/mod-manifest-manager.js`
- `umbrella-app/electron/services/operation-journal.js`
- `umbrella-app/electron/services/not-tribute-service.js`

This layer should become the common importer for all content packs. It must
copy into a project, never alter the supplied source, reject protected Hide
content, report collisions, preserve manifest order, and build to a new CAK.

### Animation layer

- `animation/tools/clips-tool.js`
- `animation/tools/clips-layout.js`
- `animation/tools/clips-codec/*`
- `animation/tools/adefs-container.js`
- `animation/tools/adefs-file.js`
- `animation/tools/adefs-json-export.js`
- `animation/tools/build_2k26_cutscene_assembly_from_scratch.js`
- entrance/victory/CDef/CSA appenders under `animation/tools`

Aurora now has a user-facing CLIPS editor for record inspection/search,
separate-copy export and replacement, inclusive frame slicing, ordered
multi-slice insertion, retiming, and selected-frame raw channel inspection.
The raw inspector shows numeric track/channel values and descriptor metadata;
it does not assign bone or shape-key meanings. This remains partial parity
with the supplied graphical Clips Editor: semantic curve/keyframe editing,
one/two-actor preview, and broader rebuild behavior are still open. Aurora's
slice interchange is a one-record `.clips` file, not Tribute's `.cspc`.

### Audio layer

- `umbrella-app/electron/services/audio-studio-service.js`
- `animation/tools/build-wem.js`
- `animation/tools/build-music-pck.js`
- `animation/tools/audio-query-reader.js`
- `animation/tools/edit-2k25-music-list.js`
- `animation/tools/aurora-formats/audio.js`

This covers custom music authoring, read-only inventory and byte-identical
import of existing AKPK packages (including multi-gigabyte commentary and
ring-announcer archives), and read-only indexing of the Wwise bank/query
category contract and event-name catalogs. Arbitrary bank/HIRC authoring,
commentary and ring-announcer content creation, and voice-event assignment
remain open; see `EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md` for the proven
layouts and the explicit non-goals.

### Arena, prop and model-adjacent layer

- `animation/tools/append_2k26_arena_entry.js`
- `animation/tools/analyze-arena-named-node-context.js`
- `animation/tools/aurora-formats/profile-text.js`
- `animation/tools/aurora-formats/ycl.js` (inspection only, deliberately
  unsupported for writing)
- DDS Converter and generic JSFB tools in the umbrella app

The plain-text `.arenaprofile` and `.propsprofile` interchange formats can be
supported immediately. Binary `.propmaps`, YCL, HKT, crowd `.inst`, scene,
lighting, and particle authoring remain distinct gaps.

## Recommended implementation order

1. **Universal Mod Pack Importer** — consumes the many content-only folders,
   reconstructs native relative paths, hashes/collision-checks dependencies,
   and exports only to a new `ModsGoHere` project.
2. **Aurora Clips/ADefs Editor UI** — exposes the mature codecs already in the
   repository and closes the largest existing UI gap.
3. **Arena and Prop Profile editors** — immediate use of the already-written
   profile-text parser/encoder, followed by a Blender interchange addon.
4. **Moveset25 Converter** — bounded standalone format problem with a supplied
   sample and reference executable.
   *Status 2026-11-02: static analysis delivered
   (`animation/tools/moveset25-inspect.js`,
   `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md`). The reference exe is native x64,
   not managed, and no input/output pair exists, so the schema is not proven and
   no decoder was written. An input/output pair is the unblock condition.*
5. **Match Types editor** — compare the two supplied match-type fixtures with
   stock carriers and implement table-specific preserved-graph writers.
   *Status 2026-11-02: the comparison tool and evidence are delivered
   (`animation/tools/diff-jsfb-tables.js`, JSFB Editor compare panel,
   `EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md`). Field labelling against stock
   carriers is the remaining gate before any writer.*
6. **Voice Event and Commentary tools** — extend Audio Studio beyond entrance
   music, separating CAK payloads from large PCK/RA packages.
7. **Arena Toolkit parity** — lights, crowd `.inst`, particles, and scene JSFB
   in independently testable modules.
   *Status 2026-11-02: read-only step delivered. The audience `.inst` container is
   fully established and read (`aurora-formats/inst.js`, 98/98 native samples
   validate). The arena scene structure is established and reported
   (`arena-scene/scene-report.js`: identifier `Game`, 7 root fields, a 1..32 entry
   layer vector at field 2, a 1..2 entry vector at field 3; 94 of 99 candidate
   files match, 5 correctly rejected). The layer-to-content mapping is the
   remaining gate, and the corpus shows layer positions do not carry a fixed
   meaning across arenas. Evidence: `EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md`.*
8. **YCL then HKT authoring** — required for full prop/table/cloth workflows;
   keep fail-closed until independent round trips pass.
   *Status 2026-11-02: read-only chunk reader delivered
   (`animation/tools/ycl-inspect.js`, `aurora-formats/ycl.js`,
   `EXTRACTED-TOOLS-YCL-EVIDENCE.md`). The container and chunk table are proven
   on two samples; the in-chunk layout is not, so writing remains fail-closed.
   HKT is still untouched and needs a licensed or clean-room library.*
9. **Runtime addon family** — Director Hub, QOL Skip, Squash Match, and any
   infinite-finisher behavior, each with current-build signatures, version
   profiles, rollback, and safe hook failure.
10. **Legacy DOR tools** — separate roadmap after the 2K26-focused deliverables.

## Acceptance rules

- A content folder importing successfully proves only path compatibility, not
  that Aurora authored its payload or that it is safe to merge with every mod.
- A reader does not imply a writer. In particular, current YCL support is an
  explicit unsupported result, not an editor.
- Every binary table writer must preserve untouched graph/rows and pass
  no-change round-trip plus targeted-diff tests.
- Every generated CAK must reopen and extract intended payloads byte-identically.
- Large audio packages remain outside `ModsGoHere` and need separate install and
  rollback receipts.
- Runtime plugins require a matching executable build and fail closed when a
  signature does not match.
- Third-party code, binaries, assets, and branding must not be redistributed as
  AuroraForge components without clear permission.

