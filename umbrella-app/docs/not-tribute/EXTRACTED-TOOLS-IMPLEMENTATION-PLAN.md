# AuroraForge implementation plan for `D:\release-tests\tools\extracted`

Date: 2026-11-01 (America/New_York)

## Implementation status — 2026-11-01 (America/New_York)

Phase A is complete and Phase B is underway. Delivered Aurora-owned capabilities:

| Plan item | State | Aurora evidence |
| --- | --- | --- |
| External Package Intake service/UI and format registry | Done | `umbrella-app/electron/services/not-tribute-service.js` (`analyzeReferencePackage`, `importReferencePackage`), `umbrella-app/app/not-tribute.html` package adapter panel |
| Native-path payload/PCK/support-file routing into an Aurora project | Done | Same service; `mods-go-here-manifest.json` provenance records |
| Animation-package dependency analyzer | Done | `umbrella-app/electron/services/animation-package-analyzer.js` (+ test) |
| Documented slot-registration and replacement reporting | Done | `animation-package-analyzer.js` `readPackRegistration`, surfaced in the package adapter panel |
| `.arenaprofile` / `.propsprofile` lossless readers, validators, and separate-copy writer | Done | `animation/tools/aurora-formats/profile-text.js`, `umbrella-app/electron/services/profile-text-editor-service.js`, `umbrella-app/app/profile-text-editor.html` |
| `.propmaps` inspection and separate-copy editing | Implemented; synthetic tests and two supplied real-fixture round-trips pass; desktop interaction/game acceptance remain pending | `animation/tools/aurora-formats/propmaps.js`, `umbrella-app/electron/services/propmaps-editor-service.js`, `umbrella-app/app/propmaps-editor.html` |
| Aurora CLIPS Editor surface over the existing codec | Record inspect/search/export/replace, selected-frame raw channel inspection, inclusive-range slice export, ordered multi-slice insertion, and linear retiming to separate copies are verified by focused service/codec tests. Sample inspection preserves numeric track IDs and channel indices without guessing their semantics. Aurora uses a one-record `.clips` slice carrier, not Tribute `.cspc`; semantic curve editing/actor preview and broader rebuild remain absent | `umbrella-app/electron/services/clips-editor-service.js`; `umbrella-app/electron/services/clips-editor-service.test.js`; `umbrella-app/app/clips-editor.html`; `animation/tools/clips-codec/retime-clips-records.js`; `animation/tools/clips-codec/retime-clips-records.test.js` |
| Import-existing-PCK workflow in Audio Studio | Done | `audio-studio-service.js` `inspectPackage` / `importExistingPackage`, `animation/tools/build-music-pck.js` `inspectAkpk` / `inspectAkpkFile` |
| Commentary/announcer bank category reader | Done (read-only) | `animation/tools/audio-query-reader.js` (+ test), `audio-studio-service.js` `inspectAudioQuery` / `inspectEventNames` / `inspectAudioLayout` |
| Match-type read-only inspector | Done (structural comparison only) | `animation/tools/diff-jsfb-tables.js` (+ test), `jsfb-editor-service.js` `compareFiles`, JSFB Editor "Compare two tables" panel, evidence in `EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md` |
| ADefs/Cutscene package view | Done (read-only) | `animation/tools/cutscene-package-view.js` (+ test), surfaced in the package adapter panel |
| Prop Profile coordinate preview | Done (read-only) | `profile-text.js` `readPlacement`, `umbrella-app/app/assets/js/profile-placement-view.js`, Profile Editor placement panel |
| `.moveset25` static schema analysis | Done (analysis only, no decoder) | `animation/tools/moveset25-inspect.js` (+ test), evidence in `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` |
| YCL chunk layout | Done (read-only) | `animation/tools/ycl-inspect.js` (+ test), `aurora-formats/ycl.js`, evidence in `EXTRACTED-TOOLS-YCL-EVIDENCE.md` |
| Arena scene read-only report | Done (read-only) | `animation/tools/arena-scene/scene-report.js` (+ test), evidence in `EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md` |
| Audience `.inst` reader | Done (read-only) | `animation/tools/aurora-formats/inst.js` (+ test), registered in `detect.js` and `index.js` |
| Unified format inspector | Done (read-only) | `umbrella-app/electron/services/format-inspector-service.js` (+ test), `umbrella-app/app/format-inspector.html`, linked from the tools hub and the Not Tribute hub |
| Particle set reader | Done (read-only) | `animation/tools/aurora-formats/particle-set.js` (+ test), routed from the Format Inspector for `Part`-identifier JSFBs |
| Arena scene comparison | Done (read-only) | `animation/tools/diff-arena-scene.js` (+ test), "Compare Two Arena Scenes" in the Format Inspector |
| Prop dependency check | Done (read-only) | `animation/tools/prop-dependency-check.js` (+ test), "Check Prop Dependencies" in the Format Inspector |
| Runtime add-on compatibility report | Done (read-only, Phase D "compatibility now") | `animation/tools/runtime-addon-report.js` (+ test), surfaced in the package adapter panel |
| Runtime signature survey (fail-closed) | Done | `animation/tools/runtime-signature-survey.js` (+ test), `animation/tools/runtime-signatures/wwe2k26.json`, Setup page "Verify Runtime Signatures" |
| QOL intro-skip plugin | Built and hash-pinned; not installed | `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/qol_skip/qol_skip.cpp`, evidence in `EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md` |
| Catalog updates that distinguish compatibility from native authoring | Done | `umbrella-app/app/data/not-tribute-2k26.json` (`external-package-intake`, `arena-prop-profile-editor`, `clips-editor`, `audio-package-intake`) |

Still open, in the order below: the Phase C schema work (`.moveset25`, YCL, arena light/particle/scene JSFB, audience `.inst`), then Phase D runtime plug-ins.

Phase B is now complete. The audio work above is documented with its proven format contracts in `EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md`. The match-type comparison evidence is in `EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md`. The `.moveset25` static analysis, and why it stops short of a decoder, is in `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md`. The YCL container evidence is in `EXTRACTED-TOOLS-YCL-EVIDENCE.md`. The arena scene and audience `.inst` evidence is in `EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md`.

Phase C is complete for everything the available samples can support, and every reader is now reachable
through the app's Format Inspector rather than only as a CLI. The Phase D "compatibility now" bullet is
also done: third-party runtime add-ons are classified and their INI/ID-list configuration is readable as
text, and none of them is ever installed or executed. The remaining Phase D work — Aurora's own
freecam, infinite-finisher, squash and QOL plug-ins — needs current-build executable signatures, which
the owner has not authorized gathering for.

## Scope and evidence boundary

This is a clean-room implementation plan. The reference tree was inspected statically and read-only. No unknown executable, ASI, DLL, Blender add-on, or game payload was executed. AuroraForge may document observable file contracts and interoperate with user-created outputs, but it must not copy proprietary source, UI, branding, bundled game assets, or opaque third-party binaries into the production app. A third-party tool can remain an optional reference/test tool only.

The tree contains 33 top-level releases, 2,881 files, and about 6.0 GB. Most of the bytes are finished mods or runtime dependencies, not authoring tools. The main authoring/runtime products are Clips Editor, SoundFactory, Director Hub, DISCOVERY Arena Toolkit, prop profile generator, Quick-Port, Havok Blender Addon, DOR/YCL Blender plug-ins, and Tribute Moveset Converter.

## Product decision

Implement one Aurora-owned **External Package Intake** layer first. It should safely import the useful outputs of all these products into an Aurora project without depending on or redistributing their executables. Then close individual authoring gaps with native Aurora editors. Finished mod folders should not each receive a bespoke importer; they are all variants of native-path payload intake plus dependency and collision validation.

### Common intake contract

Add:

- `umbrella-app/electron/services/external-package-intake-service.js`
- `umbrella-app/electron/services/external-package-intake-service.test.js`
- `umbrella-app/app/external-package-intake.html`
- `umbrella-app/app/assets/js/external-package-intake.js`
- `umbrella-app/app/data/external-package-formats.json`

The service should:

1. Inventory an input folder without modifying it.
2. Recognize game-relative payload roots such as `Animation`, `Arena`, `Audio`, `Characters`, `Cutscene`, `Entrances`, `Environment`, `MatchCreator`, `MoveData`, `Props`, `Roster`, `Sdb`, `Stable`, and `UI`.
3. Recognize support artifacts (`.pck`, `.arenaprofile`, `.propsprofile`, `.propmaps`, `.moveset25`, JSON profiles) and keep them outside `ModsGoHere` unless they are actual game-relative payloads.
4. Produce a copy plan, SHA-256 inventory, collision report, and dependency warnings before copying.
5. Copy only into a newly created project or selected Aurora project; never overwrite a source package.
6. Block `Hide/HideCtrlData.hidelink.jsfb` and flag unknown installed-loader files (`dinput8.dll`, `.asi`, `.ftrib`) instead of copying them into a CAK payload.
7. Route PCK files to `AudioPackages`, CAK files to `TestBuilds`/release staging, and native-path payloads to `ModsGoHere`.
8. Record provenance in `mods-go-here-manifest.json` with source path, source hash, destination, category, and acceptance status.
9. Run the existing folder audit, collision service, CAK builder, and archive reopen verification on the resulting project.

Tests must use synthetic fixtures only and prove path traversal rejection, forbidden Hide rejection, duplicate-path reporting, deterministic ordering, unchanged source hashes, and byte-identical copies.

## Capability-by-capability implementation

### 1. Finished animation packs and restored-motion mods

Reference groups:

- `Animation pack #1` through `#4`
- `Animation Packs Port By JOEMASHUPS & HotavioH`
- `Gorilla Modding - Animations Pack 2`
- `TRIBUTE New Motions Mod 2K26 v1.2`
- `Restored Entrance Motions Mod 2K26`
- `Lyra Valkyria 24 and Seth Rollins 22 Restored Entrance Motions`
- `Restored Entrance Props Mod 2K26 V2`

Observed contract: native-path packages containing `.clips`, `.adefs`, JSFB registrations, props, textures, models/materials, particle assets, and occasional support profiles.

Aurora status: substantial support already exists. Entry Studio and the animation converter write CLIPS/ADEFS/Cutscene/Entrance/Victory assets; CAK Foundry can package a native tree; the folder inspector can compare it. Missing is a general package intake/dependency view and a polished CLIPS/ADEFS editor.

Implement:

- Feed these folders through External Package Intake.
- Extend `umbrella-app/app/data/not-tribute-2k26.json` with an `animation-package-intake` capability.
- Add a dependency analyzer in `animation/tools/analyze-animation-package.js` that reports motion IDs, clip/ADefs pairs, referenced Cutscene/Entrance/Victory rows, props, and missing partners.
- Reuse the existing CLIPS codec, ADefs container, cutscene builders, SDB 2K26 writer, and registry appenders. Do not import animation bytes into source control.

Tests:

- Synthetic paired and missing-pair packages.
- Collision between two packages using the same virtual path or motion ID.
- Round-trip/no-change checks on user-supplied files performed locally, with reports excluded from public source.

### 2. Clips Editor v3.45

Observed product behavior from existing project research: inspect/search clip records and hashes, inspect FPS/bones/shape keys/keyframes, export/inject records, define frame slices, preview actors, and rebuild/splice.

Aurora status: backend-only partial parity already exists in `animation/tools/clips-codec`, `build-imported-clips.js`, and `replace-clips-record-from-source.js`. The gap is a focused visual editor and complete record-level validation.

Implement:

- `umbrella-app/electron/services/clips-editor-service.js`
- `umbrella-app/app/clips-editor.html`
- `umbrella-app/app/assets/js/clips-editor.js`
- `animation/tools/clips-codec/inspect-record.js`
- `animation/tools/clips-codec/export-record.js`
- `animation/tools/clips-codec/import-record.js`
- `animation/tools/clips-codec/slice-record.js`

Required gates: distinguish record IDs from bone IDs; use integer-safe 64-bit parsing; identify performer records by explicit bone-ID sets; preserve source timing; validate untouched records byte-for-byte; never treat self-round-trip agreement as source-fidelity proof.

Tests should cover multi-record fixtures, record replacement with all non-target records unchanged, invalid bone references, frame-range boundaries, 64-bit IDs, and deterministic rebuilds.

### 3. SoundFactory 1.07 and commentary/voiceover packages

Reference groups:

- `SoundFactory 1.07 Repackage`
- `Justin Roberts Project - Disco Release`
- `TRIBUTE Restored Commentary Mod 2K26`
- `TRIBUTE Restored Commentary Mod 2K26 - SOUND`
- `Tribute Voiceover Mod v7.6`

Observed inputs/outputs: audio source conversion/playback, Wwise event-name catalogs, bank query definitions, `.wem`, `.pck`, directory/registration JSFBs, and very large commentary PCKs. The reference includes query categories for general, player-specific, move-specific, scene-specific, belt, team/stable, ring-announcer, hometown, superstar VO, and crowd chants.

Aurora status: Audio Studio already handles ordinary source audio to Wwise Opus WEM, builds a PCK, appends MusicList, builds CustomMusic CAK, and maintains manifest order. It does not yet provide general commentary/announcer bank indexing or consume SoundFactory project metadata.

Implement in two stages:

1. **Compatibility now:** External Package Intake recognizes `.pck`, reports its hash/size, routes it to `AudioPackages`, inventories companion registration files, and preserves manifest order. Add an import-existing-PCK action to Audio Studio without decoding or rewriting it.
2. **Aurora authoring:** add `animation/tools/audio-query-reader.js`, `animation/tools/audio-directory-reader.js`, and a category-aware registration editor. Begin read-only from user-supplied `bank_config.audioquery` and extracted directory listing files. Only add writers after differential fixtures and unchanged-record preservation are proven.

Do not bundle SoundFactory, Wwise templates, proprietary PCKs, or its game libraries. The existing Aurora encoder/PCK builder remains the production path.

Tests: WEM/PCK structural checks, deterministic category indexing from synthetic query JSON, duplicate event detection, PCK manifest routing, and no accidental inclusion of multi-gigabyte reference PCKs in builds.

### 4. Prop Profile Generator 2K26 v1.3

Observed external text contract: `.propsprofile` records are semicolon-terminated CSV-like lines of the form `PROP,<prop_id>,<x>,<y>,<z>,<rx>,<ry>,<rz>,<state_id>;`. Rotation conversion uses an XZY representation and sign/axis conversion on import. The reference tool also provides prop catalog browsing, placement, snapping, line/wheel placement, environments, OBJ helpers, and custom catalog entries.

Aurora status: `profile-text-editor.html` and `profile-text-editor-service.js` provide an Aurora-owned `.propsprofile` editor with numeric field editing, validation, separate-copy saving, placement bounds/duplicate reporting, and a marker-only 3D preview. It does not provide the demonstrated default-prop catalog/scene import, model browsing, snapping, line/wheel placement, rotation conversion, or a Blender authoring workflow. The existing editor is useful foundation, not complete generator parity.

Implement clean-room from the observed file contract, not by copying the proprietary add-on:

- `animation/tools/aurora-formats/props-profile.js`
- `animation/tools/aurora-formats/props-profile.test.js`
- `umbrella-app/electron/services/prop-profile-service.js`
- `umbrella-app/app/prop-profile-editor.html`
- `umbrella-app/app/assets/js/prop-profile-editor.js`

The existing editor now supports placement-row creation/deletion and chosen-axis line layout in the documented interchange fields, with separate-copy writes and service-level coverage. This remains a partial foundation. Next, build an Aurora-authored Blender companion or equivalent reference-scene workflow using the documented interchange schema. Preserve raw unknown lines and reject malformed numeric fields. Prop catalogs must be user-supplied/extracted or generated from Aurora's path inventory; do not redistribute the reference OBJ/PNG catalog. Keep coordinate conversion and game-side axis claims unresolved until independently verified.

Tests: parse/encode exact text fixtures, negative coordinates, decimal precision, unknown state IDs, coordinate transform round-trip, and preservation of comments/unknown records if encountered.

### 5. `.propmaps` assets

Observed files begin with an `Asse` FlatBuffer and contain a vector of prop records. They are binary and are not the same as `.propsprofile` text. Generated Tribute accessors and builder calls establish 15 field names and their u8/u32/u64/string storage types; `unk_14` and `unk_15` meanings remain unknown.

Aurora status: the reader/writer and separate-copy editor now exist:

- `animation/tools/aurora-formats/propmaps.js` reads typed records and serializes an Aurora-owned FlatBuffer.
- `animation/tools/aurora-formats/propmaps.test.js` covers field widths, opaque scalar values, strings, null slots, and read/rebuild/reopen on synthetic and two supplied real fixtures.
- `umbrella-app/electron/services/propmaps-editor-service.js` edits, duplicates, and removes entries; checks ID collisions and scalar ranges; saves a separate copy; and compares the reopened fields against the intended result.
- The same service now has a Tribute `ImportArenaProps`-style merge: it reads a second `.propmaps`, appends source records with unseen numeric `prop_id`s, keeps destination records when IDs collide, and writes/reopens a separate copy. Service tests cover new rows, collisions, bad input paths, and source/output separation. Tribute's IL also calls `EditWeaponWheelProp` for qualifying imported rows; Aurora has not yet implemented that adjacent match-creator/weapon-wheel update, so import parity remains partial.
- `umbrella-app/app/propmaps-editor.html` exposes the editor through the 100% Not Tribute hub.

Remaining: manually exercise the desktop UI; validate asset references and arena/match assignment; request owner-observed game acceptance after a concrete test copy is ready. Current evidence proves offline format/service behavior only.

### 6. DISCOVERY Arena Toolkit 4.0

Observed behavior: Blender-based import/edit/export for arena lighting, `.inst` audience layouts, ParticleSet/scene JSFBs, object transforms, model/material/collision/physics references, tron channels, stadium spotlights, and placement guides. It can import selected 2K25 light data and export 2K26 data.

Aurora status: only text-profile infrastructure, path knowledge, CAK packaging, and general inspection exist. This is a major gap, not a quick adapter.

Implement as separate modules sharing a scene document model:

- `animation/tools/arena-scene/scene-document.js`
- `animation/tools/arena-scene/light-jsfb.js`
- `animation/tools/arena-scene/particle-jsfb.js`
- `animation/tools/arena-scene/audience-inst.js`
- `animation/tools/arena-scene/scene-jsfb.js`
- `blender-addons/aurora-arena-toolkit/`
- `umbrella-app/app/arena-editor.html`

Order: read-only import/report, lossless unchanged export, one-target-field edits, then Blender viewport authoring. Each binary family needs independent round-trip tests. Do not unzip or copy the proprietary DISCOVERY add-on into Aurora source.

### 7. Hidden arena `.arenaprofile` files

Observed contract: semicolon-terminated CSV-like `ProfileStart,...;` records with strings, booleans, 32-bit values, and 64-bit identifiers. Seven examples are available.

Aurora status: generic profile text parsing exists; no labeled arena schema or UI.

Implement:

- `animation/tools/aurora-formats/arena-profile.js`
- `animation/tools/aurora-formats/arena-profile.test.js`
- extend the future Arena Editor with raw indexed fields first.

Do not invent labels for positions. Parse integer fields with `BigInt`, preserve empty columns and original spelling, and expose a field as named only after comparison with authoritative controls or a documented UI differential. For `.propmaps`, record field indexes 0–14 are now named from the reference executable's generated FlatBuffer accessors and cross-checked against its Prop Maps save-handler inputs; `unk_14` and `unk_15` remain unresolved. This is reference evidence, not proof of Aurora/game acceptance. Lossless read/write can be delivered before semantic labels.

### 8. Quick-Port by Vynx.dev

Observed behavior: Blender workflow helpers for selected objects, armatures, vertex groups, parent/transform handling, skeleton selection, and porting base models/attires. Its source explicitly identifies itself as proprietary.

Aurora status: creative workflow pages and skeleton mapping exist, but not a comparable model/weight/attire Blender workflow.

Do not copy or adapt this source. Create an independent Aurora Blender add-on from user requirements and WWE skeleton maps:

- `blender-addons/aurora-character-port/`
- operations: validate armature, compare source/target bones, report missing/extra vertex groups, transfer weights using Blender APIs, preserve world transforms on reparent, normalize/limit weights, create a repair report, and export a portable handoff JSON.

Tests should run Blender headless against synthetic armatures/meshes and verify bone-name mapping, transform preservation, weight totals, unmapped-group reporting, and deterministic handoff JSON.

### 9. Havok Blender Addon v3.0.9

Observed behavior: Python UI/serialization around `hkLib.dll` for importing and exporting HKT collision/shape data.

Aurora status: HKT paths are known but no verified Aurora HKT codec exists.

Short-term compatibility: allow user-selected HKT files to pass through External Package Intake unchanged and validate paths/hashes. Do not bundle `hkLib.dll` without a verified redistribution license. Long-term authoring requires a separately licensed Havok-compatible library or a clean-room format implementation with legal review; this is high risk and should not block other editors.

### 10. DOR and YCL Blender plug-ins

Observed products: DOR import/export/face/lighting helpers and a YCL plug-in. These primarily concern non-2K26 source formats or model collision/geometry interchange.

Aurora status: no safe YCL writer and no DOR editor. Existing UI is documentation/read-only for YCL.

Plan:

- Keep DOR as a later cross-game source adapter, outside the 2K26 critical path.
- Add `animation/tools/aurora-formats/ycl.js` as read-only after comparing multiple user-owned YCL files.
- Add a writer only after no-change and targeted differential evidence.
- If Blender support is needed, build an Aurora add-on consuming the Aurora JSON interchange rather than loading third-party code.

### 11. Tribute Moveset Converter

Observed contract: converts `.moveset25` files to JSON for Tribute 26. One 5,700-byte binary example and a compiled executable are present; no output JSON sample is included.

Aurora status: it can append a character moveset slot but does not decode `.moveset25` profiles.

Implement a clean-room converter only after obtaining at least one input/output pair. Preferred evidence sequence:

1. Static managed-code metadata/decompilation report if legally permitted, without copying implementation code.
2. Several user-created `.moveset25` files with known controlled changes and their JSON outputs.
3. Native 2K25/2K26 move-table controls to resolve IDs and field widths.

Target files:

- `animation/tools/moveset25-reader.js`
- `animation/tools/moveset25-reader.test.js`
- `umbrella-app/electron/services/moveset-profile-service.js`
- `umbrella-app/app/moveset-editor.html`

Until the schema is proven, External Package Intake should preserve `.moveset25` as a source reference and clearly mark it unsupported rather than pretending to convert it.

### 12. Director Hub, Infinite Finishers, Squash Match, QOL Skip

These are runtime patches/hooks or configuration-driven gameplay changes, not ordinary file editors.

Aurora status: loader infrastructure exists, but current-game executable signatures are version-dependent. Do not merge opaque ASI/loader binaries into Aurora or silently install them.

Compatibility now:

- External Package Intake classifies `.asi`, `dinput8.dll`, plugin INIs, and runtime EXEs as external runtime components.
- Display version/build requirements and conflicts.
- Never place them in `ModsGoHere` or a CAK.

Aurora equivalents later:

- Director/freecam: a separately authored loader plug-in using current-build signatures, fail-closed signature resolution, configurable shortcuts, freecam/pause/HUD/screenshot/presets, and automated signature tests. It must be updated per game build.
- Infinite finishers/squash/QOL skip: implement only from verified current-build behavior and explicit user-facing toggles. Treat as loader plug-ins, not data editors.

### 13. Match-type mods

Reference groups:

- `TRIBUTE - New Match Types Mod`
- `Unlocked Match-Types Mod 2K26`

Observed contract: native JSFB payloads under match/rule-related paths.

Aurora status: package intake/CAK packaging can work immediately; semantic MatchCreator editing remains unproven.

Implement package intake now. Add a read-only `MatchCreatorTables.jsfb` inspector using the universal JSFB editor. A format-specific writer requires preserved-graph append/in-place evidence; never rebuild the table with a lossy writer.

### 14. Static mods and props

Reference groups such as Realistic Tables, Jeff Hardy Painted Chair, hidden arenas, and restored props are ready-made assets rather than tools.

Aurora should ingest, audit, compare, detect collisions, and package them. It should not claim to have authored them or bundle their assets. Their value is as local compatibility fixtures and examples of path/dependency patterns.

## Priority order

### Phase A — immediate, low risk

1. External Package Intake service/UI and format registry.
2. Native-path payload/PCK/support-file routing into an Aurora project.
3. Animation-package dependency analyzer.
4. `.propsprofile` and `.arenaprofile` lossless readers/writers from documented text contracts.
5. Import-existing-PCK workflow in Audio Studio.
6. Catalog updates that distinguish compatibility from native authoring.

### Phase B — existing backend to focused UI

1. Aurora CLIPS Editor using current codecs.
2. ADefs/Cutscene package view.
3. Prop Profile Editor and coordinate preview.
4. Match-type read-only inspector.
5. Commentary/audio category readers.

### Phase C — schema research required

1. `.propmaps` binary schema.
2. `.moveset25` binary schema and JSON contract.
3. YCL codec.
4. Arena light/particle/scene JSFB and audience `.inst` codecs.

### Phase D — runtime/version-dependent or high risk

1. Director/freecam loader plug-in.
2. Infinite finishers, squash-match, and QOL runtime plug-ins.
3. HKT authoring.
4. Full independent Aurora Arena Blender toolkit.
5. Full independent character-port Blender toolkit.

## Acceptance definition

A capability is not complete merely because a file opens. For each Aurora-owned equivalent require:

- exact supported input versions and formats;
- no-change round-trip proof where a writer is involved;
- targeted edit proof with all unrelated bytes/records preserved where required;
- project-path and provenance integration;
- output audit and collision report;
- CAK/PCK archive verification when applicable;
- packaged Electron/Blender test;
- separate owner/runtime acceptance only when the result must be proven in WWE 2K26.

No reference executable needs to be shipped for Phases A or B. The fastest useful result is interoperability plus project intake, followed by focused Aurora editors for formats whose codecs already exist.
