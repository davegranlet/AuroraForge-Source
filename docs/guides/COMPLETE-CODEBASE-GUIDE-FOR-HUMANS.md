# AURORA FORGE — COMPLETE CODEBASE GUIDE

**For humans. Written so simply that anyone can understand it.**
**Date:** 2026-11-04
**Base folder:** `C:\nt100-codebasemain`

---

## TABLE OF CONTENTS

1. [What Is This Project?](#1-what-is-this-project)
2. [The Big Picture](#2-the-big-picture)
3. [Every Folder Explained](#3-every-folder-explained)
4. [The Conversion Pipeline](#4-the-conversion-pipeline)
5. [Every Key File and What It Does](#5-every-key-file)
6. [The Desktop App (AuroraForge)](#6-the-desktop-app-auroraforge)
7. [The Loaders (C++ DLLs)](#7-the-loaders)
8. [CAK Foundry](#8-cak-foundry)
9. [Related Tools (100-not-tribute)](#9-related-tools)
10. [Documentation](#10-documentation)
11. [How to Run Things](#11-how-to-run-things)
12. [Common Tasks](#12-common-tasks)
13. [What's Good vs Broken](#13-whats-good-vs-broken)
14. [What Was Lost from Old Codebase](#14-what-was-lost)
15. [Rules You Must Follow](#15-rules)
16. [Glossary](#16-glossary)
17. [Quick Reference](#17-quick-reference)

---

## 1. What Is This Project?

### In one sentence
This project converts a wrestler's entrance from **WWE 2K19** into **WWE 2K26**.

### In more detail
In WWE video games, wrestlers have **entrances** — the walk to the ring with music, lights, animations, and camera angles. WWE 2K19 and WWE 2K26 store this data in completely different file formats. You can't just copy files. You have to:
1. Read the 2K19 entrance data
2. Understand the motion (how bones move)
3. Re-encode it into the 2K26 format
4. Package it so the game can read it
5. Register it in the game's database

### Current task
- **Source:** WWE 2K19, entrance #273 (DOLPH ZIGGLER 1)
- **Destination:** WWE 2K26, slot #14002 (called "test557")

### What is "Aurora Forge"?
Aurora Forge (also called AuroraForge) is the name of the **main application**. It is a desktop app (Electron) that provides a graphical interface for all the conversion tools. Everything else in this repository (animation/tools, loaders, cak-foundry, 100-not-tribute, scripts, docs, research, etc.) are **tools and components that AuroraForge uses**. They are not separate projects — they are parts of the one app. The app's Tool Library exposes all the included code.

---

## 2. The Big Picture

**AuroraForge IS the umbrella-app.** Everything else is tools and components that AuroraForge uses.

```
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
```

### The folder at a glance

| Folder | What's in it | Relationship to AuroraForge |
|---|---|---|
| `umbrella-app/` | **AuroraForge itself** — the main desktop app (Electron) | THIS IS THE APP |
| `animation/` | Animation conversion tools (873 JS files + workflows) | Tools the app uses |
| `loaders/` | Game mod loaders (C++ DLLs) | Native helpers the app uses |
| `cak-foundry/` | CAK archive tools (Electron sub-app) | CAK tools the app uses |
| `100-not-tribute/` | DDS, PAC, music, entry studio tools | More tools the app uses |
| `docs/` | Documentation and research | Docs the app references |
| `research/` | Research notes and tools | Research the app uses |
| `scripts/` | Repo-level utility scripts | Build/utility scripts |
| `tools/` | Misc tools (SaveMemoryProbe) | Misc tools |
| `inventory/` | Game file inventories | Data the app uses |
| `examples/` | Example mods | Examples |
| `tutorials/` | Tutorials | Tutorials |
| `tool-forensics/` | Decompiled game binaries | Reverse engineering data |
| `ghidra-projects/` | Ghidra reverse engineering projects | Reverse engineering |
| `.local/` | Historical staging (DON'T TOUCH) | Historical data |
| `CODE-REVIEW-2026-11-04/` | All review reports | Review documentation |

---

## 3. Every Folder Explained

### animation/ — Animation conversion tools (used by AuroraForge)

```
animation/
├── tools/              (873 JavaScript files — THE MAIN CONVERSION CODE)
│   ├── clips-layout.js          (.clips container read/write)
│   ├── clips-codec/             (17 bit-level codec files)
│   ├── adefs-*.js               (5 ADefs files)
│   ├── sdb-2k26.js              (SDB codec)
│   ├── jsfb-append-lib.js       (JSFB splice primitives)
│   ├── extract-2k19-animations.js
│   ├── decode-2k19-entrance-source.js
│   ├── build-source19-body-clips.js
│   ├── aurora-formats/           (13 format parsers)
│   └── (hundreds of other tools)
│
├── workflows/          (Per-entrance work folders)
│   └── dolph-ziggler-1-2k19/   (CURRENT TASK)
│       └── outputs/             (Baked CAKs, extracted data — 23 GB)
│
├── app/                (Small Electron app for animation lab)
├── blender_addon/      (Blender plugin for 3D preview)
└── config/             (Release challenge config)
```

**What's in animation/tools/:** This is where ALL the conversion code lives. 873 JavaScript files. The key ones are listed in Section 5.

**What's in animation/workflows/:** Each entrance conversion gets its own folder. The current one is `dolph-ziggler-1-2k19/`. Inside there are `outputs/` with baked CAKs and extracted game data.

### umbrella-app/ — AuroraForge (THE main app)

```
umbrella-app/
├── electron/           (Main process + 36 services)
│   ├── main.js         (2,643 lines, 100+ IPC channels)
│   ├── preload.js      (Context bridge API)
│   ├── workbench-main.js (Entry point)
│   ├── services/       (36 service files)
│   └── cak-reader.js   (CAK reader)
├── app/                (HTML/CSS/JS for the UI)
│   ├── *.html          (Page templates)
│   ├── assets/js/      (Page JavaScript)
│   └── (hundreds of files)
├── scripts/            (Build scripts)
├── dist/               (Built app — GENERATED, don't edit)
├── build/              (Build artifacts — GENERATED)
└── portable-release/   (Portable release — GENERATED)
```

### loaders/ — Game mod loaders (C++ DLLs, used by AuroraForge)

```
loaders/
├── Secure-DataCtrlLink-WWE2K26/     (2K26 loader — C++)
├── Secure-DataCtrlLink-WWE2K25/     (2K25 loader — C++)
├── Aurora-Forge-CAK-Mod-Loader/     (CAK mod loader)
└── Aurora-Forge-CAK-Mod-Loader-WWE2K25/ (2K25 CAK mod loader)
```

Each has `src/` (C++ source), `tests/` (unit tests), and build files.

### cak-foundry/ — CAK archive tools (used by AuroraForge)

```
cak-foundry/
├── electron/           (15 JS files: reader, repackager, key derivation)
├── app/                (HTML/CSS/JS UI)
├── scripts/            (11 verification scripts)
└── tools/              (AuroraCakHelper — C# project)
```

### 100-not-tribute/ — Related tools (used by AuroraForge)

```
100-not-tribute/
├── Aurora-Forge-DDS-Converter/          (DDS texture converter — cleanest legacy code)
├── Aurora-Forge-2K19-PAC-Tools/         (PAC archive tools)
├── Aurora-Forge-Custom-Music-Loader/     (Custom music for 2K26)
├── Aurora-Forge-Custom-Music-Loader-WWE2K25/ (Custom music for 2K25)
└── entry-studio/                        (Entry studio — Electron app)
```

### docs/ — Documentation

```
docs/
├── private/            (Private working docs)
│   ├── aug26/          (CURRENT-STATE.md — authoritative, 8,567 lines)
│   └── AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md
├── (1,235 text files)  (Notes, research, evidence)
└── history/            (Old guide/log — preserved for traceability)
```

### research/ — Research notes and tools

Contains animation targeting research, knowledgebase, Ghidra projects, etc.

### .local/ — Historical staging (DON'T TOUCH)

312,000+ files. Per AGENTS.md: "historical only, never an alternate active codebase." Contains diagnostic staging, Ghidra projects, old node_modules, consolidation sources.

### tool-forensics/ — Decompiled game binaries

10,169 files including 9,166 decompiled .cs files from Ghidra. Machine-generated, not hand-written code.

### scripts/ — Repo-level scripts

5 Python scripts for consolidation, reference compilation, verification, and knowledge search.

---

## 4. The Conversion Pipeline

Here's how a 2K19 entrance becomes a 2K26 entrance, step by step:

### Step 1: Extract from 2K19
- **What:** Read the 2K19 game file for entrance #273 and pull out all animation data
- **Files:** `animation/tools/extract-2k19-animations.js`, `animation/tools/decode-2k19-entrance-source.js`
- **Output:** Body motion, facial motion, camera data, timing data, props, events

### Step 2: Build body clips
- **What:** Take 2K19 body motion and re-encode into 2K26 clips format
- **Files:** `animation/tools/build-source19-body-clips.js`, `animation/tools/clips-layout.js`, `animation/tools/clips-codec/*`
- **Key concept:** .clips format uses "dense groups" with descriptors and packed bit data

### Step 3: Build facial clips
- Same as body but for facial bones (eyes, mouth, eyebrows)

### Step 4: Merge into 2K26 skeleton
- **What:** Overlay converted motion onto the 2K26 native skeleton
- **Files:** `integration.js` (mergePhase), `decode-2k19-entrance-source.js` (buildTargetBody, orderTargetBodyByBoneIds)
- **Key concept:** Track IDs are bone identifiers. Match by track-ID set. Re-key via FNV-1a64.

### Step 5: Rebuild companion timelines
- **What:** Entrances have side animations (ring, stage, other wrestlers) that need rebuilding
- **File:** `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js`

### Step 6: Fix timing
- **What:** Ensure all phases have correct frame counts and durations
- **File:** `animation/tools/clips-codec/retime-clips-records.js`

### Step 7: Build ADefs
- **What:** Create animation definition files (how animations play, blend, transition)
- **Files:** `animation/tools/adefs-container.js`, `adefs-payload.js`, `adefs-file.js`, `adefs-tool.js`
- **Key concept:** ADefs grammar has tags: epyt (type), sgra (args), feda (fade), tats (state), etc.

### Step 8: Build SDB
- **What:** Create sound/trigger database
- **File:** `animation/tools/sdb-2k26.js`

### Step 9: Bake into CAK
- **What:** Pack all files into a CAK archive the game can read
- **Files:** `cak-foundry/electron/archive-repackager.js`, `cak-reader.js`, `cak-v99-key.js`
- **Key concept:** CAK filename participates in key derivation. NEVER rename a baked CAK.

### Step 10: Register in game
- **What:** Tell the game about the new entrance via JSFB files
- **File:** `animation/tools/jsfb-append-lib.js`

---

## 5. Every Key File and What It Does

### Clips format
| File | Lines | What it does |
|---|---|---|
| `animation/tools/clips-layout.js` | 137 | Read/write .clips container, FNV-1a64 IDs |
| `animation/tools/clips-codec/bit-reader.js` | 16 | LSB-first bit reader |
| `animation/tools/clips-codec/bit-writer.js` | 21 | LSB-first bit writer |
| `animation/tools/clips-codec/parse-clips-record.js` | 66 | Parse record groups |
| `animation/tools/clips-codec/parse-timing-group.js` | 57 | Parse timing groups |
| `animation/tools/clips-codec/eval-dense-group.js` | 34 | Decode dense values |
| `animation/tools/clips-codec/eval-group.js` | 74 | Decode full values (dense+entropy) |
| `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js` | 145 | Rebuild companion timelines |
| `animation/tools/clips-codec/retime-clips-records.js` | 184 | Retime records with resample |

### ADefs format
| File | Lines | What it does |
|---|---|---|
| `animation/tools/adefs-container.js` | 35 | zlib/Oodle wrapper |
| `animation/tools/adefs-payload.js` | 252 | Grammar parse/serialize, rename, rescale |
| `animation/tools/adefs-file.js` | 129 | File I/O (decode/encode/inspect) |
| `animation/tools/adefs-tool.js` | 89 | CLI tool |
| `animation/tools/adefs-json-export.js` | 46 | JSON export |

### 2K19 source processing
| File | Lines | What it does |
|---|---|---|
| `animation/tools/extract-2k19-animations.js` | 238 | Extract from PAC files |
| `animation/tools/decode-2k19-entrance-source.js` | 194 | Decode entrance, 62 to 64 track mapping, SLERP |
| `animation/tools/build-source19-body-clips.js` | 99 | Build body clips, dense encoding |

### SDB
| File | Lines | What it does |
|---|---|---|
| `animation/tools/sdb-2k26.js` | 137 | 64-step keyed cipher, indexRecords |

### JSFB
| File | Lines | What it does |
|---|---|---|
| `animation/tools/jsfb-append-lib.js` | 224 | Splice primitives, reference repair |

### Aurora formats
| File | Lines | What it does |
|---|---|---|
| `animation/tools/aurora-formats/detect.js` | 110 | 32+ format detection by magic bytes |
| `animation/tools/aurora-formats/audio.js` | 83 | AKPK/WEM inspection |
| `animation/tools/aurora-formats/ycl.js` | 51 | YCL chunk reader |
| `animation/tools/aurora-formats/jsfb.js` | 68 | JSFB graph inspector |
| `animation/tools/aurora-formats/tcaw.js` | — | TCAW pack format |
| `animation/tools/aurora-formats/tdb.js` | — | TDB texture database |
| `animation/tools/aurora-formats/mtls.js` | — | MTLS material |
| `animation/tools/aurora-formats/cak.js` | 23 | CAK adapter |
| `animation/tools/aurora-formats/universe-profile.js` | 72 | Universe profile |
| `animation/tools/aurora-formats/gamesave.js` | 261 | WGE game save |
| `animation/tools/aurora-formats/inspect.js` | 200+ | Format inspector |

### Integration
| File | Lines | What it does |
|---|---|---|
| `integration.js` | 228 | Merge phase: track-ID matching, FNV re-keying, payload preservation |

### Desktop app core (AuroraForge)
| File | Lines | What it does |
|---|---|---|
| `umbrella-app/electron/main.js` | 2,643 | Electron main, 100+ IPC channels, 16 services |
| `umbrella-app/electron/preload.js` | 179 | Context bridge API |
| `umbrella-app/electron/workbench-main.js` | 5 | Entry point |

### Key services (AuroraForge)
| Service | What it does |
|---|---|
| `animation-converter-service.js` | Full 2K19 to 2K26 conversion pipeline |
| `entry-studio-service.js` | Entry creation, conversion, baking, staging |
| `audio-studio-service.js` | Wwise audio, PCK building, manifest management |
| `format-inspector-service.js` | Format detection and routing |
| `jsfb-editor-service.js` | JSFB graph inspection, scanning, comparison |
| `not-tribute-service.js` | Workspace creation, package analysis/import |
| `clips-editor-service.js` | Clips editing |

### CAK Foundry (used by AuroraForge)
| File | What it does |
|---|---|
| `cak-foundry/electron/archive-repackager.js` | Packs loose files into CAK |
| `cak-foundry/electron/cak-reader.js` | Reads CAK archives |
| `cak-foundry/electron/cak-v99-key.js` | Derives encryption keys from filename |
| `cak-foundry/electron/cak-v93-backend.js` | 2K25 CAK backend (uses FTribTool.exe) |
| `cak-foundry/electron/bakeme-validator.js` | Validates BakeMe folder structure |

---

## 6. The Desktop App (AuroraForge)

### What it is
AuroraForge is an Electron app (web page in a desktop window) that provides a GUI for all the conversion tools. It is THE main application. Everything else in the repository is tools and components it uses.

### Architecture
- **Main process** (`main.js`): Creates window, registers 100+ IPC channels, creates 16 services
- **Preload** (`preload.js`): Exposes `WWE2K26Desktop` global with 100+ methods
- **Renderer** (`app/`): HTML/CSS/JS for each page
- **Services** (`services/`): 36 factory-pattern services, each calls external tools via `spawnSync`

### Service pattern
Each service is a factory function `createXService(options)` that returns an object with methods. Services are lazy singletons — created on first use, cached.

### IPC channels (100+)
All registered via `handleIpc(channel, listener)` which checks access. Organized by feature: toolLibrary, updates, converter, entryStudio, audioStudio, jsfbEditor, clipsEditor, formatInspector, workshop, gamesave, universe, rosterEditor, profileText, ddsConverter, cakExplorer, repackager, modSuite, notTribute, pac19, cak20, runtimeSignatureSurvey.

---

## 7. The Loaders (C++ DLLs)

Game mod loaders that inject into the game to load custom CAK archives. Used by AuroraForge.

### Projects
1. `loaders/Secure-DataCtrlLink-WWE2K26/` — 2K26 loader (C++)
2. `loaders/Secure-DataCtrlLink-WWE2K25/` — 2K25 loader (C++)
3. `loaders/Aurora-Forge-CAK-Mod-Loader/` — CAK mod loader
4. `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/` — 2K25 CAK mod loader

### Key modules (2K26)
- `src/core/`: addon_registry, mod_selection, bank_builder, cak_validator, logging, mod_manifest, runtime_config
- `src/shared/`: 9 module pairs (status_message, etc.)
- `src/plugins/mod_loader/`: mod_loader.cpp
- `src/plugins/`: 7 single-file plugins
- `tests/`: unit tests

### Build
- Uses CMake/MSBuild
- Requires MinHook (third-party hooking library)
- Produces .dll files

---

## 8. CAK Foundry

A separate Electron app (used by AuroraForge) for creating and managing CAK (archive) files.

### Key concepts
- CAK = game archive (like .zip for game assets)
- FDIR 9.9 = 2K26 format, FDIR 9.3 = 2K25 format
- Filename participates in encryption key derivation
- NEVER rename a baked CAK

### Key files
- `archive-repackager.js` — packs loose files into CAK
- `cak-reader.js` — reads CAK archives
- `cak-v99-key.js` — derives keys from filename
- `cak-v93-backend.js` — 2K25 backend (uses FTribTool.exe)
- `bakeme-validator.js` — validates BakeMe folder structure
- `tools/AuroraCakHelper/` — C# CAK helper (.NET 9)

---

## 9. Related Tools (100-not-tribute)

Tools used by AuroraForge for DDS, PAC, music, and entry studio.

### Sub-projects

**Aurora-Forge-DDS-Converter** (cleanest legacy code)
- DDS texture converter (Electron app)
- CAK reader, key derivation, archive repackager
- Operation journal (corrupted — needs fixing)

**Aurora-Forge-2K19-PAC-Tools**
- PAC archive tools for 2K19

**Aurora-Forge-Custom-Music-Loader** (2K26)
- Custom music loader for 2K26

**Aurora-Forge-Custom-Music-Loader-WWE2K25** (2K25)
- Custom music loader for 2K25

**entry-studio** (Electron app)
- Entry creation and management

---

## 10. Documentation

### Key docs
| File | What it is |
|---|---|
| `docs/private/aug26/CURRENT-STATE.md` | Authoritative 8,567-line project ledger |
| `docs/private/AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md` | Durable handoff |
| `docs/private/PROJECT-REPOSITORY-MAP.md` | Repo map |
| `AGENTS.md` | Standing rules for AI agents |
| `APP-UNDERSTANDING.md` | Deep understanding of key systems |
| `ELI5-COMPLETE-GUIDE.md` | Simpler guide |
| `BUILD-CURRENT.md` | How to build |
| `PUBLISHING.md` | Publishing rules |
| `README.md` | Project readme |

### Research
- `research/` — 24+ files and subdirs (animation targeting, knowledgebase, Ghidra, etc.)
- `docs/` — 1,235 text files (notes, evidence, analysis)

---

## 11. How to Run Things

### Run AuroraForge (the desktop app)
```bash
cd umbrella-app
npm ci
npm start
```

### Run a conversion tool
```bash
cd animation/tools
node extract-2k19-animations.js --help
node decode-2k19-entrance-source.js --help
```

### Run tests
```bash
cd umbrella-app
npm test
node scripts/export-current-source.test.js  # 5/5 pass
```

### Build AuroraForge
```bash
cd umbrella-app
npm ci
node scripts/build-cak-helper.js
node scripts/build-pac19-helper.js
node scripts/build-current-workbench.js
```

### Search project knowledge
```bash
node scripts/repo-knowledge/aurora-project-history-search.js "search terms"
node scripts/repo-knowledge/aurora-knowledge-query.js "search terms"
```

### Verify a JS file
```bash
node --check path/to/file.js
```

---

## 12. Common Tasks

### Convert a new entrance
1. Read AGENTS.md for rules
2. Read CURRENT-STATE.md for status
3. Extract source: `extract-2k19-animations.js`
4. Decode: `decode-2k19-entrance-source.js`
5. Build body clips: `build-source19-body-clips.js`
6. Merge: `integration.js` (mergePhase)
7. Rebuild companions: `rebuild-entrance-companion-timelines.js`
8. Retime: `retime-clips-records.js`
9. Build ADefs: `adefs-*.js`
10. Build SDB: `sdb-2k26.js`
11. Bake CAK: cak-foundry tools
12. Register: `jsfb-append-lib.js`

### Fix a bug in a tool
1. Find the tool in `animation/tools/`
2. Read it fully
3. Check for test file (`*test*.js`)
4. Make fix
5. Run test
6. Verify with `node --check file.js`

### Add a new format
1. Add detection in `aurora-formats/detect.js`
2. Add parser in `aurora-formats/`
3. Add to format inspector service
4. Add UI if needed

### Understand a file format
1. Check `aurora-formats/detect.js` for magic bytes
2. Check `aurora-formats/inspect.js` for inspection
3. Look for existing parsers in `animation/tools/`
4. Check `docs/` for format documentation

---

## 13. What's Good vs Broken

### GOOD (keep and use)
- Core animation pipeline (clips, ADefs, SDB, 2K19 decoding, body clips, integration, companion timelines, retime, JSFB, format detection)
- Loader C++ core (builds, tests pass, zero BROKEN)
- 36 Electron services (consistent factory pattern)
- CAK operations (reader, repackager, key derivation)
- Format detection (32+ formats)
- JSFB append library
- Documentation (extensive, CURRENT-STATE.md is authoritative)

### NOT GOOD (needs fixing)
- Hardcoded machine paths (C:\, D:\) in many tools
- Empty stubs / not-implemented placeholders
- Duplicate code across loader versions (2K25 vs 2K26)
- Corrupted `operation-journal.js` in DDS converter
- Stale paths in entry-studio
- Inconsistent module exports
- Uneven test coverage
- 15 duplicate CAK coverage reports
- .git.embedded-backup bloat in cak-foundry

### DON'T TOUCH
- `Hide\HideCtrlData.hidelink.jsfb` — entitlement data
- `forge2\` — never enter
- `D:\zips` — never touch
- `.local/` — historical only
- Game files — read-only inputs

---

## 14. What Was Lost from Old Codebase (D:\AuroraForge-Aug26)

### Genuinely missing (not in current codebase anywhere)

**High priority:**
1. Aurora-Forge-Animation-Probes — 15 files (CRC dicts, rosetta tables, bone naming)
2. Research analysis scripts — 4 files (analyze-2k25-phase.py, extract-current-unresolved.js, cak-path-recovery-current-2k26.json, import_mpb.py)
3. scan-2k22-*.js — 7 reverse engineering scripts
4. Ghidra NativeAOT — Java source (in .local/ consolidation, not main tree)

**Medium priority:**
5. Forgeproject analysis data — 66 files (pac manifests, crosswalks, findings)
6. Aurora-Forge-Knowledgebase — 5 handoff/status docs
7. Bakery tool — in .local/ consolidation

**Low priority:**
8. Build/dist artifacts (54+ files) — regeneratable
9. Historical handoffs (~80 files) — superseded
10. Toolchain files (6 files) — system SDK available
11. Legal document tools (convert_*.py, create_*.py) — not code

### Partially transferred (in .local/ but not main tree)
- Bakery tool, Ghidra NativeAOT, CakeView decompiled code, loader decompiled code

### Full report
See `AUG26-TRANSFER-AUDIT-REPORT.md` for complete details and recovery commands.

---

## 15. Rules You Must Follow

1. **All code goes in `C:\nt100-codebasemain`** — nowhere else
2. **Never touch `Hide\HideCtrlData.hidelink.jsfb`** — entitlement data
3. **Never enter `forge2\`** or touch `D:\zips`
4. **No commits, pushes, or releases** without owner authorization
5. **Don't overwrite files while game is running**
6. **New IDs start at 14000** — collision-checked
7. **Never rename a baked CAK** — filename is in key derivation
8. **Compiled binaries are usable** even without source
9. **Preserve source choreography** — don't silently replace motion
10. **Full source-vs-output review** required for final fidelity acceptance
11. **Offline verification gates runtime requests** — ask owner only after concrete change
12. **Game-launch handoff** — if runtime testing needed, tell owner exactly what to test and stop

---

## 16. Glossary

| Term | Simple explanation |
|---|---|
| Entrance | The walk a wrestler does to the ring before a match |
| 2K19 | WWE 2K19 video game (source) |
| 2K26 | WWE 2K26 video game (destination) |
| CAK | Game archive file (like .zip for game assets) |
| Clips | Animation data (how bones move over time) |
| ADefs | Animation definitions (how animations play, blend, transition) |
| SDB | Sound database (triggers for music/sound effects) |
| JSFB | Game database file (FlatBuffer format, contains tables) |
| PAC | 2K19 archive format |
| FNV-1a64 | Hash function used to generate clip record IDs |
| Track ID | Unique identifier for a bone/animation channel |
| Dense group | Compressed way to store animation values |
| Entropy coding | Compression technique (like Huffman coding) |
| Skeleton | Bone structure of a character (like a stick figure) |
| Bone | A joint in the skeleton (like "left arm", "right leg") |
| Frame | One moment in time (like a frame of video) |
| Phase | A section of an entrance (intro, walk, pose, etc.) |
| Companion | Side animations (ring, stage, other wrestlers) |
| FDIR | File directory format inside CAK archives |
| Oodle | Compression library used by the game |
| Electron | Framework for building desktop apps with web tech |
| IPC | Inter-process communication (how app parts talk) |
| FNV | Fowler-Noll-Vo hash (used for IDs) |
| SLERP | Spherical linear interpolation (smooth rotation) |
| Ghidra | Reverse engineering tool (used to decompile game code) |
| FlatBuffer | Data serialization format (used by JSFB) |
| BakeMe | Folder structure for CAK baking |
| TBUF | 2K22+ animation buffer format |
| YANM | 2K19/2K20 animation format |
| TDB | Texture database |
| MTLS | Material file format |
| TCAW | Pack format |
| YCL | Chunk format |
| WEM | Wwise audio file |
| AKPK | Wwise audio package |
| PCK | Wwise sound bank |
| WGE | Game save format |
| AuroraForge | The main desktop application (umbrella-app) |

---

## 17. Quick Reference: Where Is X?

| I need to... | Go to... |
|---|---|
| Read current task status | `docs\private\aug26\CURRENT-STATE.md` |
| Read the rules | `AGENTS.md` |
| Understand the codebase | This file or `ELI5-COMPLETE-GUIDE.md` |
| See all review reports | `CODE-REVIEW-2026-11-04\` |
| Find conversion tools | `animation\tools\` |
| Find AuroraForge (the app) | `umbrella-app\` |
| Find loaders | `loaders\` |
| Find CAK tools | `cak-foundry\` |
| Find DDS/PAC/music tools | `100-not-tribute\` |
| Find documentation | `docs\` |
| Find research | `research\` |
| Search project history | `node scripts\repo-knowledge\aurora-project-history-search.js "terms"` |
| See transfer audit | `AUG26-TRANSFER-AUDIT-REPORT.md` |
| See master review | `CODE-REVIEW-2026-11-04\MASTER-REPORT.md` |

---

## 18. Review Reports Available

All in `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\`:

| Report | What it covers |
|---|---|
| `MASTER-REPORT.md` | Consolidated GOOD vs NOT GOOD judgment |
| `animation-tools-full-read.md` | 442 animation tools (pass 1) |
| `animation-tools-remaining.md` | 431 remaining animation tools |
| `animation-root-workflows-full-read.md` | 5,693 text files in animation/ |
| `electron-services-full-read.md` | 35 Electron services (pass 1) |
| `electron-services-remaining.md` | 22 remaining Electron services |
| `umbrella-app-full-read.md` | AuroraForge app (excl build artifacts) |
| `loaders-full-read.md` | All 4 loader projects |
| `loader-cpp-full-read.md` | Secure-DataCtrlLink-WWE2K26 C++ |
| `cak-foundry-full-read.md` | cak-foundry/ |
| `100-not-tribute-full-read.md` | 6 sub-projects |
| `docs-full-read.md` | 1,235 text files in docs/ |
| `tool-forensics-full-read.md` | 917 non-.cs + 9,166 .cs characterized |
| `research-full-read.md` | research/ |
| `local-full-read.md` | .local/ (44 root files + 72 subdir chars) |
| `misc-small-areas-full-read.md` | tools/, scripts/, inventory/, examples/, tutorials/, ghidra-projects/, root files |
| `orphaned-lost-tests.md` | Orphaned/lost/test/duplicate inventory |
| `legacy-notes-root.md` | Legacy notes + root |
| `animation.md` | Animation area report |
| `umbrella-app.md` | AuroraForge area report |
| `loaders-cak-foundry.md` | Loaders + CAK foundry area report |

---

**End of guide.** This is the complete reference for the Aurora Forge codebase. For any specific file or function, read the corresponding source file or review report.