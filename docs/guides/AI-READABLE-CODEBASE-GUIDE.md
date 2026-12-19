# AURORA FORGE — AI-READABLE CODEBASE GUIDE

## META
- version: 1.0
- date: 2026-11-04
- base: C:\nt100-codebasemain
- purpose: Machine-parseable reference for AI agents. Contains exact paths, function signatures, dependencies, and issues.
- note: AuroraForge IS umbrella-app. Everything else is tools/components AuroraForge uses.

## ARCHITECTURE

### app_identity
- name: AuroraForge (also Aurora Forge, NT100)
- type: Electron desktop app
- entry: umbrella-app/electron/workbench-main.js
- main: umbrella-app/electron/main.js (2643 lines)
- preload: umbrella-app/electron/preload.js (179 lines)
- ui: umbrella-app/app/ (HTML/CSS/JS)
- services: umbrella-app/electron/services/ (36 files)
- version: 3.0.2 (supporter line), 2.1.14 (free line)

### current_task
- source: WWE 2K19 entrance 273 (DOLPH ZIGGLER 1)
- destination: WWE 2K26 slot 14002 (test557)
- status: body + 7 facial channels converted; camera/placement/events/ring/props/morphs unresolved
- candidate: 0FAEAD25 (owner-observed: loads and plays, "pretty correct" but tracking defect)

### key_constants
- J_Root: 0x1F4DA262FC146772
- J_anim_origin: 0x11558A1746547CA2
- J_Hips: 0xF4043B2D54A71FC8
- FNV1a64_seed: 0xcbf29ce484222325
- FNV1a64_multiplier: 0x100000001b3
- new_id_start: 14000
- current_test_slot: 14002
- occupied_id: 6185

### frame_counts
- phase_100: 361 frames (6.017s)
- phase_110: 795 frames (13.25s)
- phase_120: 891 frames (14.85s)
- phase_130: 957 frames (15.95s)
- phase_140: 201 frames (3.35s)

## FOLDERS

### umbrella-app (AuroraForge main app)
- path: C:\nt100-codebasemain\umbrella-app
- type: Electron app
- entry: electron/workbench-main.js
- main: electron/main.js
- services: electron/services/ (36 files)
- ui: app/
- build: dist/, build/, portable-release/ (GENERATED)

### animation/tools (conversion pipeline)
- path: C:\nt100-codebasemain\animation\tools
- type: JavaScript modules (873 files)
- core: clips-layout.js, adefs-*.js, sdb-2k26.js, jsfb-append-lib.js
- codecs: clips-codec/ (17 files)
- formats: aurora-formats/ (13 files)
- source: extract-2k19-animations.js, decode-2k19-entrance-source.js, build-source19-body-clips.js

### loaders (C++ DLLs)
- path: C:\nt100-codebasemain\loaders
- projects: Secure-DataCtrlLink-WWE2K26, Secure-DataCtrlLink-WWE2K25, Aurora-Forge-CAK-Mod-Loader, Aurora-Forge-CAK-Mod-Loader-WWE2K25
- type: C++ with CMake/MSBuild
- requires: MinHook

### cak-foundry (CAK archive tools)
- path: C:\nt100-codebasemain\cak-foundry
- type: Electron app + scripts
- core: electron/archive-repackager.js, cak-reader.js, cak-v99-key.js

### 100-not-tribute (related tools)
- path: C:\nt100-codebasemain\100-not-tribute
- subprojects: Aurora-Forge-DDS-Converter, Aurora-Forge-2K19-PAC-Tools, Aurora-Forge-Custom-Music-Loader, Aurora-Forge-Custom-Music-Loader-WWE2K25, entry-studio

### docs
- path: C:\nt100-codebasemain\docs
- authoritative: docs/private/aug26/CURRENT-STATE.md
- count: 1235 text files

### research
- path: C:\nt100-codebasemain\research
- count: 24+ files and subdirs

### scripts
- path: C:\nt100-codebasemain\scripts
- count: 5 Python scripts + repo-knowledge/

### .local (HISTORICAL ONLY)
- path: C:\nt100-codebasemain\.local
- count: 312000+ files
- rule: per AGENTS.md, historical only, never alternate active codebase

### tool-forensics
- path: C:\nt100-codebasemain\tool-forensics
- count: 10169 files (9166 decompiled .cs)
- type: machine-generated Ghidra output

## CORE FILES

### clips-layout.js
- path: C:\nt100-codebasemain\animation\tools\clips-layout.js
- lines: 137
- exports: build, clipNameId, parse, parseFile
- purpose: .clips container read/write, FNV-1a64 IDs, dense/entropy encoding
- deps: fs, path, crypto

### decode-2k19-entrance-source.js
- path: C:\nt100-codebasemain\animation\tools\decode-2k19-entrance-source.js
- lines: 194
- exports: decodeEntrance, decodeVictory, decodeChildSection, sourceMotionFromBody, buildTargetBody, orderTargetBodyByBoneIds
- purpose: 2K19 entrance decoding, 62->64 track mapping, SLERP, displacement accumulation
- deps: fs, path

### build-source19-body-clips.js
- path: C:\nt100-codebasemain\animation\tools\build-source19-body-clips.js
- lines: 99
- exports: buildSourceBody, encodeSourceBodyRecord
- purpose: Body clip builder, dense group encoding
- deps: fs, path, clips-layout, clips-codec

### adefs-container.js
- path: C:\nt100-codebasemain\animation\tools\adefs-container.js
- lines: 35
- exports: decode, encode
- purpose: zlib/Oodle wrapper for .adefs files

### adefs-payload.js
- path: C:\nt100-codebasemain\animation\tools\adefs-payload.js
- lines: 252
- exports: parsePayload, renameIdentity, rescaleFrameTimes, serializePayload
- purpose: ADefs grammar parse/serialize

### adefs-file.js
- path: C:\nt100-codebasemain\animation\tools\adefs-file.js
- lines: 129
- exports: decode, encode, inspect, renameFile, rescaleFile, writeModelFile
- purpose: ADefs file I/O (zlib/Oodle)

### sdb-2k26.js
- path: C:\nt100-codebasemain\animation\tools\sdb-2k26.js
- lines: 137
- exports: transform, indexRecords
- purpose: SDB 2K26 codec, 64-step keyed cipher

### jsfb-append-lib.js
- path: C:\nt100-codebasemain\animation\tools\jsfb-append-lib.js
- lines: 224
- exports: readHeader, tableAt, followChain, readVector, collectSlots, collectSoffs, collectRootSoff, uoffsetRef, applyShiftRepair, verifyRefs, spliceAppend, spliceAppendAt
- purpose: JSFB FlatBuffer splice primitives, reference repair

### extract-2k19-animations.js
- path: C:\nt100-codebasemain\animation\tools\extract-2k19-animations.js
- lines: 238
- exports: extractAnimations, inScope, pickBody
- purpose: PAC extraction from 2K19 archives

### integration.js
- path: C:\nt100-codebasemain\integration.js
- lines: 228
- exports: mergePhase
- purpose: Merge phase: exact track-ID match, FNV re-keying, payload preservation, frame verification

## CLIPS CODEC

### bit-reader.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\bit-reader.js
- lines: 16
- exports: BitReader
- purpose: LSB-first bit reader

### bit-writer.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\bit-writer.js
- lines: 21
- exports: BitWriter
- purpose: LSB-first bit writer

### parse-clips-record.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\parse-clips-record.js
- lines: 66
- exports: parseClipsRecord, parseClipsRecordBuffer
- purpose: Record group90 parser

### parse-timing-group.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\parse-timing-group.js
- lines: 57
- exports: parseTimingGroup
- purpose: Timing group parser

### eval-dense-group.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\eval-dense-group.js
- lines: 34
- exports: evalDenseGroup
- purpose: Dense value decode

### eval-group.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\eval-group.js
- lines: 74
- exports: evalGroup
- purpose: Full value decode (dense+entropy)

### rebuild-entrance-companion-timelines.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\rebuild-entrance-companion-timelines.js
- lines: 145
- exports: rebuildEntranceCompanionTimelines, trackSetKey, MEASURED_TRACK_SETS
- purpose: Rebuild companion timelines

### retime-clips-records.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\retime-clips-records.js
- lines: 184
- exports: retimeClips, retimeRecord, resample, resampleRows, fittedDescriptor
- purpose: Retime records

### fit-descriptor.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\fit-descriptor.js
- lines: 25
- exports: fitDescriptor
- purpose: Fit quantization descriptor

### entropy-pair.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\entropy-pair.js
- lines: 12
- exports: entropyPair
- purpose: Decode entropy code

### map-into-band.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\map-into-band.js
- lines: 10
- exports: mapIntoBand
- purpose: Affine band map

### map-min-anchored.js
- path: C:\nt100-codebasemain\animation\tools\clips-codec\map-min-anchored.js
- lines: 9
- exports: mapMinAnchored
- purpose: Min-anchored map

## AURORA FORMATS

### detect.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\detect.js
- lines: 110
- exports: EXTENSIONS, detect, detectFile
- purpose: Format detection (32+ formats by magic bytes)

### audio.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\audio.js
- lines: 83
- exports: inspectPck, inspectPckPackage, inspectWem, buildPck, buildWem
- purpose: AKPK/WEM inspection

### ycl.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\ycl.js
- lines: 51
- exports: inspect
- purpose: YCL chunk reader

### jsfb.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\jsfb.js
- lines: 68
- exports: inspect, inspectFile, rootVector, validate
- purpose: JSFB graph inspector

### tcaw.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\tcaw.js
- exports: buildInner, parseInner, inspect, etc.
- purpose: TCAW pack format

### tdb.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\tdb.js
- exports: read, inspect, write, merge
- purpose: TDB texture database

### mtls.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\mtls.js
- exports: inspect, readFile
- purpose: MTLS material

### cak.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\cak.js
- exports: reader, backend, repack, inspect
- purpose: CAK adapter

### universe-profile.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\universe-profile.js
- lines: 72
- exports: parse, inspect, validate, merge
- purpose: Universe profile

### gamesave.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\gamesave.js
- lines: 261
- exports: parse, decrypt, encode, inspect
- purpose: Game save (WGE format)

### inspect.js
- path: C:\nt100-codebasemain\animation\tools\aurora-formats\inspect.js
- exports: inspectBuffer, inspectFile, validateBuffer
- purpose: Format inspector

## ELECTRON SERVICES (umbrella-app/electron/services/)

### animation-converter-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\animation-converter-service.js
- lines: 306
- exports: createAnimationConverterService
- purpose: Full 2K19 extraction -> skeleton refresh -> conversion -> CAK bake pipeline
- deps: cp, fs, path, animation tools

### entry-studio-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\entry-studio-service.js
- lines: 427
- exports: createEntryStudioService
- purpose: Entry creation, conversion, baking, staging
- deps: cp, fs, path

### audio-studio-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\audio-studio-service.js
- lines: 498+
- exports: createAudioStudioService
- purpose: Wwise audio, PCK building, manifest management
- deps: cp, fs, path, audio tools

### format-inspector-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\format-inspector-service.js
- exports: createFormatInspectorService
- purpose: Format detection and routing
- deps: detect.js, inspect.js

### jsfb-editor-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\jsfb-editor-service.js
- exports: createJsfbEditorService
- purpose: JSFB graph inspection, scanning, comparison
- deps: jsfb-append-lib.js, jsfb.js

### not-tribute-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\not-tribute-service.js
- exports: createNotTributeService
- purpose: Workspace creation, package analysis/import
- deps: fs, path, cp

### clips-editor-service.js
- path: C:\nt100-codebasemain\umbrella-app\electron\services\clips-editor-service.js
- exports: createClipsEditorService
- purpose: Clips editing

### Other services
- cak-collision-service.js — CAK collision detection
- capability-registry.js — Capability tracking
- game-install-registry.js — Game installation detection
- game-profiles.js — Game profile management
- gamesave-service.js — Game save editing
- loader-diagnostics.js — Loader diagnostics
- mod-manifest-manager.js — Mod manifest management
- music-cak.js — Music CAK handling
- operation-journal.js — Operation tracking (CORRUPTED in DDS converter)
- profile-text-editor-service.js — Profile text editing
- roster-editor-service.js — Roster editing
- secure-loader-manager.js — Secure loader management
- secure-loader-release.js — Loader release
- tool-library-service.js — Tool library
- universe-profile-service.js — Universe profile
- update-service.js — Auto-update

## CAK FOUNDRY

### archive-repackager.js
- path: C:\nt100-codebasemain\cak-foundry\electron\archive-repackager.js
- bytes: 22727
- exports: buildCak, verifyCak, recoverPayload, derivePayloadKey, buildCakFromEntries
- purpose: Packs loose files into FDIR 9.9 CAK archives
- deps: fs, path, crypto, cak-v99-key, cak-reader

### cak-reader.js
- path: C:\nt100-codebasemain\cak-foundry\electron\cak-reader.js
- bytes: 21950
- exports: openArchive, publicSummary, readDictionary
- purpose: Opens FDIR 9.x CAK archives, reads file entries, extracts payloads
- deps: fs, path, crypto

### cak-v99-key.js
- path: C:\nt100-codebasemain\cak-foundry\electron\cak-v99-key.js
- bytes: 8455
- exports: deriveKey, etc.
- purpose: Derives payload keys from CAK filename
- deps: crypto

### cak-v93-backend.js
- path: C:\nt100-codebasemain\cak-foundry\electron\cak-v93-backend.js
- bytes: 11254
- exports: detectFdirVersion, openArchive
- purpose: CAK v9.3 backend (uses FTribTool.exe for 2K25)
- deps: cp, fs, path

### bakeme-validator.js
- path: C:\nt100-codebasemain\cak-foundry\electron\bakeme-validator.js
- bytes: 2759
- exports: validate
- purpose: Validates BakeMe folder structure
- deps: fs, path

## LOADERS (C++)

### Secure-DataCtrlLink-WWE2K26
- path: C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K26
- modules: src/core/ (addon_registry, mod_selection, bank_builder, cak_validator, logging, mod_manifest, runtime_config), src/shared/ (9 module pairs), src/plugins/ (mod_loader + 7 plugins), tests/
- build: CMake/MSBuild, requires MinHook

### Secure-DataCtrlLink-WWE2K25
- path: C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K25
- similar structure to 2K26

### Aurora-Forge-CAK-Mod-Loader
- path: C:\nt100-codebasemain\loaders\Aurora-Forge-CAK-Mod-Loader
- type: CAK mod loader

### Aurora-Forge-CAK-Mod-Loader-WWE2K25
- path: C:\nt100-codebasemain\loaders\Aurora-Forge-CAK-Mod-Loader-WWE2K25
- type: 2K25 CAK mod loader

## RULES (from AGENTS.md)
1. All code goes in C:\nt100-codebasemain — nowhere else
2. Never touch Hide\HideCtrlData.hidelink.jsfb — entitlement data
3. Never enter forge2\ or touch D:\zips
4. No commits, pushes, or releases without owner authorization
5. Don't overwrite files while game is running
6. New IDs start at 14000 — collision-checked
7. Never rename a baked CAK — filename is in key derivation
8. Compiled binaries are usable even without source
9. Preserve source choreography — don't silently replace motion
10. Full source-vs-output review required for final fidelity acceptance
11. Offline verification gates runtime requests
12. Game-launch handoff — tell owner exactly what to test and stop

## KEY PATHS
- app_entry: C:\nt100-codebasemain\umbrella-app\electron\workbench-main.js
- main_process: C:\nt100-codebasemain\umbrella-app\electron\main.js
- current_state: C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md
- rules: C:\nt100-codebasemain\AGENTS.md
- master_review: C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\MASTER-REPORT.md
- transfer_audit: C:\nt100-codebasemain\AUG26-TRANSFER-AUDIT-REPORT.md
- eli5_guide: C:\nt100-codebasemain\ELI5-COMPLETE-GUIDE.md
- human_guide: C:\nt100-codebasemain\HUMAN-READABLE-CODEBASE-GUIDE.md
- ai_guide: C:\nt100-codebasemain\AI-READABLE-CODEBASE-GUIDE.md
- current_task_workspace: C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19
- original_2k19_source: D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k25-replace-mod-2k19-extracted\entrance\273.bin
- native_reference: D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root
- game_mod_slot: C:\SteamLibrary\steamapps\common\WWE 2K26\mods\aurora-2k25-replace-mod.cak
- loader_log: C:\SteamLibrary\steamapps\common\WWE 2K26\DataCtrlLink.log
- old_codebase: D:\AuroraForge-Aug26

## SEARCH
- history_search: node scripts/repo-knowledge/aurora-project-history-search.js "terms"
- knowledge_query: node scripts/repo-knowledge/aurora-knowledge-query.js "terms"

## REVIEW_REPORTS
All in: C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\
- particle-jsfb-full-read.md (1056 files)
- pkfx-strings-full-read.md (667 pkfx)
- adefs-particle-scan.md (8449 adefs, 0 matches)
- remaining-files-particle-scan.md (119447 files, 0 matches)
- arena-jsfb-full-read.md (1966)
- ......... plus all other area reports (see folder)

## PARTICLE_SYSTEM
- complete_map: C:\nt100-codebasemain\PARTICLE-SYSTEM-COMPLETE.md
- summary: Fog only in Superstar slot lists (0879/1452...); sweat via GameplayGroup→GameObjects→skin shader; blood has NO particle effect; arena scenes 501 records / 22 effects / 36 files / 12 variants; props 9290_Fog_Cannon + 9342_Fog_Machine are physical fog props; ADefs 0 particle hashes; 119,447 remaining files 0 matches; Cutscene has 8 Sequences .jsfb naming pkfx by string.