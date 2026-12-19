# Aurora Forge — Complete "Explain Like I'm 5" Guide

**Date:** 2026-11-04
**Base folder:** `C:\nt100-codebasemain`

This guide explains the entire codebase in simple terms. After reading this, you should be able to find any piece of code, understand what it does, and continue working on it.

---

## Part 1: What is this project?

### IMPORTANT: AuroraForge IS the umbrella-app

AuroraForge is the name of the **main application**. It lives in the `umbrella-app/` folder. Everything else in this repository (animation/tools, loaders, cak-foundry, 100-not-tribute, scripts, docs, research, etc.) are **tools and components that AuroraForge uses**. They are NOT separate projects. The app's Tool Library exposes all the included code.

### The big picture

You know how in WWE video games, wrestlers have **entrances** — the walk to the ring with music, lights, and animations? This project takes a wrestler's entrance from **WWE 2K19** and converts it into **WWE 2K26**.

- **Source:** WWE 2K19, wrestler #273 (DOLPH ZIGGLER 1)
- **Destination:** WWE 2K26, slot #14002 (called "test557")

The entrance includes:
- Body animations (how the wrestler moves)
- Facial animations (expressions)
- Camera angles
- Music and sound
- Lighting
- Props (like the ring, stage)
- Timing (when things happen)

### Why is this hard?

WWE 2K19 and WWE 2K26 use **different file formats**. The animation data is stored differently. The skeleton (bone structure) is different. The game engine is different. So we can't just copy files — we have to **decode** the 2K19 format, **understand** the motion, and **re-encode** it into the 2K26 format.

### What is "Aurora Forge"?

Aurora Forge is the name of the tool suite. It's a collection of programs (written in JavaScript, C++, C#, Python) that:
1. Read game files
2. Decode animation data
3. Convert between formats
4. Build new game files
5. Test if they work

There's also a **desktop app** (Electron) with a graphical interface that wraps all these tools.

---

## Part 2: Folder structure (the map)

Here's what's in `C:\nt100-codebasemain\`:

```
nt100-codebasemain/
│
├── animation/          ← ALL animation work happens here
│   ├── tools/          ← The actual conversion scripts (873 .js files)
│   ├── workflows/      ← Per-entrance work folders
│   │   └── dolph-ziggler-1-2k19/  ← CURRENT TASK (273 → 14002)
│   ├── app/            ← Small Electron app for animation lab
│   ├── blender_addon/  ← Blender plugin for 3D preview
│   └── config/         ← Release challenge config
│
├── umbrella-app/       ← The main desktop application (Electron)
│   ├── electron/       ← Main process + 36 services
│   ├── app/            ← HTML/CSS/JS for the UI
│   ├── scripts/        ← Build scripts
│   └── dist/           ← Built app (generated, don't edit)
│
├── loaders/            ← Game mod loaders (C++ DLLs)
│   ├── Secure-DataCtrlLink-WWE2K26/  ← 2K26 loader
│   ├── Secure-DataCtrlLink-WWE2K25/  ← 2K25 loader
│   ├── Aurora-Forge-CAK-Mod-Loader/  ← CAK mod loader
│   └── Aurora-Forge-CAK-Mod-Loader-WWE2K25/
│
├── cak-foundry/        ← CAK archive tools (Electron app)
│   ├── electron/       ← CAK reader, repackager, key derivation
│   └── scripts/        ← Verification scripts
│
├── 100-not-tribute/    ← Related tools (DDS, PAC, entry studio, music)
│   ├── Aurora-Forge-DDS-Converter/
│   ├── Aurora-Forge-2K19-PAC-Tools/
│   ├── Aurora-Forge-Custom-Music-Loader/
│   ├── Aurora-Forge-Custom-Music-Loader-WWE2K25/
│   └── entry-studio/
│
├── docs/               ← Documentation and research (1,235 files)
│   └── private/        ← Private working docs (CURRENT-STATE.md is here!)
│
├── research/           ← Research notes and tools
├── scripts/            ← Repo-level scripts (consolidation, knowledge search)
├── tools/              ← Misc tools (SaveMemoryProbe)
├── inventory/          ← Game file inventories
├── examples/           ← Example mods
├── tutorials/          ← Tutorials
├── tool-forensics/     ← Decompiled game binaries (9,166 .cs files)
├── ghidra-projects/    ← Ghidra reverse engineering projects
│
├── .local/             ← Historical staging (312,000+ files, DON'T TOUCH)
├── CODE-REVIEW-2026-11-04/  ← All the review reports
│
├── AGENTS.md           ← Rules for AI agents (read this first!)
├── README.md           ← Project readme
├── BUILD-CURRENT.md    ← How to build
├── APP-UNDERSTANDING.md ← Deep understanding of key systems
└── ELI5-COMPLETE-GUIDE.md ← This file
```

---

## Part 3: The conversion pipeline (step by step)

Here's how a 2K19 entrance becomes a 2K26 entrance:

### Step 1: Extract from 2K19

**What:** Read the 2K19 game file for entrance #273 and pull out all the animation data.

**Files:**
- `animation/tools/extract-2k19-animations.js` — extracts animations from PAC (2K19 archive) files
- `animation/tools/decode-2k19-entrance-source.js` — decodes the entrance into motion data

**What it produces:** Body motion data, facial motion data, camera data, timing data, props, events.

### Step 2: Build body clips

**What:** Take the 2K19 body motion and re-encode it into the 2K26 clips format.

**Files:**
- `animation/tools/build-source19-body-clips.js` — builds body clips from source motion
- `animation/tools/clips-layout.js` — reads/writes .clips container format
- `animation/tools/clips-codec/*` — all the bit-level encoding/decoding

**Key concept:** The .clips format stores animation as "dense groups" — each group has a descriptor (how to quantize values) and packed bit data. The codec handles packing/unpacking.

### Step 3: Build facial clips

**What:** Same as body, but for facial bones (eyes, mouth, eyebrows, etc.).

**Files:**
- `animation/tools/build-source19-body-clips.js` (adapted for facial)
- Same clips codec

### Step 4: Merge into 2K26 skeleton

**What:** Take the 2K26 native skeleton (bone structure) and overlay our converted motion onto it.

**Files:**
- `integration.js` (mergePhase) — matches records by track-ID set, re-keys IDs via FNV-1a64
- `animation/tools/decode-2k19-entrance-source.js` — `buildTargetBody()`, `orderTargetBodyByBoneIds()`

**Key concept:** Track IDs are bone identifiers. We match 2K19 tracks to 2K26 tracks by their bone ID sets.

### Step 5: Rebuild companion timelines

**What:** Entrances have "companion" animations (like the ring, stage, other wrestlers). These need to be rebuilt to match the new timing.

**Files:**
- `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js`

### Step 6: Fix timing

**What:** Make sure all animation phases have the right number of frames and durations.

**Files:**
- `animation/tools/clips-codec/retime-clips-records.js` — resamples records to new timing

### Step 7: Build ADefs (animation definitions)

**What:** ADefs is a file format that describes HOW animations play — blending, transitions, events. We need to create ADefs for the new entrance.

**Files:**
- `animation/tools/adefs-container.js` — zlib/Oodle wrapper
- `animation/tools/adefs-payload.js` — grammar parse/serialize
- `animation/tools/adefs-file.js` — file I/O
- `animation/tools/adefs-tool.js` — CLI tool
- `animation/tools/adefs-json-export.js` — JSON export

**Key concept:** ADefs has a grammar with tags like epyt (type), sgra (args), feda (fade), tats (state), etc.

### Step 8: Build SDB (sound database)

**What:** SDB files contain sound/trigger data. Need to create for the new entrance.

**Files:**
- `animation/tools/sdb-2k26.js` — SDB codec (64-step keyed cipher)

### Step 9: Bake into CAK

**What:** Pack all the files into a CAK archive that the game can read.

**Files:**
- `cak-foundry/electron/archive-repackager.js` — CAK repackager
- `cak-foundry/electron/cak-reader.js` — CAK reader
- `cak-foundry/electron/cak-v99-key.js` — key derivation
- `animation/tools/` (various bake scripts)

**Key concept:** CAK filename participates in key derivation. NEVER rename a baked CAK.

### Step 10: Register in game

**What:** Tell the game about the new entrance via JSFB (game database) files.

**Files:**
- `animation/tools/jsfb-append-lib.js` — JSFB splice primitives
- `umbrella-app/electron/services/jsfb-editor-service.js`

---

## Part 4: Key file formats (what they are)

### .clips files
- **What:** Animation clip data (body motion, facial motion)
- **Format:** Container with records. Each record has: ID (bone hash), timing group, dense/entropy encoded values
- **Key tool:** `animation/tools/clips-layout.js`
- **Key concept:** Records are matched by track-ID set (which bones they animate)

### .adefs files
- **What:** Animation definitions (how animations play, blend, transition)
- **Format:** zlib-compressed text with a grammar (epyt, sgra, feda, tats, cnys, _ttd, rvot, edon, csed, tnve, girt, _prg)
- **Key tool:** `animation/tools/adefs-payload.js`
- **Key concept:** Can rename identities and rescale frame times

### .sdb files
- **What:** Sound/trigger database
- **Format:** 64-step keyed cipher
- **Key tool:** `animation/tools/sdb-2k26.js`

### .jsfb files
- **What:** Game database files (FlatBuffer format). Contains tables of entries, references, etc.
- **Key tool:** `animation/tools/jsfb-append-lib.js`
- **Key concept:** Can splice/append records, repair references

### .cak files
- **What:** Archive files containing game assets
- **Format:** FDIR 9.9 (2K26) or 9.3 (2K25)
- **Key tool:** `cak-foundry/electron/cak-reader.js`
- **Key concept:** Filename participates in encryption key

### .pac files
- **What:** 2K19 archive files containing animations
- **Key tool:** `animation/tools/extract-2k19-animations.js`

---

## Part 5: Key constants and IDs

### Bone/Track IDs (hex, 64-bit)
- J_Root: `0x1F4DA262FC146772`
- J_anim_origin: `0x11558A1746547CA2`
- J_Hips: `0xF4043B2D54A71FC8`

### FNV-1a 64 hash (for clip record IDs)
- Seed: `0xcbf29ce484222325`
- Multiplier: `0x100000001b3`

### Motion IDs
- Source: 273 (DOLPH ZIGGLER 1)
- Destination: 14002 (test557)
- Native reference: 273 (SHOW OFF)

### Frame counts (per phase)
- Phase 100: 361 frames (6.017s)
- Phase 110: 795 frames (13.25s)
- Phase 120: 891 frames (14.85s)
- Phase 130: 957 frames (15.95s)
- Phase 140: 201 frames (3.35s)

### New IDs start at 14000
- Collision-checked against relevant tables
- 14002 is the current test slot
- 6185 is occupied (don't use)

---

## Part 6: The desktop app (umbrella-app)

### What it is
An Electron app (like a web page in a desktop window) that provides a GUI for all the tools.

### Entry point
- `umbrella-app/electron/workbench-main.js` → sets env vars → requires `main.js`

### Main process (`umbrella-app/electron/main.js`, 2,643 lines)
- Creates the window
- Registers 100+ IPC (inter-process communication) channels
- Creates 16 services (lazy singletons)
- Handles access control

### Services (36 files in `umbrella-app/electron/services/`)
Each service is a factory function `createXService(options)` that returns an object with methods. Services call external tools via `child_process.spawnSync`.

| Service | Purpose |
|---|---|
| animation-converter-service | Full 2K19→2K26 conversion pipeline |
| entry-studio-service | Entry creation, conversion, baking, staging |
| audio-studio-service | Wwise audio, PCK building, manifest management |
| format-inspector-service | Format detection and routing |
| jsfb-editor-service | JSFB graph inspection, scanning, comparison |
| not-tribute-service | Workspace creation, package analysis/import |
| clips-editor-service | Clips editing |
| cak-collision-service | CAK collision detection |
| capability-registry | Capability tracking |
| game-install-registry | Game installation detection |
| game-profiles | Game profile management |
| gamesave-service | Game save editing |
| loader-diagnostics | Loader diagnostics |
| mod-manifest-manager | Mod manifest management |
| music-cak | Music CAK handling |
| operation-journal | Operation tracking |
| profile-text-editor-service | Profile text editing |
| roster-editor-service | Roster editing |
| secure-loader-manager | Secure loader management |
| secure-loader-release | Loader release |
| tool-library-service | Tool library |
| universe-profile-service | Universe profile |
| update-service | Auto-update |

### Preload (`umbrella-app/electron/preload.js`, 179 lines)
- Exposes `WWE2K26Desktop` global to renderer with 100+ methods
- Organized by feature (toolLibrary, updates, converter, entryStudio, etc.)

### UI pages (`umbrella-app/app/`)
- HTML pages for each tool/studio
- JavaScript for each page
- CSS styling

---

## Part 7: The loaders (C++ DLLs)

### What they are
Mod loaders that inject into the game to load custom CAK archives.

### Projects
1. `loaders/Secure-DataCtrlLink-WWE2K26/` — 2K26 loader (C++)
2. `loaders/Secure-DataCtrlLink-WWE2K25/` — 2K25 loader (C++)
3. `loaders/Aurora-Forge-CAK-Mod-Loader/` — CAK mod loader
4. `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/` — 2K25 CAK mod loader

### Key modules (2K26)
- `src/core/` — addon_registry, mod_selection, bank_builder, cak_validator, logging, mod_manifest, runtime_config
- `src/shared/` — 9 module pairs (status_message, etc.)
- `src/plugins/mod_loader/` — mod_loader.cpp
- `src/plugins/` — 7 single-file plugins
- `tests/` — unit tests

### Build
- Uses CMake/MSBuild
- Requires MinHook (third-party, for hooking)
- Produces .dll files

---

## Part 8: CAK Foundry

### What it is
A separate Electron app for creating and managing CAK (archive) files.

### Key files
- `cak-foundry/electron/archive-repackager.js` — packs loose files into CAK
- `cak-foundry/electron/cak-reader.js` — reads CAK archives
- `cak-foundry/electron/cak-v99-key.js` — derives encryption keys from filename
- `cak-foundry/electron/cak-v93-backend.js` — 2K25 CAK backend (uses FTribTool.exe)
- `cak-foundry/electron/bakeme-validator.js` — validates BakeMe folder structure
- `cak-foundry/scripts/` — 11 verification scripts
- `cak-foundry/tools/AuroraCakHelper/` — C# CAK helper

### Key concept
CAK filename participates in key derivation. NEVER rename a baked CAK.

---

## Part 9: 100-not-tribute tools

### What it is
Related tools for DDS conversion, PAC extraction, entry studio, and custom music.

### Sub-projects
1. `Aurora-Forge-DDS-Converter/` — DDS texture converter (Electron app, cleanest legacy code)
2. `Aurora-Forge-2K19-PAC-Tools/` — PAC archive tools
3. `Aurora-Forge-Custom-Music-Loader/` — Custom music for 2K26
4. `Aurora-Forge-Custom-Music-Loader-WWE2K25/` — Custom music for 2K25
5. `entry-studio/` — Entry studio (Electron app)

---

## Part 10: How to run things

### Run the desktop app
```bash
cd umbrella-app
npm ci
npm start  # or node electron/workbench-main.js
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
# Or for specific:
node scripts/export-current-source.test.js
```

### Build the app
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

---

## Part 11: Common tasks and how to do them

### "I need to convert a new entrance"
1. Read `AGENTS.md` for rules
2. Read `CURRENT-STATE.md` for current status
3. Use `animation/tools/extract-2k19-animations.js` to extract source
4. Use `animation/tools/decode-2k19-entrance-source.js` to decode
5. Use `animation/tools/build-source19-body-clips.js` to build clips
6. Use integration (mergePhase) to merge into 2K26 skeleton
7. Use `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js` for companions
8. Use `animation/tools/clips-codec/retime-clips-records.js` for timing
9. Build ADefs using `animation/tools/adefs-*.js`
10. Build SDB using `animation/tools/sdb-2k26.js`
11. Bake into CAK using cak-foundry tools
12. Register in game using jsfb-append-lib.js

### "I need to fix a bug in a tool"
1. Find the tool in `animation/tools/`
2. Read it fully
3. Check if there's a test file (`*test*.js`)
4. Make the fix
5. Run the test
6. Verify with `node --check file.js`

### "I need to add a new format"
1. Add detection in `animation/tools/aurora-formats/detect.js`
2. Add parser in `animation/tools/aurora-formats/`
3. Add to format inspector service
4. Add UI in umbrella-app if needed

### "I need to understand a file format"
1. Check `animation/tools/aurora-formats/detect.js` for magic bytes
2. Check `animation/tools/aurora-formats/inspect.js` for inspection
3. Look for existing parsers in `animation/tools/`
4. Check `docs/` for format documentation

---

## Part 12: What's good vs not good

### GOOD (keep and use)
- Core animation pipeline (clips, ADefs, SDB, 2K19 decoding)
- Loader C++ core (builds, tests pass)
- 36 Electron services (consistent pattern)
- CAK operations (reader, repackager, key derivation)
- Format detection (32+ formats)
- JSFB append library
- Documentation (extensive, CURRENT-STATE.md is authoritative)

### NOT GOOD (needs fixing)
- Hardcoded machine paths (C:\, D:\) in many tools
- Empty stubs / not-implemented placeholders
- Duplicate code across loader versions
- Corrupted `operation-journal.js` in DDS converter
- Stale paths in entry-studio
- Inconsistent module exports
- Uneven test coverage
- 15 duplicate CAK coverage reports
- .git.embedded-backup bloat

### DON'T TOUCH
- `Hide\HideCtrlData.hidelink.jsfb` — entitlement data, out of scope
- `forge2\` — never enter
- `D:\zips` — never touch
- `.local/` — historical only per AGENTS.md
- Game files — read-only inputs

---

## Part 13: Important rules (from AGENTS.md)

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

---

## Part 14: Where to find things

### "Where is the current task status?"
→ `docs\private\aug26\CURRENT-STATE.md` (8,567 lines, authoritative)

### "Where are the rules?"
→ `AGENTS.md` (97 lines, standing rules)

### "Where is the deep understanding doc?"
→ `APP-UNDERSTANDING.md` (updated with full read status)

### "Where are the review reports?"
→ `CODE-REVIEW-2026-11-04\` (25 markdown files)

### "Where is the conversion pipeline code?"
→ `animation\tools\` (873 .js files)

### "Where is the desktop app?"
→ `umbrella-app\` (Electron app)

### "Where are the loaders?"
→ `loaders\` (4 C++ projects)

### "Where is the CAK tool?"
→ `cak-foundry\` (Electron app)

### "Where are the DDS/PAC/music tools?"
→ `100-not-tribute\` (5 sub-projects)

### "Where is the documentation?"
→ `docs\` (1,235 text files)

### "Where is the research?"
→ `research\` (24+ files and subdirs)

### "Where are the historical imports?"
→ `.local\` (312,000+ files, read-only historical)

---

## Part 15: Glossary (simple definitions)

| Term | Simple explanation |
|---|---|
| **Entrance** | The walk a wrestler does to the ring before a match |
| **2K19** | WWE 2K19 video game (source) |
| **2K26** | WWE 2K26 video game (destination) |
| **CAK** | A game archive file (like a .zip for game assets) |
| **Clips** | Animation data (how bones move over time) |
| **ADefs** | Animation definitions (how animations play, blend, transition) |
| **SDB** | Sound database (triggers for music/sound effects) |
| **JSFB** | Game database file (FlatBuffer format, contains tables) |
| **PAC** | 2K19 archive format |
| **FNV-1a64** | A hash function used to generate clip record IDs |
| **Track ID** | A unique identifier for a bone/animation channel |
| **Dense group** | A compressed way to store animation values |
| **Entropy coding** | A compression technique (like Huffman coding) |
| **Skeleton** | The bone structure of a character (like a stick figure) |
| **Bone** | A joint in the skeleton (like "left arm", "right leg") |
| **Frame** | One moment in time (like a frame of video) |
| **Phase** | A section of an entrance (intro, walk, pose, etc.) |
| **Companion** | Side animations (ring, stage, other wrestlers) |
| **FDIR** | File directory format inside CAK archives |
| **Oodle** | A compression library used by the game |
| **Electron** | A framework for building desktop apps with web tech |
| **IPC** | Inter-process communication (how app parts talk) |
| **FNV** | Fowler-Noll-Vo hash (used for IDs) |
| **SLERP** | Spherical linear interpolation (smooth rotation) |
| **Ghidra** | A reverse engineering tool (used to decompile game code) |
| **FlatBuffer** | A data serialization format (used by JSFB) |

---

## Part 16: Quick reference — file locations

| I need to... | Go to... |
|---|---|
| Read current task status | `docs\private\aug26\CURRENT-STATE.md` |
| Read the rules | `AGENTS.md` |
| Understand the codebase | `APP-UNDERSTANDING.md` or this file |
| See all review reports | `CODE-REVIEW-2026-11-04\` |
| Find conversion tools | `animation\tools\` |
| Find the desktop app | `umbrella-app\` |
| Find loaders | `loaders\` |
| Find CAK tools | `cak-foundry\` |
| Find DDS/PAC/music tools | `100-not-tribute\` |
| Find documentation | `docs\` |
| Find research | `research\` |
| Search project history | `node scripts\repo-knowledge\aurora-project-history-search.js "terms"` |

---

**End of guide.** This guide covers the entire codebase. If you need more detail on any specific file or function, read the corresponding review report in `CODE-REVIEW-2026-11-04\` or read the source file directly.