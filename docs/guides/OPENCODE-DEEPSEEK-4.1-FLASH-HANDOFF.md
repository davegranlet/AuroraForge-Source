# Aurora Forge / OpenCode Handoff

**Worker:** OpenCode using DeepSeek 4.1 Flash  
**Handoff date:** 2026-11-08, America/New_York  
**Repository:** `C:\nt100-codebasemain`  
**Remote:** [AuroraForge-NT100](https://github.com/davegranlet/AuroraForge-NT100)  
**Project state:** active development; parity objective incomplete  
**Game launch:** forbidden for this handoff  
**Publish/commit:** forbidden unless the owner separately authorizes it

This is the operational handoff. It is not a claim that feature parity is complete. The authoritative status is the current repository plus the live ledger, not an older report or a previous agent’s verbal claim.

## 1. Mission

Complete Aurora Forge’s evidence-backed user-facing feature parity with the confirmed Tribute 26 workflows in the current parity map.

For every confirmed Tribute operation:

1. Inventory the operation.
2. Map it to an Aurora UI route.
3. Map it to an Aurora service and reader/writer.
4. Add the missing in-scope Aurora capability when needed.
5. Verify it with appropriate automated/offline evidence.
6. Leave owner-only runtime checks explicitly pending until the owner launches the game.
7. Update the parity map/catalog only when the current evidence supports the status.

Do not confuse Tribute internals with Aurora ownership. A Tribute feature can be understood from static analysis without being an Aurora implementation. A structural reader, package copy, or offline test is not game acceptance.

## 2. Read first, in this order

Read these files before changing code:

1. [AGENTS.md](C:/nt100-codebasemain/AGENTS.md) — standing repository rules and protected boundaries.
2. [CURRENT-STATE.md](C:/nt100-codebasemain/docs/private/aug26/CURRENT-STATE.md) — append-only live ledger and exact current evidence.
3. [TRIBUTE-FEATURE-PARITY-CHECKLIST.md](C:/nt100-codebasemain/umbrella-app/docs/not-tribute/TRIBUTE-FEATURE-PARITY-CHECKLIST.md) — the 17 confirmed target areas and their evidence/status.
4. [TRIBUTE-PARITY-MAP.md](C:/nt100-codebasemain/umbrella-app/docs/not-tribute/TRIBUTE-PARITY-MAP.md) — operation-to-Aurora mapping.
5. [not-tribute-2k26.json](C:/nt100-codebasemain/umbrella-app/app/data/not-tribute-2k26.json) — capability catalog and evidence paths.
6. [mod-suite-data.js](C:/nt100-codebasemain/umbrella-app/app/assets/js/mod-suite-data.js) — user-facing tool cards and routes.
7. [active-studio-workflow.js](C:/nt100-codebasemain/umbrella-app/app/assets/js/active-studio-workflow.js) — prompt/project workflow.
8. [desktop-bridge.js](C:/nt100-codebasemain/umbrella-app/app/assets/js/desktop-bridge.js) — prompt-to-editor context attachment.

Use local evidence under `.local/` only as private research input. Do not publish it.

## 3. Non-negotiable rules

- Work only inside `C:\nt100-codebasemain`. `C:\AFnt100b3` is an alias, not a second codebase.
- Use `apply_patch` for source/document edits.
- Preserve existing user changes. Do not reset, checkout, clean, or overwrite unrelated work.
- Do not commit, push, publish, release, install, stage to the active game slot, or upload anything.
- Do not launch WWE 2K26. The owner alone performs runtime tests.
- Do not poll for an owner launch. Give the owner one exact test request and stop only the work dependent on that result.
- Never access, edit, or ship `Hide\HideCtrlData.hidelink.jsfb`.
- Never enter `forge2\` and never touch `D:\zips`.
- External game/resource trees are read-only inputs.
- Keep research, private handoffs, logs, dumps, and secrets out of public source/releases.
- Use Aurora-owned production tools. External tools may be independent references or test tools only.
- Do not invent field meanings. Preserve unknown fields and bytes.
- Do not rebuild stock JSFBs with old lossy writers. Use graph-preserving append/in-place writers and prove round trips.
- Keep editor-save success, archive verification, loader acceptance, and owner-observed playback as separate gates.
- Never call an offline result runtime proof.
- Record actual commands, results, hashes, evidence paths, unresolved questions, and the exact next action in the append-only ledger.
- Every ledger/status entry must distinguish observed facts, worker reports, owner reports, and inference.
- Use the one project-owned shared SDB: `ModsGoHere/Sdb/ENG.sdb`. Editors must not create competing per-editor or per-package SDB copies.
- New 2K26 IDs start at 14000 after collision checking. `6185` is occupied. Do not change current `14002` without evidence.
- Treat clip record IDs and bone IDs as different identities. Use BigInt-safe parsing for 64-bit values.
- Preserve source timing and choreography in animation work; do not substitute unrelated native motion.
- Bake under the intended final basename. Never rename a baked CAK because the basename participates in key derivation.
- Validate and unpack every baked CAK. A helper failure is unresolved until diagnosed.
- Do not blanket-rekey CutsceneNoRegistry fields.

## 4. Canonical paths

### Repository and documentation

- Active code: `C:\nt100-codebasemain`
- Current animation workflow: `C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19`
- Shared tools: `C:\nt100-codebasemain\animation\tools`
- Private current state: `C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md`
- Historical archive: `D:\old-code` (read-only)
- Private imported research: `C:\nt100-codebasemain\.local\consolidation-2026-10-16\sources\`
- This handoff: `C:\nt100-codebasemain\OPENCODE-DEEPSEEK-4.1-FLASH-HANDOFF.md`

### Parity and UI

- Parity checklist: `C:\nt100-codebasemain\umbrella-app\docs\not-tribute\TRIBUTE-FEATURE-PARITY-CHECKLIST.md`
- Parity map: `C:\nt100-codebasemain\umbrella-app\docs\not-tribute\TRIBUTE-PARITY-MAP.md`
- Capability catalog: `C:\nt100-codebasemain\umbrella-app\app\data\not-tribute-2k26.json`
- Mod Suite cards: `C:\nt100-codebasemain\umbrella-app\app\assets\js\mod-suite-data.js`
- Prompt workflow: `C:\nt100-codebasemain\umbrella-app\app\assets\js\active-studio-workflow.js`
- Shared editor bridge: `C:\nt100-codebasemain\umbrella-app\app\assets\js\desktop-bridge.js`
- Electron main process: `C:\nt100-codebasemain\umbrella-app\electron\main.js`
- Preload bridge: `C:\nt100-codebasemain\umbrella-app\electron\preload.js`

### Game/reference paths

- Original WWE 2K19 source: `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k25-replace-mod-2k19-extracted\entrance\273.bin`
- Existing BakeMe reference: `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k26-library-v4-BakeMe`
- Native 2K26 reference extraction: `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root`
- Current game/mod slot: `C:\SteamLibrary\steamapps\common\WWE 2K26\mods\aurora-2k25-replace-mod.cak`
- Loader log: `C:\SteamLibrary\steamapps\common\WWE 2K26\DataCtrlLink.log`

Resolve paths before use. Historical paths in old documents are not automatically current.

## 5. Current project state

The parity goal is **not complete**. The current checklist has 16 confirmed Tribute areas plus the typed-save area, and most are Partial. The only clearly complete operations are narrower offline operations inside larger Partial areas.

### Already supported or offline-verified

- CharacterMapping row inspection, selected-row edit, new-row append, backup, reopen, and unrelated-row preservation.
- New wrestler slot creation by cloning a selected row.
- Entrance and victory template selection during new slot creation, with unique ID checks and profile links 44/46.
- Prepared/native attire intake and coordinated offline table/file transactions, including tested default/custom render branches.
- Typed moveset transfer and supported Ent/Vic profile operations.
- Supported entrance/victory registration and conversion paths.
- Arena slot/name operations that write the single shared SDB.
- Prop-map inspection/import operations and validated JSON-plan `.propsprofile` generation/reopen.
- Read-only arena-scene structural inspection, comparison, and prop dependency reporting.
- Custom music package build/intake and MusicList/manifest registration paths.
- Audio package header/query/event inspection.
- CLIPS list/search, raw inspection, export/replace, slice/splice, retime, and preservation checks.
- UPDATE root validation, grouping, conflict classification, selected merge, SDB distinct-ID merge, rollback, and merge report.
- BakeMe staging into a coherent project tree with supported registration writers and proof output.
- CakeView communication is resolved out of Aurora production scope; Aurora Foundry is the supported Aurora-owned bake path.
- Prompt project creation now carries the project brief, prompt, target ID, editor route, shared SDB rule, package/runtime gates, and editor result list.
- The desktop bridge now reopens the prompt-created project when an editor page loads `desktop-bridge.js`, exposes `window.AuroraStudioProject`, marks the page attached, and emits `aurora-studio-project-attached`.

These statements are offline/structural unless explicitly marked owner-observed. They do not prove loader acceptance or in-game behavior.

### Important test evidence already available

- `node --test animation/tools/generate-2k26-propsprofile.test.js umbrella-app/electron/services/profile-text-editor-service.test.js` — 4 passed.
- `node --test umbrella-app/electron/services/format-inspector-service.test.js` — 13 passed.
- `node --test animation/tools/plan-2k26-update-merge.test.js` — 6 passed.
- `node --test animation/tools/bakeme-orchestrator.test.js umbrella-app/electron/services/not-tribute-service.test.js` — 3 passed.
- Audio evidence run — 6 passed.
- Aurora-owned CLIPS combined evidence — 28 passed, 0 failed.
- `node --test umbrella-app/electron/services/gamesave-service.test.js` — 11 passed, but only for the synthetic/documented TCAW-shaped container.
- Roster service/template-link tests passed in the current evidence sweep.

The broader legacy `clips-tool.test.js` has three fixture-only `ENOENT` failures because it expects the absent external file `D:\wwe 2k25 mods\extracts\Animation\animbanks\ingame\general_purpose\test_anim.clips`. Do not hide or reinterpret those failures.

## 6. Remaining parity work

Use the checklist as the source of truth. The following are still open or partial:

### Character and attire

- Safe replacement of a known wrestler ID with duplicate-ID refusal and expected-row protection is still Partial.
- Coherent prepared character/profile package association is Open.
- Tribute’s separate root-object save after CharacterMapping edits is Open. Do not substitute `Roster/CharProfileTable.jsfb` without evidence.
- Readable character naming and full game-side replacement behavior remain open.
- Full attire semantics remain open: allocator parity, render/default render, field/asset mapping, prepared-file behavior, current-version before/after proof, and game acceptance.

### Attributes, profiles, entrance, and presentation

- Full attribute behavior/rating parity is open.
- Typed transfer between save and Default data is open.
- Advanced entrance profile editor is open: camera, lighting, ADefs, event IDs, forced GFX, manager/multi-person/alternate-attire overrides.
- Full MovieDataTable/GFX behavior and game confirmation are open.

### Arenas, props, and effects

- Full arena/stage/thumbnail/announcer/commentary/hash/behavior controls are open.
- Prop profile model/catalog import and 3D preview are open.
- Real Arena Props verification is open.
- Legacy show-asset locator conversion and arena/model/light mapping are open.
- The current arena scene inspector is read-only; do not describe it as a full editor.

### Audio

- Automatic Tribute-specific slot allocation/limit behavior is open.
- Ring-announcer choice registration is open.
- Extended audio slot registration for belts, teams, hometowns, entrance voiceovers, moves, taunts, and props is open.

### CLIPS

- Semantic bone, shape-key, and keyframe editing is open.
- One-actor/two-actor interactive preview is open.
- Broader Tribute rebuild/splice workflow beyond the tested ordered-slice operation is open.

### Save/WGE

- Actual Steam Cloud WGE file reading is open. The current TCAW/WGE-shaped service is an experimental container and is not proof of actual Steam Cloud support.
- Typed CAW, attire, moveset, entrance/victory, team, and Universe save edits are open.
- Reload/game verification is open.

## 7. Prompt-to-editor workflow currently implemented

The prompt workflow is in `active-studio-workflow.js`.

It currently:

1. Collects a design brief.
2. Builds a prompt and checklist.
3. Maps the workflow to an editor route.
4. Saves a project JSON into the selected project folder.
5. Records the target wrestler ID when applicable.
6. Records the one shared SDB path and separate evidence gates.
7. Opens the matching editor route.
8. Stores the project handoff in `sessionStorage`.
9. Lets `desktop-bridge.js` reopen the project context on the next editor page.

The active project record has `workflow.editor_results`, `package_verification`, and `game_verification`. Existing `recordStudioEditorSave()` updates this record for operations that already call it. The next integration task is to audit every editor save operation and attach it to this record without falsely claiming that every editor is already covered.

Relevant implementation paths:

- `umbrella-app/app/assets/js/active-studio-workflow.js`
- `umbrella-app/app/assets/js/desktop-bridge.js`
- `umbrella-app/electron/preload.js`
- `umbrella-app/electron/main.js`
- `umbrella-app/electron/services/roster-editor-service.js`
- `umbrella-app/electron/services/entry-studio-service.js`
- `umbrella-app/electron/services/profile-text-editor-service.js`
- `umbrella-app/electron/services/audio-studio-service.js`
- `umbrella-app/electron/services/universe-profile-service.js`
- `umbrella-app/electron/services/mod-manifest-manager.js`

## 8. Required next execution sequence

Do not begin with a broad rewrite.

1. Read this handoff, `AGENTS.md`, the full current parity checklist, the relevant current-state ledger entries, and the exact service/test files for the selected operation.
2. Search prior project knowledge before each new investigation:

   ```powershell
   node scripts/repo-knowledge/aurora-project-history-search.js "<game/version> <operation> <candidate> <prior result>"
   ```

   Use `--all` only when source-code search is necessary. Record the query and useful hits in the ledger.

3. Audit editor save routes for prompt-context recording. Start with:

   ```powershell
   rg -n "recordStudioEditorSave|saveCopy|save[A-Z]|apply[A-Z]|write[A-Z]|build\(" umbrella-app/electron/main.js umbrella-app/electron/services umbrella-app/app/assets/js
   ```

4. Choose one concrete editor with an existing service and tests. Wire its save result into the active project record, preserving existing standalone use when no prompt project is attached.
5. Add or update focused tests for:
   - no active project: existing behavior unchanged;
   - active project: operation receipt appended;
   - changed files/hashes/backup or receipt retained;
   - package and runtime flags remain false after a new editor change;
   - shared SDB path remains singular.
6. Run the focused tests and `node --check` on every changed JavaScript file.
7. Update the checklist only if the evidence changes the operation’s status. Do not close a broad Partial target because one sub-operation passed.
8. Append one ledger entry with commands, result, evidence path, unresolved boundary, and next action.

## 9. Correct way to report status

Use this format:

```text
Operation:
Aurora route:
Service/writer:
Changed files:
Evidence:
Tests:
Offline result:
Runtime result: not run / owner-observed only
What remains unresolved:
Checklist change:
Ledger entry:
Next step (owner):
```

Never report “feature parity complete” unless every confirmed checklist operation has evidence at the required scope. “Implemented,” “offline verified,” “package verified,” “loader accepted,” and “owner-observed in game” are different statuses.

## 10. Explicit non-goals and forbidden shortcuts

- Do not replace the parity task with a documentation-only rewrite.
- Do not mark a feature active merely because a card or route exists.
- Do not call a structural JSFB parser a semantic editor.
- Do not call a generated `.propsprofile` a working game prop placement.
- Do not call a package hash or CAK extraction loader acceptance.
- Do not substitute the experimental TCAW/WGE-shaped save container for actual Steam Cloud WGE.
- Do not claim Tribute parity from Tribute static IL alone.
- Do not recreate private research files in the public repository.
- Do not use a second SDB to make a test easier.
- Do not stage or launch the game.

## 11. Handoff acceptance

This handoff is acceptable only if the next worker can begin from the paths above, reproduce the cited focused tests, see the current Partial/Open boundaries, and leave an auditable ledger entry after each change. The parity objective remains active and incomplete.

**Next step (owner):** Start with the prompt-context save-receipt audit described in section 8, then continue through the remaining Partial/Open checklist items without publishing or launching the game.
