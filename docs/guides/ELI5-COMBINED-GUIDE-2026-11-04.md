# Aurora Forge — the whole story in simple words

Date: November 4, 2026

This guide combines the important information from the root project files, the release files, the umbrella-app documents, the Not Tribute documents, the continuity files, the current-state ledger, and the code-review reports.

## First: what this guide can honestly claim

This guide is based on:

- Files read directly in full where their size allowed it.
- Large files read in bounded sections and searched by topic.
- Existing full-read reports in `CODE-REVIEW-2026-11-04`.
- The current-state ledger's own statements about what was read and what was only characterized.

The repository's own review says that some very large groups were characterized rather than read line by line. Those groups include generated decompiled source, historical `.local` material, and build artifacts. This guide does not pretend those groups were personally read line by line.

## What is Aurora Forge?

Aurora Forge is a large toolbox for making, checking, and using WWE PC game mods.

It contains tools for:

- Animation
- Entrances and victories
- Wrestlers and rosters
- Universe data
- CAK files
- Music
- Textures
- PAC files
- Loaders
- Blender work
- Project folders
- Installers
- Rollback
- Documentation and testing

The main working copy is:

`C:\nt100-codebasemain`

Old folders are kept as history or references. They are not extra active codebases.

## The simple picture

Think of Aurora Forge as a workshop.

- The app is the workshop building.
- `animation\tools` is the animation bench.
- CAK Foundry is the packing and shipping bench.
- The loaders are the delivery truck that brings mods to the game.
- 100% Not Tribute is the set of Aurora-owned editor doors.
- The current-state ledger is the workshop notebook.
- The code-review reports are the inspection report.

Having a tool on a shelf does not mean every job it could do is finished. Some tools are ready, some are experimental, some only inspect files, and some are plans.

## Where the files came from

Aurora Forge was built by bringing together many older projects and research folders. The imported areas include:

- WWE 2K19 PAC tools
- WWE 2K19-to-2K20 conversion work
- WWE 2K19-to-2K25/2K26 animation work
- CAK Foundry
- CAK loaders
- Secure DataCtrlLink
- Custom Music Loaders
- DDS conversion
- Blender tools
- Wwise tools
- Ghidra and reverse-engineering tools
- Research and knowledgebase files
- Website and release files

The source-import audits report:

- 13,151 outside source files covered
- 0 outside source files missing
- 8,576 import records
- 8,021 unique contents copied
- 555 records already represented by matching content
- 35 nested Git repositories found and flattened
- 194 duplicate-content groups inside the repository

This means the source gathering was carefully tracked. It does not mean every copy is current or that every feature is finished.

## The important rule about old files

The old continuity folder contains many earlier instructions. Some talk about:

- WWE 2K25
- WWE 2K20
- Beta 1
- September 2026 paths
- Older worktrees
- Old repositories
- Old loader targets

Those files are useful for understanding history. They do not override the current root `AGENTS.md` or the newest current-state entries.

The current project target in the root instructions is the WWE 2K19 entrance 273 conversion to WWE 2K26 entry 14002/test557. The owner has since reported that both converted entrance and victory animations played successfully and that the project moved on. Older failed experiments must not be treated as the final current state once that later owner result is recorded in the current ledger.

## The animation pipeline, in simple steps

The main conversion path is:

1. Read the WWE 2K19 source animation.
2. Pull out body, face, camera, timing, event, and companion information.
3. Turn the body motion into 2K26 `.clips` data.
4. Turn facial motion into the matching facial data.
5. Match the old motion tracks to the 2K26 skeleton.
6. Rebuild companion timelines for the ring, stage, props, and other actors.
7. Keep the correct number of frames and the original timing.
8. Build ADefs files that tell the game how the animation starts, blends, and changes state.
9. Build the needed SDB name/trigger data.
10. Update the game registration tables.
11. Pack the files into a CAK.
12. Unpack the CAK again and check the files.
13. Test the result in the game.
14. Have the owner watch the result and record what happened.

The code-review reports identify the main tools for this work:

- `extract-2k19-animations.js`
- `decode-2k19-entrance-source.js`
- `build-source19-body-clips.js`
- `clips-layout.js`
- `clips-codec/*`
- `adefs-container.js`
- `adefs-payload.js`
- `adefs-file.js`
- `sdb-2k26.js`
- `jsfb-append-lib.js`
- companion-timeline and retime tools

The important warning is that body motion, registration, archive packing, camera presentation, and owner-visible playback are separate problems. Passing one does not automatically pass the others.

## What the animation files mean

### `.clips`

These files hold motion. They contain records for bones, timing, and packed animation values.

The codec reads and writes bits, descriptors, dense groups, entropy groups, timing groups, and track records.

### ADefs

ADefs files describe how animations play. They hold things like:

- Types
- Arguments
- Fades
- States
- Events
- Transitions

### SDB

SDB files hold names, indexes, and game lookup data. WWE 2K26 uses its own keying method, so the 2K26 SDB tools must be used instead of old 2K25 code.

### JSFB

JSFB files are game database tables. Aurora's append tools try to preserve the existing table and change only the intended rows.

### CAK

A CAK is the archive sent to the game. Its filename matters because the filename participates in key generation.

Never rename a finished CAK. Build it again under the new name.

## What the tests mean

The project separates testing into different questions:

1. Can the tool read the input?
2. Did the tool write a valid output?
3. Can the output be opened again?
4. Can a CAK be packed and unpacked?
5. Did every intended payload survive unchanged?
6. Did the loader accept the CAK?
7. Did the game show the intended result?
8. Did the owner watch it and confirm it?

A successful archive test is not the same as a successful game test.

## What the current ledger adds

The newest current-state entries are from November 2, 2026.

They record that:

- The QOL Skip plugin was installed and verified by the owner in the running game.
- The game loaded normally.
- The opening movie was skipped.
- QOL Skip is now marked installed-runtime-verified.
- Three tools that had previously been claimed but were missing were built and tested:
  - arena-scene comparison
  - prop-dependency checking
  - particle-set routing
- The touched tests passed 29/29.
- The earlier full test set passed 139/139.
- Extracted-tools Phases A, B, and C were completed.
- Phase D runtime plug-ins remain the next area for that plan.

This newer information supersedes older “not started” or “scaffold only” notes about those exact items.

## The desktop app

`umbrella-app` is an Electron desktop application.

The main parts are:

- `electron/main.js`: the main process and IPC channels
- `electron/preload.js`: the safe bridge between the page and the main process
- `electron/workbench-main.js`: the workbench entry point
- `electron/services/`: services for animation, Entry Studio, audio, formats, JSFB, roster, Universe, CAK collisions, manifests, loaders, and updates
- `app/`: pages and user interface

The app calls shared services instead of making every page invent its own file writer.

## CAK Foundry

CAK Foundry can:

- Open CAKs
- Read catalogs
- Extract files
- Build a CAK from a BakeMe folder
- Reopen the finished CAK
- Recover protected files
- Compare payload bytes
- Use the user's own Oodle library when needed

It does not include WWE game files. The user supplies the game and Oodle files.

CAK testing proves archive correctness. It does not automatically prove the final game picture or animation.

## The loaders

Secure DataCtrlLink is the safety gate for game-side addons.

The accepted design is:

- One main loader
- A fixed list of approved addons
- Version and checksum checks
- Fail-closed behavior
- Rollback
- No random native plugin loading

The installer backs up files before replacing them. It refuses to change loaders while the game is running. It tries to preserve files the user changed after installation.

## 100% Not Tribute

100% Not Tribute is Aurora Forge's own editor layer.

It does not mean Tribute is installed. It does not copy Tribute into the app. It uses Aurora readers and writers.

The documents divide its cards into:

- Working
- Experimental
- Read-only
- Planned

That is important because a planned editor may already have a reader or writer underneath it, but it is still not a finished user editor.

The Not Tribute files cover arena scenes, audio, match types, movesets, runtime plugins, YCL, ModsGoHere project folders, save editing, and parity with other tools.

## The release story

### Early releases

The earliest app focused on prompt builders and project planning. Later releases added archive extraction, CAK building, loaders, animation, and the full workbench.

### Free 2.1 line

The free 2.1 line removed the old Patreon/Discord lock from the free app.

Later 2.1 releases fixed packaging, the converter, installer behavior, Universe startup, menu encoding, Oodle fallback, and 100% Not Tribute.

An older 2.1.a note described a broad conversion matrix. Later 2.1.8 corrected the real enabled path to WWE 2K19 -> WWE 2K26 only. Other pairs are shown as not implemented and disabled.

Version 2.1.9 records a successful Candidate G Victory native-layout runtime test. That is a specific milestone, not proof that every possible conversion is finished.

### Private 3.0a line

3.0.1 added the in-game mod manager and persistent mod selection.

3.0.2 split the desktop installer from the loader installer.

The 3.0 source is not public yet. The public source archive remains 2.1.14.

## What the code review found

The master review says the strongest current code is:

- Animation tools
- ADefs tools
- SDB tools
- JSFB append tools
- Electron services
- Loader C++ core
- CAK Foundry
- DDS/PAC/Entry Studio tools
- Research and documentation

The review also found problems:

- Machine-specific hardcoded paths
- Empty or misleading stubs
- Duplicated loader/CAK code
- Stale paths in older tools
- An apparently damaged DDS operation-journal file
- Missing error handling in some tools
- Different export styles between modules
- Orphaned or unreachable files
- Old generated reports and build artifacts
- Large historical/decompiled directories

The review says purge candidates are not authorized for deletion. A report label is not permission to delete anything.

## What was actually read versus grouped

The code-review documents say that handwritten source and notes were read in detail. They also say that some very large groups were treated as categories instead of read line by line:

- 4,946 decompiled Tribute `.cs` files
- 9,166 tool-forensics decompiled `.cs` files
- 312,273 `.local` historical/staging files
- Large build and packaged-output directories

That is the honest boundary. A category count is not the same as understanding every generated file.

## The most important repeated rules

- Work in `C:\nt100-codebasemain`.
- Treat old folders as history unless current instructions say otherwise.
- Keep game/resource files read-only.
- Use Aurora-owned production tools.
- Keep external tools as references or independent tests.
- Do not rename finished CAKs.
- Do not overwrite stock game CAKs.
- Keep a verified rollback.
- Use the right game-version codec.
- Preserve unknown fields and rows.
- Separate static tests from game tests.
- Separate worker reports from owner observations.
- Do not publish private research, game data, secrets, or generated decompilation.

## The most important new facts from the combined documents

- The repository import covered 13,151 outside source files with none missing.
- The import manifest contains 8,576 records.
- Thirty-five nested repositories were flattened.
- There are 194 duplicate-content groups.
- The loader architecture formally uses one core and approved first-party addons.
- The QOL Skip plugin is owner-runtime-verified as of November 2.
- The extracted-tools work is complete through Phase C.
- The 2.1.9 release records Candidate G Victory runtime success.
- The later 2.1.8 release rule limits the operational converter to 2K19 -> 2K26.
- The owner has since reported successful in-game playback of both converted entrance and victory animations; that later fact should be written into the current ledger with exact artifact identity.

## Bottom line

Aurora Forge is a big workshop made from many older workshops.

The source was gathered carefully. The main tools are real. Some parts are ready, some are experiments, some only inspect files, and some are plans.

The safest question to ask about any feature is:

> Is it present, and did this exact version work in the game when the owner watched it?

Those are two different questions.

The current-state ledger is newer than many older notes. Newer owner observations and newer verified runtime results must replace older guesses and failed experiments when they refer to the same thing.

## Complete file map from the reading list

This section merges the second reading list into this same guide. It is here so there is one place to understand the whole project.

### Rules and current state

- `AGENTS.md` contains the active work rules.
- `docs\private\aug26\CURRENT-STATE.md` is the long running project notebook.
- `ELI5-COMPLETE-GUIDE.md` explains the project in simple words.
- `APP-UNDERSTANDING.md` explains the app wiring and records what was read versus grouped.
- `CODE-REVIEW-2026-11-04\MASTER-REPORT.md` is the code-review index.

The rules say to work in the main repository, use Aurora-owned production tools, keep game files read-only, preserve rollback, and separate static checks from owner game checks.

### The core animation files

The main animation path uses these jobs:

- `extract-2k19-animations.js` pulls animation data out of WWE 2K19 PAC files.
- `decode-2k19-entrance-source.js` turns the source into usable motion data.
- `build-source19-body-clips.js` builds body clips.
- `clips-layout.js` reads and writes the `.clips` container.
- `clips-codec\` reads bits, writes bits, packs dense groups, reads timing, evaluates values, retimes records, and rebuilds companion timelines.
- `sdb-2k26.js` handles the WWE 2K26 SDB format.
- `adefs-container.js`, `adefs-payload.js`, `adefs-file.js`, `adefs-tool.js`, and `adefs-json-export.js` handle ADefs containers, grammar, file I/O, command-line inspection, and JSON export.
- `jsfb-append-lib.js` changes JSFB tables while preserving their existing structure.
- `aurora-formats\detect.js` recognizes many file types.

In simple terms, these tools turn old motion into new motion, put it on the right skeleton, preserve timing, update registration data, and pack the result for the game.

### The clips codec

The codec is made of small pieces instead of one giant writer:

- Bit reader and writer
- Bit copying
- Dense-group encoding
- Dense-group evaluation
- General-group evaluation
- Timing-group parsing
- Record parsing
- Descriptor fitting
- Width tables
- Entropy-pair helpers
- Band mapping
- Minimum-anchored mapping
- Companion-timeline rebuilding
- Clip retiming

This split makes it possible to test one small part without rewriting the whole animation system.

### Aurora format readers

The `animation\tools\aurora-formats\` folder contains readers and inspectors for:

- Audio and WEM/AKPK files
- CAK files
- Gamesaves
- JSFB tables
- MTLS materials
- Profile text
- TCAW CAS packs
- TDB files
- Universe profiles
- YCL files
- General format inspection

Some are readers only. A reader is not automatically a safe writer.

### The desktop app files

The desktop app is built from:

- `electron\main.js`: the main Electron process and IPC handlers.
- `electron\preload.js`: the safe bridge exposed to app pages.
- `electron\workbench-main.js`: the workbench entry point.
- `package.json`: app settings, scripts, and dependencies.

The services include:

- Animation converter
- Entry Studio
- Audio Studio
- Format inspector
- JSFB editor
- Not Tribute
- Clips editor
- CAK collision checking
- Capability registry
- Game install registry
- Game profiles
- Gamesave handling
- Loader diagnostics
- Mod manifest management
- Music CAK handling
- Operation journal
- Profile text editing
- Roster editing
- Secure loader management
- Secure loader release handling
- Tool Library
- Universe profiles
- Updates

The normal pattern is: a page asks the preload bridge, the main process receives an IPC request, a service performs the work, and the result comes back to the page.

### The loaders

The loader areas include:

- Secure DataCtrlLink 2K26 core
- Secure DataCtrlLink shared modules
- Secure DataCtrlLink 2K25
- CAK Mod Loader
- CAK Mod Loader 2K25
- Custom Music Loader
- 2K26 loader tests

The 2K26 mod loader is in `loaders\Secure-DataCtrlLink-WWE2K26\src\plugins\mod_loader\mod_loader.cpp`.

The loader is deliberately cautious. It checks supported versions and approved addons, refuses unknown setups, and keeps rollback information.

### CAK Foundry files

The CAK Foundry code includes:

- `archive-repackager.js`: packs a folder into a CAK.
- `cak-reader.js`: reads CAK archives.
- `cak-v99-key.js`: derives the 2K26 key.
- `cak-v93-backend.js`: supports the 2K25 CAK path.
- `cak-v83-crypto.js`: supports the 2K23 crypto path.
- `cak20-reader.js`: reads 2K20 CAKs.
- `bakeme-validator.js`: checks the BakeMe folder.
- `game-versions.js`: identifies game versions.
- `main.js` and `preload.js`: run the Foundry app.

The main rule is still: build under the final filename, reopen the archive, compare payloads, and do not treat archive success as automatic in-game success.

### 100% Not Tribute projects

The 100% Not Tribute area includes:

- DDS Converter
- WWE 2K19 PAC Tools
- Custom Music Loader 2K26
- Custom Music Loader 2K25
- Entry Studio

These are Aurora-owned tools and app surfaces. External tools may be used as references, but they do not become hidden production dependencies.

### Scripts and history search

The repository scripts include:

- Consolidated-animation activation
- Project-reference compilation
- Workspace consolidation
- Documentation finalization
- Consolidated-workflow verification
- Project-history search
- Knowledge-base query
- Current-source export
- Source-export tests
- GitHub-source preparation

Before a new investigation, the history-search script should be used so old results are found before a test is repeated.

### The code-review reports

The code-review folder contains separate reports for:

- Animation tools
- Animation workflows
- Electron services
- Umbrella app
- Loaders
- Loader C++
- CAK Foundry
- 100% Not Tribute
- Documentation
- Tool forensics
- Research
- `.local`
- Miscellaneous areas
- Orphaned/lost/tests
- Legacy notes and root files

The master report says the strongest source areas are the animation tools, loader core, Electron services, CAK Foundry, and 100% Not Tribute. It also lists hardcoded paths, empty stubs, duplicate code, stale paths, missing error handling, inconsistent exports, orphaned files, and generated artifacts as cleanup or maintenance concerns.

Those findings are review results, not permission to delete anything.

### What the current-state notebook adds

The newest notebook entries record newer work than many older notes:

- QOL Skip was installed and verified by the owner in the game.
- The game loaded normally.
- The intro movie was skipped.
- QOL Skip is marked installed-runtime-verified.
- Arena-scene comparison and prop-dependency tools were built and connected.
- Particle-set JSFB routing was added.
- The touched tests passed 29/29.
- The broader test group passed 139/139.
- Extracted-tools Phases A through C are complete.
- Phase D runtime plug-in work remains.

When an older note disagrees with one of these newer entries about the same feature, the newer current-state entry wins.

### One-file understanding

The project can be understood as one chain:

```text
User selects a game/input
        ↓
App page calls preload
        ↓
Electron IPC calls a service
        ↓
Service calls a canonical Aurora tool
        ↓
Tool reads or writes a game format
        ↓
Tests and byte checks inspect the result
        ↓
CAK Foundry packages it
        ↓
Loader installs or mounts it safely
        ↓
Owner tests the actual game result
```

The chain is only complete when the last step is recorded. Earlier steps can pass while a later step still fails.


## Complete path and link index

This section keeps the concrete references from the five source files in one place. Backtick items are local paths, commands, IDs, filenames, or technical names; web items are URLs.

- `__try/__except
- `_textures-tdb-decoded.txt
- `_textures.tdb
- `_tmp-ghidra-support-run.log
- `_work
- `_work/<id>/manifest.json
- `_work/6100/children/1_01_F65A2B0D51E5786C.unpacked_entry_1_(ZLIB).bin
- `_work\
- `--all
- `--encrypt-header
- `--ids 273
- `--input
- `--inspect
- `--output
- `--reference-build baseline-audit
- `--store-raw
- `--version 9.3
- `-10, 4, 30, 50
- `-1073741819
- `-fms-extensions -Wno-language-extension-token
- `-noanalysis
- `;
- `.../candidate/CAK-EXTRACTION-VERIFY.json
- `.../candidate/SETPLACE-SEGMENT-REBASE.json
- `.../candidate/TIMELINE-VERIFY.json
- `...\\Root\\Animation
- `...\AnimSystem
- `...v116...\\Root\\Animation
- `..\\Ring_Target
- `..\Aim Light_*
- `..\Light_Renderer_*
- `.0fop
- `.adefs
- `.adefs/.clips/.jsfb
- `.anims
- `.arch
- `.arenaprofile
- `.asi
- `.bin
- `.clips
- `.clips/.adefs
- `.debug$P
- `.dlp
- `.exe
- `.ftrib
- `.inst
- `.jsfb
- `.json
- `.local
- `.local/
- `.local/cleanup-quarantine-2026-11-04/
- `.local/cleanup-quarantine-2026-11-04/MANIFEST.json
- `.local/consolidation-2026-10-16/sources/
- `.local/facial-bone-prefix-result.json
- `.local/facial-prototype-lead-review-v2/VERIFICATION.json
- `.local/facial-prototype-lead-review/helper-output.json
- `.local/game-system-map/PARTICLE-SYSTEM.md
- `.local/OPENCODE-PARALLEL-2026-10-16.md
- `.local/pairfix-prototype-lead-review/
- `.local/particle-system/*
- `.local/private-notes/source-release-readiness/electron-install.txt
- `.local/private-notes/source-release-readiness/runtime-smoke.txt
- `.local/re-tools
- `.local/source19-name-hash-result.json
- `.local/test-facial-bone-prefix.js
- `.local/test557-camera-pos-native-staging-2026-10-17/aurora-2k25-replace-mod.cak
- `.local/test557-load-crash-20261016-2313/
- `.local/test557-load-crash-20261017-1631/
- `.local/test557-nativebody-crash-20261017-1725/
- `.local/test557-pairfix-staging-2026-10-17T03-38-05-232Z/
- `.local/test557-playback-20261017-1907/rollback/aurora-2k25-replace-mod.cak
- `.local/test557-staging-20261017T031159Z/aurora-2k25-replace-mod.cak
- `.local/test557-staging-20261017T031159Z/STAGING.json
- `.local\
- `.local\consolidation-2026-10-16\sources\opencode\convert-275-to-our-motion.js
- `.local\installed-tools
- `.local\particle-system\KNOWLEDGE-AUDIT.md
- `.local\particle-system\v2\pyro-edges.json
- `.local\particle-system\v2\pyro-inventory.json
- `.local\session-export\{user-requests.md,actions.md,hashes.md,final-state.md}
- `.local\test557-stage-WO005-reversal-20261020\aurora-2k25-replace-mod-WO005-rollback.cak
- `.mcd
- `.moveset25
- `.mtls
- `.pck
- `.propsprofile
- `.pyd
- `.scratch
- `.sdb
- `.tbl
- `.xcdef
- `.xcode
- `.ycl
- `(GRP! size - 4) / count
- `[-0.00000497,-40]
- `[-0.0000049744,-40]
- `[-40]
- `[0,0,0]
- `[0,2080,2080,2080,76,9,88,304,754]
- `[0,404,990]
- `[0,430,990]
- `[0x158639000, 0x158640000)
- `[28,3,10,28,70]
- `[28,3,8,28,70]
- `[4,5]
- `[40,-5,90]
- `[40]
- `[58.7219,0,10.3679]
- `[P…]
- `[Pn t=…s]
- `[region2End, EOF)
- `[this+0x50] = 0xAEBB86A0
- `{type, flags, size, count}
- `@oai/sky
- `*0273
- `*test*.js
- `/Root/
- `\\n
- `\\u0024
- `%LOCALAPPDATA%\CrashDumps
- `%root%/definitions/wwe_eventdef.xml
- `+
- `+0
- `+0x00..+0x88
- `+0x110
- `+0x120
- `+0x12D0
- `+0x12E0
- `+0x12E0/+0x12F0
- `+0x12F0
- `+0x134 == 7
- `+0x18
- `+0x20
- `+0x30
- `+0x38
- `+0x40
- `+0x480
- `+0x4D80
- `+0x70
- `+0x870
- `+0xA0
- `<game>\sound
- `$
- `${phase.slice(0,2)}14002
- `${phase}0273
- `$start
- `$start += 15
- `$start = 15
- `$video
- `0
- `0.0001952
- `0/3
- `00040001
- `00100014
- `00273.pac
- `00275.pac
- `01-lead-synthesis-result.md
- `016D085CD92C878BFB9438E48314D27B14250EA75D0CEB38FF4DA6504354A926
- `0400ffff8400000096c7206011010000f40f8acea56b7fc91cfdffff00000100
- `04052440976D0A78279FDD572C3A444A623A605DA61E80CC564A789E0EF5544E
- `0512301BEC7120C3E365B8D1F7815CF918B5943987583A9A878759C16ED29EDF
- `087986B55F34C7C961A406C0B0089AC8723F1789A161875309CC4D2E609AFFB0
- `0BA507A523C48A117BEDD303C8944E725C05FFD2E4133EE54CC3E8BB8C825298
- `0D151829EF92AD8D39AB52EA7B9B932D03CC71537765B02BFBC2095E1AFB0E25
- `0DADD
- `0DADD…BAEF37
- `0DADDAC7FECC59682A08E2DA61E3966573660DB0903BA4083D7B398A97BAEF37
- `0F39EB6F...787E6
- `0F9BB5C67EE4AD704469D01F74CBB0CE805E60DC7C2A10FAB549B09524645BE2
- `0FAEAD25…D0A1
- `0FAEAD25F8033225E1479AF07A49EF6CAD65C16945C3AB2EEEC40DE9B6E6D0A1
- `0x
- `0x00040001
- `0x00100014
- `0x0C
- `0x0CC72078B2C27772
- `0x0CC72178B2C27925
- `0x0D
- `0x100000001b3
- `0x11558A1746547CA2
- `0x13
- `0x140E94730
- `0x140eae2d0
- `0x1415d5615
- `0x14167acb0
- `0x143A55EB0
- `0x143A6E4E0
- `0x143A6ED20
- `0x14403b4c8
- `0x14403ED98
- `0x1442F4308
- `0x1446B8C24
- `0x1446B8C40
- `0x1447C5300
- `0x144A37028
- `0x14b8
- `0x14D2D9E88 -> 0x1586394B2
- `0x156021F30 -> 0x15863C46B
- `0x15A7971E0
- `0x17
- `0x188FD8CF51F19C95
- `0x19
- `0x1A5EEA0
- `0x1A5EEBC
- `0x1D88350
- `0x1E8BFD0
- `0x1F4DA262FC146772
- `0x27E30A0
- `0x27E3AA0
- `0x2813E4C
- `0x281484C
- `0x3A63278
- `0x3A8B9D0
- `0x3A9B220
- `0x3A9B9A0
- `0x3C75D43637687578
- `0x407E2A0
- `0x46B8C24
- `0x46B8C40
- `0x47B1E00
- `0x54D1B2A64667E32E
- `0x5A3744A0D6E080B1
- `0x6020C796
- `0x64062025C581971A
- `0x69754AC24B31BE74
- `0x6b02dd7a10f6d702
- `0x7297B62FB3E082CB
- `0x7A9F9CC254DF530A
- `0x8F0F2E8A24A4504B
- `0xA8
- `0xA93C5F938B4CC3D6
- `0xadbf88
- `0xadcde0
- `0xAE458F13B7E3E4C3
- `0xb357d919a722bb44
- `0xC0000008
- `0xc609
- `0xCA000B11
- `0xcbf29ce484222325
- `0xCFB39889B808B369
- `0xF02E11D4
- `0xF4043B2D54A71FC8
- `0xF758558E
- `0xF784665E
- `1
- `1.78e-6
- `10.json
- `100-not-tribute-full-read.md
- `100-not-tribute/
- `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/*
- `100-not-tribute/Aurora-Forge-DDS-Converter/electron/*
- `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/operation-journal.js
- `100-not-tribute/entry-studio/*
- `100-not-tribute\
- `1000161.clips
- `1000273.adefs
- `1000273.clips
- `1000273.jsfb
- `1000273/1100273/1200273/1300273/1400273.clips
- `1000347
- `1000856
- `10014002.adefs
- `10014002.clips
- `1001472
- `1002730
- `1002730.clips
- `1002731
- `1002731/1002733–1002739.clips
- `1002733
- `1002739
- `1006100
- `1006100.adefs
- `1014002.adefs
- `1014002.clips
- `1014002.jsfb
- `1014002/1114002/1214002/1314002/1414002.adefs
- `1014003-direct-camera-model.json
- `1014003.adefs
- `1014003.clips
- `1014003.jsfb
- `1016100
- `10273
- `11 0B 00 CA
- `110/120/130/1402730..2739
- `1100347
- `11273
- `11532A703F4C44BF31569BC2DDE07C73FE929F9C75AE05BA04C29A9D0AEE77FA
- `1200347
- `12273
- `12557600450844812483
- `12578E5F57CEC180ECED78FD6AD2F4B6E0F11B0076BB0A31A21A9C4211547565
- `125E1788A71FC4511BB26F571E243A274D5F0F7F264BE5F16CAF531718F64F73
- `12730
- `12739
- `1314002.clips
- `13273
- `140, 280
- `14002
- `14002_
- `14002_13_15_0_0
- `14002_14_15_0_0
- `14002_60
- `14002_63
- `14002.adefs
- `14002.clips
- `14002.jsfb
- `1400273
- `14003
- `14003_*
- `14003_20_0_0_0
- `14003_21_0_0_0
- `14004
- `1414002.clips
- `14273
- `144_a_00_m → 0x045DA47114A0F8E9
- `1472
- `14D68A274690B31BAC1A8FAAFB3C22ADBA149FBF3BAE6BFC86F5974C8868546C
- `15587FEB34144439C5EE1AE97A072488AE26604C7198156398F5D7DFDC052530
- `15E61D9B19B7CACCFDCB7332CAD8D75E6F0D9AAA728423E3D5F894C2EA1B8CFA
- `188F…
- `1C7B990899CD5949607B5709D56ADE8B4173D09A7922445A212E834E75614F8A
- `1DDCB27A40A3B430B18EE026531B7A89963A2C377376DC8FD6AD4D3F6906C240
- `1E251A99D91E1351075B8A9C50D2D5C379064CFEDA10A5378847BD01035DF6A6
- `1E4EEA057D6036355F1A8536EB132B1E09A5409C6745676CAE32BCA1189EA147
- `1FE3F94624F51E24AAF5B15D2700D2062728434F169E23DF7D29AA39A2C7F1B3
- `1X14002.adefs
- `200
- `2026-11-04T18:33:15-05:00
- `210904F86AED22E20AF380485180A852F5D7B72DD69E4FCBAAFCA6D277D0949D
- `211ADBE15154B650A7650604B707FAB602F31957A4C2CEC48E33832E8D16538E
- `21F767F95859431488D41991BE80B5F7685FA4BBC43AC17F2353DA130AC82830
- `225A5A9B
- `225A5A9B…6C08
- `225A5A9BF16ADC5A708A5B1D52AAF8552115CEA4F12593E37DDE4B3390956C08
- `231E7AA191CE03B52699249675144B93FC6A81CA2B4847AB8460CF54EC348B08
- `23382F0753935A3CC0E202E25AA214FA2E9CE9C50458C92664DF39D66AABDD49
- `23DB2A677F57E14122AA08F82B39FD1DD18AD02386EA28E96DD21D4A7CE1CCCC
- `242D489F4FCB40381CE629AC9BE0A76B8A7F7A1C13467F4705B8B69EDAD015D5
- `24E335F66254F06B969B39509550F3EED1503A520814ACB1678EC175C6217E5
- `256D834C1201C46490BE8038C5047AE7A829FECC22E9F0E0CC4A7DD4FA00E399
- `25D69C203934EAC8B3E8DB5331BB02AC8E692035AC56F6977CB26297968A42D2
- `2619982166F1DA6EE1F9065A9F5E57EB0A0E6470233E2A463BB2A6687E00210D
- `273
- `273.acts
- `273.anims
- `273.anims/.adefs
- `273.bin
- `273.clips
- `273.evd
- `273.pac
- `273*.bin
- `2730
- `2730.bin
- `2731
- `2731.bin
- `2733
- `2733.bin
- `2739
- `2739.bin
- `275.acts
- `275.bin
- `27C321F16E02409B610918C1B81A7DAEF307325673A8501D626F3CBE19D3A26A
- `2946_Triple_H_Jacket
- `2B71B4819525BC9E41E57C888B0218A4A652A9D16A14E987CBF31DB308D08C08
- `2C7AF323AD54B00CB6294E9A7C472A0952D4B32AD0EEB5B862797362CAAF6955
- `2D30E773A5B56FA037799C2383459B97CE2481B733F6CC39602A39D2D438461E
- `2E28E4F828CCEC42685553A60A3F8DBC766B3E0E2829B2F58C15F26650DF6812
- `2EDF3FB64DB1078C1026F10B8B5227E7BBDCD1AFD4E70468B936C9F0D0CBC080
- `2K19 The Rock
- `2k26-victory-pair-assets.js
- `2k26-victory-pair-assets.js verify
- `3.24e-6
- `3074076B179930EC1068D734C7B4BA763209B5DCAD0AA2595A5FA860E1D19033
- `31 C0 C3
- `32
- `36331250593050B97A8DF04867C9BFE147C7AF2506AAD510AB8E1392071E67AC
- `3638097
- `3742322DD26AEF3C358543B590566AA2F32DFE540400E8C0197F3BAC1D4080D5
- `3879F0B15F3791D683EC055A33188FBF15BC402D0F2773D411A284AF1005548E
- `3A0B8419FF4F0A8896746183DF3B4F4D81B55F6B632E5FFA01BE60E9D07733EF
- `3BEF53AC5B4EBFFE48A414BBA0004E9F1E870A9DAE9096A01B3A0373A467C752
- `3E1E2E80…
- `40 53 48
- `40 53 48 83 EC 20 48 89 CB B1 01 E8
- `4024F202A6D25F33B1917C1A1474FE5DE79C944FC1C8E5070EEED88AB018492E
- `407AF2B052E551C47C7A3C9ED14D79128A926155E22C6B1C101C0C7BD6403560
- `4108A8633411A00F01F8AFCF5EED0E125280DB5BE7142B8BA325D1C027EF341C
- `4152649310
- `4340C2BD-58D6-4590-876E-801BB96240A3
- `436EFDBC2D95B34A8719304807177C3E95A4F0B77A7B0AE7F8446AFAECE9DA7B
- `439C2A17DCF82001B51016AAF1A2A24AB8B321901A2AB25FD3C1C838310B8731
- `44B91C937D00C9D417F185CA1D47F6F680AD32B6D2AA763D5668C09BA1D47EED
- `48261206394E80CDCE0434DE670EB24B745F7A8A1817CD1987EDCCF3ED177AF4
- `4932492e…
- `4a2157…
- `4B1FD99EC1004AFCB2CE03FFB5695CEE0A5D4701EB505481388F4E7F6593B9FE
- `4C0F318AF7C9D0FA580844BD6B6A1B826AF10D12E3200E5F8B2AB150DB23C462
- `4C36E1A9F03B11A644E88131D47643422F59E1011DF90A5976B6FF0736A8E380
- `4D 85 DB 74 6E 49 63 5B 38
- `4EEF7C02029670B86847A79AF5314DBB3E8A60D6B233BCE81250CFABFDA94F9D
- `4F014D2E1D352B744930823D1D25E85B543EB3F222FC2B749B59AAF2777C49B0
- `4F840F…524F1
- `4F840F174CE7CA11511EF2840F979E19D44CD13E68E5416FB0FF8027033524F1
- `51497FCE06E79F93C4BBD69FCECA852FB856025326FBA4F18233C0982BAD830F
- `51F635A13A10B348392FD8001423990F1DA62CF588FC89C268477328C98A3A32
- `53068F3B3EB249333A900161C115FFF519DF87BBC78C9BD1846A64CDF969B959
- `533E4CE0F00DC10F513ED224D2C7421061A17D587C50E4C682BEDB3B31EABE06
- `5398004B85A6115373D9C16E082D841767B0FD56172A6CDC29E4FCB6A2DA27E9
- `54D1…
- `55F3CAC520BE980D7A9628A3889C2D95C17C272FA5FF9EA02C021F722658B25D
- `581AFE06692E…
- `5885647888236809228
- `5A33C52A1CBF4D8F5451348680907E242B7A6B6B3C6967E750F27D82BEF8EAED
- `5A37…
- `5BB90DDE711C8EF506DB2178644DB89102BBA502901FDF7A491737C25441B0A8
- `5BE4539A11A282241154E485E2B202E45A459C2B8A502F9A6AF4EAD1DA0E198C
- `5C7AF1FB4D4F02CC61922F11AE6D7F536D80138047ED8C5BFD081DB5F477F516
- `5C976D28125702B7F3BC18429C98397D60D0027F12A119095C801B8378F411FA
- `5E772BAF3DE6308E02C9D8FCACCC2318D7A0CF1A5C41356F4733BE4C00C8DC4A
- `5EA2F95E54FCFF093A4038D0484784156A134771175BAF1C85250DBA3DEE4E72
- `5edfdf5f
- `60995E05E05C7DFF3FB288D507D9E49733726C9BBA8261BF96D679F7DC398221
- `60D51979…
- `60D51979E76EAAC1FF822952A2BDF4F3498CD3FED2579AF7A9544503D1DB8767
- `6100_*
- `6100_00_c0
- `6100_00_r12
- `6100_13_0_0_0
- `6100_The_Rock_Modern
- `6100.acts
- `6100.evd
- `6185
- `623429428ED75CCC38CBE3E8C2B81D4DA0A8F74C45B08F1997A16D0F2B49545F
- `627FCD263CAAFC412195BEECE11F5F5BE2488AC3E8F2DDB188A9138FC8B4D808
- `64997BED…
- `670837D0D1F8E03FF2A5027F1AB5133731CFA0B67F042B803BCA97018762F94B
- `67C15D5D
- `67C15D5D…
- `67c15d5dd8f878ef7509ee59325945b8607154ab38d90575654cb8b0e98ff44e
- `68A4B915DAAD2794B2E8247380A8C6C36584F19B976B9E6140EE15D011FAB80F
- `68EC0EC4D0BD12815C950AAE169A4602F862D133CFD099C3D3FA75EB518EF00C
- `6A1A240BAC30C74403EA24E776489F6493FB2948FD941CE7F2B4261CE38CC3C6
- `6A1A2C7857CFBF56EC41B634EB526381AB8288CAD29E01A42EB91E9010D6D8F3
- `6C24F3EE458024BFF29B64AA6E7AD1F6E25DAC152C3B4A3D4A82AC282EADEB5C
- `6C443F8B0092672AB3244783F3430F5E4671009023A7407C35E13A9AC27678D4
- `6DBBF6CF6D0645393992D8F524C0D76060ABE586B1E4C0BE05E28E6E195BE812
- `6E8F0626E91FF4AE2F0BB3F98DA3AC1B2EF5E282987048DA04F05B3A9E724C98
- `6th-resource-audit\
- `70d146a5
- `716A0322896DA121D5102D523118F97C9D387ED2CD06E958DEEEA22737AE7112
- `71FBE579AED68AB5D9B87E30908AC6CB7E003C5C80E718C0AB7A990BAAAD2D40
- `77A731B53476229C0A1B9A58230647E041631BB47F7A7F430ED373E73CC5E6E6
- `77D3
- `77D3...A1A80
- `77D3A41E2324F0F3A2B9EBE6E2B89F2DF0FD3A53123FE8D84312130F8A0A1A80
- `784A651961E5D294905B75D7EDEB0FC60F7990767E6A1BB86C9A2543D7B1FBE7
- `789990A8A12D55082D803F184F68FB8468736AA6AA0B9E3147B989F0F6E37FA1
- `789d235fac32eff0
- `799196FBCFF1D04CF2DDC38A2CA9922C836E7FC29FBF6E4A7B1D8E5E77B038B2
- `7A540792A9A41A42C38F32D3E2776E816704AB863344C04C0C2CE9052DCF6574
- `7DD5609FA9C8B7B97F093A76915E8092A289DA81ED02252032AD4D9CE63AD60D
- `7E3153E05EEE4CFC543E845CE16F574A4ECF428D2C40CB9BFB35B334FD1BA91E
- `7F9C…
- `7f9c2461...fdd5
- `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD
- `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5
- `8 -> 20456 -> 38780 -> 47648 -> 49112
- `8 → 108 → 532 → 576 → 604 → 644 → 668
- `80596BEBA3A51D2203770FB5FCE089104F3ACA40098554BA713D81022B1F59DB
- `80B816D2C93BD13E5966BB4F29A3CA6EF0393EFECADC98839E478D9FC234D1D1
- `816D002D0D448AD105EF4D65633E19FBA74628DF15837FB74A3E61A10392C4BE
- `8212C2F533D3D9DBA70ADAC46D868AE1D78CC13939A54DAE5D5FD92ABF280649
- `85BB5046F31171E4F3D47D76B04D48B19A2D78C8C8C0BA3753BFB92B69343B8F
- `85FED3B6C76D349BF892434B5F4CD469AC8A90A84D664BE238B2CDF6681AEB0F
- `8D465A04…
- `8d465a041AC…
- `8D465A041ACEB5A11462C02D3DF1D802159690A99B2A8FD6950B3AD040ED134F
- `8D63D08618F2E60DDD974C37C1C8A695F4EBC37B1C000DCDF0326F7ACF40CEF1
- `8E4C4644AB5940C03CB81B20CFAF0479AE8F123EFD03999A5373F03CFDD7D366
- `8E62934632A25FE4FA30FE845BD6E6D849E461C8A4169B85797FE353A6216866
- `9109EA52126C04146B355CC2F409889E448C0E6C929F615B15D1775FEFACB85A
- `9294_Mug_A
- `9295_Mug_B
- `93a5d11a9ad510622acaaf908c556a7b9b764d338e78a7567f3689bf5081fd54
- `95087C52A4CB82409842836D91F71328639F30AD5249D236BECC6626FECED4F1
- `95D2BD2B01F9E34B223E3DEC18CA8AA9F2E605C58E957016214BB343355ACDCB
- `96639D2FDCC13058FD48852882AD9EB297FD2AAE8DAC680EF4DC250982882264
- `985E735499DDB2869899217FB9F4D36C6A86BBFBA095E1DBDFAB99150391376D
- `988E8226D129B03011A96F51B476E86D38C0C3E817266375A78A7CF3B85D93C4
- `99072D47C7FFD679A6357251D049530CBD277B0BD10473F95BC1C0290D166F79
- `9923501330D3A8E319E503587984DE1FEC260A2E657E586F74DFAC6492B5F3B3
- `997DFB11…458E2B
- `9C8C6B397ED5E2F5ACEE0B55D4CC739C1EE90F6AE9B9413D4073705174CED2DD
- `9EBC10AF204644994D8759954B7BB1582CD01E94F65439B816398F8BF34022B4
- `9F708612C0DBA4786C7B3F6BAD09FD441E69352AF5874F70770E0BDD7851A99D
- `A03D1F3EAF41F514F92E48909A8F7D11D6780B071FF3609D0397158C679E541C
- `A27DF74CD46401827BE83DDE8EF625E097F844B8646682D5120268590411E354
- `A46C5F9322DD3CB763E6AB7A17BC42254A14730E910AF9821B6EF498D59CB2B4
- `A4F897092EFB5ECC5E7A492B9ABD0343D38E81AE41CC59E4A54BDF8BBCE3F140
- `A5442217…
- `A5D055CD41284CCB96E9388B8BECD6C78A5CAA323FFD4B6E1260BA0683F7585B
- `A7EE34A6D02A33A80E0673D421342CECEA55C16A4ACA1B10DA3D661F4CA58DBE
- `a8b25f…
- `a8b25fb4e0a5c74aef552d08992019f9c12d6eeb708c25f57a7fbd279cf742de
- `a954a38
- `AB1590CC46675B3247CE160FC7B6FD4355A36A36A47D476A48696B8E2E00E8AF
- `AB742EE6...5FCD3
- `AB742EE65AD267555EDD0BABF31D006BEDF4DAF4264306354E2114898405FCD3
- `AB882DF9...3158
- `AB882DF9DD3E00440839CB66D06C7A614E90175F2E4B32F8E926EA1D9CD43158
- `accepted=4 rejected=0 failed=0
- `ACTIVATE
- `ACTIVITY.md
- `Acts
- `AD86B93D
- `AD86B93D…
- `AD86B93DF60256DFF9E562688156504C91BCA23BC3C1A9BCFA3BF1D746D6DFCE
- `addon_registry.cpp
- `addon_registry.hpp
- `addons.txt
- `adefs-container.js
- `adefs-file.js
- `adefs-json-export.js
- `adefs-payload-audit.js
- `adefs-payload.js
- `adefs-tool.js
- `adefs-tool.js export-modern
- `AE775AC9B8C2E77D2412C97FBE8601DAC511ED93F127345CA74D3C9FA8E4637E
- `AGENTS.md
- `aligned-measurements.csv
- `aligned-measurements.json
- `ALL_TOOLS
- `allfiles.md
- `amym-tbuf-report.js
- `analyze-*
- `AnimatedCamera
- `Animation
- `animation-package-analyzer.js
- `animation-package-analyzer.test.js
- `animation-root-workflows-full-read.md
- `animation-space-series.csv
- `animation-space-series.json
- `animation-tools-full-read.md
- `animation-tools-remaining.md
- `animation.md
- `animation/
- `Animation/Acts/Basic/MotionArea_60560_61000
- `Animation/animbanks/CAS/cas_parts.clips
- `Animation/CaeAdvanced
- `Animation/CaeAdvanced/{100,110,120,130,140}0273.clips
- `Animation/CaeAdvanced/*14002.adefs
- `Animation/CaeAdvanced/<phase><slot>.clips/.adefs
- `Animation/CaeAdvanced/1000273
- `Animation/CaeAdvanced/1000273.clips
- `Animation/CaeAdvanced/1002730.clips/.adefs
- `Animation/CaeAdvanced/1014003.adefs
- `Animation/CaeAdvanced/1014003.clips
- `Animation/CaeAdvanced/1314002.clips
- `Animation/CaeAdvanced/1414001.clips
- `animation/tools
- `animation/tools/
- `animation/tools/*.test.js
- `animation/tools/*test*.js
- `animation/tools/2k26-victory-pair-assets.js
- `animation/tools/adefs-*.js
- `animation/tools/adefs-container.js
- `animation/tools/adefs-file.js
- `animation/tools/adefs-json-export.js
- `animation/tools/adefs-payload.js
- `animation/tools/adefs-tool.js
- `animation/tools/arena-scene/scene-report.js
- `animation/tools/audio-query-reader.js
- `animation/tools/audit-source-companion-adefs-coverage.js
- `animation/tools/aurora-formats/
- `animation/tools/aurora-formats/audio.js
- `animation/tools/aurora-formats/cak.js
- `animation/tools/aurora-formats/detect.js
- `animation/tools/aurora-formats/gamesave.js
- `animation/tools/aurora-formats/index.js
- `animation/tools/aurora-formats/inspect.js
- `animation/tools/aurora-formats/inst.js
- `animation/tools/aurora-formats/jsfb.js
- `animation/tools/aurora-formats/mtls.js
- `animation/tools/aurora-formats/profile-text.js
- `animation/tools/aurora-formats/tcaw.js
- `animation/tools/aurora-formats/tdb.js
- `animation/tools/aurora-formats/universe-profile.js
- `animation/tools/aurora-formats/ycl.js
- `animation/tools/build-facial-chunk-map.js
- `animation/tools/build-facial-consumer-dictionary-v3.js
- `animation/tools/build-music-pck.js
- `animation/tools/build-source19-body-clips.js
- `animation/tools/build-source19-camera-clips.js
- `animation/tools/clips-codec/*
- `animation/tools/clips-codec/bit-reader.js
- `animation/tools/clips-codec/bit-writer.js
- `animation/tools/clips-codec/concat-writers.js
- `animation/tools/clips-codec/copy-bits.js
- `animation/tools/clips-codec/encode-dense-group.js
- `animation/tools/clips-codec/entropy-pair.js
- `animation/tools/clips-codec/eval-dense-group.js
- `animation/tools/clips-codec/eval-group.js
- `animation/tools/clips-codec/fit-descriptor.js
- `animation/tools/clips-codec/map-into-band.js
- `animation/tools/clips-codec/map-min-anchored.js
- `animation/tools/clips-codec/parse-clips-record.js
- `animation/tools/clips-codec/parse-timing-group.js
- `animation/tools/clips-codec/read-bits-at.js
- `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js
- `animation/tools/clips-codec/retime-clips-records.js
- `animation/tools/clips-codec/width-table.js
- `animation/tools/clips-layout.js
- `animation/tools/compare-cak-payloads.js
- `animation/tools/compare-named-node-numeric-records.js
- `animation/tools/cutscene-package-view.js
- `animation/tools/decode-2k19-entrance-source.js
- `animation/tools/diff-jsfb-tables.js
- `animation/tools/export-adefs-command-map.js
- `animation/tools/extract-2k19-animations.js
- `animation/tools/extract-2k19-epk8-fallback.js
- `animation/tools/facial-consumer-dictionary.js
- `animation/tools/facial-consumer-reader.js
- `animation/tools/ghidra/DumpVtable.java
- `animation/tools/ghidra/FindAbsolutePointersIntoRange.java
- `animation/tools/index-camera-root-cooccurrence.js
- `animation/tools/jsfb-append-lib.js
- `animation/tools/moveset25-inspect.js
- `animation/tools/rebase-2k26-victory-onto-known-cak.js
- `animation/tools/runtime-addon-report.js
- `animation/tools/runtime-signature-survey.js
- `animation/tools/runtime-signatures/wwe2k26.json
- `animation/tools/runtime-trace/*
- `animation/tools/scan-extracted-literal.js
- `animation/tools/scan-jsfb-fnv64-identities.js
- `animation/tools/scan-jsfb-root-selector-schema.js
- `animation/tools/scan-resource-folder.js
- `animation/tools/sdb-2k26.js
- `animation/tools/stage-validated-animation-cak.js
- `animation/tools/translate-camera-target-by-root-placement.js
- `animation/tools/verify_2k26_victory_registration.js
- `animation/tools/verify-pe-signature-rvas.js
- `animation/tools/victory-list.js
- `animation/tools/ycl-inspect.js
- `Animation/Victory/*.clips
- `Animation/Victory/14003.clips
- `animation/workflows/.../parallel-integration
- `animation/workflows/*/outputs/
- `animation/workflows/*/tribute-source-audit/
- `animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/gangrel-structural-comparison.json
- `animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/parallel-integration/camera-consumer-proof/RESULT-camera-consumer.md
- `animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/work-order-20261021/lane-01-source-extraction/manifest.json
- `animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/work-order-20261021/native273-in-place-v1/CURRENT-STATE-pre-control-repair.txt
- `animation/workflows/victory-6100-2k19/archive-recheck-git-history-20261023.md
- `animation/workflows/victory-6100-2k19/archive-recheck-owner-regression-20261023.md
- `animation/workflows/victory-6100-2k19/camera-aim-corrected-20261026/STAGING.json
- `animation/workflows/victory-6100-2k19/conversion-method-parity-20261023.md
- `animation/workflows/victory-6100-2k19/csa-key-path-corrected-20261023/staging/STAGE-COMBINED-RETEST.json
- `animation/workflows/victory-6100-2k19/native-vs-converted-6100-absolute-time-20261023.json
- `animation/workflows/victory-6100-2k19/offline-recheck-20261023/native-entry-motion-separation.json
- `animation/workflows/victory-6100-2k19/offline-reverify-20261023/C101-body-fidelity.json
- `animation/workflows/victory-6100-2k19/opencode-coordination-20261030/CODEX-FOLLOWUP-SECONDARY-CALLER-20261030.log
- `animation/workflows/victory-6100-2k19/opencode-coordination-20261030/CODEX-REL32-CALLERS-14052FC40-20261030.log
- `animation/workflows/victory-6100-2k19/opencode-coordination-20261030/FINAL-RESULT.md
- `animation/workflows/victory-6100-2k19/outputs/6100-full-extraction-breakdown-20261026/BREAKDOWN.md
- `animation/workflows/victory-6100-2k19/outputs/camera-consumer-investigation-20261027/CAMERA-DISPATCH-VTABLE-FOLLOWUP.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/component-F02E11D4-ancestor-trace-20261027.json
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/component-f02e11d4-registration-followup-20261027.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/place-parser-asset-schema-crosscheck-20261027.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/place-parser-pointer-scan-20261027.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/ring-target-literal-and-component-key-crosscheck-20261027.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/setplace-selector-rootfield3-scan-20261027.json
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261027/tribute-entvicconfig-dat-20261027.md
- `animation/workflows/victory-6100-2k19/outputs/camera-runtime-snapshots-20261028/staging-receipt-clip-length-20261028.json
- `animation/workflows/victory-6100-2k19/outputs/cross-generation-rock-victory-6100-20261023/rock-victory-6100-comparison.md
- `animation/workflows/victory-6100-2k19/outputs/full-extraction-v116-content-scan-20261027/6100-CROSSCHECK.md
- `animation/workflows/victory-6100-2k19/outputs/full-extraction-v116-content-scan-20261027/Camera/CAMERA-FOLDER-REPORT.md
- `animation/workflows/victory-6100-2k19/outputs/video-review-2026-10-26-19-28-41/
- `animation/workflows/victory-6100-2k19/outputs/video-review-2026-10-26-19-28-41/VIDEO-REVIEW.md
- `animation/workflows/victory-6100-2k19/outputs/video-review-2026-10-26-20-44-44/VIDEO-REVIEW.md
- `animation/workflows/victory-6100-2k19/recovery-test557-20261023/RECOVERY-STAGING.json
- `animation/workflows/victory-6100-2k19/recovery-test557-20261023/rollback-before-test557-recovery-v6.cak
- `animation/workflows/victory-6100-2k19/root-by-setplace-camera-coupled-20261027/candidate/CLIP-GROUP-DIFF-VERIFY.json
- `animation/workflows/victory-6100-2k19/root-by-setplace-camera-coupled-20261027/candidate/rollback-before-stage.cak
- `animation/workflows/victory-6100-2k19/root-by-setplace-segments-20261027/candidate/rollback-before-stage.cak
- `animation/workflows/victory-6100-2k19/root-by-setplace-segments-20261027/candidate/STAGING.json
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-target-audit-20261026/
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-target-audit-20261026/CAMERA-BONE-ADEFS-ALIGNMENT-AUDIT.md
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-target-audit-20261026/CURRENT-TARGET-ROOT-RELATIONSHIP.json
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-target-audit-20261026/INVALID-NAIVE-BONE-DISTANCES-20261026.json
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-target-audit-20261026/setplace-flag-consumers.txt
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/camera-bone-track-20261025/CAMERA-BONE-TRACKING-CROSSWALK.md
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/source-companion-rope-command-coverage.json
- `animation/workflows/victory-6100-2k19/runtime-analysis-20261029/
- `animation/workflows/victory-6100-2k19/stage-source-camera-direct-20261026/rollback-before-direct-source-camera.cak
- `animation/workflows/victory-6100-2k19/victory-event-timing-20-21-v1-20261024/
- `animation/workflows/victory-6100-2k19/victory-event-timing-reintegrated-20261026/TRIGGER-RECHECK.json
- `animation/workflows/victory-6100-2k19/victory-native-sdb-repair-20261023/STAGING.json
- `animation/workflows/victory-6100-2k19/victory-registry-links-v7c-rebased-test557/aurora-2k25-replace-mod.cak
- `animation/workflows/victory-6100-2k19/victory-registry-links-v7c-rebased-test557/SOURCE-PAIR-REBUILD-AUDIT.json
- `animation/workflows/victory-6100-2k19/victory-registry-links-v7c-rebased-test557/staging/rollback-before-v7c-test557-rebased.cak
- `animation/workflows/victory-6100-2k19/victory-registry-links-v7c-rebased-test557/staging/STAGING.json
- `animation\\workflows\\dolph-ziggler-1-2k19\\CONTINUATION.current.md
- `animation\analysis\this-is-the-test-cak
- `Animation\CaeAdvanced
- `Animation\Entrance
- `Animation\Entrance\273.acts/.adefs
- `Animation\Entrance\273.clips/.adefs
- `animation\tools\
- `animation\tools\2k26-victory-pair-assets.test.js
- `animation\tools\adefs-format.md
- `animation\tools\adefs-payload.js
- `animation\tools\build-2k19-2k26-event-handler-crosswalk.js
- `animation\tools\clips-layout.js
- `animation\tools\clips-layout.js:16
- `animation\tools\decode-2k19-entrance-source.js
- `animation\tools\disassemble_pe_u64_hits.py
- `animation\tools\ghidra\
- `animation\tools\scan_pe_constants.js
- `animation\tools\scan_pe_strings.js
- `animation\tools\sdb-2k26.js
- `animation\workflows\dolph-ziggler-1-2k19\opencode-20261019\lead-b4c0-camera-compatibility\RESULT.md
- `animation\workflows\dolph-ziggler-1-2k19\opencode-20261019\worker-1-existing-pipeline\RESULT.md
- `animation\workflows\dolph-ziggler-1-2k19\opencode-20261019\worker-2-extra-track-audit\
- `animation\workflows\dolph-ziggler-1-2k19\opencode-20261019\worker-3-playable-build-forensics\RESULT.md
- `animation\workflows\dolph-ziggler-1-2k19\opencode-20261019\worker-4-offline-candidate\
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\lead-execution-20261021\
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\lead-followup-2026-10-18\WORKER-11-14-INTEGRATION-GATE.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\OPENCODE-JSON-SESSION-REVIEW-2026-10-18.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\OPENCODE-WORKERS-NEXT-4-AFTER-GATE.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\OPENCODE-WORKERS-NEXT-4.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\PROJECT-RECOVERY-2026-10-18.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\size-depth-20261020\lane-01-video
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\size-depth-20261020\lane-01-video\
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\size-depth-20261020\RESULT.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\work-order-20261020\lane-02-facial
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\work-order-20261020\lane-04-integration
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\work-order-20261020\lane-04-integration\builds\p14002-0fae-ropes-only-lane04-20261020\
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\work-order-20261020\OPENCODE-WORK-ORDER-PLAYABLE-CONVERSION-RESULTS.md
- `animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\parallel-integration\work-order-6th-20261021\
- `animation\workflows\dolph-ziggler-1-2k19\outputs\test557-sentinel-fix\rollback\convert-275-to-our-motion.js
- `animation\workflows\victory-6100-2k19\CONTINUATION.current.md
- `animation\workflows\victory-6100-2k19\csa-key-path-corrected-20261023\staging\STAGING.json
- `animation\workflows\victory-6100-2k19\outputs\camera-runtime-snapshots-20261027\runtime-actor-transform-reader-correction-20261027.md
- `animation\workflows\victory-6100-2k19\outputs\camera-runtime-snapshots-20261027\setpose-gameplay-record-crosscheck-20261027.md
- `animation\workflows\victory-6100-2k19\outputs\cross-generation-animation-system-study-20261023\cross-generation-study.md
- `animation\workflows\victory-6100-2k19\outputs\cross-generation-animation-system-study-20261023\source-to-modern-handler-crosswalk.json
- `animation\workflows\victory-6100-2k19\outputs\victory-crash-investigation-20261023\step-02-video-crash-timeline.md
- `animation\workflows\victory-6100-2k19\outputs\video-review-2026-10-24-19-04-21\VIDEO-REVIEW.md
- `animation\workflows\victory-6100-2k19\runtime-analysis-20261023\
- `animation\workflows\victory-6100-2k19\runtime-analysis-20261023\adefs-writer-roundtrip-work\
- `animation\workflows\victory-6100-2k19\runtime-analysis-20261023\pe-csa-string-scan.json
- `animation\workflows\victory-6100-2k19\runtime-analysis-20261023\wer-dumps
- `animation\workflows\victory-6100-2k19\source-event-audit-20261023
- `animation\workflows\victory-6100-2k19\source-event-audit-20261023\SOURCE-EVENT-AUDIT.md
- `animation\workflows\victory-6100-2k19\TOOL-CAPABILITY-REVIEW-20261023.md
- `animation\workflows\victory-6100-2k19\victory-row-corrected-2k26-v1\staging\STAGING.json
- `animationConverterService()
- `AnimationEditor
- `animationTimeAlignment: null
- `animbanks
- `AnimSystem/systemdef
- `AnimSystem/systemdef/{enumdef.xml,animdef.xml,animdef.xsd,eventnotestyle.xml,statenodemirrorspec.xml}
- `AnimSystem/wwe
- `AnimSystem/wwe/wwe.adefs
- `APP-UNDERSTANDING.md
- `app.whenReady()
- `append_2k25_victory_clone_graph.js
- `appRoot
- `archive
- `archive-repackager.js
- `arena-main-ring-target-context-20261027.json
- `arena-main-ring-target-literal-scan-v2-20261027.json
- `arena-ringtarget-parent-chain-followup-20261026.json
- `arena-scene/scene-report.js
- `assembly-fix-owner-retest-20261023/STAGING.json
- `audio-studio-service.js
- `audio-studio-service.test.js
- `audio.js
- `audio/lines*
- `audioStudioService()
- `AUDIT_SAVED_COMPLETE_PACKAGE_NOT_CLOSED
- `audit-6th.json
- `audit-native-all.json
- `aurora-2k19-animation-intake.json
- `aurora-2k25-replace-mod-2k19-extracted
- `aurora-2k25-replace-mod.cak
- `aurora-2k26-library-v4-BakeMe
- `Aurora-Forge-2K19-PAC-Tools/
- `AURORA-FORGE-6TH-INVENTORY.md
- `AURORA-FORGE-ANIMATION-CONVERTER-HANDOFF.md
- `AURORA-FORGE-BONE-MAP.md
- `AURORA-FORGE-COMPLETE-CONTINUATION-PROMPT-2026-09-13.md
- `AURORA-FORGE-CONSOLIDATED-MASTER-HANDOFF.md
- `AURORA-FORGE-CONTINUATION-PROMPT-2026-09-21.md
- `AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md
- `Aurora-Forge-Custom-Music-Loader-WWE2K25/
- `Aurora-Forge-Custom-Music-Loader/
- `Aurora-Forge-DDS-Converter/
- `AURORA-FORGE-LOADER-SESSION-LOG.md
- `AURORA-FORGE-MASTER-KNOWLEDGE.md
- `AURORA-FORGE-MASTER-TASK.md
- `AURORA-FORGE-NEXT-SESSION-PROMPT.md
- `AURORA-FORGE-OCT5-INVENTORY.md
- `AURORA-FORGE-PROJECT-PRIORITIES.md
- `AURORA-FORGE-PROJECT-STATUS.md
- `AURORA-FORGE-WORKER-BRIEFING-2026-09-28.md
- `aurora-forge/work-order-lane04-integration-qa/v1
- `aurora-formats/particle-set.js
- `aurora-formats/ycl.js
- `aurora-loader-backup-20261102-qol-skip/
- `aurora-loader-backup-20261103-215600-fogpro-v5
- `aurora-loader-backup-20261103-fogtracer
- `AuroraCakHelper.exe
- `AuroraForge-NT100
- `AuroraForge.CAKModLoader.ftrib
- `AuroraForge.Entrance60FPS.ftrib
- `AuroraForge.QoLSkip.ftrib
- `AuroraForge.WavesWaterProbe.ftrib
- `authorized-staging-rope-only-20261022
- `authorized-staging-rope-only-20261022/STAGING.json
- `await
- `await isn't allowed in non-async function
- `B0 01 C3
- `B012D92FFD95126D965177B9A8141D860B5AD20D689C4FCCF845A2C6F95C7D0F
- `B167
- `B167442062D96F0AD2E8AB3E1123D828B8AEE87BA2E76367DC94DA7E6DAE46FF
- `B2CBF3BBE26A1FFBD81B93D22BAF04978CAA9DDDEE6D4DE8856F58701AD5DA19
- `B40DB63D3703F499BF57ABF21CF86D976D0A1D005FB0915DE064ABC702F9B753
- `B4894149E09319F677F9824583DCDA3FB3121215BAD19069EA8C3FD53C028EAF
- `B4C0A5B709FABF38DD4EE322CC0EC03067F808E7D4922E8C363D7C402E570068
- `B55F87EE...A865468
- `B55F87EEB300B5ECA771EE14E0B47B7D4210A18179C25A0A6381A92E3A865468
- `B621DDC3D87AD3F749E22D4E22F2997278AAB0A5AD33C8F7ACF4BF070605715A
- `B915078FC43880ACE2EEDF28D0E9DF6C6398C4C3F0979102FFBA3949E410A893
- `BAD7AB6C0B508B8AB3A0B1D2BFD24251A9B5DC3BE28E5A825DECB73092589183
- `bakedfile*.cak
- `BakeMe
- `bank_builder_tests
- `bank_config.audioquery
- `baseline-audit
- `baseline-audit\verification.json
- `baseline-recovery\BASELINE-RECOVERY.json
- `baseline-recovery\installed-snapshot\aurora-2k25-replace-mod.cak
- `baseline-recovery\installed-versus-wo005.json
- `BBC242EC314A25D98FC8D4E7B28D14F2A304A79817442C232CE8F43B8991D4B9
- `BC88634769FE233CB7CF9A9CFA6309366C0304A807978AC65005D9CAE04FCAC0
- `BD9D0969AA0A66693C3E61E9228495E3BB16EC40217CF4F8E7102AD93C666ECA
- `BDB28E45…
- `BDB28E45AD8FC2E801468B9C8BE960183DCBC4E50A319F5C4612689EFE4D0223
- `BE49BECE3584801DAD88319A606BBBC4B7B3AA5BE023D082545BA651671D82CF
- `BE99B5FC158694338EFE201E2DD0B440BF1CE75D4DD148DB4B41360624CE4690
- `bf62f737…
- `BF62F737BC86CDA17396FA4C269AC5AD538473F156DDB6147F7E0E3CDE78965F
- `BF9CEDBA69730A548DEFF762431FD59E2A18B0F9DCF8A9BEDFD31510F2A17B11
- `Binary loader: Failed reading field %d, aborting
- `Binary loader: Old binary format is not supported
- `bit-writer.js
- `block_size * start_block
- `blocked
- `BLOCKED_NO_EVIDENCE_BACKED_PLACEMENT_CORRECTION
- `BLOCKER-REPORT.md
- `bone01
- `bone09
- `BREAKOUT_START
- `BROKEN
- `Brow
- `build_2k26_cutscene_assembly_from_scratch.js
- `build_2k26_pair_tabl_from_source.js
- `build-*
- `build-aligned-table.js
- `build-camera-candidate.js
- `BUILD-CURRENT.md
- `build-imported-clips.js
- `build-intent.json
- `build-prototype.js
- `build-report.json
- `build-source19-body-clips.js
- `build-source19-camera-clips.test.js
- `build/
- `building-wwe-2k26-entrance-273-prototype.json
- `builds\p14002-0fae-ropes-only-lane04-20261020\aurora-2k25-replace-mod.cak
- `buildTargetBody()
- `bundledToolPath
- `C:\
- `C:\\nt100-codebasemain\\animation\\tools
- `C:\2k19-extract
- `C:\2k19-extracted\Root
- `C:\2k19-extracted\Root\pac\evt\06100.pac
- `C:\AFnt100b3
- `C:\AuroraForge-Aug26
- `C:\Games\2k25-extracts
- `C:\nt100-codebasemain
- `C:\nt100-codebasemain\
- `C:\nt100-codebasemain\.local\dolph-cak-inventory-2026-10-18.csv
- `C:\nt100-codebasemain\.local\requested-review-inventory-2026-10-18.csv
- `C:\nt100-codebasemain\.local\video-review-20261018-0047\
- `C:\nt100-codebasemain\AGENTS.md
- `C:\nt100-codebasemain\animation\tools
- `C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19
- `C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19\outputs\dolph-ziggler-1-2k19\opencode-20261018\<lane>\
- `C:\nt100-codebasemain\docs\private\aug26
- `C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md
- `C:\nt100-codebasemain\docs\private\AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md
- `C:\nt100-codebasemain\ghidra-projects\waves-particle-20261104
- `C:\nt100-codebasemain\ghidra-projects\waves-particle-20261104\WWE2K26_Particle
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261028-164425-signature-fallback
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261028-170106-signature-fallback
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261028-171216-signature-fallback
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261102-qol-skip\
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261103-215600-fogpro-v5\
- `C:\SteamLibrary\steamapps\common\WWE 2K26\aurora-loader-backup-20261104-183315-fogpro-v5
- `C:\SteamLibrary\steamapps\common\WWE 2K26\DataCtrlLink.log
- `C:\SteamLibrary\steamapps\common\WWE 2K26\mods\aurora-2k25-replace-mod.cak
- `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe
- `C:\Users\dgran\.codex\plugins\cache\openai-bundled\computer-use\26.1013.40934\skills\computer-use\SKILL.md
- `C:\Users\dgran\AppData\Local\Programs\@opencode-aidesktop\OpenCode.exe
- `C:\Users\dgran\Desktop\fuuuuuuuuuck.csv
- `C:\Users\dgran\Downloads\helpme!!!!
- `C:\Users\dgran\Downloads\shitfuck\1.json
- `C:\Users\dgran\Downloads\shitfuck\3\building-wwe-2k26-entrance-273-prototype.json
- `c0
- `C10171862DCB268C185E7D481F2EF62FDD569CABC7A835D46F78D02143212CA5
- `C1D19F9D4BCA38AB830836FFC655692B9A5B60BDDD8AA7EDF8223943BDA566C4
- `C356776A8AD5574608457D73C3C3CE8286EDCF7D6495C0742D65632ED794BA17
- `C437FB28F71C7A61892A85D2A9BED974CEFD36CB6C106D46BE84210AECD9D97D
- `C4AD0F0D79A6FC19DC5037742F9E59E67E1AF3EB5AEA98FC917039F494B92F23
- `C5ECAED7...E8056
- `C70AF69FA4377C382CBCBB0B3A1C46F2C2F52B6E33E6ED27DEA0815446B3EEA4
- `C8486AA91F0E2EE09A070C0CDD5241FB718FABCE355B43287753E9B7B2AAC42E
- `C98217CAC08A1D1FE023B18BF64016F842D30646879A305460DBF0B3CDD68EE4
- `CA7B62274AE8F9AC8B51351A39A72E688B861C0B4E9F7AA18C07A793F74D7A32
- `CAE
- `cae_item.pac
- `CAE_LightShow.jsfb
- `CaeAdvanced
- `CaeAdvanced/1006100
- `CAEFreeCamera.jsfb
- `cak_validator_tests
- `cak-foundry
- `cak-foundry-full-read.md
- `cak-foundry/
- `cak-foundry/app/tools
- `cak-foundry/electron/archive-repackager.js
- `cak-foundry/electron/bakeme-validator.js
- `cak-foundry/electron/cak-reader.js
- `cak-foundry/electron/cak-v93-backend.js
- `cak-foundry/electron/cak-v99-key.js
- `cak-foundry/mod-coverage-reports/
- `cak-foundry/scripts/
- `cak-foundry/scripts/*
- `cak-foundry/scripts/verify-*.js
- `cak-foundry/tools/AuroraCakHelper/
- `cak-foundry\
- `cak-reader
- `cak.js
- `cak20-reader.js
- `CAKModLoader
- `Camera
- `camera-aim-corrected-20261026
- `camera-aim-corrected-20261026/BakeMe/Animation/CaeAdvanced/1014003.clips
- `camera-aim-corrected-20261026/STAGING.json
- `camera-bearing-radius-match-20261026
- `camera-coordinate-match-20261025
- `camera-root-order-native-rigid-20261027/baked/aurora-2k25-replace-mod.cak
- `Camera01
- `CameraBone
- `CameraBone=J_Cam1/J_Cam2
- `candidate-extracted
- `candidate-extracted\qa-adefs
- `candidate-reproduction-v1/builds/p14002-workorder-20261021-direct-root-v2/aurora-2k25-replace-mod.cak
- `candidate-reproduction-v1\\builds
- `candidate-reproduction-v1\\builds\\p14002-workorder-20261021-source273-repro-v1\\aurora-2k25-replace-mod.cak
- `candidate-reproduction-v1\\components.workorder20261021.json
- `candidate-reproduction-v1\\PAYLOAD-SHA256-MANIFEST.json
- `candidateBuilt=false
- `candidateSha256
- `cas_parts.clips
- `cBli
- `CC72AEC37A10ECD723EE4393A707074E96B6F7AA0B260237D9EE29337D82C321
- `CD05028E3851D67A4D158D545BCFED0E206C1CE2C0DF8B2C9A7E8D05D5716263
- `CD0D8D72B4D8236518803B37E237803764E67203E592B2DD7955425477CF8FC9
- `CdefDatabase.jsfb
- `CF411
- `CF411056D36DD7008B8CE1351F3578C03AF14B6CEF51022DB58E8D844315416D
- `checks
- `Chee
- `child_process.spawnSync
- `Chris Jericho [WWE''13]
- `chunk-layout-read-only
- `clip-control-pair.js
- `clipNameId
- `Clips Editor v3.45
- `Clips Editor.exe
- `clips-codec/bit-reader.js
- `clips-codec/eval-dense-group.js
- `clips-codec/fit-descriptor.js
- `clips-codec/parse-clips-record.js
- `clips-codec/rebuild-entrance-companion-timelines.js
- `clips-codec/retime-clips-records.js
- `clips-controlled-diff.js
- `clips-layout
- `clips-layout.js
- `clips-native-inspect
- `clips-tool validate/list
- `clips-tool.js
- `clipsEditorService()
- `CODE-REVIEW-2026-11-04/
- `CODE-REVIEW-2026-11-04/EXHAUSTIVE-REVIEW-ALL-CODE-AND-NOTES.md
- `CODE-REVIEW-2026-11-04\
- `COMMAND-LOG.md
- `community-entrance-comparison.json
- `compare-candidate-to-0fae.js
- `compareFiles
- `component-f02e11d4-registration-followup-20261027.md
- `component-keys-adefs-string-hash-scan-20261027.json
- `component-keys-fnv64-string-hash-scan-20261027.json
- `components.json
- `components.rope-only.json
- `components.workorder20261021-canonical-scaffold.json
- `computer-use/SKILL.md
- `concat-writers.js
- `CONTINUATION.current.md
- `CONTINUATION.md
- `convert-275-to-our-entry.js
- `ConvertFrom-Json
- `Corner
- `count
- `cp.spawnSync(process.execPath, [script, ...args])
- `CParticleEffect
- `CreateEffect
- `createWindow()
- `createXService(options)
- `crosscheck-7-ids.json
- `crosscheck-native.json
- `csa-2k26-id.js
- `csa-key-path-corrected-20261023\final-body-fidelity.json
- `CsaDatabase
- `cua.listApps()
- `cua.listWindows()
- `CURRENT-REQUEST-COMPONENT-ASSIGNMENT-20261030.log
- `CURRENT-REQUEST-COMPONENT-LINK-DECOMP-20261030.log
- `CURRENT-REQUEST-FACTORY-DECOMP-20261030.log
- `CURRENT-REQUEST-GROUPCOMP-WRITERS-20261030.log
- `CURRENT-REQUEST-POOL-BINDING-CALLER-20261030.log
- `CURRENT-REQUEST-POOL-WRITER-DECOMP-20261030.log
- `CURRENT-SETPLACE-ENTITY-JOIN-STATIC-RESULT-20261030.md
- `CURRENT-STATE.md
- `Custom_lines_ps_17.pck
- `CustomMusicLoader
- `Cutscene/CaeAdvanced/<phase><slot>.jsfb
- `Cutscene/CaeAdvanced/1014001.jsfb
- `Cutscene/CaeAdvanced/1014003.jsfb
- `cutscene/cutsceneassembly/<motionId>.jsfb
- `Cutscene/CutsceneAssembly/14002.jsfb
- `Cutscene/ListData/EntranceMotionTableData.jsfb
- `Cutscene\ListData
- `CutsceneAssembly
- `CutsceneAssembly/14002.jsfb
- `CutsceneAssembly/273.jsfb
- `CutsceneNoRegistry
- `D:\
- `D:\\wwe-stuff-Oct21-2026
- `D:\\wwe-stuff-Oct21-2026\\entrance\\273.bin
- `D:\AuroraForge-Aug26
- `D:\AuroraForge-Aug26\_work\6100-rec15-fullbody19.clips
- `D:\forge-files\tmp-full-v116-extract-fast
- `D:\forge-files\tmp-full-v116-extract-fast\Animation
- `D:\forge-files\tmp-full-v116-extract-fast\Camera
- `D:\forge-files\tmp-full-v116-extract-fast\Cutscene
- `D:\forge-files\tmp-full-v116-extract-fast\Environment
- `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root
- `D:\games\Aurora-reference-scan
- `D:\games\Aurora-registry-analysis
- `D:\ghidra_12.2_PUBLIC_20261016
- `D:\ghidra_12.2_PUBLIC_20261016\ghidra_12.2_PUBLIC\support\analyzeHeadless.bat
- `D:\old-code
- `D:\Program Files (x86)\Steam\
- `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19
- `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k25-replace-mod-2k19-extracted\entrance\273.bin
- `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k26-library-v4-BakeMe
- `D:\release-tests\tools\extracted
- `D:\videos\sept-19-2026\2026-10-17_16-31-15.mp4
- `D:\videos\sept-19-2026\2026-10-18_00-47-21.mp4
- `D:\videos\sept-19-2026\2026-10-20_22-39-54.mp4
- `D:\videos\sept-19-2026\2026-10-23_21-02-53.mp4
- `D:\videos\sept-19-2026\2026-10-24_18-40-44.mp4
- `D:\videos\sept-19-2026\2026-10-24_19-04-21.mp4
- `D:\videos\sept-19-2026\2026-10-26_19-28-04.mp4
- `D:\videos\sept-19-2026\2026-10-26_19-28-41.mp4
- `D:\videos\sept-19-2026\2026-10-26_20-44-44.mp4
- `D:\videos\sept-19-2026\2026-10-26_20-45-20.mp4
- `D:\wwe 2k25 mods
- `D:\WWE2k26-resources\6th
- `D:\WWE2k26-resources\6th\Candice Michelle [SvR''07]
- `D:\WWE2k26-resources\6th\Chris Jericho [WWE''13]
- `D:\WWE2k26-resources\6th\Dolph Ziggler [2K15]
- `D:\WWE2k26-resources\6th\Gangrel [WWE''13]
- `D:\WWE2k26-resources\6th\Gangrel [WWE'13]
- `D:\zips
- `D043FAAC…
- `D043FAAC...AA3F5
- `D043FAAC51EC846336A25A9DD0DF34BD631F24069AB00167077463C3B63AA3F5
- `D09C299E25D097896DEA8D2A16256C691218ABC83A5C11521FDECF804CACB328
- `D11311DB07900D45D264CA21CD732EAE17937A92196D96EB72C582F695367EDF
- `D1C52D4ADA0F458EAFAC49AFD84B1A6F633261F41AD6D911FEA7B129EC636B7A
- `D3ACFF6A52370E2CF7947E3AC5398FC37A23DCE4923BE80C3EB78830EFABCF4C
- `D4F5DE22…
- `D58B865E36BB2B87D16F6C50B6D92F78843E94E7356431FFFEE07EA49B8F940F
- `D8AA26714CC38683D760F048ADB811851079C143C8FE1B964E7FE0C4C032C5CF
- `DA55
- `DA55...23A3
- `DA55CA16437436C92C570A6C904A16DB86FA74A46A1779210E774D00112323A3
- `DataCtrlLink.ini
- `DataCtrlLink.log
- `DE411452E8F7ED44AE9C27F43EF2C30F0D046D036EC97F9CE676E0650C01224D
- `DEAD
- `DEC24B61AA10CDF124D54075EAB53AA7A2141800165FEEDA42479641475233E1
- `decode-2k19-entrance-source.js
- `decode-adefs.js
- `decode-facial-overlays.js
- `decodeSdbRecords
- `DEEPSEEK-WORKING-OUTLINE-2026-10-16.md
- `DEEPSEEK-WWE2K26-LOADER-ANALYSIS-REQUEST.md
- `DEEPSEEK-WWE2K26-LOADER-ANALYSIS-RESPONSE-2.md
- `DEEPSEEK-WWE2K26-LOADER-ANALYSIS-RESPONSE.md
- `DEEPSEEK-WWE2K26-LOADER-FOLLOWUP.md
- `DEEPSEEK.md
- `dependency-map.json
- `descriptordef.animdesc
- `desktop:access-status
- `desktop:audio-studio-*
- `desktop:cak-explorer-*
- `desktop:cak20-*
- `desktop:clips-editor-*
- `desktop:converter-*
- `desktop:dds-converter-*
- `desktop:entry-studio-*
- `desktop:format-inspector-*
- `desktop:gamesave-*
- `desktop:jsfb-editor-*
- `desktop:mod-suite-*
- `desktop:not-tribute-*
- `desktop:pac19-*
- `desktop:profile-text-*
- `desktop:repackager-*
- `desktop:roster-editor-*
- `desktop:runtime-signature-survey
- `desktop:tool-library-*
- `desktop:universe-*
- `desktop:update-*
- `desktop:verify-access
- `desktop:workshop-*
- `DEST_EXISTS=True
- `detect.js
- `diff-arena-scene.js
- `diff-jsfb-tables.test.js
- `dinput8.dll
- `direct-root-v2
- `direct-vector
- `docs-full-read.md
- `docs/
- `docs/confirmations.md
- `docs/guidance.md
- `docs/private/aug26/PROJECT-RECOVERY-2026-10-18.md
- `docs/private/aug26/waves-fog-runtime-spawner-capture-plan.md
- `docs\
- `docs\private\aug26\CURRENT-STATE.md
- `docs\private\knowledge-harvest-2026-10-18\
- `docs\private\knowledge-harvest-2026-10-18\MASTER-WORKING-RECORD.md
- `docs\private\knowledge-harvest-2026-10-18\OPENCODE-20-WORKER-HARVEST-PROMPTS.md
- `Dolph Ziggler [2K15]
- `DOLPH ZIGGLER 1
- `dolph-ziggler-1-2k19\
- `dot.DISCOVERY - YCL Plugin
- `dump-native-group38-keys.js
- `DumpType=2
- `DUPLICATE
- `E0047C7DCDC585077BA48FB29BB45E5FCFBF056A2F8E35298D90AABC0AA3DC21
- `E01D8E2E1F8363D18F750147ED174A243B557169C80E519385254F85F56595C0
- `E05AA1BDEB76E15BFFFEE8F5A990503C97EEDB92C66C4DF13F0FC72283749D42
- `E1165F1760DD96FC
- `E1539B88…
- `E1539B881A04B4E5839DB5277576E3D5D490C03DABC46336A4DAB8EE2A3EA7C8
- `E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855
- `E48F8EB6FBF0464FC58335DB83E67DB2511CB1E26A7F95AFC14A061FBE44902D
- `E767D39E25DE30072BB0D4D0B15CA7AEF9B2DE64B95181CD6A4899BF9D64EF32
- `e98e41…
- `e98e41fd…
- `EA9D48F3AC259AE15501F51C5DDD534841E4824DB295D6E8E35D0B54647D9F59
- `EC0630D41E602C4682FB7C19BB68796FAFFCBD5656A6B04A959D147C915BF791
- `EC617DD7ECBDF1FC7B383075E4DE746894278672F199B12F79B8A0333F7B2532
- `ECF5E8BE
- `ECF5E8BE…
- `ECF5E8BE04F5FF11791FD49A44C6CA5751C68BD24F8A29BD8C34137FABB2ACB8
- `edits
- `EE1D9EC7AE188EA7E105C37E0F37FC0B742CBE9989B7A70089F32DAF9B75FF5E
- `EEE60EEB87E537A41E3C9E7832873946DF9B3F15FF7E244E1AC77E18C829AE79
- `EEXIST
- `EF52EFE746A2FAEE4992B33D72415F5E52B1F09BAE4B655E0FF3A7A555C71CE3
- `electron-services-full-read.md
- `electron-services-remaining.md
- `EnableProceduralCamera_Start/Stop
- `END!
- `ENG.sdb
- `entity+0x870
- `Entr
- `entrance
- `entrance-motion-table.js
- `entrance/*.bin
- `entrance\\273.bin
- `entrance\\273*.bin
- `entrance\<id>.bin
- `EntranceListData.jsfb
- `EntranceMotionTableData
- `EntranceMotionTableData.jsfb
- `EntranceParameterData.jsfb
- `Entrances
- `Entrances/1414002.clips
- `Entrances/EntranceListData.jsfb
- `Entrances/VictoryListData.jsfb
- `Entrances\EntranceListData.jsfb
- `entries
- `entropy-pair.js
- `entry-studio
- `entry-studio/
- `entryStudioService()
- `entVicConfig.dat
- `ENVIRONMENT-FOLDER-SCAN.json
- `Environment/Match_Types/Inferno/Inferno_Match.jsfb
- `EPERM
- `eval
- `eval-group.js
- `evalGroup
- `EVIDENCE-MATRIX.md
- `evidence\
- `exec_command
- `EXHAUSTIVE-REVIEW-ALL-CODE-AND-NOTES.md
- `export-2k20-ir.js
- `extract_2k19_archive_entries.js
- `extract_2k19_pac.py
- `extract-2k19-animations.js
- `extract-verify-base-archive.js
- `EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md
- `EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md
- `EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md
- `EXTRACTED-TOOLS-YCL-EVIDENCE.md
- `EXTRACTION-SUMMARY.md
- `extraction-tree-manifest.json
- `Eye_
- `EyeL
- `EyeU
- `F02E11D4
- `F0D87F…
- `F0D87FD7B37A2A4D2691076867172CCE9723CF07524E133CDF631CA5B4EB1F2A
- `F1B18EEE3A9740CE89BF932AD65EB8BA1D7EB9EA3C697F0B65A0C729A8FBE812
- `F24C79839C7A548FDFE99ED251E93258B25CC5F3123D0382D27387D630F807F4
- `F3D92C3E2B60BE887399E031EB03165F3CB521FAD7A88D21C23FCD16FDCAD356
- `F4920495B372B74AE56B823E73A4E56E0384FB2B71D307366C08C5B372796BA2
- `F4B9719E58127B14C3A36B83B5BAD1217F2AE5A9918417B0E246DF15204AF6A5
- `F53BD07CE7A3847DC48679C032C9ED5F15628AC4BEC54CF95EF632F2AAAE4225
- `F70A3CD6C5026635451936ECE6B63B46209D692E8CD9C25D0A1D9A8EC5ECB5D9
- `F7B96C1F...93AB5
- `facial-owned-review-v1/native-1000273-record-layout.json
- `FAILED CAK mount aurora-2k25-replace-mod.cak: game mount routine returned false
- `failed=0
- `false
- `FC 96 DD 60 17 5F 16 E1
- `fc96dd60175f16e1
- `FEB5717731C250D4C5F895B58105675ADAC20B058A186E37306D673692765561
- `FF23AA3F514B7C95A3CB493B2AFC40C770AA3FD546830B89840D15CCDC5DAC86
- `FF83A5DCA7B61C5089CD2B9C328FBAC1C06972AD00AEA75D5B36C4B4C61D1B74
- `FF8ED388AB0D92E740E06C584EDF0AB47542E8CCFC023780D358C7D7C5CA0B12
- `ffprobe
- `field4
- `field7
- `file size - 0x20
- `files
- `FILES.csv
- `files.json
- `FINAL-CAMERA-TASK.md
- `final-companion-curves.json
- `FINAL-QA.md
- `final-record-provenance.json
- `find-2k25-entrance-entry.js
- `FINDINGS.md
- `fnv-track-resolve.js
- `FNV1a32(AURORA_<motionId>)
- `FNV1a64(AURORA_<motionId>)
- `FOGREF
- `FOGSCAN
- `FOGSCAN … hits=0
- `FOGSWEEPFAULT
- `fop19-reader.test.js
- `foreach
- `forensic-evidence.json
- `forensic-evidence.json.communityComparison.phases
- `forensics.js
- `forensics.js:145
- `forge2
- `forge2\
- `format-inspector.html
- `formatInspectorService()
- `fov.Camera
- `frameValue
- `freezedetect
- `freezedetect=n=-45dB:d=0.5
- `FTribTool help pack
- `FUN_14052C1F0
- `FUN_14052C298
- `FUN_14052FC40
- `FUN_140531670
- `FUN_140534FC0
- `FUN_1406B30C0
- `FUN_1406B3400
- `FUN_1406D48C0
- `FUN_1406D4900
- `FUN_1409CB1C0
- `FUN_140d84c00
- `FUN_140E94C80
- `FUN_140EAD940
- `FUN_140EAF100
- `FUN_1410BDF00
- `FUN_1410BEF30
- `FUN_1410C8F00
- `FUN_1410E0BD0
- `FUN_1410E1B00
- `FUN_1410E20D0
- `FUN_1410E46C0
- `FUN_1410E7CB0
- `FUN_1415FE860
- `FUN_1417D9170
- `FUN_1417D9340
- `FUN_142790C30
- `FUN_151E2D3E0
- `g_fogSeen
- `Game
- `gamejptclconfig
- `gameLaunched=false
- `gamesave.js
- `gameSaveService()
- `GameTypeData
- `gates
- `Get-ChildItem -LiteralPath
- `Get-Content -Raw
- `Get-FileHash -Algorithm SHA256
- `Get-Item
- `Ghidra particle runtime spawner CA000B11 E1165F1760DD96FC WWE2K26
- `ghidra-projects\victory-csa-consumer-20261023
- `git diff
- `git diff --check
- `git diff --stat
- `git status --short
- `GMMode/Scouting/ScoutingModelData.jsfb
- `GRP!
- `haiku-273/facial-converted/
- `haiku-273/facial-overlays/source-overlay-bank-evidence.json
- `haiku-273/final-qa/artifacts/candidate
- `haiku-273/RESULT-FACIAL-2026-10-16.md
- `haiku-273\final-qa
- `haiku-273\worker-13-facial-extra-channels
- `handleIpc()
- `handleIpc(channel, listener)
- `HASHES.json
- `HEAPSWEEPFAULT
- `Hide\HideCtrlData.hidelink.jsfb
- `hideId
- `history\
- `history\RECONCILIATION-2026-10-16.json
- `ID / Entrance / Characters / Actor Type
- `id:273
- `id=273
- `id=273/nameString=1612760982
- `identity_transform_all_phases.py
- `identity-corrected-source-v2/rollback-before-identity-fix.cak
- `identity-corrected-source-v2/STAGING.json
- `identity-corrected-source-v2\bake-root
- `immutable extraction exists
- `implementation: installed-runtime-verified
- `importExistingPackage
- `independentReadBank
- `index.js
- `INPUTS.json
- `inspect-jsfb-graph.js
- `inspect-lineage.js
- `inspect-native-facial-record.js
- `inspect.js
- `inspectAkpk
- `inspectAkpkFile
- `inspectAudioLayout
- `inspectAudioQuery
- `inspectEventNames
- `inspectPackage
- `INST
- `installable: false
- `integration.js
- `invalid record
- `is not a function
- `J_anim_origin
- `J_Cam1
- `J_Cam2
- `J_Hips
- `J_Knee_*_s/up
- `J_Knee_Low_L_s
- `J_Knee_Low_R_s
- `J_Knee_Up_L_s
- `J_Knee_Up_L_up
- `J_Knee_Up_R_s
- `J_Knee_Up_R_up
- `J_Opponent
- `J_Root
- `Jacket_chain
- `Jaw_
- `Jaw_L
- `jsfb-editor-service.js
- `jsfb-editor-service.test.js
- `jsfb.js
- `jsfbEditorService()
- `JSON_OK
- `key=value
- `L.cleanScratchRoot()
- `L.openCak
- `L.runHelperExtract
- `lane-02-animation-space\measure-animation-space.js
- `lane-02-show-off-lineage\\parser-evidence.json
- `lane-02-show-off-lineage\COMMAND-LOG.md
- `LANE-04-DELTA.json
- `lane-04-final-candidate-qa\candidate-extracted
- `lane-04-final-candidate-qa\COMMAND-LOG.md
- `lane-04-final-candidate-qa\FINAL-QA.md
- `lane-04-final-candidate-qa\validation.json
- `lane-04-independent-qa/preliminary-comparison.json
- `LANE-04-VERIFICATION.json
- `LANE-2-EVENT-KEY.md
- `language_id
- `lea r8,[rip+rel]
- `lead-execution-20261021/{LANE-01-TRACKING-RECOVERY.md,LANE-02-BODY-BASELINE.md,LANE-03-PLACEMENT-BLOCKER.md,LANE-04-PACKAGE-COMPANIONS.md,BLOCKER-REPORT.md,BLOCKER-REPORT.json,COMMAND-LOG.md}
- `legacy-notes-root.md
- `link-verification.json
- `LipC
- `LipL
- `LipU
- `loader-cpp-full-read.md
- `loaders-cak-foundry.md
- `loaders-full-read.md
- `loaders/*/tests/*
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/
- `loaders/Aurora-Forge-CAK-Mod-Loader/
- `loaders/Secure-DataCtrlLink-WWE2K25/
- `loaders/Secure-DataCtrlLink-WWE2K26/
- `loaders/Secure-DataCtrlLink-WWE2K26/outputs/loader-staging/
- `loaders/Secure-DataCtrlLink-WWE2K26/outputs/loader-staging/stage-20261028-170106.json
- `loaders/Secure-DataCtrlLink-WWE2K26/outputs/loader-staging/stage-20261028-171216.json
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-version-independent-update.ps1
- `loaders/Secure-DataCtrlLink-WWE2K26/src/core/*
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/mod_loader/mod_loader.cpp
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/victory_capture/victory_capture.cpp
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/waves_water/waves_water.cpp
- `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/*
- `loaders/Secure-DataCtrlLink-WWE2K26/tests/*
- `loaders\
- `loaders\\Secure-DataCtrlLink-WWE2K26\\src\\plugins\\waves_water\\waves_water.cpp
- `loaders\Secure-DataCtrlLink-WWE2K26\outputs\loader-staging\stage-20261103-215603-waves-probe-pair.json
- `loaders\Secure-DataCtrlLink-WWE2K26\src\plugins\waves_water\waves_water.cpp
- `local-files
- `local-full-read.md
- `locate-entrance-vectors.js
- `locateEntranceVectors
- `main
- `main.js
- `manager+0x1200
- `manager+0x480
- `manager+0x54330 + index*0x14D0
- `manifest.before-crash.json.bak
- `manifest.json
- `manifest.known-good.json.bak
- `MANIFEST.md
- `map-into-band.js
- `map-jsfb-path.js
- `map-min-anchored.js
- `MatchCreatorTables
- `MatchTypeData.jsfb
- `mcp__cua_repl
- `mcp__node_repl__js
- `measure-animation-space.js
- `merge-report.json
- `mergePhase
- `mergePhase()
- `misc-small-areas-full-read.md
- `mod_selection.cpp
- `modifierdef.xml
- `MODPTR
- `mods/_aurora-test-caks/rollback-aurora-2k25-replace-mod-20261028-clip-length.cak
- `mods/aurora-2k25-replace-mod.cak
- `mods\
- `mods\_aurora-test-caks\waves-water-probe.log
- `module.exports = { ... }
- `module.exports = function
- `Mout
- `movies
- `mtls.js
- `namesFromAdefsPayload
- `nameString
- `nameString:1612760982
- `nameString=0
- `nameString=1612760982
- `native_273
- `native-1000273-group38-keys.json
- `native-6100-analysis\candidate-1014003-stale-19defs-75events.json
- `native-6100-analysis\candidate-1014003.json
- `native-extra-area-scan.json
- `native273
- `nativeContainer
- `Neck
- `node
- `node -
- `node --check
- `node --check file.js
- `node --test animation/tools/2k26-victory-pair-assets.test.js
- `node -e
- `node "animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/parallel-integration/size-depth-20261020/lane-02-animation-space/measure-animation-space.js"
- `node "animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/parallel-integration/size-depth-20261020/lane-02-animation-space/summarize-animation-space.js"
- `node animation/tools/sdb-read.js <work-order-005 ENG.sdb> 1612760982
- `node animation/workflows/dolph-ziggler-1-2k19/outputs/dolph-ziggler-1-2k19/parallel-integration/work-order-20261020/lane-02-facial/package-facial-evidence.js
- `node build-prototype.js --build-id p14002-w4-offline-candidate
- `node inspect-lineage.js
- `node scripts/repo-knowledge/aurora-knowledge-query.js "<term>"
- `node scripts/repo-knowledge/aurora-project-history-search.js "<specific terms>"
- `node scripts/repo-knowledge/aurora-project-history-search.js "WWE 2K26 arena fog particle ParticleSet Crown Jewel 627"
- `node scripts\repo-knowledge\aurora-project-history-search.js "terms"
- `node.exe
- `Nose
- `NOT_RUN
- `notTributeService()
- `null
- `o2755_gen_ringmat_1
- `o5009
- `Ok:true
- `oo2core_6_win64.dll
- `oo2core_9_win64.dll
- `OPEN-CODE-SESSION-AUDIT-2026-10-18.md
- `openArchive
- `opencode-20261019
- `opencode-20261019/worker-2-extra-track-audit/
- `opencode-20261019/worker-3-playable-build-forensics/RESULT.md
- `opencode-20261019/worker-4-offline-candidate/evidence/verification.json
- `opencode-20261019\ACTIVITY.md
- `OPENCODE-JSON-SESSION-REVIEW-2026-10-18.md
- `opencode-presentation-audit\extract-pairs.js
- `OPENCODE-WORK-ORDER-005-RESULTS.md
- `OpenCode.exe
- `operation-journal.js
- `orderTargetBodyByBoneIds()
- `ORPHANED
- `orphaned-lost-tests.md
- `out/plan-rope-only.json
- `outputRoot
- `outputs
- `outputs/6100-full-extraction-breakdown-20261026/camera-relative-root-candidate-vs-native.json
- `outputs/camera-runtime-snapshots-20261027/adefs-pose-payload-selection-20261027.md
- `outputs/loader-staging/qol-skip-staged-20261102.json
- `outputs\
- `outputs\...\parallel-integration\worker-11-camera-world-composition
- `outputs\\dolph-ziggler-1-2k19\\CONTINUATION.current.md
- `outputs\\dolph-ziggler-1-2k19\\work-order-20261021\\
- `outputs\\full-extraction-v116-content-scan-20261027\\Environment\\FINDINGS.md
- `outputs\6100-full-extraction-breakdown-20261026\cutscene-jsfb-corpus-index.json
- `outputs\6th-resource-audit\
- `outputs\baseline-recovery
- `outputs\baseline-recovery\installed-versus-wo005.json
- `outputs\dolph-ziggler-1-2k19\
- `outputs\dolph-ziggler-1-2k19\haiku-273\RESULT-2026-10-16.md
- `outputs\full-extraction-v116-content-scan-20261027\Cutscene\FINDINGS.md
- `outputs\test557-sentinel-fix\...\convert-275-to-our-motion.js
- `outputs\test557-sentinel-fix\rollback\
- `outputs\test557-sentinel-fix\rollback\clips\
- `outputs\test557-sentinel-fix\verification.md
- `overall
- `p100: byte coverage mismatch
- `p14002-0fae-ropes-only-lane04-20261020
- `p14002-cam-A-pos-native
- `p14002-pairfix-v2
- `p14002-pairfix-v2/aurora-2k25-replace-mod.cak
- `p14002-registration-field4-273
- `p14002-workorder-20261021-direct-root-v2
- `p14002-workorder-20261021-source273-repro-v1
- `pac
- `pac\\evt
- `pac\\evt\\00273.pac
- `pac\\evt\\273.pac
- `pac\evt
- `pac\evt\*.pac
- `pack <input> 9.3 <output> --encrypt-header
- `package-facial-evidence.js
- `packageOrder
- `packages.json
- `pacReferences:[275]
- `parallel-body/final-root-review/PLACEMENT-CORRECTION-20261021.md
- `parallel-companions
- `parallel-companions/worker-14-ring-object-aux/out/applied-rope-only/
- `parallel-companions/worker-14-ring-object-aux/out/aurora-2k25-replace-mod-rope-only-20261022.cak
- `parallel-companions/worker-14-ring-object-aux/out/authorized-staging-rope-only-20261022/ROLLBACK-985E.cak
- `parallel-companions/worker-14-ring-object-aux/out/CURRENT-ACCEPTANCE-MATRIX-20261022.md
- `parallel-companions/worker-14-ring-object-aux/out/ROPE-CANDIDATE-OFFLINE-ACCEPTANCE-20261022.md
- `parallel-companions/worker-14-ring-object-aux/out/rope-only-cak-verification-20261022-v2.json
- `parallel-companions\worker-12-0fop-events
- `parallel-companions\worker-14-ring-object-aux
- `parallel-integration/builds/p14002-202610170305-425d9bb2/aurora-2k25-replace-mod.cak
- `parallel-integration/builds/p14002-cam-C-conjugate/
- `parallel-integration/builds/p14002-cam-C-conjugate/aurora-2k25-replace-mod.cak
- `parallel-integration/builds/p14002-pairfix-discriminating/aurora-2k25-replace-mod.cak
- `parallel-integration/crash-triage/RINGMAT-EDITOR-CRASH-ISOLATION-2026-10-20.md
- `parallel-integration/lead-camera-distance-2026-10-19/camera-body-distance-comparison.json
- `parallel-integration/lead-followup-2026-10-18/WORKER-11-14-INTEGRATION-GATE.md
- `parallel-integration/lib/integration.js
- `parallel-integration/lib/integration.js:mergePhase()
- `parallel-integration/OPENCODE-WORKERS-NEXT-4-AFTER-GATE.md
- `parallel-integration/verify-prototype.js
- `parallel-integration/work-order-20261020/lane-03-ropes
- `parallel-integration\lead-followup-2026-10-20\opencode-presentation-audit
- `parallel-integration\lib\integration.js:50
- `parallel-integration\lib\integration.js:mergePhase()
- `parallel-integration\size-depth-20261020\
- `parallel-integration\size-depth-20261020\lane-02-animation-space\
- `parallel-integration\size-depth-20261020\lane-03-calibration
- `parallel-integration\size-depth-20261020\lane-04-integration\build-aligned-table.js
- `parallel-integration\size-depth-20261020\lane-04-integration\RESULT.md
- `parallel-integration\verify-prototype.js
- `parallel-integration\work-order-20261020\lane-01-camera\{RESULT.md,MANIFEST.json,VERIFICATION.json,COMMAND-LOG.md}
- `parallel-integration\work-order-20261020\lane-02-facial\RESULT.md
- `parse-clips-record.js
- `parse-timing-group.js
- `parseClipsRecord
- `parser-evidence.json
- `parseTimingGroup
- `Part
- `Particle\gamejptclconfig.jsfb
- `ParticleEvent
- `ParticleEvent_Arena627*.jsfb
- `pass
- `PASS n begin
- `pass:false
- `passed=76
- `PAYLOAD-SHA256-MANIFEST.json
- `payloads
- `payloadVerified=true
- `phase.slice(0,2) + 14002
- `phase130RecordChecks
- `phaseRecordChecks
- `pixel-measurements.csv
- `Place
- `place-component-resolver-followup-20261027.txt
- `place-global-initializer-decompile-151e63c30-20261027.log
- `Play_*
- `Play_sfx_torch_lp
- `Plugins\addons.txt
- `portable-release/
- `preliminary-comparison.json
- `prepare-rope-only-build.js
- `probe-b4c0-closure.js
- `probe-community.js
- `process.exit()
- `process.exit(0)
- `profile-text.js
- `profileTextEditorService()
- `PROJECT-RECOVERY-2026-10-18.md
- `PROJECT-REPOSITORY-MAP.md
- `prop-dependency-check.js
- `PROTOTYPE-RESULT.md
- `PROTOTYPE-TEST557-READY-2026-10-16.md
- `qol-skip-boot-movie-patch
- `QoLSkip
- `R10=0
- `READ THIS.txt
- `read-track-descriptors.js
- `readEventNames
- `README.md
- `readPackRegistration
- `readPlacement
- `readTrackDescriptors
- `ReadU64Safe
- `readUInt32LE(offset + i*4)
- `record+0x30
- `registerAppProtocol()
- `registry-writer-pointer-scan-20261027.txt
- `registry-writer-registration-xrefs-20261027.txt
- `registry-writer-rva-immediate-scan-20261027.txt
- `require('../outputs/...')
- `require(node:fs)
- `research-full-read.md
- `research/
- `research\
- `rest
- `restore-after-native-pair-crash-20261023/RESTORE.json
- `restore-after-native-pair-crash-20261023/rollback-before-test557-restore.cak
- `RESULT.md
- `RET
- `rg
- `rg --files
- `Ring
- `Ring_Target
- `RING-TARGET-CONTEXT.json
- `RING-TARGET-LITERAL-SCAN.json
- `RingComponent
- `rock_flameBase.popcorn.pkmm
- `rollback-before-sentinel-fix.zip
- `Root
- `root-by-setplace-camera-coupled-20261027
- `root.field[3] -> nested.field[2] -> vector
- `Root/Entrances/EntranceListData.jsfb
- `Root/Sdb/ENG.sdb
- `Root\Animation\Entrance
- `rope_start
- `rope_stop
- `rope-anchor-audit.json
- `rope-only-manifest.json
- `rope-only-plan.json
- `rosterEditorService()
- `rotToQuat
- `runtime-analysis-20261023/
- `runtime-analysis-20261023\scan-native-adefs-event-guids.js
- `runtimeVerified: true
- `runtimeVerified=false
- `rvaBytes
- `s
- `S_Jacket
- `scan.json
- `scripts/
- `scripts/*test*.js
- `scripts\repo-knowledge\build-tool-capability-catalog.ps1
- `scripts\repo-knowledge\parse-session-export.js
- `scripts\stage-waves-probe-pair.ps1
- `Sdb
- `see report receipt
- `serializePayload
- `Set-Content -Encoding UTF8
- `SetPlace
- `SetPlace Ring
- `setplace-flag-consumer-followup.txt
- `setplace-flag-conversion-helpers.txt
- `SHOW OFF
- `show-off-lineage-parser-evidence/v1
- `SHOW-OFF-LINEAGE-RECONCILIATION.md
- `SHOW-OFF-LINEAGE.json
- `sin(r)/r
- `size / count
- `skel_fem_std.jsfb
- `skeleton-name-table.json
- `someId
- `someId=6100
- `sound
- `source 273
- `source child
- `source-273-input-identity-and-phase-timing
- `SOURCE-COMPANION-CANDIDATE-COMPARISON.json
- `source-pose-audit/14003-full-package.clips
- `source273-body-provenance.json
- `source273-repro-v1
- `SpawnEffect
- `Squi
- `src/core/
- `src/plugins/
- `src/plugins/mod_loader/
- `src/plugins/qol_skip/qol_skip.cpp
- `src/shared/
- `src\core\addon_registry.hpp
- `stableDuringInventory=true
- `StableEntranceListData.jsfb
- `stage-source-camera-direct-20261026/STAGING.json
- `STAGING.json
- `STALE-DOC
- `stck
- `SteamAPI_ReleaseCurrentThreadMemory
- `Stop_*
- `string
- `string_offset
- `summarize-animation-space.js
- `SwapGuide.txt
- `SyntaxError
- `SyntaxError: Unexpected token ']'
- `systemdefinitions
- `T+7
- `Tabl
- `TagRuleData
- `targets
- `tcaw.js
- `tdb.js
- `Test-Path
- `test5-v102a\aurora-test5-v102a.cak
- `test557
- `test557-sentinel-fix\rollback\aurora-2k25-replace-mod.cak
- `tests/
- `TEXT
- `tgt.Camera
- `time_s×60
- `timeline-intervals.csv
- `tool-forensics-full-read.md
- `tool-forensics/
- `toolLibraryService()
- `tools
- `topSteps
- `Torch vfx sfx emitter
- `TRIBUTE - New Match Types Mod
- `TRIBUTE New Motions Mod 2K26 v1.2
- `Tribute_Moveset_Converter
- `type
- `type=1
- `umbrella-app
- `umbrella-app-full-read.md
- `umbrella-app.md
- `umbrella-app/
- `umbrella-app/app/
- `umbrella-app/app/current-workbench.html
- `umbrella-app/dist/
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md
- `umbrella-app/electron/cak-reader.js
- `umbrella-app/electron/main.js
- `umbrella-app/electron/preload.js
- `umbrella-app/electron/services/
- `umbrella-app/electron/services/*
- `umbrella-app/electron/services/*.js
- `umbrella-app/electron/services/*test*.js
- `umbrella-app/electron/services/animation-converter-service.js
- `umbrella-app/electron/services/audio-studio-service.js
- `umbrella-app/electron/services/entry-studio-service.js
- `umbrella-app/electron/services/format-inspector-service.js
- `umbrella-app/electron/services/jsfb-editor-service.js
- `umbrella-app/electron/services/not-tribute-service.js
- `umbrella-app/electron/workbench-main.js
- `umbrella-app/package.json
- `umbrella-app\
- `umbrella-app\\app\\tools\\pac19-helper\\AuroraPac19Helper.exe
- `umbrella-app\app\skeletons\14000-base\BakeMe\Entrances\EntranceListData.jsfb
- `umbrella-app\app\tools\pac19-helper
- `universe-profile.js
- `universeProfileService()
- `Unlocked Match-Types Mod
- `unpack-cak --input <CAK> --output <fresh directory>
- `unresolved
- `Unsupported game version
- `unsupported-no-oracle
- `updateService()
- `userDataDir
- `v1 hips19
- `VALIDATION-PLAN.md
- `validation.gates
- `validation.json
- `validation.overall
- `validation.payloads
- `value1
- `variabledef.animvars
- `verdict
- `verification.json
- `verified=true
- `verify_2k26_victory_registration.js
- `verify-2track-camera-cell.js
- `verify-body-candidate-roundtrip.js
- `verify-cak-extraction.js
- `verify-clip-group-diff.js
- `verify-facial-independent.js
- `verify-final-candidate.js
- `verify-fop19-export.js
- `verify-prototype.js
- `verify-ring-object-overlay.js
- `verify-victory-companion-position-curves.test.js
- `verify-ymam-parse-v1.js
- `vfx_env_860_smk_pipe
- `vfx_wwe25_fog_90_opaque
- `vfx_wwe26_fog_hovering_blue
- `victory_capture.cpp
- `victory-camera-source-v1/aurora-2k25-replace-mod.cak
- `victory-camera-source-v1/staging/rollback-before-camera-source.cak
- `victory-event-timing-20-21-v1-20261024
- `victory-registration-corrected-v1/staging/rollback-before-registration-correction.cak
- `victory-root-order-fix-20261025
- `victory-root-order-fix-20261025/ROOT-ORIGIN-VERIFY-AFTER.json
- `victory-row-corrected-2k26-v1\baked\aurora-2k25-replace-mod.cak
- `victory\<id>.bin
- `victoryFace
- `VictoryListData
- `VictoryListData.jsfb
- `VT
- `VT[rva]
- `Waves-200.cak
- `Waves-fogpreload.cak
- `waves-particle-20261104
- `WavesWaterProbe
- `WM41_Logo.jsfb
- `work-order-005-package\
- `work-order-005-package\aurora-2k25-replace-mod.cak
- `work-order-005-package\baseline-vs-candidate-diff.json
- `work-order-20261020\\lane-04-integration\\builds\\p14002-0fae-ropes-only-lane04-20261020
- `work-order-20261021/adefs-offset-recheck/adefs-offset-recheck.json
- `work-order-20261021/adefs-offset-recheck/build-p14002-adefs-uoffset-v1
- `work-order-20261021/adefs-offset-recheck/build-p14002-adefs-uoffset-v1/aurora-2k25-replace-mod.cak
- `work-order-20261021/adefs-offset-recheck/repair_identity_string_uoffsets.py
- `work-order-20261021/adefs-offset-recheck/repaired/adefs-identity-uoffset-repair-verification.json
- `work-order-20261021/facial-owned-review-v1/cas-jaw-record-structure.json
- `work-order-20261021/facial-owned-review-v1/consumer-dictionary-119-v1.json
- `work-order-20261021/facial-owned-review-v1/consumer-dictionary-v1.json
- `work-order-20261021/facial-owned-review-v1/consumer-dictionary-v3-prefix-tokens.json
- `work-order-20261021/facial-owned-review-v1/consumer-dictionary-v5-full-chunk-map.json
- `work-order-20261021/facial-owned-review-v1/consumer-key-probe.json
- `work-order-20261021/facial-owned-review-v1/consumer-reader-global-cas-v2.json
- `work-order-20261021/facial-owned-review-v1/VERIFICATION-20261021.md
- `work-order-20261021/profile-link-probe-v1/
- `work-order-20261021\\lane-02-lineage-recovery
- `work-order-20261021\\lane-04-final-candidate-qa
- `work-order-6th-20261021
- `work-order-6th-20261021/{LANE-01-PROVENANCE.md,LANE-02-DOLPH-NATIVE-DIFF.md,LANE-03-CANDICE-COMPARISON.md,LANE-04-273-CROSSWALK.md,LANE-05-BRIDGE-PROVENANCE.md,LANE-06-FEASIBILITY-GATE.md,INPUTS.json,RESULT.md,COMMAND-LOG.md}
- `work\offline-cak-verification.json
- `worker-1-existing-pipeline/RESULT.md
- `worker-3-playable-build-forensics\scratch-extracts
- `workshopServices()
- `Wrestler [game] - Entrance
- `Wrestler > Entrance
- `writable: false
- `write-modern
- `wwe.adefs
- `wwe/wwe.adefs
- `WWE18_OPEN_0
- `WWE2K26_x64.exe
- `WWE2K26_x64.exe+0x281EFE8
- `WWE2K26_x64.pdb
- `wwe2k26://
- `WWE2K26Desktop
- `xor edx, dword [r11 + rax*4]
- `YANMPack
- `ycl.js
- https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64?view=msvc-170

