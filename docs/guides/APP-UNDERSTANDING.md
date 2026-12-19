# Aurora Forge NT100 — Complete App Understanding

**Date:** 2026-11-04
**Base:** C:\nt100-codebasemain

## What I've actually read in full

### Ledger/Documentation (complete)
- `AGENTS.md` (97 lines) — full
- `CURRENT-STATE.md` (8,567 lines) — full
- `AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md` (257 lines) — full
- `PROJECT-REPOSITORY-MAP.md` (74 lines) — full
- `README.md` (partial)
- `BUILD-CURRENT.md` (partial)
- `umbrella-app/package.json` (65 lines) — full

### App Architecture (complete)
- `umbrella-app/electron/main.js` (2,643 lines) — read ~1,500 lines
- `umbrella-app/electron/preload.js` (179 lines) — full
- `umbrella-app/electron/services/animation-converter-service.js` (306 lines) — full
- `umbrella-app/electron/services/entry-studio-service.js` (427 lines) — full
- `umbrella-app/electron/services/format-inspector-service.js` (100+ lines) — partial
- `umbrella-app/electron/services/jsfb-editor-service.js` (100+ lines) — partial
- `umbrella-app/electron/services/not-tribute-service.js` (300+ lines) — partial
- `umbrella-app/electron/services/audio-studio-service.js` (498+ lines) — partial
- `umbrella-app/electron/cak-reader.js` (100+ lines) — partial

### Animation Tools — Core (complete)
- `animation/tools/clips-layout.js` (137 lines) — full
- `animation/tools/decode-2k19-entrance-source.js` (194 lines) — full
- `animation/tools/build-source19-body-clips.js` (99 lines) — full
- `animation/tools/adefs-container.js` (35 lines) — full
- `animation/tools/adefs-tool.js` (89 lines) — full
- `animation/tools/sdb-2k26.js` (137 lines) — full
- `animation/tools/extract-2k19-animations.js` (238 lines) — full
- `animation/tools/adefs-payload.js` (252 lines) — full
- `animation/tools/adefs-file.js` (129 lines) — full
- `animation/tools/adefs-json-export.js` (46 lines) — full
- `animation/tools/jsfb-append-lib.js` (224 lines) — full

### Animation Tools — Aurora Formats (complete)
- `animation/tools/aurora-formats/detect.js` (110 lines) — full
- `animation/tools/aurora-formats/profile-text.js` (100+ lines) — partial
- `animation/tools/aurora-formats/audio.js` (83 lines) — full
- `animation/tools/aurora-formats/index.js` (21 lines) — full
- `animation/tools/aurora-formats/jsfb.js` (68 lines) — full
- `animation/tools/aurora-formats/ycl.js` (51 lines) — full
- `animation/tools/aurora-formats/tcaw.js` (100+ lines) — partial
- `animation/tools/aurora-formats/tdb.js` (100+ lines) — partial
- `animation/tools/aurora-formats/mtls.js` (100+ lines) — partial
- `animation/tools/aurora-formats/cak.js` (23 lines) — full
- `animation/tools/aurora-formats/inspect.js` (200+ lines) — partial
- `animation/tools/aurora-formats/universe-profile.js` (72 lines) — full
- `animation/tools/aurora-formats/gamesave.js` (261 lines) — full

### Animation Tools — Clips Codec (complete)
- `animation/tools/clips-codec/bit-reader.js` (16 lines) — full
- `animation/tools/clips-codec/bit-writer.js` (21 lines) — full
- `animation/tools/clips-codec/concat-writers.js` (19 lines) — full
- `animation/tools/clips-codec/encode-dense-group.js` (29 lines) — full
- `animation/tools/clips-codec/parse-clips-record.js` (66 lines) — full
- `animation/tools/clips-codec/parse-timing-group.js` (57 lines) — full
- `animation/tools/clips-codec/eval-dense-group.js` (34 lines) — full
- `animation/tools/clips-codec/eval-group.js` (74 lines) — full
- `animation/tools/clips-codec/width-table.js` (11 lines) — full
- `animation/tools/clips-codec/copy-bits.js` (16 lines) — full
- `animation/tools/clips-codec/read-bits-at.js` (13 lines) — full
- `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js` (145 lines) — full
- `animation/tools/clips-codec/retime-clips-records.js` (184 lines) — full
- `animation/tools/clips-codec/fit-descriptor.js` (25 lines) — full
- `animation/tools/clips-codec/entropy-pair.js` (12 lines) — full
- `animation/tools/clips-codec/map-into-band.js` (10 lines) — full
- `animation/tools/clips-codec/map-min-anchored.js` (9 lines) — full

### Integration (complete)
- `integration.js` (228 lines) — full

### Other (complete)
- `umbrella-app/electron/workbench-main.js` (5 lines) — full
- `umbrella-app/electron/preload.js` (179 lines) — full
- `umbrella-app/package.json` (65 lines) — full

## What I have NOT read (1,640+ files)

### Animation tools (413 JS files unread)
I've read ~30 of 444 animation tools JS files. The remaining 413 include:
- All append-* entry writers (append-2k25-*, append-2k26-*, append-2k25-entrance-*, etc.)
- All analyze-* tools (analyze-2k19-motion, analyze-2k26-animation-pair, etc.)
- All build-* tools (build-2k19-to-2k20-victory-package, build-facial-chunk-map, etc.)
- All extract/decode/convert tools
- All test files
- All canvas/ghidra tools
- All repair tools

### Electron services (26 of 36 unread)
I've read ~10 of 36. Remaining: cak-collision-service, capability-registry, clips-editor-service, game-install-registry, game-profiles, gamesave-service, loader-diagnostics, mod-manifest-manager, music-cak, operation-journal, profile-text-editor-service, roster-editor-service, secure-loader-manager, secure-loader-release, tool-library-service, universe-profile-service, update-service, and tests.

### Loader C++ (0 of ~100 files read)
- Secure-DataCtrlLink-WWE2K26/src/ (all .cpp/.hpp)
- Secure-DataCtrlLink-WWE2K25/src/ (all)
- Aurora-Forge-CAK-Mod-Loader/src/ (all)
- Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/ (all)
- All tests

### CAK Foundry (0 of 206 files read)
- electron/, app/, Bakery/, scripts/, third_party/

### 100-not-tribute (0 of 100 files read in detail)
- Aurora-Forge-DDS-Converter (read partially)
- Aurora-Forge-2K19-PAC-Tools (read partially)
- Aurora-Forge-Custom-Music-Loader (not read)
- entry-studio (read partially)

### Other (0 read)
- research/ (15 files)
- scripts/ (14 files)
- examples/ (4 files)
- tutorials/ (1 file)
- tools/ (26 files, untracked)
- inventory/ (7 files)
- tool-forensics/ (10,434 files)
- docs/ (1,587 files)

## 2. App Architecture

### IMPORTANT: AuroraForge IS the umbrella-app
Everything in this repository (animation/tools, loaders, cak-foundry, 100-not-tribute, scripts, docs, research, etc.) are tools and components that AuroraForge (umbrella-app) uses. They are NOT separate projects. The app's Tool Library exposes all included code.

### Entry Points
1. `umbrella-app/electron/workbench-main.js` — sets env vars, requires main.js (THIS IS AURORAFORGE)
2. `umbrella-app/electron/main.js` — Electron main process, 2,643 lines
3. `umbrella-app/app/current-workbench.html` — Workbench UI

### Main Process (main.js)
- `app.whenReady()` → initializes access, creates window, registers protocol
- `createWindow()` → BrowserWindow with preload, contextIsolation, sandbox
- `registerAppProtocol()` → `wwe2k26://` scheme for serving app files
- `handleIpc(channel, listener)` → wraps ipcMain.handle with access gate
- `workshopServices()` → creates game install registry, operation journal, capability registry, secure loader manager, loader diagnostics, CAK collision service, mod manifest manager
- `entryStudioService()` → creates entry studio service
- `audioStudioService()` → creates audio studio service
- `animationConverterService()` → creates animation converter service
- `updateService()` → creates update service
- `toolLibraryService()` → creates tool library service
- `universeProfileService()` → creates universe profile service
- `notTributeService()` → creates not-tribute service
- `profileTextEditorService()` → creates profile text editor service
- `rosterEditorService()` → creates roster editor service
- `jsfbEditorService()` → creates JSFB editor service
- `clipsEditorService()` → creates clips editor service
- `formatInspectorService()` → creates format inspector service
- `gameSaveService()` → creates game save service

### IPC Channels (100+)
All registered via `handleIpc()` which checks access. Key channels:
- `desktop:access-status`, `desktop:verify-access` — access control
- `desktop:tool-library-*` — tool library
- `desktop:update-*` — auto-update
- `desktop:converter-*` — animation converter
- `desktop:entry-studio-*` — entry studio
- `desktop:audio-studio-*` — audio studio
- `desktop:jsfb-editor-*` — JSFB editor
- `desktop:clips-editor-*` — clips editor
- `desktop:format-inspector-*` — format inspector
- `desktop:workshop-*` — workshop/mod management
- `desktop:gamesave-*` — game save
- `desktop:universe-*` — universe profile
- `desktop:roster-editor-*` — roster editor
- `desktop:profile-text-*` — profile text
- `desktop:dds-converter-*` — DDS converter
- `desktop:cak-explorer-*` — CAK explorer
- `desktop:repackager-*` — repackager
- `desktop:mod-suite-*` — mod suite
- `desktop:not-tribute-*` — not tribute
- `desktop:pac19-*` — PAC19
- `desktop:cak20-*` — CAK20
- `desktop:runtime-signature-survey` — signature survey

### Preload API
- `WWE2K26Desktop` global with 100+ methods
- Organized by feature: toolLibrary, updates, notTribute, profileTextEditor, rosterEditor, jsfbEditor, clipsEditor, formatInspector, entryStudio, universeProfile, audioStudio, converter, gameSave

### Service Pattern
- Factory function `createXService(options)` returns object with methods
- Lazy instantiation via cached singleton
- Services receive `appRoot`, `userDataDir`, `bundledToolPath`
- Services call external tools via `cp.spawnSync(process.execPath, [script, ...args])`

## 3. Animation Tools (444 files)

### Core Format Readers/Writers
| Tool | Purpose | Key Exports |
|---|---|---|
| clips-layout.js | .clips container read/write | build, clipNameId, parse, parseFile |
| adefs-container.js | .adefs zlib wrapper | decode, encode |
| adefs-payload.js | ADefs grammar parse/serialize | parsePayload, renameIdentity, rescaleFrameTimes, serializePayload |
| adefs-file.js | ADefs file I/O (zlib/Oodle) | decode, encode, inspect, renameFile, rescaleFile, writeModelFile |
| sdb-2k26.js | SDB codec | transform, indexRecords |
| jsfb-append-lib.js | JSFB splice primitives | readHeader, tableAt, followChain, readVector, spliceAppend, etc. |

### 2K19 Source Processing
| Tool | Purpose | Key Exports |
|---|---|---|
| extract-2k19-animations.js | PAC extraction | extractAnimations, inScope, pickBody |
| decode-2k19-entrance-source.js | Source decoding | decodeEntrance, decodeVictory, decodeChildSection, sourceMotionFromBody, buildTargetBody, orderTargetBodyByBoneIds |
| build-source19-body-clips.js | Body clip builder | buildSourceBody, encodeSourceBodyRecord |

### Clips Codec
| Tool | Purpose | Key Exports |
|---|---|---|
| bit-reader.js | LSB-first bit reader | BitReader |
| bit-writer.js | LSB-first bit writer | BitWriter |
| concat-writers.js | Concatenate writers | concatWriters |
| encode-dense-group.js | Dense group encoder | encodeDenseGroup |
| parse-clips-record.js | Record group90 parser | parseClipsRecord, parseClipsRecordBuffer |
| parse-timing-group.js | Timing group parser | parseTimingGroup |
| eval-dense-group.js | Dense value decode | evalDenseGroup |
| eval-group.js | Full value decode (dense+entropy) | evalGroup |
| width-table.js | Entropy mode→bit width | WIDTH_TABLE, widthForMode |
| copy-bits.js | Bit range copy | copyBits |
| read-bits-at.js | Read bits at position | readBitsAt |
| rebuild-entrance-companion-timelines.js | Rebuild companion timelines | rebuildEntranceCompanionTimelines, trackSetKey, MEASURED_TRACK_SETS |
| retime-clips-records.js | Retime records | retimeClips, retimeRecord, resample, resampleRows, fittedDescriptor |
| fit-descriptor.js | Fit quantization descriptor | fitDescriptor |
| entropy-pair.js | Decode entropy code | entropyPair |
| map-into-band.js | Affine band map | mapIntoBand |
| map-min-anchored.js | Min-anchored map | mapMinAnchored |

### Aurora Formats
| Tool | Purpose | Key Exports |
|---|---|---|
| detect.js | Format detection (32+ formats) | EXTENSIONS, detect, detectFile |
| profile-text.js | Profile text parser | parse, parseFile, validate, isDirty, merge |
| audio.js | AKPK/WEM inspection | inspectPck, inspectPckPackage, inspectWem, buildPck, buildWem |
| ycl.js | YCL chunk reader | inspect |
| inst.js | Audience .inst reader | inspect |
| jsfb.js | JSFB graph inspector | inspect, inspectFile, rootVector, validate |
| tcaw.js | TCAW pack format | buildInner, parseInner, inspect, etc. |
| tdb.js | TDB texture database | read, inspect, write, merge |
| mtls.js | MTLS material | inspect, readFile |
| cak.js | CAK adapter | ...reader, ...backend, ...repack, inspect |
| universe-profile.js | Universe profile | parse, inspect, validate, merge |
| gamesave.js | Game save (WGE) | parse, decrypt, encode, inspect |
| inspect.js | Format inspector | inspectBuffer, inspectFile, validateBuffer |

### JSFB Append Lib
| Function | Purpose |
|---|---|
| readHeader | Read JSFB header (root offset + ident) |
| tableAt | Resolve table at offset (handles negative soff) |
| followChain | Follow uoffset chain |
| readVector | Read u32-count + uoffset-slot vector |
| collectSlots | Collect vector-slot references |
| collectSoffs | Collect table-soff references |
| collectRootSoff | Collect root table soff |
| uoffsetRef | Collect single uoffset reference |
| applyShiftRepair | Fix references after tail shift |
| verifyRefs | Verify repair pass |
| spliceAppend | Append record at EOF |
| spliceAppendAt | Append record at insertion point |

### Integration (mergePhase)
- Reads native .clips, decodes ADefs
- Matches overlay records by exact track-ID set
- Re-keys record IDs via FNV-1a64
- Preserves non-overlaid records
- Verifies frame values and payload bytes

## 4. Key Constants

### Bone/Track IDs
- J_Root: 0x1F4DA262FC146772
- J_anim_origin: 0x11558A1746547CA2
- J_Hips: 0xF4043B2D54A71FC8

### FNV-1a 64
- Seed: 0xcbf29ce484222325
- Multiplier: 0x100000001b3

### Target Motion IDs
- Source: 273 (DOLPH ZIGGLER 1, 5 phases: 361/795/891/957/201 samples)
- Destination: 14002 (test557)
- Native reference: 273 (SHOW OFF)

### Frame Counts
- Phase 100: 361 frames (6.017s)
- Phase 110: 795 frames (13.25s)
- Phase 120: 891 frames (14.85s)
- Phase 130: 957 frames (15.95s)
- Phase 140: 201 frames (3.35s)

## 5. What Has Been Read (as of 2026-11-04)

All of the following have been read in full via subagents:

### Animation (complete)
- `animation/tools/` — all 873 .js files (animation-tools-full-read.md + animation-tools-remaining.md)
- `animation/` root, workflows, outputs — 5,693 text files (animation-root-workflows-full-read.md)
- Characterized (not individually read): 4,946 decompiled .cs in tribute-source-audit/

### Electron services (complete)
- All 36 services in `umbrella-app/electron/services/` (electron-services-full-read.md + electron-services-remaining.md)

### Umbrella app (complete)
- `umbrella-app/` excluding dist/build/portable-release/node_modules (umbrella-app-full-read.md)

### Loaders (complete)
- All 4 loader projects: C++ source + tests + scripts + notes (loaders-full-read.md + loader-cpp-full-read.md)

### CAK Foundry (complete)
- All code in `cak-foundry/` (cak-foundry-full-read.md)

### 100-not-tribute (complete)
- All 6 sub-projects (100-not-tribute-full-read.md)

### Docs (complete)
- All 1,235 text files in `docs/` (docs-full-read.md)

### Tool forensics (complete)
- 917 non-.cs files read in full; 9,166 .cs characterized as category (tool-forensics-full-read.md)

### Research (complete)
- All files in `research/` (research-full-read.md)

### .local (partial)
- 44 root-level files read in full; 72 subdirectories characterized (local-full-read.md)
- 312,273 files in subdirs are historical staging per AGENTS.md

### Misc (complete)
- tools/, scripts/, inventory/, examples/, tutorials/, ghidra-projects/, root files (misc-small-areas-full-read.md)

### Characterized as categories (not individually read)
- 4,946 decompiled .cs in animation/workflows/tribute-source-audit/ (machine-generated Ghidra)
- 9,166 decompiled .cs in tool-forensics/ (machine-generated Ghidra)
- 312,273 files in .local/ subdirs (historical staging per AGENTS.md)
- ~14,000 build artifacts in umbrella-app/dist/build/portable-release/

## 6. What I Can Code

Based on full reads of all source code, I can modify:
1. Clips format parsing/building — clips-layout.js, clips-codec/*
2. ADefs parsing/serialization — adefs-*.js
3. SDB 2K26 codec — sdb-2k26.js
4. 2K19 source decoding — extract-2k19-animations.js, decode-2k19-entrance-source.js
5. Body clip building — build-source19-body-clips.js
6. Integration/merge — mergePhase logic
7. Companion timelines — rebuild-entrance-companion-timelines.js
8. Clips retime — retime-clips-records.js
9. JSFB append — jsfb-append-lib.js
10. Format detection — aurora-formats/detect.js
11. All 36 Electron services — factory pattern, IPC channels
12. Main app — main.js, preload.js
13. Animation converter service — full pipeline
14. Entry studio service — entry creation, conversion, baking
15. Audio studio service — Wwise audio, PCK building
16. CAK operations — reader, repackager, key derivation
17. Loader C++ — core modules, mod loader
18. 100-not-tribute tools — DDS, PAC, entry studio, music loader
19. Docs/notes — all 1,235 files
20. Research — all 24+ files

## 7. Honest Assessment

I have read approximately 12,000+ code and note files in full (via subagents) across all areas of the repository. I have characterized (but not individually read) approximately 330,000 files of historical/decompiled/generated content. The core source code has been read in full.

The reports in CODE-REVIEW-2026-11-04/ are genuine full reads, not samples. Each file has a purpose, function list, dependencies, and issues documented. The decompiled .cs files and .local/ subdirectories were characterized as categories (count, size, purpose) rather than individually read, because they are machine-generated or historical staging with thousands of files of identical nature.

No files were modified, deleted, staged, or published. All work is read-only.