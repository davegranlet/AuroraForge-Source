================================================================================
AURORA FORGE — COMPLETE CODEBASE GUIDE FOR HUMANS
================================================================================
Version: 1.0
Date: 2026-11-04
Base: C:\nt100-codebasemain
Purpose: Single-file reference covering every part of the codebase.
         Written for humans. Readable by anyone.

IMPORTANT: AuroraForge IS the umbrella-app (umbrella-app/). Everything else
in this repository (animation/, loaders/, cak-foundry/, 100-not-tribute/, etc.)
are tools and components that AuroraForge uses. They are NOT separate projects.

================================================================================
TABLE OF CONTENTS
================================================================================
1. What Is This Project
2. The Big Picture
3. Every Folder Explained
4. The Conversion Pipeline (10 Steps)
5. Every Key File and What It Does
6. AuroraForge (The Desktop App)
7. The Loaders (C++ DLLs)
8. CAK Foundry
9. Related Tools (100-not-tribute)
10. Documentation
11. How to Run Things
12. Common Tasks
13. What's Good vs Broken
14. What Was Lost from Old Codebase
15. Rules You Must Follow
16. Glossary
17. Quick Reference (Where Is X?)
18. All Exact File Paths
19. Particle System Complete (see PARTICLE-SYSTEM-COMPLETE.md)

================================================================================
1. WHAT IS THIS PROJECT
================================================================================

In one sentence: This project converts a wrestler's entrance from WWE 2K19
into WWE 2K26.

In more detail: In WWE video games, wrestlers have entrances (the walk to the
ring with music, lights, animations, camera angles). WWE 2K19 and WWE 2K26 store
this data in completely different file formats. You cannot just copy files. You
must:
  1. Read the 2K19 entrance data
  2. Understand the motion (how bones move)
  3. Re-encode it into the 2K26 format
  4. Package it so the game can read it
  5. Register it in the game's database

Current task:
  Source: WWE 2K19, entrance #273 (DOLPH ZIGGLER 1)
  Destination: WWE 2K26, slot #14002 (called "test557")

What is Aurora Forge? Aurora Forge (also called AuroraForge) is the name of the
MAIN APPLICATION. It is a desktop app (Electron) that provides a graphical
interface for all the conversion tools. Everything else in this repository
(animation/tools, loaders, cak-foundry, 100-not-tribute, scripts, docs, research,
etc.) are TOOLS AND COMPONENTS that AuroraForge uses. They are NOT separate
projects. The app's Tool Library exposes all the included code.

================================================================================
2. THE BIG PICTURE
================================================================================

AuroraForge IS the umbrella-app. Everything else is tools it uses.

  AURORAFORGE (umbrella-app/) = THE main desktop application
    |
    +-- Tool Library (exposes all included code)
    |     +-- animation/ (873 conversion tools)
    |     +-- loaders/ (C++ DLLs)
    |     +-- cak-foundry/ (CAK archive tools)
    |     +-- 100-not-tribute/ (DDS/PAC/music tools)
    |     +-- scripts/ (utility scripts)
    |     +-- docs/ (documentation)
    |     +-- research/ (research notes)
    |     +-- tools/ (misc tools)
    |
    Entry: umbrella-app/electron/workbench-main.js
    Main:  umbrella-app/electron/main.js (2,643 lines)
    UI:    umbrella-app/app/ (HTML/CSS/JS pages)

Folder sizes:
  animation/            ~17 GB (mostly game data)
  umbrella-app/         ~19 GB (mostly build artifacts)
  loaders/              ~19 MB
  cak-foundry/          ~65 MB
  100-not-tribute/      ~4 MB
  docs/                 ~773 MB
  research/             ~1 GB
  scripts/              ~0.1 MB
  tools/                ~0.1 MB
  inventory/            ~156 MB
  examples/             ~0 MB
  tutorials/            ~0 MB
  tool-forensics/       ~1.7 GB
  ghidra-projects/      ~0 MB
  .local/               ~24 GB (DON'T TOUCH)
  CODE-REVIEW-2026-11-04/ ~167 MB

================================================================================
3. EVERY FOLDER EXPLAINED
================================================================================

animation/ — Animation conversion tools (used by AuroraForge)
  tools/ (873 JS files — THE MAIN CONVERSION CODE)
    clips-layout.js (.clips container read/write)
    clips-codec/ (17 bit-level codec files)
    adefs-*.js (5 ADefs files)
    sdb-2k26.js (SDB codec)
    jsfb-append-lib.js (JSFB splice primitives)
    extract-2k19-animations.js
    decode-2k19-entrance-source.js
    build-source19-body-clips.js
    aurora-formats/ (13 format parsers)
  workflows/ (Per-entrance work folders)
    dolph-ziggler-1-2k19/ (CURRENT TASK)
      outputs/ (Baked CAKs, extracted data — 23 GB)
  app/ (Small Electron app for animation lab)
  blender_addon/ (Blender plugin for 3D preview)
  config/ (Release challenge config)

umbrella-app/ — AuroraForge (THE main app)
  electron/ (Main process + 36 services)
    main.js (2,643 lines, 100+ IPC channels)
    preload.js (Context bridge API)
    workbench-main.js (Entry point)
    services/ (36 service files)
    cak-reader.js (CAK reader)
  app/ (HTML/CSS/JS for the UI)
  scripts/ (Build scripts)
  dist/ (Built app — GENERATED, don't edit)
  build/ (Build artifacts — GENERATED)
  portable-release/ (Portable release — GENERATED)

loaders/ — Game mod loaders (C++ DLLs, used by AuroraForge)
  Secure-DataCtrlLink-WWE2K26/ (2K26 loader — C++)
  Secure-DataCtrlLink-WWE2K25/ (2K25 loader — C++)
  Aurora-Forge-CAK-Mod-Loader/ (CAK mod loader)
  Aurora-Forge-CAK-Mod-Loader-WWE2K25/ (2K25 CAK mod loader)

cak-foundry/ — CAK archive tools (used by AuroraForge)
  electron/ (15 JS files: reader, repackager, key derivation)
  app/ (HTML/CSS/JS UI)
  scripts/ (11 verification scripts)
  tools/ (AuroraCakHelper — C# project)

100-not-tribute/ — Related tools (used by AuroraForge)
  Aurora-Forge-DDS-Converter/ (DDS texture converter)
  Aurora-Forge-2K19-PAC-Tools/ (PAC archive tools)
  Aurora-Forge-Custom-Music-Loader/ (Custom music for 2K26)
  Aurora-Forge-Custom-Music-Loader-WWE2K25/ (Custom music for 2K25)
  entry-studio/ (Entry studio — Electron app)

docs/ — Documentation
  private/ (Private working docs)
    aug26/ (CURRENT-STATE.md — authoritative, 8,567 lines)
    AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md
  (1,235 text files) (Notes, research, evidence)
  history/ (Old guide/log — preserved for traceability)

research/ — Research notes and tools
  (24+ files and subdirs)

.local/ — Historical staging (DON'T TOUCH)
  (312,000+ files — per AGENTS.md: "historical only")

tool-forensics/ — Decompiled game binaries
  (10,169 files including 9,166 decompiled .cs from Ghidra)

scripts/ — Repo-level scripts
  (5 Python scripts for consolidation, reference, verification, knowledge search)

tools/ — Misc tools
  (SaveMemoryProbe)

inventory/ — Game file inventories
  (forge-v116, etc.)

examples/ — Example mods
tutorials/ — Tutorials
ghidra-projects/ — Ghidra reverse engineering projects

CODE-REVIEW-2026-11-04/ — All review reports
  (25 markdown files, ~167 MB total)

================================================================================
4. THE CONVERSION PIPELINE
================================================================================

Step 1: Extract from 2K19
  What: Read the 2K19 game file for entrance #273 and pull out all animation data
  Files: extract-2k19-animations.js, decode-2k19-entrance-source.js
  Output: Body motion, facial motion, camera data, timing data, props, events

Step 2: Build body clips
  What: Take 2K19 body motion and re-encode into 2K26 clips format
  Files: build-source19-body-clips.js, clips-layout.js, clips-codec/*
  Key concept: .clips format uses "dense groups" with descriptors and packed bit data

Step 3: Build facial clips
  Same as body but for facial bones (eyes, mouth, eyebrows)

Step 4: Merge into 2K26 skeleton
  What: Overlay converted motion onto the 2K26 native skeleton
  Files: integration.js (mergePhase), decode-2k19-entrance-source.js
  Key concept: Track IDs are bone identifiers. Match by track-ID set. Re-key via FNV-1a64.

Step 5: Rebuild companion timelines
  What: Entrances have side animations (ring, stage, other wrestlers) that need rebuilding
  File: clips-codec/rebuild-entrance-companion-timelines.js

Step 6: Fix timing
  What: Ensure all phases have correct frame counts and durations
  File: clips-codec/retime-clips-records.js

Step 7: Build ADefs
  What: Create animation definition files (how animations play, blend, transition)
  Files: adefs-container.js, adefs-payload.js, adefs-file.js, adefs-tool.js
  Key concept: ADefs grammar has tags: epyt (type), sgra (args), feda (fade), tats (state), etc.

Step 8: Build SDB
  What: Create sound/trigger database
  File: sdb-2k26.js

Step 9: Bake into CAK
  What: Pack all files into a CAK archive the game can read
  Files: cak-foundry/electron/archive-repackager.js, cak-reader.js, cak-v99-key.js
  Key concept: CAK filename participates in key derivation. NEVER rename a baked CAK.

Step 10: Register in game
  What: Tell the game about the new entrance via JSFB files
  File: jsfb-append-lib.js

================================================================================
5. EVERY KEY FILE AND WHAT IT DOES
================================================================================

CLIPS FORMAT
  clips-layout.js (137 lines) — Read/write .clips container, FNV-1a64 IDs
  clips-codec/bit-reader.js (16 lines) — LSB-first bit reader
  clips-codec/bit-writer.js (21 lines) — LSB-first bit writer
  clips-codec/parse-clips-record.js (66 lines) — Parse record groups
  clips-codec/parse-timing-group.js (57 lines) — Parse timing groups
  clips-codec/eval-dense-group.js (34 lines) — Decode dense values
  clips-codec/eval-group.js (74 lines) — Decode full values (dense+entropy)
  clips-codec/rebuild-entrance-companion-timelines.js (145 lines) — Rebuild companion timelines
  clips-codec/retime-clips-records.js (184 lines) — Retime records with resample

ADEFs FORMAT
  adefs-container.js (35 lines) — zlib/Oodle wrapper
  adefs-payload.js (252 lines) — Grammar parse/serialize, rename, rescale
  adefs-file.js (129 lines) — File I/O (decode/encode/inspect)
  adefs-tool.js (89 lines) — CLI tool
  adefs-json-export.js (46 lines) — JSON export

2K19 SOURCE PROCESSING
  extract-2k19-animations.js (238 lines) — Extract from PAC files
  decode-2k19-entrance-source.js (194 lines) — Decode entrance, 62->64 track mapping, SLERP
  build-source19-body-clips.js (99 lines) — Build body clips, dense encoding

SDB
  sdb-2k26.js (137 lines) — 64-step keyed cipher, indexRecords

JSFB
  jsfb-append-lib.js (224 lines) — Splice primitives, reference repair

AURORA FORMATS
  aurora-formats/detect.js (110 lines) — 32+ format detection by magic bytes
  aurora-formats/audio.js (83 lines) — AKPK/WEM inspection
  aurora-formats/ycl.js (51 lines) — YCL chunk reader
  aurora-formats/jsfb.js (68 lines) — JSFB graph inspector
  aurora-formats/tcaw.js — TCAW pack format
  aurora-formats/tdb.js — TDB texture database
  aurora-formats/mtls.js — MTLS material
  aurora-formats/cak.js (23 lines) — CAK adapter
  aurora-formats/universe-profile.js (72 lines) — Universe profile
  aurora-formats/gamesave.js (261 lines) — WGE game save
  aurora-formats/inspect.js (200+ lines) — Format inspector

INTEGRATION
  integration.js (228 lines) — Merge phase: track-ID matching, FNV re-keying, payload preservation

AURORAFORGE (DESKTOP APP)
  umbrella-app/electron/main.js (2,643 lines) — Electron main, 100+ IPC channels, 16 services
  umbrella-app/electron/preload.js (179 lines) — Context bridge API
  umbrella-app/electron/workbench-main.js (5 lines) — Entry point

KEY SERVICES (umbrella-app/electron/services/)
  animation-converter-service.js — Full 2K19 to 2K26 conversion pipeline
  entry-studio-service.js — Entry creation, conversion, baking, staging
  audio-studio-service.js — Wwise audio, PCK building, manifest management
  format-inspector-service.js — Format detection and routing
  jsfb-editor-service.js — JSFB graph inspection, scanning, comparison
  not-tribute-service.js — Workspace creation, package analysis/import
  clips-editor-service.js — Clips editing
  (36 services total)

CAK FOUNDRY (used by AuroraForge)
  cak-foundry/electron/archive-repackager.js — Packs loose files into CAK
  cak-foundry/electron/cak-reader.js — Reads CAK archives
  cak-foundry/electron/cak-v99-key.js — Derives encryption keys from filename
  cak-foundry/electron/cak-v93-backend.js — 2K25 CAK backend (uses FTribTool.exe)
  cak-foundry/electron/bakeme-validator.js — Validates BakeMe folder structure

================================================================================
6. AURORAFORGE (THE DESKTOP APP)
================================================================================

AuroraForge is an Electron app (web page in a desktop window) that provides a
GUI for all the conversion tools. It is THE main application. Everything else in
the repository is tools and components it uses.

Architecture:
  Main process (main.js): Creates window, registers 100+ IPC channels, creates 16 services
  Preload (preload.js): Exposes WWE2K26Desktop global with 100+ methods
  Renderer (app/): HTML/CSS/JS for each page
  Services (services/): 36 factory-pattern services, each calls external tools via spawnSync

Service pattern:
  Each service is a factory function createXService(options) that returns an object
  with methods. Services are lazy singletons — created on first use, cached.

IPC channels (100+):
  All registered via handleIpc(channel, listener) which checks access.
  Organized by feature: toolLibrary, updates, converter, entryStudio, audioStudio,
  jsfbEditor, clipsEditor, formatInspector, workshop, gamesave, universe,
  rosterEditor, profileText, ddsConverter, cakExplorer, repackager, modSuite,
  notTribute, pac19, cak20, runtimeSignatureSurvey.

================================================================================
7. THE LOADERS (C++ DLLs)
================================================================================

Game mod loaders that inject into the game to load custom CAK archives.
Used by AuroraForge.

Projects:
  1. loaders/Secure-DataCtrlLink-WWE2K26/ — 2K26 loader (C++)
  2. loaders/Secure-DataCtrlLink-WWE2K25/ — 2K25 loader (C++)
  3. loaders/Aurora-Forge-CAK-Mod-Loader/ — CAK mod loader
  4. loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/ — 2K25 CAK mod loader

Key modules (2K26):
  src/core/: addon_registry, mod_selection, bank_builder, cak_validator, logging,
             mod_manifest, runtime_config
  src/shared/: 9 module pairs (status_message, etc.)
  src/plugins/mod_loader/: mod_loader.cpp
  src/plugins/: 7 single-file plugins
  tests/: unit tests

Build: Uses CMake/MSBuild. Requires MinHook (third-party hooking library).
Produces .dll files.

================================================================================
8. CAK FOUNDRY
================================================================================

A separate Electron app (used by AuroraForge) for creating and managing CAK
(archive) files.

Key concepts:
  CAK = game archive (like .zip for game assets)
  FDIR 9.9 = 2K26 format, FDIR 9.3 = 2K25 format
  Filename participates in encryption key derivation
  NEVER rename a baked CAK

Key files:
  archive-repackager.js — packs loose files into CAK
  cak-reader.js — reads CAK archives
  cak-v99-key.js — derives keys from filename
  cak-v93-backend.js — 2K25 CAK backend (uses FTribTool.exe)
  bakeme-validator.js — validates BakeMe folder structure
  tools/AuroraCakHelper/ — C# CAK helper (.NET 9)

================================================================================
9. RELATED TOOLS (100-not-tribute)
================================================================================

Tools used by AuroraForge for DDS, PAC, music, and entry studio.

Sub-projects:
  Aurora-Forge-DDS-Converter (cleanest legacy code)
    DDS texture converter (Electron app)
    CAK reader, key derivation, archive repackager
    Operation journal (corrupted — needs fixing)

  Aurora-Forge-2K19-PAC-Tools
    PAC archive tools for 2K19

  Aurora-Forge-Custom-Music-Loader (2K26)
    Custom music loader for 2K26

  Aurora-Forge-Custom-Music-Loader-WWE2K25 (2K25)
    Custom music loader for 2K25

  entry-studio (Electron app)
    Entry creation and management

================================================================================
10. DOCUMENTATION
================================================================================

Key docs:
  docs/private/aug26/CURRENT-STATE.md — Authoritative 8,567-line project ledger
  docs/private/AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md — Durable handoff
  docs/private/PROJECT-REPOSITORY-MAP.md — Repo map
  AGENTS.md — Standing rules for AI agents
  APP-UNDERSTANDING.md — Deep understanding of key systems
  ELI5-COMPLETE-GUIDE.md — Simpler guide
  BUILD-CURRENT.md — How to build
  PUBLISHING.md — Publishing rules
  README.md — Project readme

Research:
  research/ — 24+ files and subdirs (animation targeting, knowledgebase, Ghidra, etc.)
  docs/ — 1,235 text files (notes, evidence, analysis)

================================================================================
11. HOW TO RUN THINGS
================================================================================

Run AuroraForge (the desktop app):
  cd umbrella-app
  npm ci
  npm start

Run a conversion tool:
  cd animation/tools
  node extract-2k19-animations.js --help
  node decode-2k19-entrance-source.js --help

Run tests:
  cd umbrella-app
  npm test
  node scripts/export-current-source.test.js  (5/5 pass)

Build AuroraForge:
  cd umbrella-app
  npm ci
  node scripts/build-cak-helper.js
  node scripts/build-pac19-helper.js
  node scripts/build-current-workbench.js

Search project knowledge:
  node scripts/repo-knowledge/aurora-project-history-search.js "search terms"
  node scripts/repo-knowledge/aurora-knowledge-query.js "search terms"

Verify a JS file:
  node --check path/to/file.js

================================================================================
12. COMMON TASKS
================================================================================

Convert a new entrance:
  1. Read AGENTS.md for rules
  2. Read CURRENT-STATE.md for status
  3. Extract source: extract-2k19-animations.js
  4. Decode: decode-2k19-entrance-source.js
  5. Build body clips: build-source19-body-clips.js
  6. Merge: integration.js (mergePhase)
  7. Rebuild companions: rebuild-entrance-companion-timelines.js
  8. Retime: retime-clips-records.js
  9. Build ADefs: adefs-*.js
  10. Build SDB: sdb-2k26.js
  11. Bake CAK: cak-foundry tools
  12. Register: jsfb-append-lib.js

Fix a bug in a tool:
  1. Find the tool in animation/tools/
  2. Read it fully
  3. Check for test file (*test*.js)
  4. Make fix
  5. Run test
  6. Verify with node --check file.js

Add a new format:
  1. Add detection in aurora-formats/detect.js
  2. Add parser in aurora-formats/
  3. Add to format inspector service
  4. Add UI if needed

Understand a file format:
  1. Check aurora-formats/detect.js for magic bytes
  2. Check aurora-formats/inspect.js for inspection
  3. Look for existing parsers in animation/tools/
  4. Check docs/ for format documentation

================================================================================
13. WHAT'S GOOD VS BROKEN
================================================================================

GOOD (keep and use):
  Core animation pipeline (clips, ADefs, SDB, 2K19 decoding, body clips, integration,
  companion timelines, retime, JSFB, format detection)
  Loader C++ core (builds, tests pass, zero BROKEN)
  36 Electron services (consistent factory pattern)
  CAK operations (reader, repackager, key derivation)
  Format detection (32+ formats)
  JSFB append library
  Documentation (extensive, CURRENT-STATE.md is authoritative)

NOT GOOD (needs fixing):
  Hardcoded machine paths (C:\, D:\) in many tools
  Empty stubs / not-implemented placeholders
  Duplicate code across loader versions (2K25 vs 2K26)
  Corrupted operation-journal.js in DDS converter
  Stale paths in entry-studio
  Inconsistent module exports
  Uneven test coverage
  15 duplicate CAK coverage reports
  .git.embedded-backup bloat in cak-foundry

DON'T TOUCH:
  Hide\HideCtrlData.hidelink.jsfb — entitlement data
  forge2\ — never enter
  D:\zips — never touch
  .local/ — historical only
  Game files — read-only inputs

================================================================================
14. WHAT WAS LOST FROM OLD CODEBASE (D:\AuroraForge-Aug26)
================================================================================

Genuinely missing (not in current codebase anywhere):

HIGH PRIORITY:
  1. Aurora-Forge-Animation-Probes — 15 files (CRC dicts, rosetta tables, bone naming)
  2. Research analysis scripts — 4 files (analyze-2k25-phase.py, extract-current-unresolved.js,
     cak-path-recovery-current-2k26.json, import_mpb.py)
  3. scan-2k22-*.js — 7 reverse engineering scripts
  4. Ghidra NativeAOT — Java source (in .local/ consolidation, not main tree)

MEDIUM PRIORITY:
  5. Forgeproject analysis data — 66 files (pac manifests, crosswalks, findings)
  6. Aurora-Forge-Knowledgebase — 5 handoff/status docs
  7. Bakery tool — in .local/ consolidation

LOW PRIORITY:
  8. Build/dist artifacts (54+ files) — regeneratable
  9. Historical handoffs (~80 files) — superseded
  10. Toolchain files (6 files) — system SDK available
  11. Legal document tools (convert_*.py, create_*.py) — not code

Partially transferred (in .local/ but not main tree):
  Bakery tool, Ghidra NativeAOT, CakeView decompiled code, loader decompiled code

Full report: AUG26-TRANSFER-AUDIT-REPORT.md

================================================================================
15. RULES YOU MUST FOLLOW
================================================================================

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
11. Offline verification gates runtime requests — ask owner only after concrete change
12. Game-launch handoff — if runtime testing needed, tell owner exactly what to test and stop

================================================================================
16. GLOSSARY
================================================================================

Entrance — The walk a wrestler does to the ring before a match
2K19 — WWE 2K19 video game (source)
2K26 — WWE 2K26 video game (destination)
CAK — Game archive file (like .zip for game assets)
Clips — Animation data (how bones move over time)
ADefs — Animation definitions (how animations play, blend, transition)
SDB — Sound database (triggers for music/sound effects)
JSFB — Game database file (FlatBuffer format, contains tables)
PAC — 2K19 archive format
FNV-1a64 — Hash function used to generate clip record IDs
Track ID — Unique identifier for a bone/animation channel
Dense group — Compressed way to store animation values
Entropy coding — Compression technique (like Huffman coding)
Skeleton — Bone structure of a character (like a stick figure)
Bone — A joint in the skeleton (like "left arm", "right leg")
Frame — One moment in time (like a frame of video)
Phase — A section of an entrance (intro, walk, pose, etc.)
Companion — Side animations (ring, stage, other wrestlers)
FDIR — File directory format inside CAK archives
Oodle — Compression library used by the game
Electron — Framework for building desktop apps with web tech
IPC — Inter-process communication (how app parts talk)
FNV — Fowler-Noll-Vo hash (used for IDs)
SLERP — Spherical linear interpolation (smooth rotation)
Ghidra — Reverse engineering tool (used to decompile game code)
FlatBuffer — Data serialization format (used by JSFB)
BakeMe — Folder structure for CAK baking
TBUF — 2K22+ animation buffer format
YANM — 2K19/2K20 animation format
TDB — Texture database
MTLS — Material file format
TCAW — Pack format
YCL — Chunk format
WEM — Wwise audio file
AKPK — Wwise audio package
PCK — Wwise sound bank
WGE — Game save format
AuroraForge — The main desktop application (umbrella-app)

================================================================================
17. QUICK REFERENCE: WHERE IS X?
================================================================================

I need to...                          Go to...
Read current task status              docs\private\aug26\CURRENT-STATE.md
Read the rules                        AGENTS.md
Understand the codebase               This file or ELI5-COMPLETE-GUIDE.md
See all review reports                CODE-REVIEW-2026-11-04\
Find conversion tools                 animation\tools\
Find AuroraForge (the app)            umbrella-app\
Find loaders                          loaders\
Find CAK tools                        cak-foundry\
Find DDS/PAC/music tools              100-not-tribute\
Find documentation                    docs\
Find research                         research\
Search project history                node scripts\repo-knowledge\aurora-project-history-search.js "terms"
See transfer audit                    AUG26-TRANSFER-AUDIT-REPORT.md
See master review                     CODE-REVIEW-2026-11-04\MASTER-REPORT.md

================================================================================
18. ALL EXACT FILE PATHS
================================================================================

--- THE MAIN APP (AuroraForge) ---
C:\nt100-codebasemain\umbrella-app\electron\workbench-main.js
C:\nt100-codebasemain\umbrella-app\electron\main.js
C:\nt100-codebasemain\umbrella-app\electron\preload.js
C:\nt100-codebasemain\umbrella-app\package.json

--- SERVICES (AuroraForge) ---
C:\nt100-codebasemain\umbrella-app\electron\services\animation-converter-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\entry-studio-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\audio-studio-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\format-inspector-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\jsfb-editor-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\not-tribute-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\clips-editor-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\cak-collision-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\capability-registry.js
C:\nt100-codebasemain\umbrella-app\electron\services\game-install-registry.js
C:\nt100-codebasemain\umbrella-app\electron\services\game-profiles.js
C:\nt100-codebasemain\umbrella-app\electron\services\gamesave-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\loader-diagnostics.js
C:\nt100-codebasemain\umbrella-app\electron\services\mod-manifest-manager.js
C:\nt100-codebasemain\umbrella-app\electron\services\music-cak.js
C:\nt100-codebasemain\umbrella-app\electron\services\operation-journal.js
C:\nt100-codebasemain\umbrella-app\electron\services\profile-text-editor-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\roster-editor-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\secure-loader-manager.js
C:\nt100-codebasemain\umbrella-app\electron\services\secure-loader-release.js
C:\nt100-codebasemain\umbrella-app\electron\services\tool-library-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\universe-profile-service.js
C:\nt100-codebasemain\umbrella-app\electron\services\update-service.js

--- CONVERSION TOOLS ---
C:\nt100-codebasemain\animation\tools\extract-2k19-animations.js
C:\nt100-codebasemain\animation\tools\decode-2k19-entrance-source.js
C:\nt100-codebasemain\animation\tools\build-source19-body-clips.js
C:\nt100-codebasemain\animation\tools\clips-layout.js
C:\nt100-codebasemain\animation\tools\sdb-2k26.js
C:\nt100-codebasemain\animation\tools\adefs-container.js
C:\nt100-codebasemain\animation\tools\adefs-payload.js
C:\nt100-codebasemain\animation\tools\adefs-file.js
C:\nt100-codebasemain\animation\tools\adefs-tool.js
C:\nt100-codebasemain\animation\tools\adefs-json-export.js
C:\nt100-codebasemain\animation\tools\jsfb-append-lib.js
C:\nt100-codebasemain\integration.js

--- CLIPS CODEC ---
C:\nt100-codebasemain\animation\tools\clips-codec\bit-reader.js
C:\nt100-codebasemain\animation\tools\clips-codec\bit-writer.js
C:\nt100-codebasemain\animation\tools\clips-codec\concat-writers.js
C:\nt100-codebasemain\animation\tools\clips-codec\encode-dense-group.js
C:\nt100-codebasemain\animation\tools\clips-codec\parse-clips-record.js
C:\nt100-codebasemain\animation\tools\clips-codec\parse-timing-group.js
C:\nt100-codebasemain\animation\tools\clips-codec\eval-dense-group.js
C:\nt100-codebasemain\animation\tools\clips-codec\eval-group.js
C:\nt100-codebasemain\animation\tools\clips-codec\width-table.js
C:\nt100-codebasemain\animation\tools\clips-codec\copy-bits.js
C:\nt100-codebasemain\animation\tools\clips-codec\read-bits-at.js
C:\nt100-codebasemain\animation\tools\clips-codec\rebuild-entrance-companion-timelines.js
C:\nt100-codebasemain\animation\tools\clips-codec\retime-clips-records.js
C:\nt100-codebasemain\animation\tools\clips-codec\fit-descriptor.js
C:\nt100-codebasemain\animation\tools\clips-codec\entropy-pair.js
C:\nt100-codebasemain\animation\tools\clips-codec\map-into-band.js
C:\nt100-codebasemain\animation\tools\clips-codec\map-min-anchored.js

--- AURORA FORMATS ---
C:\nt100-codebasemain\animation\tools\aurora-formats\detect.js
C:\nt100-codebasemain\animation\tools\aurora-formats\profile-text.js
C:\nt100-codebasemain\animation\tools\aurora-formats\audio.js
C:\nt100-codebasemain\animation\tools\aurora-formats\index.js
C:\nt100-codebasemain\animation\tools\aurora-formats\jsfb.js
C:\nt100-codebasemain\animation\tools\aurora-formats\ycl.js
C:\nt100-codebasemain\animation\tools\aurora-formats\tcaw.js
C:\nt100-codebasemain\animation\tools\aurora-formats\tdb.js
C:\nt100-codebasemain\animation\tools\aurora-formats\mtls.js
C:\nt100-codebasemain\animation\tools\aurora-formats\cak.js
C:\nt100-codebasemain\animation\tools\aurora-formats\universe-profile.js
C:\nt100-codebasemain\animation\tools\aurora-formats\gamesave.js
C:\nt100-codebasemain\animation\tools\aurora-formats\inspect.js

--- LOADERS ---
C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K26\src\core\
C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K26\src\shared\
C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K26\src\plugins\mod_loader\mod_loader.cpp
C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K26\tests\
C:\nt100-codebasemain\loaders\Secure-DataCtrlLink-WWE2K25\
C:\nt100-codebasemain\loaders\Aurora-Forge-CAK-Mod-Loader\
C:\nt100-codebasemain\loaders\Aurora-Forge-CAK-Mod-Loader-WWE2K25\

--- CAK FOUNDRY ---
C:\nt100-codebasemain\cak-foundry\electron\archive-repackager.js
C:\nt100-codebasemain\cak-foundry\electron\cak-reader.js
C:\nt100-codebasemain\cak-foundry\electron\cak-v99-key.js
C:\nt100-codebasemain\cak-foundry\electron\cak-v93-backend.js
C:\nt100-codebasemain\cak-foundry\electron\cak-v83-crypto.js
C:\nt100-codebasemain\cak-foundry\electron\cak20-reader.js
C:\nt100-codebasemain\cak-foundry\electron\bakeme-validator.js
C:\nt100-codebasemain\cak-foundry\electron\game-versions.js
C:\nt100-codebasemain\cak-foundry\electron\main.js
C:\nt100-codebasemain\cak-foundry\electron\preload.js

--- 100-NOT-TRIBUTE ---
C:\nt100-codebasemain\100-not-tribute\Aurora-Forge-DDS-Converter\
C:\nt100-codebasemain\100-not-tribute\Aurora-Forge-2K19-PAC-Tools\
C:\nt100-codebasemain\100-not-tribute\Aurora-Forge-Custom-Music-Loader\
C:\nt100-codebasemain\100-not-tribute\Aurora-Forge-Custom-Music-Loader-WWE2K25\
C:\nt100-codebasemain\100-not-tribute\entry-studio\

--- DOCUMENTATION ---
C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md
C:\nt100-codebasemain\docs\private\AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md
C:\nt100-codebasemain\docs\private\PROJECT-REPOSITORY-MAP.md
C:\nt100-codebasemain\AGENTS.md
C:\nt100-codebasemain\APP-UNDERSTANDING.md
C:\nt100-codebasemain\ELI5-COMPLETE-GUIDE.md
C:\nt100-codebasemain\COMPLETE-CODEBASE-GUIDE-FOR-HUMANS.md
C:\nt100-codebasemain\BUILD-CURRENT.md
C:\nt100-codebasemain\PUBLISHING.md
C:\nt100-codebasemain\README.md

--- REVIEW REPORTS ---
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\MASTER-REPORT.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\animation-tools-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\animation-tools-remaining.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\animation-root-workflows-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\electron-services-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\electron-services-remaining.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\umbrella-app-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\loaders-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\loader-cpp-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\cak-foundry-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\100-not-tribute-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\docs-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\tool-forensics-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\research-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\local-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\misc-small-areas-full-read.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\orphaned-lost-tests.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\legacy-notes-root.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\animation.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\umbrella-app.md
C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\loaders-cak-foundry.md

--- AUDIT REPORTS ---
C:\nt100-codebasemain\AUG26-TRANSFER-AUDIT-REPORT.md
C:\nt100-codebasemain\COMPREHENSIVE-REVIEW-REPORT.md

--- SCRIPTS ---
C:\nt100-codebasemain\scripts\activate-consolidated-animation.py
C:\nt100-codebasemain\scripts\compile-project-reference.py
C:\nt100-codebasemain\scripts\consolidate-workspaces.py
C:\nt100-codebasemain\scripts\finalize-consolidation-docs.py
C:\nt100-codebasemain\scripts\verify-consolidated-workflow.py
C:\nt100-codebasemain\scripts\repo-knowledge\aurora-project-history-search.js
C:\nt100-codebasemain\scripts\repo-knowledge\aurora-knowledge-query.js
C:\nt100-codebasemain\scripts\release\export-current-source.js
C:\nt100-codebasemain\scripts\release\export-current-source.test.js
C:\nt100-codebasemain\scripts\release\prepare-github-source.js

--- CURRENT TASK WORKSPACE ---
C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19\
C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19\outputs\

--- GAME FILES (read-only inputs) ---
D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k25-replace-mod-2k19-extracted\entrance\273.bin
D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root
C:\SteamLibrary\steamapps\common\WWE 2K26\mods\aurora-2k25-replace-mod.cak
C:\SteamLibrary\steamapps\common\WWE 2K26\DataCtrlLink.log

--- OLD CODEBASE (for recovery) ---
D:\AuroraForge-Aug26\

================================================================================
END OF GUIDE
================================================================================
