# COMPREHENSIVE CODE REVIEW - ALL CODE AND NOTES

**Date:** 2026-11-04 (America/New_York)
**Base:** C:\nt100-codebasemain
**Method:** Every file read in full (up to 10MB). Syntax checks (node --check, py_compile). Import/path/TODO/hardcoded-path analysis. Function/class/import counts.
**Total files reviewed:** 1693

## Summary by Verdict

| Verdict | Count | % |
|---|---|---|
| GOOD | 1285 | 75.9% |
| GOOD-WITH-FIXES | 175 | 10.3% |
| ORPHANED | 103 | 6.1% |
| BROKEN | 82 | 4.8% |
| STALE-DOC | 27 | 1.6% |
| DEAD | 21 | 1.2% |
| **Total** | **1693** | **100%** |

## Summary by Directory

| Directory | Files | GOOD | GWF | BROKEN | DEAD | ORPHANED | STALE-DOC |
|---|---|---|---|---|---|---|---|
| .github/workflows | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| 100-not-tribute/Aurora-Forge-2K19-PAC-Tools | 9 | 9 | 0 | 0 | 0 | 0 | 0 |
| 100-not-tribute/Aurora-Forge-Custom-Music-Loader | 24 | 21 | 3 | 0 | 0 | 0 | 0 |
| 100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25 | 23 | 20 | 3 | 0 | 0 | 0 | 0 |
| 100-not-tribute/Aurora-Forge-DDS-Converter | 29 | 29 | 0 | 0 | 0 | 0 | 0 |
| 100-not-tribute/README.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| 100-not-tribute/entry-studio | 4 | 3 | 0 | 1 | 0 | 0 | 0 |
| AGENTS.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| BUILD-CURRENT.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| CODE-REVIEW-2026-11-04/EXHAUSTIVE-REVIEW-ALL-CODE-AND-NOTES.md | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| CODE-REVIEW-2026-11-04/MASTER-REPORT.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/analyze-all.py | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/animation.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/full-analysis.json | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| CODE-REVIEW-2026-11-04/full-inventory.json | 1 | 0 | 0 | 0 | 1 | 0 | 0 |
| CODE-REVIEW-2026-11-04/gen-exhaustive.py | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/gen-reports.ps1 | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/gen.py | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/legacy-notes-root.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/loaders-cak-foundry.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/orphaned-lost-tests.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/run-analysis.py | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/test.py | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| CODE-REVIEW-2026-11-04/umbrella-app.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| PUBLISHING.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| README.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| Start AuroraForge.cmd | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| VERSION-HISTORY.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-13-CURRENT.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-14-CURRENT.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/AURORA_FORGE_ACTIVE_STATE.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/AURORA_FORGE_CONVERSATION_LEDGER_2026-09-19.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| animation/CURRENT-STATUS-AND-REPOSITORY-CAPABILITIES.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/DEEPSEEK_V4_1_HANDOFF_2026-09-19.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| animation/HANDOFF_EXACT_POINT_2026-09-10.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/PIPELINE_ARCHITECTURE.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| animation/README.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| animation/app | 9 | 8 | 1 | 0 | 0 | 0 | 0 |
| animation/blender_addon | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| animation/config | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| animation/convert-19-to-20.cmd | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| animation/docs | 5 | 2 | 2 | 1 | 0 | 0 | 0 |
| animation/knowledge.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| animation/notes | 36 | 6 | 3 | 27 | 0 | 0 | 0 |
| animation/scripts | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| animation/tools | 534 | 450 | 24 | 14 | 13 | 33 | 0 |
| animation/workflows | 85 | 70 | 14 | 0 | 1 | 0 | 0 |
| cak-foundry/.git.embedded-backup | 20 | 16 | 3 | 0 | 1 | 0 | 0 |
| cak-foundry/README.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| cak-foundry/app | 16 | 13 | 2 | 0 | 1 | 0 | 0 |
| cak-foundry/docs | 16 | 6 | 4 | 0 | 0 | 0 | 6 |
| cak-foundry/electron | 27 | 27 | 0 | 0 | 0 | 0 | 0 |
| cak-foundry/entitlements | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| cak-foundry/mod-coverage-reports | 16 | 8 | 8 | 0 | 0 | 0 | 0 |
| cak-foundry/package-lock.json | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| cak-foundry/package.json | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| cak-foundry/scripts | 11 | 10 | 1 | 0 | 0 | 0 | 0 |
| cak-foundry/third_party | 36 | 30 | 5 | 0 | 1 | 0 | 0 |
| cak-foundry/tools | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| examples/MyGM-StartingCash-50M | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| loaders/Aurora-Forge-CAK-Mod-Loader | 36 | 27 | 9 | 0 | 0 | 0 | 0 |
| loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25 | 46 | 36 | 10 | 0 | 0 | 0 | 0 |
| loaders/Secure-DataCtrlLink-WWE2K25 | 59 | 46 | 13 | 0 | 0 | 0 | 0 |
| loaders/Secure-DataCtrlLink-WWE2K26 | 81 | 55 | 15 | 0 | 0 | 11 | 0 |
| research/AUDIO-STUDIO-PLAN.md | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| research/WWE-2K26-JSFB-INVENTORY.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| research/ghidra-nativeaot | 13 | 9 | 1 | 3 | 0 | 0 | 0 |
| scripts/activate-consolidated-animation.py | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| scripts/compile-project-reference.py | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| scripts/consolidate-workspaces.py | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| scripts/finalize-consolidation-docs.py | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| scripts/release | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| scripts/repo-knowledge | 6 | 3 | 0 | 2 | 0 | 1 | 0 |
| scripts/verify-consolidated-workflow.py | 1 | 0 | 0 | 1 | 0 | 0 | 0 |
| tools/SaveMemoryProbe | 2 | 0 | 0 | 0 | 0 | 2 | 0 |
| tracked-code-files.json | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| tutorials/README.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/AuroraForge.cmd | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| umbrella-app/BUILDING.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/CAK_FOUNDRY_RELEASE_NOTES_1.7.5.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/FAQ.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/INSTALLATION_AND_ROLLBACK.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/INSTALLER.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| umbrella-app/LICENSE-GPL-3.0.txt | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/PUBLIC_POSTS_2.1.md | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| umbrella-app/PUBLIC_POSTS_CAK_FOUNDRY_v1.7.5.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/PUBLIC_POSTS_v1.7.5.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/README.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/RELEASE_NOTES_1.6.0_RC1.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_1.7.5.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_1.7_MAJOR_RC1.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.0.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.10.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.11.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.12.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.13.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.14.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.2.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.3.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.4.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.5.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.6.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.7.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.8.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.9.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.a.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_2.1.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_3.0.1.md | 1 | 0 | 0 | 0 | 0 | 0 | 1 |
| umbrella-app/RELEASE_NOTES_3.0.2.md | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| umbrella-app/RELEASE_VERIFICATION_v1.7.5.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/VERSION-HISTORY.md | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/_md-search | 20 | 1 | 0 | 19 | 0 | 0 | 0 |
| umbrella-app/app | 255 | 206 | 38 | 1 | 1 | 9 | 0 |
| umbrella-app/docs | 21 | 5 | 4 | 0 | 0 | 12 | 0 |
| umbrella-app/electron | 57 | 39 | 1 | 1 | 0 | 16 | 0 |
| umbrella-app/electron-builder.config.cjs | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/electron-builder.yml | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/installer | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/launch-forge.bat | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/package-lock.json | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| umbrella-app/package.json | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/patches | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/scripts | 69 | 64 | 2 | 0 | 0 | 3 | 0 |
| umbrella-app/tools | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| umbrella-app/website | 11 | 11 | 0 | 0 | 0 | 0 | 0 |

## BROKEN FILES (82 total)

- `100-not-tribute/entry-studio/server.js` (315 lines) - stale_path
- `AGENTS.md` (97 lines) - stale_path
- `animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-13-CURRENT.md` (155 lines) - stale_path
- `animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-14-CURRENT.md` (153 lines) - stale_path
- `animation/AURORA_FORGE_ACTIVE_STATE.md` (469 lines) - stale_path
- `animation/CURRENT-STATUS-AND-REPOSITORY-CAPABILITIES.md` (190 lines) - stale_path
- `animation/HANDOFF_EXACT_POINT_2026-09-10.md` (895 lines) - stale_path
- `animation/docs/REPOSITORY-VERSIONING-AUDIT-2026-09-14.md` (158 lines) - stale_path
- `animation/knowledge.md` (677 lines) - stale_path
- `animation/notes/2026-09-12-animation-converter-source-map.md` (74 lines) - stale_path
- `animation/notes/2026-09-12-direct-codec-paused-handoff.md` (42 lines) - stale_path
- `animation/notes/2026-09-12-extracted-animation-catalog-sources.md` (13 lines) - stale_path
- `animation/notes/2026-09-13-active-codec-blockers.md` (116 lines) - stale_path
- `animation/notes/2026-09-14-2k22-update-checkpoint.md` (55 lines) - stale_path
- `animation/notes/2026-09-15-offset-hypotheses-summary.json` (1658 lines) - stale_path
- `animation/notes/ACTIVE-2K20-PACKAGE-RESEARCH-LOG.md` (300 lines) - stale_path
- `animation/notes/ACTIVE-LOG-BACKUP-20260917.md` (3995 lines) - stale_path
- `animation/notes/AUDIT-2026-09-19-WORKSPACE-CODE.md` (82 lines) - stale_path
- `animation/notes/BETA1.0.0a-PATREON-PREVIEW-2026-09-19.md` (93 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-17-MOUNT-PROVEN.md` (28 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-18-2K20-SLOTS-DEAD.md` (79 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-19-2K25-DIRECT.md` (80 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-19-BETA100A-LOADER-CRASH.md` (209 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-19-CHATGPT-CODEX.md` (58 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-20-BOBNOBOB-TEST-CAK.md` (296 lines) - stale_path
- `animation/notes/HANDOFF-2026-09-20-CURRENT.md` (89 lines) - stale_path
- `animation/notes/HANDOFF-LOADER-PREWINDOW-UNSOLVED-2026-09-19.md` (63 lines) - stale_path
- `animation/notes/LOG-2K19-2K20-BRIDGE.md` (1128 lines) - stale_path
- `animation/notes/LOG-2K19-2K25-TRANSFER.md` (476 lines) - stale_path
- `animation/notes/LOG-2K20-2K22-CONVERTER.md` (547 lines) - stale_path
- `animation/notes/LOG-CAK.md` (359 lines) - stale_path
- `animation/notes/LOG-GITHUB.md` (262 lines) - stale_path
- `animation/notes/LOG-LOADER-GAMEDIR.md` (555 lines) - stale_path
- `animation/notes/LOG-SOURCES.md` (466 lines) - stale_path
- `animation/notes/LOG-TBUF-RESEARCH.md` (816 lines) - stale_path
- `animation/notes/REPO-CONTENTS-AUDIT-2026-09-20.md` (119 lines) - stale_path
- `animation/tools/amym-container.test.js` (49 lines) - stale_path
- `animation/tools/bake-2k20-textures.js` (115 lines) - stale_path
- `animation/tools/batch-2k19-to-2k20-victory-packages.test.js` (143 lines) - stale_path
- `animation/tools/build-2k19-to-2k20-victory-package.test.js` (28 lines) - stale_path
- `animation/tools/build-music-pck.js` (476 lines) - stale_path
- `animation/tools/build-wem.js` (297 lines) - stale_path
- `animation/tools/clips-codec/clips-codec.integration.test.js` (59 lines) - stale_path
- `animation/tools/clips-codec/cutscene-registry.test.js` (91 lines) - stale_path
- `animation/tools/convert-2k19-animation-to-2k25-entry.js` (400 lines) - stale_path
- `animation/tools/convert-acts22-to-anims23.test.js` (20 lines) - stale_path
- `animation/tools/convert-yanm19-to-yanm20.integration.test.js` (26 lines) - stale_path
- `animation/tools/descriptor-full-analysis.js` (191 lines) - stale_path
- `animation/tools/evd-reader.test.js` (46 lines) - stale_path
- `animation/tools/patch-acts20-yanm.test.js` (27 lines) - stale_path
- `research/AUDIO-STUDIO-PLAN.md` (90 lines) - stale_path
- `research/ghidra-nativeaot/README.md` (22 lines) - stale_path
- `research/ghidra-nativeaot/capture_bakery_v99.py` (64 lines) - stale_path
- `research/ghidra-nativeaot/scripts/DumpFunctionNeighborhood.java` (41 lines) - stale_path
- `scripts/activate-consolidated-animation.py` (75 lines) - stale_path
- `scripts/compile-project-reference.py` (220 lines) - stale_path
- `scripts/consolidate-workspaces.py` (60 lines) - stale_path
- `scripts/finalize-consolidation-docs.py` (46 lines) - stale_path
- `scripts/repo-knowledge/README.md` (24 lines) - stale_path
- `scripts/repo-knowledge/build-tool-capability-catalog.ps1` (179 lines) - stale_path
- `scripts/verify-consolidated-workflow.py` (27 lines) - stale_path
- `umbrella-app/_md-search/READ-STATUS.md` (36 lines) - stale_path
- `umbrella-app/_md-search/batch-1.txt` (59 lines) - stale_path
- `umbrella-app/_md-search/batch-2.txt` (122 lines) - stale_path
- `umbrella-app/_md-search/batch-3.txt` (77 lines) - stale_path
- `umbrella-app/_md-search/batch-4.txt` (53 lines) - stale_path
- `umbrella-app/_md-search/batch-5.txt` (77 lines) - stale_path
- `umbrella-app/_md-search/batch-6.txt` (12 lines) - stale_path
- `umbrella-app/_md-search/batch-7.txt` (54 lines) - stale_path
- `umbrella-app/_md-search/batch-8.txt` (73 lines) - stale_path
- `umbrella-app/_md-search/compile-master.js` (93 lines) - stale_path
- `umbrella-app/_md-search/mdsearch.js` (175 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-1.md` (287 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-2.md` (318 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-3.md` (245 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-4.md` (225 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-5.md` (315 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-6.md` (218 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-7.md` (327 lines) - stale_path
- `umbrella-app/_md-search/notes-batch-8.md` (356 lines) - stale_path
- `umbrella-app/app/data/wwe2k26-modding-facts.json` (110 lines) - stale_path
- `umbrella-app/electron/services/entry-studio-service.js` (427 lines) - stale_path

## DEAD FILES (21 total)

- `CODE-REVIEW-2026-11-04/EXHAUSTIVE-REVIEW-ALL-CODE-AND-NOTES.md` (0 lines) - empty
- `CODE-REVIEW-2026-11-04/full-analysis.json` (0 lines) - empty
- `CODE-REVIEW-2026-11-04/full-inventory.json` (0 lines) - empty
- `animation/tools/build-facial-chunk-map.js` (1 lines) - stub
- `animation/tools/build-facial-consumer-dictionary-v3.js` (1 lines) - stub
- `animation/tools/cas-jaw-context.js` (1 lines) - stub
- `animation/tools/clips-controlled-diff.test.js` (3 lines) - stub
- `animation/tools/decode-cas-group38.js` (1 lines) - stub
- `animation/tools/decode-cas-group90.js` (1 lines) - stub
- `animation/tools/dump-cas-jaw-record.js` (1 lines) - stub
- `animation/tools/dump-native-group38-keys.js` (1 lines) - stub
- `animation/tools/inspect-cac-facial.js` (1 lines) - stub
- `animation/tools/inspect-cas-jaw.js` (1 lines) - stub
- `animation/tools/inspect-native-facial-record.js` (1 lines) - stub
- `animation/tools/test-facial-key-hashes.js` (1 lines) - stub
- `animation/tools/verify-facial-index-order.js` (1 lines) - stub
- `animation/workflows/victory-6100-2k19/camera-follow-rigid-root-20261025/verify-bakeme-diff.js` (3 lines) - stub
- `cak-foundry/.git.embedded-backup/objects/pack/pack-238d6b94349a65768c0974e6d879e2515903594e.pack` (0 lines) - empty
- `cak-foundry/app/data/cak-known-paths.json` (0 lines) - empty
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeFileHeaderSection.cs` (3 lines) - stub
- `umbrella-app/app/data/cak-known-paths.json` (0 lines) - empty

## STALE-DOC FILES (27 total)

- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.6c.md` (24 lines) - release_notes
- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.7.md` (37 lines) - release_notes
- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.8.md` (27 lines) - release_notes
- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.a.md` (5 lines) - release_notes
- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.b.md` (7 lines) - release_notes
- `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.md` (15 lines) - release_notes
- `umbrella-app/CAK_FOUNDRY_RELEASE_NOTES_1.7.5.md` (56 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_1.6.0_RC1.md` (40 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_1.7.5.md` (42 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_1.7_MAJOR_RC1.md` (32 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.0.md` (33 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.10.md` (37 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.11.md` (32 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.12.md` (34 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.13.md` (34 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.14.md` (47 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.2.md` (34 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.3.md` (34 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.4.md` (39 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.5.md` (27 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.6.md` (28 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.7.md` (31 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.8.md` (32 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.9.md` (27 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.a.md` (28 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_2.1.md` (27 lines) - release_notes
- `umbrella-app/RELEASE_NOTES_3.0.1.md` (41 lines) - release_notes

## GOOD-WITH-FIXES FILES (175 total)

- `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/BUGS-AND-FIXES.md` (16 lines) - todo
- `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` (157 lines) - todo
- `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/scripts/package-release.ps1` (22 lines) - todo
- `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/BUGS-AND-FIXES.md` (16 lines) - todo
- `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` (157 lines) - todo
- `100-not-tribute/Aurora-Forge-Custom-Music-Loader/scripts/package-release.ps1` (21 lines) - todo
- `animation/AURORA_FORGE_CONVERSATION_LEDGER_2026-09-19.md` (68 lines) - todo
- `animation/README.md` (162 lines) - hardcoded_path
- `animation/app/package-lock.json` (4050 lines) - todo
- `animation/docs/2K19-TO-2K20-CONVERTER-TUTORIAL.md` (202 lines) - hardcoded_path
- `animation/docs/DISCORD-2K19-TO-2K20-CONVERTER-MULTIPOST.md` (233 lines) - hardcoded_path
- `animation/notes/2026-09-12-wwe2k-mdl-source-audit.md` (72 lines) - hardcoded_path
- `animation/notes/LOG-CONVERSATIONS.md` (61 lines) - todo
- `animation/notes/REPO-FUNCTION-INVENTORY.md` (1237 lines) - todo
- `animation/scripts/stage-public-tools.js` (121 lines) - hardcoded_path
- `animation/tools/aurora-converter.js` (28 lines) - hardcoded_path
- `animation/tools/batch-2k19-to-2k20-victory-packages.js` (228 lines) - hardcoded_path
- `animation/tools/build-2k19-to-2k25-replace-cak.js` (116 lines) - hardcoded_path
- `animation/tools/capture-victory-join-final.ps1` (57 lines) - hardcoded_path
- `animation/tools/capture-victory-join-run.ps1` (125 lines) - hardcoded_path
- `animation/tools/configure-wwe2k26-local-dumps.ps1` (73 lines) - hardcoded_path
- `animation/tools/convert-2k19-library-to-2k25-entries.js` (280 lines) - hardcoded_path
- `animation/tools/extract-2k19-game.py` (226 lines) - todo
- `animation/tools/opencode-shared-mailbox.js` (184 lines) - hardcoded_path
- `animation/tools/read-runtime-camera-registry.ps1` (279 lines) - todo
- `animation/tools/read-runtime-victory-setplace-join.SCHEMA-NOTES.md` (251 lines) - todo
- `animation/tools/read-runtime-victory-setplace-join.ps1` (3269 lines) - todo
- `animation/tools/rebase-root-per-frame.js` (231 lines) - todo
- `animation/tools/renumber_2k26_library.js` (207 lines) - hardcoded_path
- `animation/tools/runtime-trace/analyze-victory-registry-consumers.ps1` (61 lines) - hardcoded_path
- `animation/tools/runtime-trace/disasm-280b037.txt` (136 lines) - hardcoded_path
- `animation/tools/runtime-trace/disasm-2816570.txt` (131 lines) - hardcoded_path
- `animation/tools/runtime-trace/windbg-camera-attach.wds` (5 lines) - hardcoded_path
- `animation/tools/runtime-trace/wwe2k26-camera-trace.cpp` (36 lines) - todo
- `animation/tools/scan-275-2k20.py` (20 lines) - hardcoded_path
- `animation/tools/scan-exe-facial-offsets.py` (7 lines) - hardcoded_path
- `animation/tools/scan-tribute-facial-strings.py` (8 lines) - hardcoded_path
- `animation/tools/sdb-name.js` (53 lines) - hardcoded_path
- `animation/tools/tbuf-corpus-continuity-report.js` (166 lines) - todo
- `animation/workflows/entrance-2k19-to-2k26-20261023/assemble-three-entrances.js` (210 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dis_game.py` (21 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dis_tribute.py` (61 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dump_xpdata_strings.py` (8 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/find_game_strings.py` (15 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/find_strings.py` (10 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/game_rva_refs.py` (17 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/game_string_ptr.py` (27 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/il_dump.py` (102 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/meta_methods.py` (18 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/pe_info.py` (29 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/decode-all-payloads-v2.ps1` (157 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/decode-all-payloads.ps1` (83 lines) - hardcoded_path
- `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/enum-oodle-exports.ps1` (44 lines) - hardcoded_path
- `cak-foundry/.git.embedded-backup/hooks/fsmonitor-watchman.sample` (168 lines) - todo
- `cak-foundry/.git.embedded-backup/hooks/pre-rebase.sample` (169 lines) - hardcoded_path
- `cak-foundry/.git.embedded-backup/hooks/sendemail-validate.sample` (77 lines) - todo
- `cak-foundry/README.md` (42 lines) - todo
- `cak-foundry/app/data/loader-releases/wwe2k25-v123/AuroraForge.CAKModLoader.ftrib` (33871 lines) - todo
- `cak-foundry/app/tools/cak-v93/FTribTool.deps.json` (1186 lines) - todo
- `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.6c_BUG_REPORT.md` (39 lines) - todo
- `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.7_BUG_REPORT.md` (104 lines) - todo
- `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.8_BUG_REPORT.md` (20 lines) - todo
- `cak-foundry/docs/SOURCE-SEPARATION-BUGS-AND-FIXES.md` (20 lines) - todo
- `cak-foundry/mod-coverage-reports/analyze-20260930-025122/report.html` (42 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-025238/report.html` (387 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-025559/report.html` (558 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-025642/report.html` (378 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-025759/report.html` (360 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-025955/report.html` (8117 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-030119/report.html` (890 lines) - hardcoded_path
- `cak-foundry/mod-coverage-reports/analyze-20260930-030310/report.html` (1394 lines) - hardcoded_path
- `cak-foundry/package-lock.json` (175 lines) - todo
- `cak-foundry/scripts/build-portable-windows.js` (95 lines) - todo
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeFileBuilder.cs` (868 lines) - todo
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeRegistryFile.cs` (937 lines) - todo
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/AnimProjectBin.cs` (433 lines) - todo
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/TextureMeta.cs` (280 lines) - todo
- `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Hashing/UnkHash.cs` (63 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/BUGS-AND-FIXES.md` (49 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/CHANGED-CONTENT-OVERRIDE-TEST.md` (83 lines) - hardcoded_path
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/scripts/package-release.ps1` (22 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/LICENSE.txt` (82 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/buffer.c` (313 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/hde64.c` (336 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/hde64.h` (113 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/table64.h` (75 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/trampoline.c` (321 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/trampoline.h` (106 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/docs/BUGS-AND-FIXES.md` (10 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/scripts/package-release.ps1` (21 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/LICENSE.txt` (82 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/buffer.c` (313 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/hde64.c` (336 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/hde64.h` (113 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/table64.h` (75 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/trampoline.c` (321 lines) - todo
- `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/trampoline.h` (106 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/docs/BUGS-AND-FIXES-1.0.02.md` (11 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/docs/BUGS-AND-FIXES-1.7.7.md` (24 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` (153 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/scripts/Invoke-WWE2K25ProfileProbe.ps1` (67 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K25/scripts/package-release.ps1` (93 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/src/plugins/mod_loader/mod_loader.cpp` (421 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/LICENSE.txt` (82 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/buffer.c` (313 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/hde64.c` (336 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/hde64.h` (113 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/table64.h` (75 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/trampoline.c` (321 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/trampoline.h` (106 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/docs/BUGS-AND-FIXES-1.7.7.md` (24 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/docs/CURRENT-STEAM-2026-09-25-STATUS.md` (103 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K26/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` (153 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/package-release.ps1` (93 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/set-loader-test-mode.ps1` (51 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-current-test-pair.ps1` (87 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-single-pass-test.ps1` (56 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-version-independent-update.ps1` (92 lines) - hardcoded_path
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/LICENSE.txt` (82 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/buffer.c` (313 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/hde64.c` (336 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/hde64.h` (113 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/table64.h` (75 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/trampoline.c` (321 lines) - todo
- `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/trampoline.h` (106 lines) - todo
- `research/WWE-2K26-JSFB-INVENTORY.md` (155 lines) - hardcoded_path
- `research/ghidra-nativeaot/ghidra_scripts/AuditReport.java` (80 lines) - todo
- `umbrella-app/INSTALLER.md` (42 lines) - hardcoded_path
- `umbrella-app/PUBLIC_POSTS_2.1.md` (138 lines) - todo
- `umbrella-app/app/assets/js/face-texture-studio.js` (1079 lines) - todo
- `umbrella-app/app/assets/js/lmask-idea-library.js` (293 lines) - todo
- `umbrella-app/app/assets/js/lmask-project-studio.js` (1039 lines) - todo
- `umbrella-app/app/assets/js/lmask-prompt-compiler.js` (512 lines) - todo
- `umbrella-app/app/assets/js/main.js` (843 lines) - todo
- `umbrella-app/app/assets/vendor/three/OBJLoader.js` (955 lines) - todo
- `umbrella-app/app/assets/vendor/three/three.module.min.js` (6 lines) - todo
- `umbrella-app/app/data/audio/MusicList.jsfb` (1556 lines) - todo
- `umbrella-app/app/face-texture-studio.html` (283 lines) - todo
- `umbrella-app/app/faq.html` (74 lines) - todo
- `umbrella-app/app/ideas/lmask/default_design_ideas.json` (407 lines) - todo
- `umbrella-app/app/luchador-mask-generator.html` (222 lines) - todo
- `umbrella-app/app/profiles/lmask/custom_profile_example.json` (237 lines) - todo
- `umbrella-app/app/profiles/lmask/generic_hood_wrap_v1.json` (236 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Animation/Victory/100.clips` (16666 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Audio/MusicList.jsfb` (1432 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Hide/HideCtrlData.hidelink.jsfb` (149513 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/MoveData/CAMMoveData.jsfb` (50050 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair.hkt` (203 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair_b.hkt` (145 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair_o.hkt` (130 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9410_ringbell/havok/Tray.hkt` (171 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_01.hkt` (211 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_02.hkt` (211 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_03.hkt` (259 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9412_MamaRhodesBelt/havok/Default.hkt` (374 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9413_IvarShieldWeapon/havok/Lid.hkt` (240 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/havok/Bat.hkt` (106 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/havok/Bat_v2019.hkt` (106 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9415_Tazer/havok/Tazer.hkt` (106 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9416_Sword/havok/hammer.hkt` (135 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ARA.sdb` (281544 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ENG.sdb` (209143 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/FRA.sdb` (230073 lines) - todo
- `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/GER.sdb` (228442 lines) - hardcoded_path
- `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ITA.sdb` (215581 lines) - todo
- `umbrella-app/app/tools/cak-v93/FTribTool.deps.json` (1186 lines) - todo
- `umbrella-app/app/tools/wwe2k25-loader/plugins/AuroraForge.CAKModLoader.ftrib` (33871 lines) - todo
- `umbrella-app/docs/AURORA-FORGE-CAPABILITY-MAP.md` (86 lines) - todo
- `umbrella-app/docs/CURRENT-WWE2K26-LOADER-STATUS-2026-09-26.md` (107 lines) - todo
- `umbrella-app/docs/PUBLIC_LAUNCH_KIT_BETA2.md` (163 lines) - todo
- `umbrella-app/docs/not-tribute/CAPABILITY-AUDIT-2K26.md` (78 lines) - hardcoded_path
- `umbrella-app/electron/services/update-service.js` (164 lines) - todo
- `umbrella-app/package-lock.json` (4047 lines) - todo
- `umbrella-app/scripts/analyze-cak20-format.js` (170 lines) - todo
- `umbrella-app/scripts/verify-packaged-workbench.js` (64 lines) - todo

## ORPHANED FILES (103 total)

- `CODE-REVIEW-2026-11-04/MASTER-REPORT.md` (141 lines) - untracked
- `CODE-REVIEW-2026-11-04/analyze-all.py` (89 lines) - untracked
- `CODE-REVIEW-2026-11-04/animation.md` (808 lines) - untracked
- `CODE-REVIEW-2026-11-04/gen-exhaustive.py` (57 lines) - untracked
- `CODE-REVIEW-2026-11-04/gen-reports.ps1` (228 lines) - untracked
- `CODE-REVIEW-2026-11-04/gen.py` (178 lines) - untracked
- `CODE-REVIEW-2026-11-04/legacy-notes-root.md` (326 lines) - untracked
- `CODE-REVIEW-2026-11-04/loaders-cak-foundry.md` (542 lines) - untracked
- `CODE-REVIEW-2026-11-04/orphaned-lost-tests.md` (366 lines) - untracked
- `CODE-REVIEW-2026-11-04/run-analysis.py` (78 lines) - untracked
- `CODE-REVIEW-2026-11-04/test.py` (5 lines) - untracked
- `CODE-REVIEW-2026-11-04/umbrella-app.md` (940 lines) - untracked
- `Start AuroraForge.cmd` (4 lines) - untracked
- `animation/tools/append_2k26_arena_entry.js` (108 lines) - untracked
- `animation/tools/arena-scene/scene-report.js` (162 lines) - untracked
- `animation/tools/arena-scene/scene-report.test.js` (164 lines) - untracked
- `animation/tools/audio-query-reader.js` (531 lines) - untracked
- `animation/tools/audio-query-reader.test.js` (160 lines) - untracked
- `animation/tools/aurora-formats/gamesave.js` (261 lines) - untracked
- `animation/tools/aurora-formats/gamesave.test.js` (94 lines) - untracked
- `animation/tools/aurora-formats/inst.js` (185 lines) - untracked
- `animation/tools/aurora-formats/inst.test.js` (186 lines) - untracked
- `animation/tools/aurora-formats/particle-set.js` (105 lines) - untracked
- `animation/tools/aurora-formats/particle-set.test.js` (59 lines) - untracked
- `animation/tools/aurora-formats/propmaps.js` (124 lines) - untracked
- `animation/tools/aurora-formats/propmaps.test.js` (72 lines) - untracked
- `animation/tools/cutscene-package-view.js` (205 lines) - untracked
- `animation/tools/cutscene-package-view.test.js` (148 lines) - untracked
- `animation/tools/diff-arena-scene.js` (124 lines) - untracked
- `animation/tools/diff-arena-scene.test.js` (64 lines) - untracked
- `animation/tools/diff-jsfb-tables.js` (307 lines) - untracked
- `animation/tools/diff-jsfb-tables.test.js` (204 lines) - untracked
- `animation/tools/gameobjects-placement-patch.js` (103 lines) - untracked
- `animation/tools/hkt-inspect-constraints.py` (100 lines) - untracked
- `animation/tools/hkt-inspect.py` (146 lines) - untracked
- `animation/tools/moveset25-inspect.js` (208 lines) - untracked
- `animation/tools/moveset25-inspect.test.js` (134 lines) - untracked
- `animation/tools/prop-dependency-check.js` (123 lines) - untracked
- `animation/tools/prop-dependency-check.test.js` (85 lines) - untracked
- `animation/tools/runtime-addon-report.js` (189 lines) - untracked
- `animation/tools/runtime-addon-report.test.js` (126 lines) - untracked
- `animation/tools/runtime-signature-survey.js` (342 lines) - untracked
- `animation/tools/runtime-signature-survey.test.js` (165 lines) - untracked
- `animation/tools/runtime-signatures/wwe2k26.json` (196 lines) - untracked
- `animation/tools/ycl-inspect.js` (211 lines) - untracked
- `animation/tools/ycl-inspect.test.js` (174 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/docs/ENTRANCE-60FPS.md` (60 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-waves-probe-pair.ps1` (77 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/entrance_60fps/entrance_60fps.cpp` (121 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/notice_overlay/notice_overlay.cpp` (687 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/qol_skip/qol_skip.cpp` (161 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/waves_water/waves_water.cpp` (480 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/dlp_inventory.cpp` (360 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/dlp_inventory.hpp` (53 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/fps_patch.hpp` (44 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/tests/dlp_inventory_tests.cpp` (198 lines) - untracked
- `loaders/Secure-DataCtrlLink-WWE2K26/tests/fps_patch_tests.cpp` (36 lines) - untracked
- `scripts/repo-knowledge/parse-session-export.js` (114 lines) - untracked
- `tools/SaveMemoryProbe/AuroraSaveMemoryProbe.csproj` (13 lines) - untracked
- `tools/SaveMemoryProbe/Program.cs` (284 lines) - untracked
- `tracked-code-files.json` (1 lines) - untracked
- `umbrella-app/AuroraForge.cmd` (20 lines) - untracked
- `umbrella-app/RELEASE_NOTES_3.0.2.md` (47 lines) - untracked
- `umbrella-app/app/assets/js/clips-editor.js` (31 lines) - untracked
- `umbrella-app/app/assets/js/format-inspector.js` (185 lines) - untracked
- `umbrella-app/app/assets/js/profile-placement-view.js` (143 lines) - untracked
- `umbrella-app/app/assets/js/profile-text-editor.js` (67 lines) - untracked
- `umbrella-app/app/assets/js/save-browser.js` (126 lines) - untracked
- `umbrella-app/app/clips-editor.html` (60 lines) - untracked
- `umbrella-app/app/format-inspector.html` (72 lines) - untracked
- `umbrella-app/app/profile-text-editor.html` (41 lines) - untracked
- `umbrella-app/app/save-browser.html` (35 lines) - untracked
- `umbrella-app/docs/OWNER-KEY.md` (120 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md` (99 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md` (163 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-COMPATIBILITY-MAP.md` (201 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-IMPLEMENTATION-PLAN.md` (356 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-INVENTORY.md` (91 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md` (103 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` (72 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md` (131 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md` (187 lines) - untracked
- `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-YCL-EVIDENCE.md` (85 lines) - untracked
- `umbrella-app/docs/not-tribute/SAVE-EDITING-MEMORY-MODEL.md` (95 lines) - untracked
- `umbrella-app/electron/access-start.js` (88 lines) - untracked
- `umbrella-app/electron/access-start.test.js` (74 lines) - untracked
- `umbrella-app/electron/main-access.integration.test.js` (156 lines) - untracked
- `umbrella-app/electron/owner-key.js` (282 lines) - untracked
- `umbrella-app/electron/owner-key.test.js` (301 lines) - untracked
- `umbrella-app/electron/services/animation-package-analyzer.js` (183 lines) - untracked
- `umbrella-app/electron/services/animation-package-analyzer.test.js` (115 lines) - untracked
- `umbrella-app/electron/services/audio-studio-service.test.js` (141 lines) - untracked
- `umbrella-app/electron/services/clips-editor-service.js` (141 lines) - untracked
- `umbrella-app/electron/services/clips-editor-service.test.js` (61 lines) - untracked
- `umbrella-app/electron/services/format-inspector-service.js` (166 lines) - untracked
- `umbrella-app/electron/services/format-inspector-service.test.js` (192 lines) - untracked
- `umbrella-app/electron/services/gamesave-service.js` (230 lines) - untracked
- `umbrella-app/electron/services/gamesave-service.test.js` (154 lines) - untracked
- `umbrella-app/electron/services/profile-text-editor-service.js` (47 lines) - untracked
- `umbrella-app/electron/services/profile-text-editor-service.test.js` (40 lines) - untracked
- `umbrella-app/scripts/build-save-browser-page.py` (39 lines) - untracked
- `umbrella-app/scripts/caa-save-detector.js` (118 lines) - untracked
- `umbrella-app/scripts/owner-key.js` (203 lines) - untracked

## ALL FILES - COMPLETE LIST

| Path | Lines | Tracked | Verdict | Reasons |
|---|---|---|---|---|
| `.github/workflows/build.yml` | 22 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/README.md` | 29 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/package.json` | 1 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/analyze_2k19_menu_templates.js` | 46 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/decode_2k19_menu_payloads.js` | 41 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/extract_2k19_archive_entries.js` | 23 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/extract_2k19_pac.py` | 209 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/inspect_2k19_archive.js` | 17 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/inspect_2k19_shdc.py` | 68 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/tools/parse_2k19_cae_menu.py` | 58 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/README.md` | 27 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/THIRD_PARTY_NOTICES.md` | 20 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/build.ps1` | 30 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/BUGS-AND-FIXES.md` | 16 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` | 157 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/METHODOLOGY-AND-PROVENANCE.md` | 138 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/docs/RELEASE-NOTES-1.0.01-RC1.md` | 8 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/scripts/package-release.ps1` | 22 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/core/profiles.cpp` | 52 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/core/profiles.hpp` | 19 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/plugins/music_loader/music_loader.cpp` | 166 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/bank_builder.cpp` | 375 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/bank_builder.hpp` | 22 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/runtime_config.cpp` | 99 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/src/shared/runtime_config.hpp` | 21 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/tests/bank_builder_tests.cpp` | 67 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/tests/runtime_config_tests.cpp` | 27 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/README.md` | 27 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/THIRD_PARTY_NOTICES.md` | 20 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/build.ps1` | 30 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/BUGS-AND-FIXES.md` | 16 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` | 157 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/METHODOLOGY-AND-PROVENANCE.md` | 138 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/RELEASE-NOTES-1.0.01-RC1.md` | 8 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/docs/RELEASE-NOTES-1.0.01.md` | 10 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/scripts/package-release.ps1` | 21 | YES | GOOD-WITH-FIXES | todo |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/core/profiles.cpp` | 59 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/core/profiles.hpp` | 19 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/plugins/music_loader/music_loader.cpp` | 148 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/bank_builder.cpp` | 375 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/bank_builder.hpp` | 22 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/runtime_config.cpp` | 99 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/src/shared/runtime_config.hpp` | 21 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/tests/bank_builder_tests.cpp` | 67 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-Custom-Music-Loader/tests/runtime_config_tests.cpp` | 27 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/README.md` | 29 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/assets/css/style.css` | 2797 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/assets/js/dds-converter.js` | 173 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/data/compatibility/secure-datacrtllink.json` | 38 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/dds-converter.html` | 89 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/tools/texconv/LICENSE.txt` | 21 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/app/tools/texconv/SOURCE.txt` | 14 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/archive-repackager.js` | 285 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/cak-reader.js` | 412 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/cak-v99-key.js` | 193 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/cak20-reader.js` | 240 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/helpers/secure-loader-zip.ps1` | 28 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/main.js` | 1540 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/preload.js` | 70 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/cak-collision-service.js` | 82 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/capability-registry.js` | 56 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/game-install-registry.js` | 51 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/loader-diagnostics.js` | 76 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/mod-manifest-manager.js` | 55 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/operation-journal.js` | 40 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/secure-loader-manager.js` | 84 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/services/secure-loader-release.js` | 101 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/standalone-cak-main.js` | 6 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/standalone-cak20-main.js` | 4 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/standalone-dds-main.js` | 6 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/electron/standalone-pac19-main.js` | 6 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/package.json` | 16 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/scripts/analyze-2k19-motion.js` | 205 | YES | GOOD | - |
| `100-not-tribute/Aurora-Forge-DDS-Converter/scripts/verify-dds-converter.js` | 42 | YES | GOOD | - |
| `100-not-tribute/README.md` | 33 | YES | GOOD | - |
| `100-not-tribute/entry-studio/API.md` | 40 | YES | GOOD | - |
| `100-not-tribute/entry-studio/README.md` | 31 | YES | GOOD | - |
| `100-not-tribute/entry-studio/public/index.html` | 256 | YES | GOOD | - |
| `100-not-tribute/entry-studio/server.js` | 315 | YES | BROKEN | stale_path |
| `AGENTS.md` | 97 | YES | BROKEN | stale_path |
| `BUILD-CURRENT.md` | 61 | YES | GOOD | - |
| `CODE-REVIEW-2026-11-04/EXHAUSTIVE-REVIEW-ALL-CODE-AND-NOTES.md` | 0 | NO | DEAD | empty |
| `CODE-REVIEW-2026-11-04/MASTER-REPORT.md` | 141 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/analyze-all.py` | 89 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/animation.md` | 808 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/full-analysis.json` | 0 | NO | DEAD | empty |
| `CODE-REVIEW-2026-11-04/full-inventory.json` | 0 | NO | DEAD | empty |
| `CODE-REVIEW-2026-11-04/gen-exhaustive.py` | 57 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/gen-reports.ps1` | 228 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/gen.py` | 178 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/legacy-notes-root.md` | 326 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/loaders-cak-foundry.md` | 542 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/orphaned-lost-tests.md` | 366 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/run-analysis.py` | 78 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/test.py` | 5 | NO | ORPHANED | untracked |
| `CODE-REVIEW-2026-11-04/umbrella-app.md` | 940 | NO | ORPHANED | untracked |
| `PUBLISHING.md` | 47 | YES | GOOD | - |
| `README.md` | 29 | YES | GOOD | - |
| `Start AuroraForge.cmd` | 4 | NO | ORPHANED | untracked |
| `VERSION-HISTORY.md` | 540 | YES | GOOD | - |
| `animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-13-CURRENT.md` | 155 | YES | BROKEN | stale_path |
| `animation/AURORA_FORGE_ACCOUNT_TRANSFER_HANDOFF_2026-09-14-CURRENT.md` | 153 | YES | BROKEN | stale_path |
| `animation/AURORA_FORGE_ACTIVE_STATE.md` | 469 | YES | BROKEN | stale_path |
| `animation/AURORA_FORGE_CONVERSATION_LEDGER_2026-09-19.md` | 68 | YES | GOOD-WITH-FIXES | todo |
| `animation/CURRENT-STATUS-AND-REPOSITORY-CAPABILITIES.md` | 190 | YES | BROKEN | stale_path |
| `animation/DEEPSEEK_V4_1_HANDOFF_2026-09-19.md` | 98 | YES | GOOD | - |
| `animation/HANDOFF_EXACT_POINT_2026-09-10.md` | 895 | YES | BROKEN | stale_path |
| `animation/PIPELINE_ARCHITECTURE.md` | 86 | YES | GOOD | - |
| `animation/README.md` | 162 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/app/PATREON_ACCESS.md` | 138 | YES | GOOD | - |
| `animation/app/app.js` | 570 | YES | GOOD | - |
| `animation/app/index.html` | 190 | YES | GOOD | - |
| `animation/app/main.js` | 883 | YES | GOOD | - |
| `animation/app/package-lock.json` | 4050 | YES | GOOD-WITH-FIXES | todo |
| `animation/app/package.json` | 57 | YES | GOOD | - |
| `animation/app/preload.js` | 26 | YES | GOOD | - |
| `animation/app/start-aurora-forge.cmd` | 8 | YES | GOOD | - |
| `animation/app/styles.css` | 1 | YES | GOOD | - |
| `animation/blender_addon/README.md` | 23 | YES | GOOD | - |
| `animation/blender_addon/aurora_2k19_fbx_export.py` | 29 | YES | GOOD | - |
| `animation/blender_addon/aurora_entrance_lab/__init__.py` | 190 | YES | GOOD | - |
| `animation/blender_addon/blender_smoke.py` | 20 | YES | GOOD | - |
| `animation/blender_addon/fixtures/crosswalk-smoke.json` | 8 | YES | GOOD | - |
| `animation/config/release-challenge.json` | 7 | YES | GOOD | - |
| `animation/convert-19-to-20.cmd` | 7 | YES | GOOD | - |
| `animation/docs/2K19-TO-2K20-CONVERTER-TUTORIAL.md` | 202 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/docs/BATCH-2K19-TO-2K20-VICTORY-PACKAGES.md` | 94 | YES | GOOD | - |
| `animation/docs/DISCORD-2K19-TO-2K20-CONVERTER-MULTIPOST.md` | 233 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/docs/REPOSITORY-VERSIONING-AUDIT-2026-09-14.md` | 158 | YES | BROKEN | stale_path |
| `animation/docs/VERSIONING-AUDIT-2026-09-14.md` | 70 | YES | GOOD | - |
| `animation/knowledge.md` | 677 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-11-extraction-checkpoint.md` | 21 | YES | GOOD | - |
| `animation/notes/2026-09-12-animation-converter-source-map.md` | 74 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-12-direct-codec-paused-handoff.md` | 42 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-12-extracted-animation-catalog-sources.md` | 13 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-12-wwe2k-mdl-per-file-capability-ledger.md` | 101 | YES | GOOD | - |
| `animation/notes/2026-09-12-wwe2k-mdl-source-audit.md` | 72 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/notes/2026-09-13-active-codec-blockers.md` | 116 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-14-2k22-update-checkpoint.md` | 55 | YES | BROKEN | stale_path |
| `animation/notes/2026-09-15-native-relocation-corpus.json` | 54 | YES | GOOD | - |
| `animation/notes/2026-09-15-offset-hypotheses-summary.json` | 1658 | YES | BROKEN | stale_path |
| `animation/notes/ACTIVE-2K20-PACKAGE-RESEARCH-LOG.md` | 300 | YES | BROKEN | stale_path |
| `animation/notes/ACTIVE-LOG-BACKUP-20260917.md` | 3995 | YES | BROKEN | stale_path |
| `animation/notes/AUDIT-2026-09-19-WORKSPACE-CODE.md` | 82 | YES | BROKEN | stale_path |
| `animation/notes/BETA1.0.0a-PATREON-PREVIEW-2026-09-19.md` | 93 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-17-MOUNT-PROVEN.md` | 28 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-18-2K20-SLOTS-DEAD.md` | 79 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-19-2K25-DIRECT.md` | 80 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-19-BETA100A-LOADER-CRASH.md` | 209 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-19-CHATGPT-CODEX.md` | 58 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-20-BOBNOBOB-TEST-CAK.md` | 296 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-2026-09-20-CURRENT.md` | 89 | YES | BROKEN | stale_path |
| `animation/notes/HANDOFF-LOADER-PREWINDOW-UNSOLVED-2026-09-19.md` | 63 | YES | BROKEN | stale_path |
| `animation/notes/LOG-2K19-2K20-BRIDGE.md` | 1128 | YES | BROKEN | stale_path |
| `animation/notes/LOG-2K19-2K25-TRANSFER.md` | 476 | YES | BROKEN | stale_path |
| `animation/notes/LOG-2K20-2K22-CONVERTER.md` | 547 | YES | BROKEN | stale_path |
| `animation/notes/LOG-CAK.md` | 359 | YES | BROKEN | stale_path |
| `animation/notes/LOG-CONVERSATIONS.md` | 61 | YES | GOOD-WITH-FIXES | todo |
| `animation/notes/LOG-GITHUB.md` | 262 | YES | BROKEN | stale_path |
| `animation/notes/LOG-LOADER-GAMEDIR.md` | 555 | YES | BROKEN | stale_path |
| `animation/notes/LOG-REGISTRY.md` | 25 | YES | GOOD | - |
| `animation/notes/LOG-SOURCES.md` | 466 | YES | BROKEN | stale_path |
| `animation/notes/LOG-TBUF-RESEARCH.md` | 816 | YES | BROKEN | stale_path |
| `animation/notes/LOG-TOOL-CATALOG.md` | 172 | YES | GOOD | - |
| `animation/notes/REPO-CONTENTS-AUDIT-2026-09-20.md` | 119 | YES | BROKEN | stale_path |
| `animation/notes/REPO-FUNCTION-INVENTORY.md` | 1237 | YES | GOOD-WITH-FIXES | todo |
| `animation/notes/STATUS-SUMMARY.md` | 128 | YES | GOOD | - |
| `animation/scripts/stage-public-tools.js` | 121 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/2k26-victory-pair-assets.js` | 234 | YES | GOOD | - |
| `animation/tools/2k26-victory-pair-assets.test.js` | 76 | YES | GOOD | - |
| `animation/tools/Pac19Tree/Pac19Tree.csproj` | 8 | YES | GOOD | - |
| `animation/tools/Pac19Tree/TreeProgram.cs` | 601 | YES | GOOD | - |
| `animation/tools/Pac19Tree/verify_extraction.py` | 402 | YES | GOOD | - |
| `animation/tools/adefs-container.integration.test.js` | 24 | YES | GOOD | - |
| `animation/tools/adefs-container.js` | 35 | YES | GOOD | - |
| `animation/tools/adefs-container.test.js` | 21 | YES | GOOD | - |
| `animation/tools/adefs-file.js` | 129 | YES | GOOD | - |
| `animation/tools/adefs-file.test.js` | 50 | YES | GOOD | - |
| `animation/tools/adefs-format.md` | 63 | YES | GOOD | - |
| `animation/tools/adefs-json-export.js` | 46 | YES | GOOD | - |
| `animation/tools/adefs-json-export.test.js` | 16 | YES | GOOD | - |
| `animation/tools/adefs-payload.js` | 252 | YES | GOOD | - |
| `animation/tools/adefs-payload.test.js` | 61 | YES | GOOD | - |
| `animation/tools/adefs-symbol-compare.js` | 56 | YES | GOOD | - |
| `animation/tools/adefs-symbol-compare.test.js` | 9 | YES | GOOD | - |
| `animation/tools/adefs-tool.js` | 89 | YES | GOOD | - |
| `animation/tools/adefs-tool.test.js` | 26 | YES | GOOD | - |
| `animation/tools/amym-container.js` | 56 | YES | GOOD | - |
| `animation/tools/amym-container.test.js` | 49 | YES | BROKEN | stale_path |
| `animation/tools/amym-tbuf-report.js` | 82 | YES | GOOD | - |
| `animation/tools/amym-tbuf-report.test.js` | 53 | YES | GOOD | - |
| `animation/tools/analyze-2k19-motion.js` | 205 | YES | GOOD | - |
| `animation/tools/analyze-2k26-animation-pair.js` | 53 | YES | GOOD | - |
| `animation/tools/analyze-2k26-animation-pair.test.js` | 23 | YES | GOOD | - |
| `animation/tools/analyze-arena-named-node-context.js` | 78 | YES | GOOD | - |
| `animation/tools/analyze-camera-target-bones.js` | 91 | YES | GOOD | - |
| `animation/tools/analyze-jsfb-type-marker.js` | 67 | YES | GOOD | - |
| `animation/tools/analyze-live-text-xrefs.js` | 66 | YES | GOOD | - |
| `animation/tools/analyze-ring-target-transform.js` | 78 | YES | GOOD | - |
| `animation/tools/analyze-root-coordinate-transform-by-setplace.js` | 92 | YES | GOOD | - |
| `animation/tools/analyze-root-coordinate-transform.js` | 119 | YES | GOOD | - |
| `animation/tools/analyze-setplace-root-segments.js` | 119 | YES | GOOD | - |
| `animation/tools/analyze-victory-camera-to-root.js` | 219 | YES | GOOD | - |
| `animation/tools/analyze-victory-target-skeleton-proximity.js` | 122 | YES | GOOD | - |
| `animation/tools/analyze-wwe-pe-xrefs.js` | 153 | YES | GOOD | - |
| `animation/tools/analyze_2k19_menu_templates.js` | 46 | YES | GOOD | - |
| `animation/tools/append-2k25-cammove-entry.js` | 134 | YES | GOOD | - |
| `animation/tools/append-2k25-cammove-entry.test.js` | 62 | YES | GOOD | - |
| `animation/tools/append-2k25-character-mapping-entry.js` | 104 | YES | GOOD | - |
| `animation/tools/append-2k25-character-mapping-entry.test.js` | 52 | YES | GOOD | - |
| `animation/tools/append-2k25-charmoveset-slot.js` | 283 | YES | GOOD | - |
| `animation/tools/append-2k25-charmoveset-slot.test.js` | 53 | YES | GOOD | - |
| `animation/tools/append-2k25-charprofilepro-entry.js` | 203 | YES | GOOD | - |
| `animation/tools/append-2k25-charprofilepro-entry.test.js` | 47 | YES | GOOD | - |
| `animation/tools/append-2k25-charprofiletable-entry.js` | 239 | YES | GOOD | - |
| `animation/tools/append-2k25-charprofiletable-entry.test.js` | 46 | YES | GOOD | - |
| `animation/tools/append-2k25-face-textures-entry.js` | 162 | YES | GOOD | - |
| `animation/tools/append-2k25-face-textures-entry.test.js` | 47 | YES | GOOD | - |
| `animation/tools/append-2k25-teams-entry.js` | 245 | YES | GOOD | - |
| `animation/tools/append-2k25-teams-entry.test.js` | 67 | YES | GOOD | - |
| `animation/tools/append-hide-ctrl-entry.js` | 203 | YES | GOOD | - |
| `animation/tools/append-hide-ctrl-entry.test.js` | 55 | YES | GOOD | - |
| `animation/tools/append_2k25_entrance_clone_graph.js` | 47 | YES | GOOD | - |
| `animation/tools/append_2k25_entrance_entry.js` | 110 | YES | GOOD | - |
| `animation/tools/append_2k25_entrance_preserving_graph.js` | 67 | YES | GOOD | - |
| `animation/tools/append_2k25_entrance_scalar_rows.js` | 115 | YES | GOOD | - |
| `animation/tools/append_2k25_entrance_template_entry.js` | 26 | YES | GOOD | - |
| `animation/tools/append_2k25_sdb_string.js` | 120 | YES | GOOD | - |
| `animation/tools/append_2k25_sdb_string.test.js` | 60 | YES | GOOD | - |
| `animation/tools/append_2k25_victory_clone_graph.js` | 89 | YES | GOOD | - |
| `animation/tools/append_2k25_victory_entry.js` | 144 | YES | GOOD | - |
| `animation/tools/append_2k26_arena_entry.js` | 108 | NO | ORPHANED | untracked |
| `animation/tools/append_2k26_cdef_entry.js` | 150 | YES | GOOD | - |
| `animation/tools/append_2k26_csa_entry.js` | 239 | YES | GOOD | - |
| `animation/tools/append_2k26_csa_entry.test.js` | 75 | YES | GOOD | - |
| `animation/tools/append_2k26_sdb_string.js` | 115 | YES | GOOD | - |
| `animation/tools/append_2k26_sdb_string.test.js` | 50 | YES | GOOD | - |
| `animation/tools/append_2k26_victory_entry.js` | 223 | YES | GOOD | - |
| `animation/tools/append_2k26_victory_entry.test.js` | 55 | YES | GOOD | - |
| `animation/tools/arena-scene/scene-report.js` | 162 | NO | ORPHANED | untracked |
| `animation/tools/arena-scene/scene-report.test.js` | 164 | NO | ORPHANED | untracked |
| `animation/tools/audio-query-reader.js` | 531 | NO | ORPHANED | untracked |
| `animation/tools/audio-query-reader.test.js` | 160 | NO | ORPHANED | untracked |
| `animation/tools/audit-extracted-root.js` | 95 | YES | GOOD | - |
| `animation/tools/audit-source-companion-adefs-coverage.js` | 119 | YES | GOOD | - |
| `animation/tools/audit-source-companion-adefs-coverage.test.js` | 61 | YES | GOOD | - |
| `animation/tools/aurora-converter.js` | 28 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/aurora-formats/README.md` | 73 | YES | GOOD | - |
| `animation/tools/aurora-formats/adefs.js` | 65 | YES | GOOD | - |
| `animation/tools/aurora-formats/audio.js` | 83 | YES | GOOD | - |
| `animation/tools/aurora-formats/audio.test.js` | 189 | YES | GOOD | - |
| `animation/tools/aurora-formats/aurora-format-tool.js` | 74 | YES | GOOD | - |
| `animation/tools/aurora-formats/cak.js` | 23 | YES | GOOD | - |
| `animation/tools/aurora-formats/clips.js` | 72 | YES | GOOD | - |
| `animation/tools/aurora-formats/dds-meta.js` | 66 | YES | GOOD | - |
| `animation/tools/aurora-formats/dds-meta.test.js` | 44 | YES | GOOD | - |
| `animation/tools/aurora-formats/detect.js` | 110 | YES | GOOD | - |
| `animation/tools/aurora-formats/gamesave.js` | 261 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/gamesave.test.js` | 94 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/index.js` | 21 | YES | GOOD | - |
| `animation/tools/aurora-formats/inspect.js` | 210 | YES | GOOD | - |
| `animation/tools/aurora-formats/inspect.test.js` | 53 | YES | GOOD | - |
| `animation/tools/aurora-formats/inst.js` | 185 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/inst.test.js` | 186 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/jsfb.js` | 68 | YES | GOOD | - |
| `animation/tools/aurora-formats/mtls.js` | 123 | YES | GOOD | - |
| `animation/tools/aurora-formats/mtls.test.js` | 59 | YES | GOOD | - |
| `animation/tools/aurora-formats/particle-set.js` | 105 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/particle-set.test.js` | 59 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/profile-text.js` | 252 | YES | GOOD | - |
| `animation/tools/aurora-formats/profile-text.test.js` | 116 | YES | GOOD | - |
| `animation/tools/aurora-formats/propmaps.js` | 124 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/propmaps.test.js` | 72 | NO | ORPHANED | untracked |
| `animation/tools/aurora-formats/sdb.js` | 64 | YES | GOOD | - |
| `animation/tools/aurora-formats/tcaw.js` | 214 | YES | GOOD | - |
| `animation/tools/aurora-formats/tcaw.test.js` | 52 | YES | GOOD | - |
| `animation/tools/aurora-formats/tdb.js` | 143 | YES | GOOD | - |
| `animation/tools/aurora-formats/tdb.test.js` | 77 | YES | GOOD | - |
| `animation/tools/aurora-formats/universe-profile.js` | 72 | YES | GOOD | - |
| `animation/tools/aurora-formats/universe-profile.test.js` | 31 | YES | GOOD | - |
| `animation/tools/aurora-formats/wrappers.test.js` | 71 | YES | GOOD | - |
| `animation/tools/aurora-formats/ycl.js` | 51 | YES | GOOD | - |
| `animation/tools/aurora-formats/ycl.test.js` | 23 | YES | GOOD | - |
| `animation/tools/bake-2k20-textures.js` | 115 | YES | BROKEN | stale_path |
| `animation/tools/bakeme-orchestrator.js` | 271 | YES | GOOD | - |
| `animation/tools/bakeme-orchestrator.test.js` | 88 | YES | GOOD | - |
| `animation/tools/batch-2k19-to-2k20-victory-packages.js` | 228 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/batch-2k19-to-2k20-victory-packages.test.js` | 143 | YES | BROKEN | stale_path |
| `animation/tools/build-2k19-2k26-event-handler-crosswalk.js` | 174 | YES | GOOD | - |
| `animation/tools/build-2k19-to-2k20-victory-package.js` | 179 | YES | GOOD | - |
| `animation/tools/build-2k19-to-2k20-victory-package.test.js` | 28 | YES | BROKEN | stale_path |
| `animation/tools/build-2k19-to-2k25-replace-cak.js` | 116 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/build-2k19-to-2k25-replace-clips.js` | 138 | YES | GOOD | - |
| `animation/tools/build-facial-chunk-map.js` | 1 | YES | DEAD | stub |
| `animation/tools/build-facial-consumer-dictionary-v3.js` | 1 | YES | DEAD | stub |
| `animation/tools/build-facial-consumer-reader.js` | 15 | YES | GOOD | - |
| `animation/tools/build-music-pck.js` | 476 | YES | BROKEN | stale_path |
| `animation/tools/build-source19-body-clips.js` | 99 | YES | GOOD | - |
| `animation/tools/build-source19-body-clips.test.js` | 31 | YES | GOOD | - |
| `animation/tools/build-source19-camera-clips.js` | 162 | YES | GOOD | - |
| `animation/tools/build-source19-camera-clips.test.js` | 57 | YES | GOOD | - |
| `animation/tools/build-victory-camera-follow-root.js` | 318 | YES | GOOD | - |
| `animation/tools/build-wem.js` | 297 | YES | BROKEN | stale_path |
| `animation/tools/build_2k19_2k25_victory_crosswalk.js` | 199 | YES | GOOD | - |
| `animation/tools/build_2k25_entrance_partition_map.js` | 86 | YES | GOOD | - |
| `animation/tools/build_2k26_cutscene_assembly.js` | 67 | YES | GOOD | - |
| `animation/tools/build_2k26_cutscene_assembly_from_scratch.js` | 50 | YES | GOOD | - |
| `animation/tools/build_2k26_cutscene_assembly_from_scratch.test.js` | 29 | YES | GOOD | - |
| `animation/tools/build_2k26_pair_tabl_from_source.js` | 215 | YES | GOOD | - |
| `animation/tools/build_2k26_pair_tabl_from_source.test.js` | 45 | YES | GOOD | - |
| `animation/tools/build_2k26_victory_assembly.js` | 86 | YES | GOOD | - |
| `animation/tools/build_2k26_victory_assembly.test.js` | 27 | YES | GOOD | - |
| `animation/tools/build_video_review_overviews.py` | 81 | YES | GOOD | - |
| `animation/tools/cak-catalog-summary.js` | 43 | YES | GOOD | - |
| `animation/tools/capture-victory-join-final.ps1` | 57 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/capture-victory-join-run.ps1` | 125 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/cas-jaw-context.js` | 1 | YES | DEAD | stub |
| `animation/tools/check-datactrlink-log.js` | 94 | YES | GOOD | - |
| `animation/tools/check-datactrlink-log.test.js` | 55 | YES | GOOD | - |
| `animation/tools/clip-control-pair.js` | 68 | YES | GOOD | - |
| `animation/tools/clip-control-pair.test.js` | 19 | YES | GOOD | - |
| `animation/tools/clips-codec/append-cutscene-entry-for-game.js` | 20 | YES | GOOD | - |
| `animation/tools/clips-codec/append-cutscene-entry.js` | 99 | YES | GOOD | - |
| `animation/tools/clips-codec/bit-reader.js` | 16 | YES | GOOD | - |
| `animation/tools/clips-codec/bit-writer.js` | 21 | YES | GOOD | - |
| `animation/tools/clips-codec/build-imported-clips.js` | 419 | YES | GOOD | - |
| `animation/tools/clips-codec/clips-codec.integration.test.js` | 59 | YES | BROKEN | stale_path |
| `animation/tools/clips-codec/concat-writers.js` | 19 | YES | GOOD | - |
| `animation/tools/clips-codec/copy-bits.js` | 16 | YES | GOOD | - |
| `animation/tools/clips-codec/cutscene-registry.test.js` | 91 | YES | BROKEN | stale_path |
| `animation/tools/clips-codec/encode-dense-group.js` | 29 | YES | GOOD | - |
| `animation/tools/clips-codec/entropy-pair.js` | 12 | YES | GOOD | - |
| `animation/tools/clips-codec/eval-dense-group.js` | 34 | YES | GOOD | - |
| `animation/tools/clips-codec/eval-group.js` | 74 | YES | GOOD | - |
| `animation/tools/clips-codec/find-cutscene-entry.js` | 19 | YES | GOOD | - |
| `animation/tools/clips-codec/fit-descriptor.js` | 25 | YES | GOOD | - |
| `animation/tools/clips-codec/inspect-cutscene-registry.js` | 46 | YES | GOOD | - |
| `animation/tools/clips-codec/locate-cutscene-vector.js` | 26 | YES | GOOD | - |
| `animation/tools/clips-codec/map-into-band.js` | 10 | YES | GOOD | - |
| `animation/tools/clips-codec/map-min-anchored.js` | 9 | YES | GOOD | - |
| `animation/tools/clips-codec/parse-clips-record.js` | 66 | YES | GOOD | - |
| `animation/tools/clips-codec/parse-timing-group.js` | 57 | YES | GOOD | - |
| `animation/tools/clips-codec/read-bits-at.js` | 13 | YES | GOOD | - |
| `animation/tools/clips-codec/read-track-descriptors.js` | 18 | YES | GOOD | - |
| `animation/tools/clips-codec/rebuild-entrance-companion-timelines.js` | 145 | YES | GOOD | - |
| `animation/tools/clips-codec/rename-cutscene-entry.js` | 22 | YES | GOOD | - |
| `animation/tools/clips-codec/repair-cutscene-f7.js` | 55 | YES | GOOD | - |
| `animation/tools/clips-codec/resample-keys-catmull-rom.js` | 18 | YES | GOOD | - |
| `animation/tools/clips-codec/resample-series.js` | 12 | YES | GOOD | - |
| `animation/tools/clips-codec/retime-clips-records.js` | 184 | YES | GOOD | - |
| `animation/tools/clips-codec/retime-clips-records.test.js` | 49 | YES | GOOD | - |
| `animation/tools/clips-codec/rot-to-quat.js` | 12 | YES | GOOD | - |
| `animation/tools/clips-codec/smooth-column-gaussian.js` | 20 | YES | GOOD | - |
| `animation/tools/clips-codec/width-table.js` | 11 | YES | GOOD | - |
| `animation/tools/clips-controlled-diff.js` | 14 | YES | GOOD | - |
| `animation/tools/clips-controlled-diff.test.js` | 3 | YES | DEAD | stub |
| `animation/tools/clips-descriptor-lattice-report.js` | 75 | YES | GOOD | - |
| `animation/tools/clips-descriptor-lattice-report.test.js` | 19 | YES | GOOD | - |
| `animation/tools/clips-layout.integration.test.js` | 81 | YES | GOOD | - |
| `animation/tools/clips-layout.js` | 137 | YES | GOOD | - |
| `animation/tools/clips-layout.test.js` | 51 | YES | GOOD | - |
| `animation/tools/clips-native-inspect.js` | 138 | YES | GOOD | - |
| `animation/tools/clips-native-inspect.test.js` | 59 | YES | GOOD | - |
| `animation/tools/clips-tool.js` | 153 | YES | GOOD | - |
| `animation/tools/clips-tool.test.js` | 56 | YES | GOOD | - |
| `animation/tools/compare-2k19-camera-to-target-coordinates.js` | 105 | YES | GOOD | - |
| `animation/tools/compare-cak-payloads.js` | 213 | YES | GOOD | - |
| `animation/tools/compare-cak-payloads.test.js` | 37 | YES | GOOD | - |
| `animation/tools/compare-clips-motion.js` | 38 | YES | GOOD | - |
| `animation/tools/compare-motion-metadata.js` | 42 | YES | GOOD | - |
| `animation/tools/compare-named-node-numeric-records.js` | 70 | YES | GOOD | - |
| `animation/tools/compare-root-origin-trajectories.js` | 140 | YES | GOOD | - |
| `animation/tools/compare-setplace-root-orientations.js` | 127 | YES | GOOD | - |
| `animation/tools/compare_2k26_cdef_rows.js` | 69 | YES | GOOD | - |
| `animation/tools/compare_2k26_csa_rows.js` | 74 | YES | GOOD | - |
| `animation/tools/configure-wwe2k26-local-dumps.ps1` | 73 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/convert-2k19-animation-to-2k25-entry.js` | 400 | YES | BROKEN | stale_path |
| `animation/tools/convert-2k19-library-to-2k25-entries.js` | 280 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/convert-acts22-to-anims23.js` | 58 | YES | GOOD | - |
| `animation/tools/convert-acts22-to-anims23.test.js` | 20 | YES | BROKEN | stale_path |
| `animation/tools/convert-yanm19-to-yanm20.integration.test.js` | 26 | YES | BROKEN | stale_path |
| `animation/tools/convert-yanm19-to-yanm20.js` | 43 | YES | GOOD | - |
| `animation/tools/convert-yanm20-to-tbuf22-v2.js` | 145 | YES | GOOD | - |
| `animation/tools/convert-yanm20-to-tbuf22.js` | 186 | YES | GOOD | - |
| `animation/tools/copy-working-14000-registration.js` | 138 | YES | GOOD | - |
| `animation/tools/corpus-account.js` | 44 | YES | GOOD | - |
| `animation/tools/csa-2k26-id.js` | 21 | YES | GOOD | - |
| `animation/tools/csa-2k26-id.test.js` | 23 | YES | GOOD | - |
| `animation/tools/cutscene-package-view.js` | 205 | NO | ORPHANED | untracked |
| `animation/tools/cutscene-package-view.test.js` | 148 | NO | ORPHANED | untracked |
| `animation/tools/decode-2k19-child.test.js` | 33 | YES | GOOD | - |
| `animation/tools/decode-2k19-entrance-source.js` | 194 | YES | GOOD | - |
| `animation/tools/decode-2k19-entrance-source.test.js` | 61 | YES | GOOD | - |
| `animation/tools/decode-adefs-inventory.js` | 141 | YES | GOOD | - |
| `animation/tools/decode-cas-group38.js` | 1 | YES | DEAD | stub |
| `animation/tools/decode-cas-group90.js` | 1 | YES | DEAD | stub |
| `animation/tools/decode_2k19_menu_payloads.js` | 41 | YES | GOOD | - |
| `animation/tools/decode_adefs_wrapper.js` | 28 | YES | GOOD | - |
| `animation/tools/decompilation-evidence-audit.js` | 29 | YES | GOOD | - |
| `animation/tools/decompilation-evidence-audit.test.js` | 34 | YES | GOOD | - |
| `animation/tools/decompilation-function-adapter.js` | 78 | YES | GOOD | - |
| `animation/tools/decompilation-function-adapter.test.js` | 57 | YES | GOOD | - |
| `animation/tools/decompilation-function-coverage.js` | 75 | YES | GOOD | - |
| `animation/tools/decompilation-function-coverage.test.js` | 32 | YES | GOOD | - |
| `animation/tools/decompilation-source-inspector.js` | 49 | YES | GOOD | - |
| `animation/tools/decompilation-source-inspector.test.js` | 39 | YES | GOOD | - |
| `animation/tools/descriptor-full-analysis.js` | 191 | YES | BROKEN | stale_path |
| `animation/tools/diff-2k25-entrance-entries.js` | 34 | YES | GOOD | - |
| `animation/tools/diff-arena-scene.js` | 124 | NO | ORPHANED | untracked |
| `animation/tools/diff-arena-scene.test.js` | 64 | NO | ORPHANED | untracked |
| `animation/tools/diff-jsfb-tables.js` | 307 | NO | ORPHANED | untracked |
| `animation/tools/diff-jsfb-tables.test.js` | 204 | NO | ORPHANED | untracked |
| `animation/tools/disassemble_pe_u64_hits.py` | 125 | YES | GOOD | - |
| `animation/tools/dump-cas-jaw-record.js` | 1 | YES | DEAD | stub |
| `animation/tools/dump-native-group38-keys.js` | 1 | YES | DEAD | stub |
| `animation/tools/dump-pe-string-context.js` | 59 | YES | GOOD | - |
| `animation/tools/edit-2k25-entrance-entry.js` | 251 | YES | GOOD | - |
| `animation/tools/edit-2k25-music-list.js` | 337 | YES | GOOD | - |
| `animation/tools/edit-2k25-victory-entry.js` | 228 | YES | GOOD | - |
| `animation/tools/entrance-list-inspect.js` | 27 | YES | GOOD | - |
| `animation/tools/entrance-list-inspect.test.js` | 14 | YES | GOOD | - |
| `animation/tools/entrance-motion-table.integration.test.js` | 21 | YES | GOOD | - |
| `animation/tools/entrance-motion-table.js` | 74 | YES | GOOD | - |
| `animation/tools/entrance-motion-table.test.js` | 25 | YES | GOOD | - |
| `animation/tools/evd-reader.js` | 45 | YES | GOOD | - |
| `animation/tools/evd-reader.test.js` | 46 | YES | BROKEN | stale_path |
| `animation/tools/export-2k20-ir.js` | 236 | YES | GOOD | - |
| `animation/tools/export-2k20-ir.test.js` | 78 | YES | GOOD | - |
| `animation/tools/export-adefs-command-map.js` | 142 | YES | GOOD | - |
| `animation/tools/export-adefs-command-map.test.js` | 54 | YES | GOOD | - |
| `animation/tools/export-resource-scan-report.js` | 93 | YES | GOOD | - |
| `animation/tools/export-supported-game-models.js` | 117 | YES | GOOD | - |
| `animation/tools/export-yanm-ir.js` | 66 | YES | GOOD | - |
| `animation/tools/export_codex_chat.js` | 58 | YES | GOOD | - |
| `animation/tools/extract-2k19-animations.js` | 238 | YES | GOOD | - |
| `animation/tools/extract-2k19-epk8-fallback.js` | 106 | YES | GOOD | - |
| `animation/tools/extract-2k19-game.py` | 226 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/extract-adefs-payload.js` | 93 | YES | GOOD | - |
| `animation/tools/extract-verify-cak.js` | 109 | YES | GOOD | - |
| `animation/tools/extract_2k19_archive_entries.js` | 23 | YES | GOOD | - |
| `animation/tools/extract_2k19_pac.py` | 209 | YES | GOOD | - |
| `animation/tools/facial-consumer-dictionary.js` | 13 | YES | GOOD | - |
| `animation/tools/facial-consumer-reader.js` | 8 | YES | GOOD | - |
| `animation/tools/facial-extra-layout.js` | 44 | YES | GOOD | - |
| `animation/tools/facial-extra-layout.test.js` | 19 | YES | GOOD | - |
| `animation/tools/facial-key-dictionary.js` | 30 | YES | GOOD | - |
| `animation/tools/facial-key-dictionary.test.js` | 16 | YES | GOOD | - |
| `animation/tools/find-2k25-entrance-entry.js` | 31 | YES | GOOD | - |
| `animation/tools/find-2k25-entrance-entry.test.js` | 108 | YES | GOOD | - |
| `animation/tools/find-jsfb-struct-vector.js` | 61 | YES | GOOD | - |
| `animation/tools/find-pe-byte-signature.js` | 55 | YES | GOOD | - |
| `animation/tools/fix-2k26-cutscene-f7.js` | 32 | YES | GOOD | - |
| `animation/tools/fnv-track-resolve.js` | 47 | YES | GOOD | - |
| `animation/tools/fnv-track-resolve.test.js` | 8 | YES | GOOD | - |
| `animation/tools/fop19-account.js` | 260 | YES | GOOD | - |
| `animation/tools/fop19-adefs-object-crosswalk.js` | 132 | YES | GOOD | - |
| `animation/tools/fop19-adefs-object-crosswalk.test.js` | 71 | YES | GOOD | - |
| `animation/tools/fop19-directory.js` | 23 | YES | GOOD | - |
| `animation/tools/fop19-directory.test.js` | 14 | YES | GOOD | - |
| `animation/tools/fop19-evd20-body-model.js` | 566 | YES | GOOD | - |
| `animation/tools/fop19-evd20-body-model.test.js` | 224 | YES | GOOD | - |
| `animation/tools/fop19-evd20-table-model.js` | 63 | YES | GOOD | - |
| `animation/tools/fop19-evd20-table-model.test.js` | 39 | YES | GOOD | - |
| `animation/tools/fop19-reader.js` | 57 | YES | GOOD | - |
| `animation/tools/fop19-reader.test.js` | 28 | YES | GOOD | - |
| `animation/tools/fop19-sections.js` | 127 | YES | GOOD | - |
| `animation/tools/fop19-victory-auxiliary-placement.test.js` | 51 | YES | GOOD | - |
| `animation/tools/fop19-victory-rope-placement.js` | 51 | YES | GOOD | - |
| `animation/tools/fop19-victory-rope-placement.test.js` | 20 | YES | GOOD | - |
| `animation/tools/gameobjects-placement-patch.js` | 103 | NO | ORPHANED | untracked |
| `animation/tools/ghidra/DecompileAllFunctions.java` | 60 | YES | GOOD | - |
| `animation/tools/ghidra/DecompileContainingFunctions.java` | 71 | YES | GOOD | - |
| `animation/tools/ghidra/DecompileEntrypoints.java` | 32 | YES | GOOD | - |
| `animation/tools/ghidra/DecompileFunctions.java` | 33 | YES | GOOD | - |
| `animation/tools/ghidra/DisassembleWindow.java` | 25 | YES | GOOD | - |
| `animation/tools/ghidra/DumpFunctionBytes.java` | 31 | YES | GOOD | - |
| `animation/tools/ghidra/DumpFunctionBytesMulti.java` | 50 | YES | GOOD | - |
| `animation/tools/ghidra/DumpInstructions.java` | 20 | YES | GOOD | - |
| `animation/tools/ghidra/DumpMemoryAscii.java` | 32 | YES | GOOD | - |
| `animation/tools/ghidra/DumpMemoryWords.java` | 21 | YES | GOOD | - |
| `animation/tools/ghidra/DumpVtable.java` | 43 | YES | GOOD | - |
| `animation/tools/ghidra/DumpVtables.java` | 38 | YES | GOOD | - |
| `animation/tools/ghidra/FindAbsolutePointersIntoRange.java` | 50 | YES | GOOD | - |
| `animation/tools/ghidra/FindDecodedAddressOperands.java` | 62 | YES | GOOD | - |
| `animation/tools/ghidra/FindDecodedDirectCallers.java` | 64 | YES | GOOD | - |
| `animation/tools/ghidra/FindEditorStringReferences.java` | 60 | YES | GOOD | - |
| `animation/tools/ghidra/FindImmediateInFunctions.java` | 45 | YES | GOOD | - |
| `animation/tools/ghidra/FindRel32Callers.java` | 46 | YES | GOOD | - |
| `animation/tools/ghidra/FindSymbols.java` | 32 | YES | GOOD | - |
| `animation/tools/ghidra/ListFunctionsInRange.java` | 29 | YES | GOOD | - |
| `animation/tools/ghidra/ListFunctionsSample.java` | 23 | YES | GOOD | - |
| `animation/tools/ghidra/PrintProgramInfo.java` | 46 | YES | GOOD | - |
| `animation/tools/ghidra/RebuildAndDecompileFunctionEntries.java` | 54 | YES | GOOD | - |
| `animation/tools/ghidra/ReferencesToRange.java` | 32 | YES | GOOD | - |
| `animation/tools/ghidra/ScanDecodedFieldAccesses.java` | 71 | YES | GOOD | - |
| `animation/tools/ghidra/SearchMemoryBytes.java` | 79 | YES | GOOD | - |
| `animation/tools/group90-descriptor-ranges.js` | 59 | YES | GOOD | - |
| `animation/tools/group90-descriptor-ranges.test.js` | 33 | YES | GOOD | - |
| `animation/tools/group90-encoder.js` | 46 | YES | GOOD | - |
| `animation/tools/group90-encoder.test.js` | 15 | YES | GOOD | - |
| `animation/tools/group90-entries.js` | 42 | YES | GOOD | - |
| `animation/tools/group90-entries.test.js` | 14 | YES | GOOD | - |
| `animation/tools/group90-segment-summary.js` | 44 | YES | GOOD | - |
| `animation/tools/group90-segment-summary.test.js` | 19 | YES | GOOD | - |
| `animation/tools/group90-token-index-map.js` | 44 | YES | GOOD | - |
| `animation/tools/group90-token-index-map.test.js` | 15 | YES | GOOD | - |
| `animation/tools/group90-uleb.js` | 33 | YES | GOOD | - |
| `animation/tools/group90-uleb.test.js` | 14 | YES | GOOD | - |
| `animation/tools/hkt-inspect-constraints.py` | 100 | NO | ORPHANED | untracked |
| `animation/tools/hkt-inspect.py` | 146 | NO | ORPHANED | untracked |
| `animation/tools/index-camera-root-cooccurrence.js` | 113 | YES | GOOD | - |
| `animation/tools/index-clips-corpus.js` | 80 | YES | GOOD | - |
| `animation/tools/index-cutscene-jsfb-corpus.js` | 56 | YES | GOOD | - |
| `animation/tools/inspect-cac-facial.js` | 1 | YES | DEAD | stub |
| `animation/tools/inspect-cammove-entry.js` | 82 | YES | GOOD | - |
| `animation/tools/inspect-cas-jaw.js` | 1 | YES | DEAD | stub |
| `animation/tools/inspect-clips-track-curves.js` | 75 | YES | GOOD | - |
| `animation/tools/inspect-jsfb-graph.js` | 116 | YES | GOOD | - |
| `animation/tools/inspect-native-facial-record.js` | 1 | YES | DEAD | stub |
| `animation/tools/inspect-pe-function.py` | 87 | YES | GOOD | - |
| `animation/tools/inspect-track-codec-candidate.js` | 143 | YES | GOOD | - |
| `animation/tools/inspect-wwe-skeleton-jsfb.js` | 153 | YES | GOOD | - |
| `animation/tools/inspect_2k19_archive.js` | 17 | YES | GOOD | - |
| `animation/tools/inspect_2k19_shdc.py` | 68 | YES | GOOD | - |
| `animation/tools/inspect_jsfb_vector.js` | 115 | YES | GOOD | - |
| `animation/tools/jsfb-append-lib.js` | 224 | YES | GOOD | - |
| `animation/tools/jsfb-registration-diff.js` | 72 | YES | GOOD | - |
| `animation/tools/jsfb-struct-appender.js` | 126 | YES | GOOD | - |
| `animation/tools/list-2k25-options.js` | 154 | YES | GOOD | - |
| `animation/tools/list-jsfb-identifiers.js` | 45 | YES | GOOD | - |
| `animation/tools/locate-entrance-vectors.js` | 59 | YES | GOOD | - |
| `animation/tools/map-jsfb-path.js` | 95 | YES | GOOD | - |
| `animation/tools/moveset25-inspect.js` | 208 | NO | ORPHANED | untracked |
| `animation/tools/moveset25-inspect.test.js` | 134 | NO | ORPHANED | untracked |
| `animation/tools/opencode-shared-mailbox.js` | 184 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/owner-build.js` | 25 | YES | GOOD | - |
| `animation/tools/package-exported-clips.js` | 28 | YES | GOOD | - |
| `animation/tools/parse-2k25-jsfb.js` | 116 | YES | GOOD | - |
| `animation/tools/parse_2k19_cae_menu.py` | 58 | YES | GOOD | - |
| `animation/tools/parse_2k25_victory_list.js` | 87 | YES | GOOD | - |
| `animation/tools/patch-acts20-yanm.js` | 41 | YES | GOOD | - |
| `animation/tools/patch-acts20-yanm.test.js` | 27 | YES | BROKEN | stale_path |
| `animation/tools/patch_2k25_victory_list.js` | 26 | YES | GOOD | - |
| `animation/tools/patch_2k25_victory_name_type.js` | 26 | YES | GOOD | - |
| `animation/tools/patch_2k26_victory_entry_id.js` | 94 | YES | GOOD | - |
| `animation/tools/patch_2k26_victory_entry_id.test.js` | 37 | YES | GOOD | - |
| `animation/tools/patreon-access.js` | 388 | YES | GOOD | - |
| `animation/tools/patreon-access.test.js` | 346 | YES | GOOD | - |
| `animation/tools/pipeline-editor-suite.js` | 172 | YES | GOOD | - |
| `animation/tools/pipeline-editor-suite.test.js` | 39 | YES | GOOD | - |
| `animation/tools/prepare-6104-editor-import.js` | 38 | YES | GOOD | - |
| `animation/tools/pretty-jhips-report.js` | 116 | YES | GOOD | - |
| `animation/tools/prop-dependency-check.js` | 123 | NO | ORPHANED | untracked |
| `animation/tools/prop-dependency-check.test.js` | 85 | NO | ORPHANED | untracked |
| `animation/tools/rd3-victory-join.cs` | 11 | YES | GOOD | - |
| `animation/tools/read-runtime-camera-registry.ps1` | 279 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/read-runtime-victory-setplace-join.SCHEMA-NOTES.md` | 251 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/read-runtime-victory-setplace-join.ps1` | 3269 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/rebase-2k26-victory-onto-known-cak.js` | 230 | YES | GOOD | - |
| `animation/tools/rebase-root-by-setplace-segments.js` | 243 | YES | GOOD | - |
| `animation/tools/rebase-root-origin-to-native-start.js` | 228 | YES | GOOD | - |
| `animation/tools/rebase-root-per-frame.js` | 231 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/rebuild-native-layout-body.js` | 227 | YES | GOOD | - |
| `animation/tools/rebuild_2k26_victory_pair_from_payload.js` | 170 | YES | GOOD | - |
| `animation/tools/reconcile-clips-record-layout.js` | 231 | YES | GOOD | - |
| `animation/tools/reconcile-clips-record-layout.test.js` | 182 | YES | GOOD | - |
| `animation/tools/reference_unbpe.c` | 92 | YES | GOOD | - |
| `animation/tools/refresh-2k26-skeleton.js` | 320 | YES | GOOD | - |
| `animation/tools/renumber-victory-motion-ids.js` | 262 | YES | GOOD | - |
| `animation/tools/renumber_2k26_library.js` | 207 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/repair-entrance-presentation.js` | 57 | YES | GOOD | - |
| `animation/tools/repair-entrance-presentation.test.js` | 27 | YES | GOOD | - |
| `animation/tools/replace-clips-record-from-source.js` | 87 | YES | GOOD | - |
| `animation/tools/resolve-2k19-extract-path.js` | 22 | YES | GOOD | - |
| `animation/tools/retarget-victory-onto-stock-6100.js` | 172 | YES | GOOD | - |
| `animation/tools/retarget-victory-stock6100-v2.js` | 191 | YES | GOOD | - |
| `animation/tools/review_video_frames.py` | 104 | YES | GOOD | - |
| `animation/tools/runtime-addon-report.js` | 189 | NO | ORPHANED | untracked |
| `animation/tools/runtime-addon-report.test.js` | 126 | NO | ORPHANED | untracked |
| `animation/tools/runtime-signature-survey.js` | 342 | NO | ORPHANED | untracked |
| `animation/tools/runtime-signature-survey.test.js` | 165 | NO | ORPHANED | untracked |
| `animation/tools/runtime-signatures/wwe2k26.json` | 196 | NO | ORPHANED | untracked |
| `animation/tools/runtime-trace/analyze-victory-registry-consumers.ps1` | 61 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/runtime-trace/bootstrap-ghidra.ps1` | 82 | YES | GOOD | - |
| `animation/tools/runtime-trace/disasm-280b037.txt` | 136 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/runtime-trace/disasm-2816570.txt` | 131 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/runtime-trace/trace-20261022.jsonl` | 1 | YES | GOOD | - |
| `animation/tools/runtime-trace/windbg-camera-attach.wds` | 5 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/runtime-trace/wwe2k26-camera-trace.cpp` | 36 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/scan-275-2k20.py` | 20 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/scan-adefs-string-identity-targets.js` | 82 | YES | GOOD | - |
| `animation/tools/scan-binary-u64-values.js` | 64 | YES | GOOD | - |
| `animation/tools/scan-cak-entry-graph.js` | 126 | YES | GOOD | - |
| `animation/tools/scan-clips-corpus.js` | 41 | YES | GOOD | - |
| `animation/tools/scan-exe-facial-offsets.py` | 7 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/scan-extracted-content-needles.js` | 182 | YES | GOOD | - |
| `animation/tools/scan-extracted-literal.js` | 64 | YES | GOOD | - |
| `animation/tools/scan-extracted-qword.js` | 50 | YES | GOOD | - |
| `animation/tools/scan-extracted-scalar.js` | 68 | YES | GOOD | - |
| `animation/tools/scan-jsfb-fnv64-identities.js` | 90 | YES | GOOD | - |
| `animation/tools/scan-jsfb-recursive-selector-schema.js` | 181 | YES | GOOD | - |
| `animation/tools/scan-jsfb-root-selector-schema.js` | 100 | YES | GOOD | - |
| `animation/tools/scan-jsfb-setplace-selector-root.js` | 138 | YES | GOOD | - |
| `animation/tools/scan-jsfb-setplace-selector-root.test.js` | 33 | YES | GOOD | - |
| `animation/tools/scan-jsfb-string-hashes.js` | 92 | YES | GOOD | - |
| `animation/tools/scan-resource-folder.js` | 173 | YES | GOOD | - |
| `animation/tools/scan-tribute-facial-strings.py` | 8 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/scan_pe_address_references.js` | 143 | YES | GOOD | - |
| `animation/tools/scan_pe_address_references.test.js` | 58 | YES | GOOD | - |
| `animation/tools/scan_pe_constants.js` | 97 | YES | GOOD | - |
| `animation/tools/scan_pe_constants.test.js` | 48 | YES | GOOD | - |
| `animation/tools/scan_pe_field_offset_accesses.py` | 159 | YES | GOOD | - |
| `animation/tools/scan_pe_strings.js` | 133 | YES | GOOD | - |
| `animation/tools/score-group90-op0.js` | 172 | YES | GOOD | - |
| `animation/tools/sdb-2k26-index.test.js` | 12 | YES | GOOD | - |
| `animation/tools/sdb-2k26.js` | 137 | YES | GOOD | - |
| `animation/tools/sdb-name.js` | 53 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/tools/sdb-read.js` | 75 | YES | GOOD | - |
| `animation/tools/sdb-read.test.js` | 64 | YES | GOOD | - |
| `animation/tools/stage-known-good-cak.js` | 114 | YES | GOOD | - |
| `animation/tools/stage-validated-animation-cak.js` | 86 | YES | GOOD | - |
| `animation/tools/stage-validated-animation-cak.test.js` | 50 | YES | GOOD | - |
| `animation/tools/staged-pipeline.js` | 63 | YES | GOOD | - |
| `animation/tools/summarize-clips-skeleton-crosswalk.js` | 65 | YES | GOOD | - |
| `animation/tools/summarize-track-descriptor-patterns.js` | 185 | YES | GOOD | - |
| `animation/tools/tbuf-block-compare.js` | 73 | YES | GOOD | - |
| `animation/tools/tbuf-block-compare.test.js` | 15 | YES | GOOD | - |
| `animation/tools/tbuf-corpus-continuity-report.js` | 166 | YES | GOOD-WITH-FIXES | todo |
| `animation/tools/tbuf-corpus-continuity-report.test.js` | 48 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-candidate-record.js` | 439 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-candidate-record.test.js` | 266 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-offset-hypotheses.js` | 92 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-offset-hypotheses.test.js` | 93 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-prefix-corpus.js` | 133 | YES | GOOD | - |
| `animation/tools/tbuf-v1-body-prefix-corpus.test.js` | 64 | YES | GOOD | - |
| `animation/tools/tbuf-v1-relocation-report.js` | 51 | YES | GOOD | - |
| `animation/tools/tbuf-v1-relocations.js` | 49 | YES | GOOD | - |
| `animation/tools/tbuf-v1-relocations.test.js` | 46 | YES | GOOD | - |
| `animation/tools/tbuf-v1-track-probe.js` | 294 | YES | GOOD | - |
| `animation/tools/tbuf-v1-track-probe.test.js` | 73 | YES | GOOD | - |
| `animation/tools/tbuf-v1.js` | 87 | YES | GOOD | - |
| `animation/tools/tbuf-v1.test.js` | 29 | YES | GOOD | - |
| `animation/tools/test-facial-key-hashes.js` | 1 | YES | DEAD | stub |
| `animation/tools/test_disassemble_pe_u64_hits.py` | 56 | YES | GOOD | - |
| `animation/tools/trace-jsfb-record-vector.js` | 76 | YES | GOOD | - |
| `animation/tools/trace-jsfb-table-ancestors.js` | 60 | YES | GOOD | - |
| `animation/tools/translate-camera-target-by-root-placement.js` | 167 | YES | GOOD | - |
| `animation/tools/tribute-current-1.7.0.integration.test.js` | 61 | YES | GOOD | - |
| `animation/tools/tribute-fixture-audit.js` | 31 | YES | GOOD | - |
| `animation/tools/tribute-fixture-audit.test.js` | 30 | YES | GOOD | - |
| `animation/tools/verify-clip-group-diff.js` | 93 | YES | GOOD | - |
| `animation/tools/verify-facial-index-order.js` | 1 | YES | DEAD | stub |
| `animation/tools/verify-pe-signature-rvas.js` | 55 | YES | GOOD | - |
| `animation/tools/verify-shared-camera-contract.js` | 106 | YES | GOOD | - |
| `animation/tools/verify-source19-root-origin-target.js` | 105 | YES | GOOD | - |
| `animation/tools/verify-victory-auxiliary-positions.js` | 95 | YES | GOOD | - |
| `animation/tools/verify-victory-body-track-fidelity.js` | 151 | YES | GOOD | - |
| `animation/tools/verify-victory-body-track-fidelity.test.js` | 25 | YES | GOOD | - |
| `animation/tools/verify-victory-camera-root-space.js` | 121 | YES | GOOD | - |
| `animation/tools/verify-victory-clip-record-provenance.js` | 118 | YES | GOOD | - |
| `animation/tools/verify-victory-clip-record-provenance.test.js` | 33 | YES | GOOD | - |
| `animation/tools/verify-victory-clip-timeline.js` | 89 | YES | GOOD | - |
| `animation/tools/verify-victory-companion-position-curves.js` | 128 | YES | GOOD | - |
| `animation/tools/verify-victory-companion-position-curves.test.js` | 30 | YES | GOOD | - |
| `animation/tools/verify-victory-facial-transfer.js` | 134 | YES | GOOD | - |
| `animation/tools/verify_2k26_victory_registration.js` | 131 | YES | GOOD | - |
| `animation/tools/verify_2k26_victory_registration.test.js` | 44 | YES | GOOD | - |
| `animation/tools/victory-list.js` | 79 | YES | GOOD | - |
| `animation/tools/victory-list.test.js` | 41 | YES | GOOD | - |
| `animation/tools/victory-motion-table.js` | 157 | YES | GOOD | - |
| `animation/tools/victory-registration-regression.test.js` | 138 | YES | GOOD | - |
| `animation/tools/yanm-keyframes.js` | 131 | YES | GOOD | - |
| `animation/tools/yanm-keyframes.test.js` | 66 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-family-correlate.js` | 164 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-family-correlate.test.js` | 12 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-group90-entry-correlate.js` | 160 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-group90-entry-correlate.test.js` | 15 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-group90-lattice-report.js` | 93 | YES | GOOD | - |
| `animation/tools/yanm20-2k25-group90-lattice-report.test.js` | 17 | YES | GOOD | - |
| `animation/tools/yanm20-body-table-report.js` | 212 | YES | GOOD | - |
| `animation/tools/yanm20-body-table-report.test.js` | 61 | YES | GOOD | - |
| `animation/tools/yanm20-bridge-inspect.js` | 240 | YES | GOOD | - |
| `animation/tools/yanm20-encoder.js` | 109 | YES | GOOD | - |
| `animation/tools/yanm20-encoder.test.js` | 46 | YES | GOOD | - |
| `animation/tools/yanm20-ir-writer.js` | 78 | YES | GOOD | - |
| `animation/tools/yanm20-ir-writer.test.js` | 40 | YES | GOOD | - |
| `animation/tools/yanm20-locate-body-table.js` | 92 | YES | GOOD | - |
| `animation/tools/yanm20-locate-body-table.test.js` | 22 | YES | GOOD | - |
| `animation/tools/yanm20-normalization-score.js` | 217 | YES | GOOD | - |
| `animation/tools/yanm20-normalization-score.test.js` | 18 | YES | GOOD | - |
| `animation/tools/yanm20-normalization-sweep.js` | 156 | YES | GOOD | - |
| `animation/tools/yanm20-normalization-sweep.test.js` | 25 | YES | GOOD | - |
| `animation/tools/yanm20-normalized-ir.js` | 32 | YES | GOOD | - |
| `animation/tools/yanm20-normalized-ir.test.js` | 15 | YES | GOOD | - |
| `animation/tools/yanm20-reader.js` | 52 | YES | GOOD | - |
| `animation/tools/yanm20-reader.test.js` | 27 | YES | GOOD | - |
| `animation/tools/yanm20-stream-classify.js` | 149 | YES | GOOD | - |
| `animation/tools/yanm20-stream-classify.test.js` | 11 | YES | GOOD | - |
| `animation/tools/ycl-inspect.js` | 211 | NO | ORPHANED | untracked |
| `animation/tools/ycl-inspect.test.js` | 174 | NO | ORPHANED | untracked |
| `animation/tools/ymam19-reader.js` | 81 | YES | GOOD | - |
| `animation/tools/ymam19-reader.test.js` | 31 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/100-the-rock/build-registration-ready.js` | 93 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/100-the-rock/convert-facial-rock.js` | 82 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/100-the-rock/decode-and-build.js` | 112 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/build-274-body-diagnostic.js` | 83 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/build-274-entry-assets.js` | 164 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/convert-274-facial.js` | 228 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/facial-templates/create-templates.js` | 18 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/prepare-registration-payload.js` | 114 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/274-dolph-ziggler-2/source-companion-audit.js` | 26 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/audit-source-companions.js` | 75 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/build-body-275.js` | 24 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/build-registration.js` | 103 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/convert-facial-275.js` | 228 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/verify-body-275.js` | 77 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/verify-facial-independent-275.js` | 124 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/275-dolph-ziggler-3/verify-registration.js` | 39 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/assemble-three-entrances.js` | 210 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/entrance-2k19-to-2k26-20261023/audit-cutscene-registry-rows.js` | 23 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/audit-entrance-identity-closure.js` | 33 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/bake-three-entrances.js` | 92 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/extract-enabled-registry-overlaps.js` | 61 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/inspect-adefs-identity.js` | 18 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/inventory-enabled-registry-collisions.js` | 17 | YES | GOOD | - |
| `animation/workflows/entrance-2k19-to-2k26-20261023/prepare-three-entrances-v3.js` | 113 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/audit-morph-key-names.js` | 21 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-source-corner-ropes.js` | 44 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-source-ringmat.js` | 30 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-adefs-duration.js` | 20 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-body-root-order.js` | 78 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-facial-dictionary.js` | 27 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-facial-record.js` | 185 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-facial-transfer.js` | 128 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-full-package-clips.js` | 77 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-full-span-clips.js` | 63 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-root-order-candidate.js` | 72 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-source-camera-coordinate-match.js` | 79 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/build-victory-static-rope-companions.js` | 54 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/camera-event-translation-20261025/build-victory-camera-event-candidate.js` | 135 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/camera-follow-rigid-root-20261025/verify-bakeme-diff.js` | 3 | YES | DEAD | stub |
| `animation/workflows/victory-6100-2k19/candidate-separated-entry-20261023/verify-extracted-payloads.js` | 75 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/compare-native-and-converted-victory-6100.js` | 112 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/compare-victory-root-native-profile.js` | 57 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/diagnostic-native-pair-20261023/set-native-cdef-size.js` | 55 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/04-inspect-registration.js` | 186 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/05-pe-inspect.js` | 50 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/05-scan-component-keys.js` | 33 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/csa_lookup.js` | 49 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/diff_freq.js` | 17 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dis_game.py` | 21 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dis_tribute.py` | 61 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/dump_xpdata_strings.py` | 8 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/field_stats.js` | 32 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/find_game_strings.py` | 15 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/find_strings.py` | 10 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/game_rva_refs.py` | 17 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/game_string_ptr.py` | 27 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/il_dump.py` | 102 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/meta_methods.py` | 18 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/pe_info.py` | 29 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/scan_fields.js` | 76 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/opencode-fix-pass-20261030/tools/set_membership.js` | 51 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/references/shapekey_facs_map.py` | 404 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/ringmat-coordinates.js` | 67 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/DecompileFocusedAddresses.java` | 64 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/DumpDisassemblyRange.java` | 30 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/FindCutscenePathConsumers.java` | 46 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/FindFieldOffsetReferences.java` | 51 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/decode-anim-system-adefs.js` | 62 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/scan-camera-pointer-references.js` | 100 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/scan-native-adefs-event-guids.js` | 35 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/runtime-analysis-20261023/scan-wwe-adefs-identities.js` | 81 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/trace-facial-name-references.js` | 24 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/tribute-ghidra/SchemaStringAudit.java` | 68 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/tribute-ghidra/scan_pe_rip_refs.py` | 99 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/verify-victory-cak.js` | 45 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-clip-length-registration-fix-20261028/work/compare-bakeme.js` | 123 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-clip-length-registration-fix-20261028/work/compare-extracted.js` | 97 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-clip-length-registration-fix-20261028/work/compare-jsfb-graph.js` | 151 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-clip-length-registration-fix-20261028/work/verify-timing.js` | 106 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-event-timing-20-21-v1-20261024/audit-adefs-delta.js` | 18 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/build-selfcontained.js` | 94 | YES | GOOD | - |
| `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/decode-all-payloads-v2.ps1` | 157 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/decode-all-payloads.ps1` | 83 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/enum-oodle-exports.ps1` | 44 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `animation/workflows/victory-6100-2k19/victory-textures-tdb-merge-20261028/work/make-thirdtest-request.js` | 37 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/applypatch-msg.sample` | 15 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/commit-msg.sample` | 74 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/fsmonitor-watchman.sample` | 168 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/.git.embedded-backup/hooks/post-update.sample` | 8 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/pre-applypatch.sample` | 14 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/pre-commit.sample` | 49 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/pre-merge-commit.sample` | 13 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/pre-push.sample` | 53 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/pre-rebase.sample` | 169 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/.git.embedded-backup/hooks/pre-receive.sample` | 24 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/prepare-commit-msg.sample` | 42 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/push-to-checkout.sample` | 78 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/hooks/sendemail-validate.sample` | 77 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/.git.embedded-backup/hooks/update.sample` | 128 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/objects/pack/pack-238d6b94349a65768c0974e6d879e2515903594e.idx` | 638 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/objects/pack/pack-238d6b94349a65768c0974e6d879e2515903594e.pack` | 0 | YES | DEAD | empty |
| `cak-foundry/.git.embedded-backup/objects/pack/pack-238d6b94349a65768c0974e6d879e2515903594e.rev` | 24 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/refs/tags/v1.7.8` | 1 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/refs/tags/v1.7.9` | 1 | YES | GOOD | - |
| `cak-foundry/.git.embedded-backup/refs/tags/v1.7.9.a` | 1 | YES | GOOD | - |
| `cak-foundry/README.md` | 42 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/app/assets/css/style.css` | 2840 | YES | GOOD | - |
| `cak-foundry/app/assets/js/cak-explorer.js` | 271 | YES | GOOD | - |
| `cak-foundry/app/cak-explorer.html` | 136 | YES | GOOD | - |
| `cak-foundry/app/data/cak-known-paths.json` | 0 | YES | DEAD | empty |
| `cak-foundry/app/data/compatibility/secure-datacrtllink.json` | 38 | YES | GOOD | - |
| `cak-foundry/app/data/compatibility/wwe2k25-cak-loader.json` | 23 | YES | GOOD | - |
| `cak-foundry/app/data/loader-releases/wwe2k25-v123/AuroraForge.CAKModLoader.ftrib` | 33871 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/app/tools/cak-v93/AURORA-INTEGRATION-NOTICE.md` | 9 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/CRUNCH2-LICENSE.txt` | 22 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/FTribTool.deps.json` | 1186 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/app/tools/cak-v93/FTribTool.runtimeconfig.json` | 15 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/NENKAI-BAKERY-MIT-LICENSE.txt` | 21 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/NLog.config` | 19 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/_Bake_24.bat` | 13 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/_Bake_25.bat` | 13 | YES | GOOD | - |
| `cak-foundry/app/tools/cak-v93/_Unpack.bat` | 12 | YES | GOOD | - |
| `cak-foundry/docs/ADR-0001-FDIR93-writer-provenance.md` | 43 | YES | GOOD | - |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.6c_BUG_REPORT.md` | 39 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.6c_FIX_REPORT.md` | 47 | YES | GOOD | - |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.7_BUG_REPORT.md` | 104 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.7_FIX_REPORT.md` | 81 | YES | GOOD | - |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.8_BUG_REPORT.md` | 20 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/docs/AURORA_CAK_FOUNDRY_v1.7.8_FIX_REPORT.md` | 15 | YES | GOOD | - |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.6c.md` | 24 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.7.md` | 37 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.8.md` | 27 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.a.md` | 5 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.b.md` | 7 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/CAK_FOUNDRY_RELEASE_NOTES_1.7.9.md` | 15 | YES | STALE-DOC | release_notes |
| `cak-foundry/docs/FAQ.md` | 55 | YES | GOOD | - |
| `cak-foundry/docs/INSTALLATION_AND_ROLLBACK.md` | 36 | YES | GOOD | - |
| `cak-foundry/docs/SOURCE-SEPARATION-BUGS-AND-FIXES.md` | 20 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/electron/archive-repackager.js` | 299 | YES | GOOD | - |
| `cak-foundry/electron/bakeme-validator.js` | 46 | YES | GOOD | - |
| `cak-foundry/electron/cak-reader.js` | 424 | YES | GOOD | - |
| `cak-foundry/electron/cak-v83-crypto.js` | 260 | YES | GOOD | - |
| `cak-foundry/electron/cak-v93-backend.js` | 201 | YES | GOOD | - |
| `cak-foundry/electron/cak-v99-key.js` | 193 | YES | GOOD | - |
| `cak-foundry/electron/cak20-reader.js` | 240 | YES | GOOD | - |
| `cak-foundry/electron/game-versions.js` | 103 | YES | GOOD | - |
| `cak-foundry/electron/helpers/secure-loader-zip.ps1` | 28 | YES | GOOD | - |
| `cak-foundry/electron/main.js` | 1689 | YES | GOOD | - |
| `cak-foundry/electron/preload.js` | 75 | YES | GOOD | - |
| `cak-foundry/electron/services/cak-collision-service.js` | 82 | YES | GOOD | - |
| `cak-foundry/electron/services/capability-registry.js` | 56 | YES | GOOD | - |
| `cak-foundry/electron/services/entitlement-token.js` | 43 | YES | GOOD | - |
| `cak-foundry/electron/services/entitlement-token.test.js` | 34 | YES | GOOD | - |
| `cak-foundry/electron/services/game-install-registry.js` | 51 | YES | GOOD | - |
| `cak-foundry/electron/services/loader-diagnostics.js` | 76 | YES | GOOD | - |
| `cak-foundry/electron/services/mod-manifest-manager.js` | 55 | YES | GOOD | - |
| `cak-foundry/electron/services/operation-journal.js` | 40 | YES | GOOD | - |
| `cak-foundry/electron/services/secure-loader-manager.js` | 84 | YES | GOOD | - |
| `cak-foundry/electron/services/secure-loader-release.js` | 101 | YES | GOOD | - |
| `cak-foundry/electron/services/wwe2k25-loader-manager.js` | 126 | YES | GOOD | - |
| `cak-foundry/electron/services/wwe2k25-mod-manager.js` | 95 | YES | GOOD | - |
| `cak-foundry/electron/standalone-cak-main.js` | 6 | YES | GOOD | - |
| `cak-foundry/electron/standalone-cak20-main.js` | 4 | YES | GOOD | - |
| `cak-foundry/electron/standalone-dds-main.js` | 6 | YES | GOOD | - |
| `cak-foundry/electron/standalone-pac19-main.js` | 6 | YES | GOOD | - |
| `cak-foundry/entitlements/README.md` | 57 | YES | GOOD | - |
| `cak-foundry/entitlements/schema.sql` | 21 | YES | GOOD | - |
| `cak-foundry/entitlements/shared.mjs` | 47 | YES | GOOD | - |
| `cak-foundry/entitlements/test/shared.test.mjs` | 32 | YES | GOOD | - |
| `cak-foundry/entitlements/worker.mjs` | 67 | YES | GOOD | - |
| `cak-foundry/entitlements/wrangler.toml.example` | 8 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025122/report.html` | 42 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025122/report.json` | 63 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025238/report.html` | 387 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025238/report.json` | 511 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025559/report.html` | 558 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025559/report.json` | 764 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025642/report.html` | 378 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025642/report.json` | 507 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025759/report.html` | 360 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025759/report.json` | 484 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025955/report.html` | 8117 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-025955/report.json` | 9052 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-030119/report.html` | 890 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-030119/report.json` | 1230 | YES | GOOD | - |
| `cak-foundry/mod-coverage-reports/analyze-20260930-030310/report.html` | 1394 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `cak-foundry/mod-coverage-reports/analyze-20260930-030310/report.json` | 1819 | YES | GOOD | - |
| `cak-foundry/package-lock.json` | 175 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/package.json` | 24 | YES | GOOD | - |
| `cak-foundry/scripts/bake-v93-cli.js` | 52 | YES | GOOD | - |
| `cak-foundry/scripts/build-cak-helper.js` | 24 | YES | GOOD | - |
| `cak-foundry/scripts/build-cak-v93-backend.js` | 36 | YES | GOOD | - |
| `cak-foundry/scripts/build-portable-windows.js` | 95 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/scripts/mod-coverage-checker.js` | 486 | YES | GOOD | - |
| `cak-foundry/scripts/verify-cak-catalog-coverage.js` | 32 | YES | GOOD | - |
| `cak-foundry/scripts/verify-cak-extraction.js` | 58 | YES | GOOD | - |
| `cak-foundry/scripts/verify-cak-v93-protected-writer.js` | 61 | YES | GOOD | - |
| `cak-foundry/scripts/verify-cak-v93.js` | 21 | YES | GOOD | - |
| `cak-foundry/scripts/verify-raw-hash-roundtrip.js` | 86 | YES | GOOD | - |
| `cak-foundry/scripts/verify-repackager.js` | 54 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/AURORA-INTEGRATION-NOTICE.md` | 9 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/AbstractVersionableCakeEntity.cs` | 33 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeDirInfo.cs` | 71 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeEntryLookup.cs` | 46 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeFileBuilder.cs` | 868 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeFileEntry.cs` | 192 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeFileHeaderSection.cs` | 3 | YES | DEAD | stub |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeRegistryFile.cs` | 937 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/CakeTool.csproj` | 53 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Compression/Crunch2.cs` | 89 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Compression/Oodle.cs` | 103 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Crypto/CakeCryptor.cs` | 780 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Crypto/ChaCha20.cs` | 576 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/FilesysDirHeader.cs` | 15 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/AnimProjectBin.cs` | 433 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/MapBinary.cs` | 70 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/DdsHeader.cs` | 247 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/TextureDatabase.cs` | 105 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/TextureEnums.cs` | 50 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/TextureMeta.cs` | 280 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/GameFiles/Textures/TextureUtils.cs` | 640 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Hashing/CRC32C.cs` | 19 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Hashing/FNV1A64.cs` | 30 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Hashing/MetroHash.cs` | 250 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Hashing/UnkHash.cs` | 63 | YES | GOOD-WITH-FIXES | todo |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/NLog.config` | 19 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/PRNG/SFMT.cs` | 266 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Program.cs` | 345 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/ResourceIds.cs` | 72 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Scripts/_Bake_24.bat` | 13 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Scripts/_Bake_25.bat` | 13 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Scripts/_Unpack.bat` | 12 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/CakeTool/Utils.cs` | 70 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/LICENSE.txt` | 21 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/LICENSES/Crunch2/license.txt` | 22 | YES | GOOD | - |
| `cak-foundry/third_party/Nenkai-Bakery/UPSTREAM-README.md` | 44 | YES | GOOD | - |
| `cak-foundry/tools/AuroraCakHelper/AuroraCakHelper.csproj` | 14 | YES | GOOD | - |
| `cak-foundry/tools/AuroraCakHelper/Program.cs` | 344 | YES | GOOD | - |
| `examples/MyGM-StartingCash-50M/README.md` | 9 | YES | GOOD | - |
| `examples/MyGM-StartingCash-50M/tools/extract_named_cak_entry.js` | 55 | YES | GOOD | - |
| `examples/MyGM-StartingCash-50M/tools/inspect_flatbuffer.py` | 103 | YES | GOOD | - |
| `examples/MyGM-StartingCash-50M/tools/make_50m_params.py` | 94 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/.github/workflows/build.yml` | 37 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/README.md` | 34 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/TESTING.md` | 47 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/THIRD_PARTY_NOTICES.md` | 20 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/build.ps1` | 53 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/BUGS-AND-FIXES.md` | 49 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/CHANGED-CONTENT-OVERRIDE-TEST.md` | 83 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/RELEASE-NOTES-1.0.01-RC1.md` | 8 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/docs/RELEASE-NOTES-1.0.02.md` | 15 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/scripts/Prepare-ChangedContentOverrideTest.ps1` | 262 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/scripts/package-release.ps1` | 22 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/core/profiles.cpp` | 90 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/core/profiles.hpp` | 25 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/plugins/mod_loader/mod_loader.cpp` | 261 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/cak_collision.cpp` | 39 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/cak_collision.hpp` | 24 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/cak_validator.cpp` | 323 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/cak_validator.hpp` | 21 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/runtime_config.cpp` | 111 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/runtime_config.hpp` | 24 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/status_message.cpp` | 24 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/src/shared/status_message.hpp` | 16 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/cak_collision_probe.cpp` | 32 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/cak_collision_tests.cpp` | 33 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/cak_validator_probe.cpp` | 19 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/cak_validator_tests.cpp` | 72 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/prepare_override_runner_tests.ps1` | 80 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/runtime_config_tests.cpp` | 40 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/tests/status_message_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/LICENSE.txt` | 82 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/include/MinHook.h` | 186 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/buffer.c` | 313 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/buffer.h` | 43 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/hde64.c` | 336 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/hde64.h` | 113 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/pstdint.h` | 40 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hde/table64.h` | 75 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/hook.c` | 940 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/trampoline.c` | 321 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/third_party/minhook/src/trampoline.h` | 106 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/README.md` | 27 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/THIRD_PARTY_NOTICES.md` | 20 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/build.ps1` | 31 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/docs/BUGS-AND-FIXES.md` | 10 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/docs/RELEASE-NOTES-1.0.01-RC1.md` | 8 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/docs/RELEASE-NOTES-1.0.01.md` | 10 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/scripts/package-release.ps1` | 21 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/core/profiles.cpp` | 66 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/core/profiles.hpp` | 19 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/plugins/mod_loader/mod_loader.cpp` | 244 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/cak_validator.cpp` | 172 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/cak_validator.hpp` | 17 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/runtime_config.cpp` | 99 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/runtime_config.hpp` | 21 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/status_message.cpp` | 24 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/src/shared/status_message.hpp` | 16 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/tests/cak_validator_tests.cpp` | 62 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/tests/runtime_config_tests.cpp` | 27 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/tests/status_message_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/LICENSE.txt` | 82 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/include/MinHook.h` | 186 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/buffer.c` | 313 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/buffer.h` | 43 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/hde64.c` | 336 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/hde64.h` | 113 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/pstdint.h` | 40 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hde/table64.h` | 75 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/hook.c` | 940 | YES | GOOD | - |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/trampoline.c` | 321 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Aurora-Forge-CAK-Mod-Loader/third_party/minhook/src/trampoline.h` | 106 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/README.md` | 173 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/SECURITY.md` | 50 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/TESTING.md` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/THIRD_PARTY_NOTICES.md` | 21 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/build.ps1` | 73 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/ADDON-MANAGEMENT.md` | 38 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/ARCHITECTURE.md` | 95 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/BUGS-AND-FIXES-1.0.02.md` | 11 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/BUGS-AND-FIXES-1.7.7.md` | 24 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` | 153 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/EXPLAIN-LIKE-IM-FIVE.md` | 80 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/METHODOLOGY-AND-PROVENANCE.md` | 134 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/docs/RELEASE-NOTES-TEMPLATE.md` | 39 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/exports.def` | 8 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/scripts/Invoke-WWE2K25ProfileProbe.ps1` | 67 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K25/scripts/package-release.ps1` | 93 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/addon_registry.cpp` | 29 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/addon_registry.hpp` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/addon_selection.cpp` | 93 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/addon_selection.hpp` | 19 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/profiles.cpp` | 91 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/core/profiles.hpp` | 25 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/plugins/mod_loader/mod_loader.cpp` | 421 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/plugins/music_loader/music_loader.cpp` | 148 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/plugins/mygm_mod/mygm_mod.cpp` | 81 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/proxy.cpp` | 302 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/bank_builder.cpp` | 375 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/bank_builder.hpp` | 22 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/cak_validator.cpp` | 224 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/cak_validator.hpp` | 17 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/runtime_config.cpp` | 111 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/runtime_config.hpp` | 24 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/status_message.cpp` | 24 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/src/shared/status_message.hpp` | 16 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/addon_registry_tests.cpp` | 34 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/addon_selection_tests.cpp` | 49 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/approval_repro.cpp` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/bank_builder_tests.cpp` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/cak_validator_tests.cpp` | 62 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/proxy_smoke.cpp` | 42 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/runtime_config_tests.cpp` | 40 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/tests/status_message_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/LICENSE.txt` | 82 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/include/MinHook.h` | 186 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/buffer.c` | 313 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/buffer.h` | 43 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/hde64.c` | 336 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/hde64.h` | 113 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/pstdint.h` | 40 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hde/table64.h` | 75 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/hook.c` | 940 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/trampoline.c` | 321 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K25/third_party/minhook/src/trampoline.h` | 106 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/.github/workflows/build.yml` | 43 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/README.md` | 175 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/SECURITY.md` | 50 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/TESTING.md` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/THIRD_PARTY_NOTICES.md` | 21 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/build.ps1` | 157 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/ADDON-MANAGEMENT.md` | 38 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/ARCHITECTURE.md` | 95 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/BUGS-AND-FIXES-1.7.7.md` | 24 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/CURRENT-STEAM-2026-09-25-STATUS.md` | 103 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/DEVELOPMENT-AND-PROVENANCE-FAQ.md` | 153 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/ENTRANCE-60FPS.md` | 60 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/EXPLAIN-LIKE-IM-FIVE.md` | 80 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/METHODOLOGY-AND-PROVENANCE.md` | 134 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/MOD-MANAGER.md` | 75 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/RELEASE-NOTES-1.7.7.md` | 22 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/docs/RELEASE-NOTES-TEMPLATE.md` | 39 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/exports.def` | 8 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/package-release.ps1` | 93 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/set-loader-test-mode.ps1` | 51 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-current-test-pair.ps1` | 87 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-single-pass-test.ps1` | 56 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-version-independent-update.ps1` | 92 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `loaders/Secure-DataCtrlLink-WWE2K26/scripts/stage-waves-probe-pair.ps1` | 77 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/addon_registry.cpp` | 29 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/addon_registry.hpp` | 58 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/addon_selection.cpp` | 93 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/addon_selection.hpp` | 19 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/profiles.cpp` | 112 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/core/profiles.hpp` | 23 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/entrance_60fps/entrance_60fps.cpp` | 121 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/mod_loader/mod_loader.cpp` | 1385 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/mod_loader/mod_probe_keys.hpp` | 203 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/music_loader/music_loader.cpp` | 158 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/mygm_mod/mygm_mod.cpp` | 81 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/notice_overlay/notice_overlay.cpp` | 687 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/qol_skip/qol_skip.cpp` | 161 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/victory_capture/victory_capture.cpp` | 201 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/waves_water/waves_water.cpp` | 480 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/proxy.cpp` | 261 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/bank_builder.cpp` | 375 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/bank_builder.hpp` | 22 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/cak_validator.cpp` | 172 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/cak_validator.hpp` | 17 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/dlp_inventory.cpp` | 360 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/dlp_inventory.hpp` | 53 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/fps_patch.hpp` | 44 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/logging.cpp` | 28 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/logging.hpp` | 9 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_manifest.cpp` | 207 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_manifest.hpp` | 18 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_selection.cpp` | 349 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/mod_selection.hpp` | 37 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/plugin_interface.hpp` | 17 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/runtime_config.cpp` | 127 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/runtime_config.hpp` | 28 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/status_message.cpp` | 24 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/status_message.hpp` | 16 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/addon_registry_tests.cpp` | 31 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/addon_selection_tests.cpp` | 49 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/bank_builder_tests.cpp` | 67 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/cak_validator_tests.cpp` | 62 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/dlp_inventory_tests.cpp` | 198 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/fps_patch_tests.cpp` | 36 | NO | ORPHANED | untracked |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/mod_manager_smoke.cpp` | 66 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/mod_manifest_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/mod_selection_tests.cpp` | 83 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/proxy_smoke.cpp` | 42 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/runtime_config_tests.cpp` | 43 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/tests/status_message_tests.cpp` | 37 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/LICENSE.txt` | 82 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/include/MinHook.h` | 186 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/buffer.c` | 313 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/buffer.h` | 43 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/hde64.c` | 336 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/hde64.h` | 113 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/pstdint.h` | 40 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hde/table64.h` | 75 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/hook.c` | 940 | YES | GOOD | - |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/trampoline.c` | 321 | YES | GOOD-WITH-FIXES | todo |
| `loaders/Secure-DataCtrlLink-WWE2K26/third_party/minhook/src/trampoline.h` | 106 | YES | GOOD-WITH-FIXES | todo |
| `research/AUDIO-STUDIO-PLAN.md` | 90 | YES | BROKEN | stale_path |
| `research/WWE-2K26-JSFB-INVENTORY.md` | 155 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `research/ghidra-nativeaot/README.md` | 22 | YES | BROKEN | stale_path |
| `research/ghidra-nativeaot/capture_bakery_v99.py` | 64 | YES | BROKEN | stale_path |
| `research/ghidra-nativeaot/ghidra_scripts/AuditReport.java` | 80 | YES | GOOD-WITH-FIXES | todo |
| `research/ghidra-nativeaot/ghidra_scripts/BakerAudit.java` | 91 | YES | GOOD | - |
| `research/ghidra-nativeaot/ghidra_scripts/ExportAllDecompiled.java` | 44 | YES | GOOD | - |
| `research/ghidra-nativeaot/ghidra_scripts/FocusedDecompile.java` | 34 | YES | GOOD | - |
| `research/ghidra-nativeaot/ghidra_scripts/TargetAudit.java` | 43 | YES | GOOD | - |
| `research/ghidra-nativeaot/scripts/DumpFunctionNeighborhood.java` | 41 | YES | BROKEN | stale_path |
| `research/ghidra-nativeaot/scripts/DumpNamedBakeryCryptoFunctions.java` | 27 | YES | GOOD | - |
| `research/ghidra-nativeaot/scripts/DumpV99HashConstants.java` | 17 | YES | GOOD | - |
| `research/ghidra-nativeaot/scripts/FindBakeryCryptoMethods.java` | 43 | YES | GOOD | - |
| `research/ghidra-nativeaot/scripts/FindRuntimeStringCallers.java` | 50 | YES | GOOD | - |
| `research/ghidra-nativeaot/scripts/RunNativeAotAnalyzer.java` | 16 | YES | GOOD | - |
| `scripts/activate-consolidated-animation.py` | 75 | YES | BROKEN | stale_path |
| `scripts/compile-project-reference.py` | 220 | YES | BROKEN | stale_path |
| `scripts/consolidate-workspaces.py` | 60 | YES | BROKEN | stale_path |
| `scripts/finalize-consolidation-docs.py` | 46 | YES | BROKEN | stale_path |
| `scripts/release/README.md` | 54 | YES | GOOD | - |
| `scripts/release/export-current-source.js` | 129 | YES | GOOD | - |
| `scripts/release/export-current-source.test.js` | 29 | YES | GOOD | - |
| `scripts/release/prepare-github-source.js` | 41 | YES | GOOD | - |
| `scripts/repo-knowledge/README.md` | 24 | YES | BROKEN | stale_path |
| `scripts/repo-knowledge/aurora-knowledge-audit.js` | 298 | YES | GOOD | - |
| `scripts/repo-knowledge/aurora-knowledge-query.js` | 39 | YES | GOOD | - |
| `scripts/repo-knowledge/aurora-project-history-search.js` | 121 | YES | GOOD | - |
| `scripts/repo-knowledge/build-tool-capability-catalog.ps1` | 179 | YES | BROKEN | stale_path |
| `scripts/repo-knowledge/parse-session-export.js` | 114 | NO | ORPHANED | untracked |
| `scripts/verify-consolidated-workflow.py` | 27 | YES | BROKEN | stale_path |
| `tools/SaveMemoryProbe/AuroraSaveMemoryProbe.csproj` | 13 | NO | ORPHANED | untracked |
| `tools/SaveMemoryProbe/Program.cs` | 284 | NO | ORPHANED | untracked |
| `tracked-code-files.json` | 1 | NO | ORPHANED | untracked |
| `tutorials/README.md` | 7 | YES | GOOD | - |
| `umbrella-app/AuroraForge.cmd` | 20 | NO | ORPHANED | untracked |
| `umbrella-app/BUILDING.md` | 58 | YES | GOOD | - |
| `umbrella-app/CAK_FOUNDRY_RELEASE_NOTES_1.7.5.md` | 56 | YES | STALE-DOC | release_notes |
| `umbrella-app/FAQ.md` | 49 | YES | GOOD | - |
| `umbrella-app/INSTALLATION_AND_ROLLBACK.md` | 37 | YES | GOOD | - |
| `umbrella-app/INSTALLER.md` | 42 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/LICENSE-GPL-3.0.txt` | 678 | YES | GOOD | - |
| `umbrella-app/PUBLIC_POSTS_2.1.md` | 138 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/PUBLIC_POSTS_CAK_FOUNDRY_v1.7.5.md` | 195 | YES | GOOD | - |
| `umbrella-app/PUBLIC_POSTS_v1.7.5.md` | 154 | YES | GOOD | - |
| `umbrella-app/README.md` | 27 | YES | GOOD | - |
| `umbrella-app/RELEASE_NOTES_1.6.0_RC1.md` | 40 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_1.7.5.md` | 42 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_1.7_MAJOR_RC1.md` | 32 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.0.md` | 33 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.10.md` | 37 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.11.md` | 32 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.12.md` | 34 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.13.md` | 34 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.14.md` | 47 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.2.md` | 34 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.3.md` | 34 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.4.md` | 39 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.5.md` | 27 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.6.md` | 28 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.7.md` | 31 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.8.md` | 32 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.9.md` | 27 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.a.md` | 28 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_2.1.md` | 27 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_3.0.1.md` | 41 | YES | STALE-DOC | release_notes |
| `umbrella-app/RELEASE_NOTES_3.0.2.md` | 47 | NO | ORPHANED | untracked |
| `umbrella-app/RELEASE_VERIFICATION_v1.7.5.md` | 36 | YES | GOOD | - |
| `umbrella-app/VERSION-HISTORY.md` | 308 | YES | GOOD | - |
| `umbrella-app/_md-search/READ-STATUS.md` | 36 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-1.txt` | 59 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-2.txt` | 122 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-3.txt` | 77 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-4.txt` | 53 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-5.txt` | 77 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-6.txt` | 12 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-7.txt` | 54 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/batch-8.txt` | 73 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/compile-master.js` | 93 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/make-batches.js` | 25 | YES | GOOD | - |
| `umbrella-app/_md-search/mdsearch.js` | 175 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-1.md` | 287 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-2.md` | 318 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-3.md` | 245 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-4.md` | 225 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-5.md` | 315 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-6.md` | 218 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-7.md` | 327 | YES | BROKEN | stale_path |
| `umbrella-app/_md-search/notes-batch-8.md` | 356 | YES | BROKEN | stale_path |
| `umbrella-app/app/about.html` | 67 | YES | GOOD | - |
| `umbrella-app/app/access-gate.html` | 26 | YES | GOOD | - |
| `umbrella-app/app/animation-converter.html` | 97 | YES | GOOD | - |
| `umbrella-app/app/app-manifest.json` | 85 | YES | GOOD | - |
| `umbrella-app/app/arena-ring-branding-studio.html` | 87 | YES | GOOD | - |
| `umbrella-app/app/assets/css/aurora-crystal.css` | 333 | YES | GOOD | - |
| `umbrella-app/app/assets/css/forge-workspace.css` | 19 | YES | GOOD | - |
| `umbrella-app/app/assets/css/style.css` | 2818 | YES | GOOD | - |
| `umbrella-app/app/assets/js/about.js` | 47 | YES | GOOD | - |
| `umbrella-app/app/assets/js/access-gate.js` | 57 | YES | GOOD | - |
| `umbrella-app/app/assets/js/active-studio-workflow.js` | 242 | YES | GOOD | - |
| `umbrella-app/app/assets/js/animation-converter-page.js` | 274 | YES | GOOD | - |
| `umbrella-app/app/assets/js/app-config-loader.js` | 82 | YES | GOOD | - |
| `umbrella-app/app/assets/js/audio-studio-page.js` | 333 | YES | GOOD | - |
| `umbrella-app/app/assets/js/aurora-projects.js` | 122 | YES | GOOD | - |
| `umbrella-app/app/assets/js/cak-explorer.js` | 172 | YES | GOOD | - |
| `umbrella-app/app/assets/js/cak20-explorer.js` | 196 | YES | GOOD | - |
| `umbrella-app/app/assets/js/cakeview-visual-quick-start.js` | 102 | YES | GOOD | - |
| `umbrella-app/app/assets/js/caw-builder.js` | 164 | YES | GOOD | - |
| `umbrella-app/app/assets/js/character-viewer.js` | 358 | YES | GOOD | - |
| `umbrella-app/app/assets/js/clips-editor.js` | 31 | NO | ORPHANED | untracked |
| `umbrella-app/app/assets/js/complete-character-guide.js` | 30 | YES | GOOD | - |
| `umbrella-app/app/assets/js/current-workbench.js` | 11 | YES | GOOD | - |
| `umbrella-app/app/assets/js/dds-converter.js` | 173 | YES | GOOD | - |
| `umbrella-app/app/assets/js/desktop-app.js` | 123 | YES | GOOD | - |
| `umbrella-app/app/assets/js/desktop-bridge.js` | 10 | YES | GOOD | - |
| `umbrella-app/app/assets/js/easy-guide-data.js` | 1112 | YES | GOOD | - |
| `umbrella-app/app/assets/js/easy-guide.js` | 231 | YES | GOOD | - |
| `umbrella-app/app/assets/js/entry-studio-page.js` | 290 | YES | GOOD | - |
| `umbrella-app/app/assets/js/entry-studio.js` | 26 | YES | GOOD | - |
| `umbrella-app/app/assets/js/face-calibration-workflow.js` | 210 | YES | GOOD | - |
| `umbrella-app/app/assets/js/face-profile-loader.js` | 52 | YES | GOOD | - |
| `umbrella-app/app/assets/js/face-texture-studio.js` | 1079 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/js/format-inspector.js` | 185 | NO | ORPHANED | untracked |
| `umbrella-app/app/assets/js/handbook-reader.js` | 177 | YES | GOOD | - |
| `umbrella-app/app/assets/js/jsfb-editor.js` | 243 | YES | GOOD | - |
| `umbrella-app/app/assets/js/lmask-idea-library.js` | 293 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/js/lmask-preview.js` | 448 | YES | GOOD | - |
| `umbrella-app/app/assets/js/lmask-profile-loader.js` | 136 | YES | GOOD | - |
| `umbrella-app/app/assets/js/lmask-project-studio.js` | 1039 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/js/lmask-prompt-compiler.js` | 512 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/js/main.js` | 843 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/js/mod-file-inspector.js` | 300 | YES | GOOD | - |
| `umbrella-app/app/assets/js/mod-suite-data.js` | 81 | YES | GOOD | - |
| `umbrella-app/app/assets/js/mod-suite.js` | 157 | YES | GOOD | - |
| `umbrella-app/app/assets/js/mod-workshop.js` | 71 | YES | GOOD | - |
| `umbrella-app/app/assets/js/not-tribute.js` | 168 | YES | GOOD | - |
| `umbrella-app/app/assets/js/pac19-explorer.js` | 138 | YES | GOOD | - |
| `umbrella-app/app/assets/js/profile-placement-view.js` | 143 | NO | ORPHANED | untracked |
| `umbrella-app/app/assets/js/profile-text-editor.js` | 67 | NO | ORPHANED | untracked |
| `umbrella-app/app/assets/js/project-manager.js` | 187 | YES | GOOD | - |
| `umbrella-app/app/assets/js/roster-editors.js` | 188 | YES | GOOD | - |
| `umbrella-app/app/assets/js/save-browser.js` | 126 | NO | ORPHANED | untracked |
| `umbrella-app/app/assets/js/setup.js` | 112 | YES | GOOD | - |
| `umbrella-app/app/assets/js/tool-center.js` | 175 | YES | GOOD | - |
| `umbrella-app/app/assets/js/tool-library.js` | 47 | YES | GOOD | - |
| `umbrella-app/app/assets/js/universe-editor.js` | 9 | YES | GOOD | - |
| `umbrella-app/app/assets/vendor/three/OBJLoader.js` | 955 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/assets/vendor/three/OrbitControls.js` | 1963 | YES | GOOD | - |
| `umbrella-app/app/assets/vendor/three/THREE-LICENSE.txt` | 21 | YES | GOOD | - |
| `umbrella-app/app/assets/vendor/three/three.core.min.js` | 6 | YES | GOOD | - |
| `umbrella-app/app/assets/vendor/three/three.module.min.js` | 6 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/audio-studio.html` | 103 | YES | GOOD | - |
| `umbrella-app/app/aurora-projects.html` | 48 | YES | GOOD | - |
| `umbrella-app/app/cak-explorer.html` | 117 | YES | GOOD | - |
| `umbrella-app/app/cak20-explorer.html` | 96 | YES | GOOD | - |
| `umbrella-app/app/cakeview-visual-quick-start.html` | 99 | YES | GOOD | - |
| `umbrella-app/app/caw-character-builder.html` | 181 | YES | GOOD | - |
| `umbrella-app/app/championship-belt-studio.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/character-viewer.html` | 120 | YES | GOOD | - |
| `umbrella-app/app/clips-editor.html` | 60 | NO | ORPHANED | untracked |
| `umbrella-app/app/complete-character-modding-guide.html` | 197 | YES | GOOD | - |
| `umbrella-app/app/config/app-config.json` | 19 | YES | GOOD | - |
| `umbrella-app/app/config/release-challenge.json` | 7 | YES | GOOD | - |
| `umbrella-app/app/creative-studios.html` | 121 | YES | GOOD | - |
| `umbrella-app/app/current-workbench.html` | 26 | YES | GOOD | - |
| `umbrella-app/app/data/audio/MusicList.jsfb` | 1556 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/data/aurora-projects.json` | 467 | YES | GOOD | - |
| `umbrella-app/app/data/cak-known-paths.json` | 0 | YES | DEAD | empty |
| `umbrella-app/app/data/compatibility/secure-datacrtllink-wwe2k25.json` | 27 | YES | GOOD | - |
| `umbrella-app/app/data/compatibility/secure-datacrtllink.json` | 11 | YES | GOOD | - |
| `umbrella-app/app/data/conversion-matrix.json` | 479 | YES | GOOD | - |
| `umbrella-app/app/data/current-tool-sources.json` | 2435 | YES | GOOD | - |
| `umbrella-app/app/data/not-tribute-2k26.json` | 882 | YES | GOOD | - |
| `umbrella-app/app/data/wwe2k22-modding-facts.json` | 16 | YES | GOOD | - |
| `umbrella-app/app/data/wwe2k26-modding-facts.json` | 110 | YES | BROKEN | stale_path |
| `umbrella-app/app/dds-converter.html` | 93 | YES | GOOD | - |
| `umbrella-app/app/desktop-dashboard.html` | 12 | YES | GOOD | - |
| `umbrella-app/app/docs/mod-file-inspector-sample-slade-summary.txt` | 31 | YES | GOOD | - |
| `umbrella-app/app/downloads/Aurora_Forge_Reader_Handbook.docx` | 2610 | YES | GOOD | - |
| `umbrella-app/app/downloads/Aurora_Forge_Reader_Handbook.pdf` | 23675 | YES | GOOD | - |
| `umbrella-app/app/entrance-gear-studio.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/entry-studio.html` | 130 | YES | GOOD | - |
| `umbrella-app/app/face-calibration-workflow.html` | 290 | YES | GOOD | - |
| `umbrella-app/app/face-texture-studio.html` | 283 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/faction-pack-builder.html` | 74 | YES | GOOD | - |
| `umbrella-app/app/faq.html` | 74 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/format-inspector.html` | 72 | NO | ORPHANED | untracked |
| `umbrella-app/app/gear-attire-studio.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/handbook-reader.html` | 89 | YES | GOOD | - |
| `umbrella-app/app/ideas/lmask/default_design_ideas.json` | 407 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/index.html` | 78 | YES | GOOD | - |
| `umbrella-app/app/jsfb-editor.html` | 130 | YES | GOOD | - |
| `umbrella-app/app/knowledgebase.html` | 12 | YES | GOOD | - |
| `umbrella-app/app/lmask-idea-library.html` | 164 | YES | GOOD | - |
| `umbrella-app/app/lmask-mapping-handoff.html` | 185 | YES | GOOD | - |
| `umbrella-app/app/lmask-project-studio.html` | 243 | YES | GOOD | - |
| `umbrella-app/app/logo-emblem-studio.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/luchador-mask-generator.html` | 222 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/material-fabric-studio.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/mod-file-inspector.html` | 216 | YES | GOOD | - |
| `umbrella-app/app/mod-suite.html` | 91 | YES | GOOD | - |
| `umbrella-app/app/mod-workshop.html` | 33 | YES | GOOD | - |
| `umbrella-app/app/normal-map-shader-helper.html` | 94 | YES | GOOD | - |
| `umbrella-app/app/not-tribute.html` | 112 | YES | GOOD | - |
| `umbrella-app/app/pac19-explorer.html` | 106 | YES | GOOD | - |
| `umbrella-app/app/profile-text-editor.html` | 41 | NO | ORPHANED | untracked |
| `umbrella-app/app/profiles/face/ColeQuinn.json` | 351 | YES | GOOD | - |
| `umbrella-app/app/profiles/face/Slade.json` | 353 | YES | GOOD | - |
| `umbrella-app/app/profiles/face/profiles.json` | 4 | YES | GOOD | - |
| `umbrella-app/app/profiles/face/reference_maps/ColeQuinn_layout_legend.txt` | 51 | YES | GOOD | - |
| `umbrella-app/app/profiles/face/reference_maps/Slade_layout_legend.txt` | 51 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/ReyMysterio2019.json` | 246 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/custom_profile_example.json` | 237 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/profiles/lmask/cutout_luchador_mask_v1.json` | 306 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/generic_hood_wrap_v1.json` | 236 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/profiles/lmask/profiles.json` | 6 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/reference_maps/ReyMysterio2019_layout_legend.txt` | 38 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/reference_maps/customprofileexample_layout_legend.txt` | 36 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/reference_maps/cutoutluchadormaskv1_layout_legend.txt` | 43 | YES | GOOD | - |
| `umbrella-app/app/profiles/lmask/reference_maps/generichoodwrapv1_layout_legend.txt` | 36 | YES | GOOD | - |
| `umbrella-app/app/project-manager.html` | 119 | YES | GOOD | - |
| `umbrella-app/app/reference-cleanup-pipeline.html` | 75 | YES | GOOD | - |
| `umbrella-app/app/roster-editors.html` | 146 | YES | GOOD | - |
| `umbrella-app/app/save-browser.html` | 35 | NO | ORPHANED | untracked |
| `umbrella-app/app/setup.html` | 115 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Animation/Victory/100.adefs` | 121 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Animation/Victory/100.clips` | 16666 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Arena/ArenaData.jsfb` | 2566 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Audio/Generated/BnkPckData.jsfb` | 69 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Audio/MusicList.jsfb` | 1432 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Audio/RA_LINES_PS/directory_listing.adb2` | 19129 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Belts/BeltsData/BeltsData_AssetMap.jsfb` | 444 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Championship_Titles/BeltDataTable.jsfb` | 615 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Characters/CharacterMapping.jsfb` | 1927 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/CopyrightData.jsfb` | 239 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/EtcDesignData.jsfb` | 20 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/EtcDesignMenuAssetData.jsfb` | 288 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/MatchUpScreenAsset.jsfb` | 229 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/MatchupMenuAssetData.jsfb` | 311 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/NameplateAnimeData.jsfb` | 157 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/NameplateData.jsfb` | 200 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/ReplayData.jsfb` | 198 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/ReplayMenuAssetData.jsfb` | 276 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/TransitionData.jsfb` | 35 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/CreateShow/TransitionMenuAssetData.jsfb` | 244 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Cutscene/CutsceneNoRegistry.jsfb` | 2373 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Cutscene/ListData/CutsceneCastData.jsfb` | 687 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Entrances/EntranceListData.jsfb` | 10287 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Entrances/VictoryListData.jsfb` | 861 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/EnvironmentSetup/PropsPositions.jsfb` | 49 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_17.jsfb` | 9 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_19.jsfb` | 12 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_Ambulance.jsfb` | 11 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_Casket.jsfb` | 10 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_EliminationChamber.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_ExtremeRules.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_HIAC.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_LastManStanding.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_SteelCage.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Environment/PropsSet/PropsSet_Underground.jsfb` | 2 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/GMMode/stars.jsfb` | 1208 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Hide/HideCtrlData.hidelink.jsfb` | 149513 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Logo/CrowdSigns.jsfb` | 5818 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/MSC/Global/Soundtracks.jsfb` | 33 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/MatchCreator/MatchCreatorTables.jsfb` | 904 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/MoveData/CAMMoveData.jsfb` | 50050 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Movies/MovieDataTable.jsfb` | 6153 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Particle/gamejptclconfig.jsfb` | 742 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/11017_Dent_able_Chair_Black.mcd` | 21275 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/11017_Dent_able_Chair_Black.mtls` | 10 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/11017_PropConfig.jsfb` | 52 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair.hkt` | 203 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair_b.hkt` | 145 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/11017_C4_Chair/havok/Chair_o.hkt` | 130 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/4116_Light_Tube/4116_PropConfig.jsfb` | 62 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9410_ringbell/9410_PropConfig.jsfb` | 25 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9410_ringbell/9410_WWE_Microphone.mcd` | 644 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9410_ringbell/9410_WWE_Microphone.mtls` | 6 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9410_ringbell/havok/Tray.hkt` | 171 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/9411_PropConfig.jsfb` | 47 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/9411_Trash_Can.mcd` | 4845 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/9411_Trash_Can.mtls` | 8 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_01.hkt` | 211 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_02.hkt` | 211 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9411_openchair/havok/Trash_Can_03.hkt` | 259 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9412_MamaRhodesBelt/9412_Belt.mcd` | 7955 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9412_MamaRhodesBelt/9412_Belt.mtls` | 5 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9412_MamaRhodesBelt/havok/Default.hkt` | 374 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9413_IvarShieldWeapon/9413_PropConfig.jsfb` | 44 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9413_IvarShieldWeapon/9413_Shield.mcd` | 19577 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9413_IvarShieldWeapon/9413_Shield.mtls` | 5 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9413_IvarShieldWeapon/havok/Lid.hkt` | 240 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/9414_PropConfig.jsfb` | 35 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/9414_Shillelagh.mcd` | 656 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/9414_Shillelagh.mtls` | 7 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/havok/Bat.hkt` | 106 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9414_Shillelagh/havok/Bat_v2019.hkt` | 106 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9415_Tazer/9415_PropConfig.jsfb` | 28 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9415_Tazer/9415_Tazer.mcd` | 1407 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9415_Tazer/9415_Tazer.mtls` | 7 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9415_Tazer/havok/Tazer.hkt` | 106 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9416_Sword/9416_DM_Sword.mcd` | 6498 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9416_Sword/9416_DM_Sword.mtls` | 6 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9416_Sword/9416_PropConfig.jsfb` | 44 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/9416_Sword/havok/hammer.hkt` | 135 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Props/PropsData/PropsData_AssetMap.jsfb` | 1777 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Roster/CharMoveSetDataTable.jsfb` | 106552 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Roster/CharProfilePro.jsfb` | 320 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Roster/CharProfileTable.jsfb` | 13364 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Roster/FaceTextures.jsfb` | 261 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ARA.sdb` | 281544 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ENG.sdb` | 209143 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/FRA.sdb` | 230073 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/GER.sdb` | 228442 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/ITA.sdb` | 215581 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Sdb/SPA.sdb` | 218374 | YES | GOOD | - |
| `umbrella-app/app/skeletons/14000-base/BakeMe/Stable/TeamsTable.jsfb` | 611 | YES | GOOD | - |
| `umbrella-app/app/tattoo-pipeline.html` | 768 | YES | GOOD | - |
| `umbrella-app/app/tool-center.html` | 12 | YES | GOOD | - |
| `umbrella-app/app/tool-library.html` | 15 | YES | GOOD | - |
| `umbrella-app/app/tools.html` | 139 | YES | GOOD | - |
| `umbrella-app/app/tools/access-gate/patreon-access.js` | 391 | YES | GOOD | - |
| `umbrella-app/app/tools/access-gate/patreon-access.test.js` | 351 | YES | GOOD | - |
| `umbrella-app/app/tools/animation-converter/README.txt` | 47 | YES | GOOD | - |
| `umbrella-app/app/tools/animation-converter/SHA256SUMS.txt` | 1 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-helper/README.txt` | 13 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/AURORA-INTEGRATION-NOTICE.md` | 9 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/CRUNCH2-LICENSE.txt` | 22 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/FTribTool.deps.json` | 1186 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/tools/cak-v93/FTribTool.runtimeconfig.json` | 15 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/NENKAI-BAKERY-MIT-LICENSE.txt` | 21 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/NLog.config` | 19 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/_Bake_24.bat` | 13 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/_Bake_25.bat` | 13 | YES | GOOD | - |
| `umbrella-app/app/tools/cak-v93/_Unpack.bat` | 12 | YES | GOOD | - |
| `umbrella-app/app/tools/pac19-helper/THIRD-PARTY-NOTICES.md` | 19 | YES | GOOD | - |
| `umbrella-app/app/tools/texconv/LICENSE.txt` | 21 | YES | GOOD | - |
| `umbrella-app/app/tools/texconv/SOURCE.txt` | 14 | YES | GOOD | - |
| `umbrella-app/app/tools/wwe2k25-loader/README.txt` | 17 | YES | GOOD | - |
| `umbrella-app/app/tools/wwe2k25-loader/SHA256SUMS.txt` | 2 | YES | GOOD | - |
| `umbrella-app/app/tools/wwe2k25-loader/plugins/AuroraForge.CAKModLoader.ftrib` | 33871 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/app/training/animated-tutorial-clips/README.txt` | 16 | YES | GOOD | - |
| `umbrella-app/app/tutorials.html` | 67 | YES | GOOD | - |
| `umbrella-app/app/universe-editor.html` | 10 | YES | GOOD | - |
| `umbrella-app/docs/ADR-002-standalone-tools-sdcl-addons-and-build-profiles.md` | 71 | YES | GOOD | - |
| `umbrella-app/docs/AURORA-FORGE-CAPABILITY-MAP.md` | 86 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/docs/AURORA-FORGE-COMPETITOR-CHECKPOINT-MATRIX.md` | 85 | YES | GOOD | - |
| `umbrella-app/docs/CAK-EXTRACT-REBUILD.md` | 29 | YES | GOOD | - |
| `umbrella-app/docs/CURRENT-WWE2K26-LOADER-STATUS-2026-09-26.md` | 107 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/docs/OWNER-KEY.md` | 120 | NO | ORPHANED | untracked |
| `umbrella-app/docs/PUBLIC_LAUNCH_KIT_BETA2.md` | 163 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/docs/not-tribute/CAPABILITY-AUDIT-2K26.md` | 78 | YES | GOOD-WITH-FIXES | hardcoded_path |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-ARENA-SCENE-EVIDENCE.md` | 99 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-AUDIO-COMPATIBILITY.md` | 163 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-COMPATIBILITY-MAP.md` | 201 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-IMPLEMENTATION-PLAN.md` | 356 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-INVENTORY.md` | 91 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-MATCHTYPE-EVIDENCE.md` | 103 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-MOVESET25-EVIDENCE.md` | 72 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md` | 131 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md` | 187 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-YCL-EVIDENCE.md` | 85 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/MODSGOHERE-LAYOUT.md` | 357 | YES | GOOD | - |
| `umbrella-app/docs/not-tribute/SAVE-EDITING-MEMORY-MODEL.md` | 95 | NO | ORPHANED | untracked |
| `umbrella-app/docs/not-tribute/TRIBUTE-PARITY-MAP.md` | 84 | YES | GOOD | - |
| `umbrella-app/electron-builder.config.cjs` | 38 | YES | GOOD | - |
| `umbrella-app/electron-builder.yml` | 60 | YES | GOOD | - |
| `umbrella-app/electron/access-start.js` | 88 | NO | ORPHANED | untracked |
| `umbrella-app/electron/access-start.test.js` | 74 | NO | ORPHANED | untracked |
| `umbrella-app/electron/archive-repackager.js` | 299 | YES | GOOD | - |
| `umbrella-app/electron/cak-engines.js` | 30 | YES | GOOD | - |
| `umbrella-app/electron/cak-reader.js` | 424 | YES | GOOD | - |
| `umbrella-app/electron/cak-v93-backend.js` | 201 | YES | GOOD | - |
| `umbrella-app/electron/cak-v99-key.js` | 193 | YES | GOOD | - |
| `umbrella-app/electron/cak20-reader.js` | 240 | YES | GOOD | - |
| `umbrella-app/electron/helpers/secure-loader-zip.ps1` | 28 | YES | GOOD | - |
| `umbrella-app/electron/main-access.integration.test.js` | 156 | NO | ORPHANED | untracked |
| `umbrella-app/electron/main.js` | 2643 | YES | GOOD | - |
| `umbrella-app/electron/owner-build.js` | 25 | YES | GOOD | - |
| `umbrella-app/electron/owner-key.js` | 282 | NO | ORPHANED | untracked |
| `umbrella-app/electron/owner-key.test.js` | 301 | NO | ORPHANED | untracked |
| `umbrella-app/electron/preload.js` | 179 | YES | GOOD | - |
| `umbrella-app/electron/services/animation-converter-service.js` | 306 | YES | GOOD | - |
| `umbrella-app/electron/services/animation-converter-service.test.js` | 83 | YES | GOOD | - |
| `umbrella-app/electron/services/animation-package-analyzer.js` | 183 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/animation-package-analyzer.test.js` | 115 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/audio-studio-service.js` | 589 | YES | GOOD | - |
| `umbrella-app/electron/services/audio-studio-service.test.js` | 141 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/cak-collision-service.js` | 84 | YES | GOOD | - |
| `umbrella-app/electron/services/capability-registry.js` | 56 | YES | GOOD | - |
| `umbrella-app/electron/services/clips-editor-service.js` | 141 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/clips-editor-service.test.js` | 61 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/entry-studio-roster-action.test.js` | 33 | YES | GOOD | - |
| `umbrella-app/electron/services/entry-studio-service.js` | 427 | YES | BROKEN | stale_path |
| `umbrella-app/electron/services/format-inspector-service.js` | 166 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/format-inspector-service.test.js` | 192 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/game-install-registry.js` | 51 | YES | GOOD | - |
| `umbrella-app/electron/services/game-profiles.js` | 20 | YES | GOOD | - |
| `umbrella-app/electron/services/gamesave-service.js` | 230 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/gamesave-service.test.js` | 154 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/invoke-tool-module.cjs` | 22 | YES | GOOD | - |
| `umbrella-app/electron/services/jsfb-editor-service.js` | 355 | YES | GOOD | - |
| `umbrella-app/electron/services/jsfb-editor-service.test.js` | 190 | YES | GOOD | - |
| `umbrella-app/electron/services/loader-diagnostics.js` | 78 | YES | GOOD | - |
| `umbrella-app/electron/services/mod-manifest-manager.js` | 57 | YES | GOOD | - |
| `umbrella-app/electron/services/music-cak.js` | 24 | YES | GOOD | - |
| `umbrella-app/electron/services/not-tribute-service.js` | 377 | YES | GOOD | - |
| `umbrella-app/electron/services/not-tribute-service.test.js` | 61 | YES | GOOD | - |
| `umbrella-app/electron/services/operation-journal.js` | 40 | YES | GOOD | - |
| `umbrella-app/electron/services/profile-text-editor-service.js` | 47 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/profile-text-editor-service.test.js` | 40 | NO | ORPHANED | untracked |
| `umbrella-app/electron/services/roster-editor-service.js` | 447 | YES | GOOD | - |
| `umbrella-app/electron/services/roster-editor-service.test.js` | 96 | YES | GOOD | - |
| `umbrella-app/electron/services/secure-loader-manager.js` | 86 | YES | GOOD | - |
| `umbrella-app/electron/services/secure-loader-release.js` | 101 | YES | GOOD | - |
| `umbrella-app/electron/services/tool-library-service.js` | 64 | YES | GOOD | - |
| `umbrella-app/electron/services/universe-profile-service.js` | 22 | YES | GOOD | - |
| `umbrella-app/electron/services/universe-profile-service.test.js` | 42 | YES | GOOD | - |
| `umbrella-app/electron/services/update-service.js` | 164 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/electron/standalone-cak-main.js` | 6 | YES | GOOD | - |
| `umbrella-app/electron/standalone-cak20-main.js` | 4 | YES | GOOD | - |
| `umbrella-app/electron/standalone-dds-main.js` | 6 | YES | GOOD | - |
| `umbrella-app/electron/standalone-pac19-main.js` | 6 | YES | GOOD | - |
| `umbrella-app/electron/workbench-main.js` | 5 | YES | GOOD | - |
| `umbrella-app/installer/LOADER-ONLY-INSTALLER.md` | 22 | YES | GOOD | - |
| `umbrella-app/installer/installer.nsh` | 3 | YES | GOOD | - |
| `umbrella-app/installer/loader-only.nsi` | 158 | YES | GOOD | - |
| `umbrella-app/launch-forge.bat` | 25 | YES | GOOD | - |
| `umbrella-app/package-lock.json` | 4047 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/package.json` | 65 | YES | GOOD | - |
| `umbrella-app/patches/animation-converter-asar-skeleton-fix.patch` | 103 | YES | GOOD | - |
| `umbrella-app/scripts/analyze-2k22-format.js` | 120 | YES | GOOD | - |
| `umbrella-app/scripts/analyze-cak-name-records.js` | 89 | YES | GOOD | - |
| `umbrella-app/scripts/analyze-cak20-format.js` | 170 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/scripts/analyze-name-table.js` | 42 | YES | GOOD | - |
| `umbrella-app/scripts/analyze-wwe2k26-registry-matches.js` | 39 | YES | GOOD | - |
| `umbrella-app/scripts/audit-capabilities.js` | 360 | YES | GOOD | - |
| `umbrella-app/scripts/audit-extracted-layouts.js` | 159 | YES | GOOD | - |
| `umbrella-app/scripts/audit-nested-git-repos.js` | 124 | YES | GOOD | - |
| `umbrella-app/scripts/audit-outer-source-coverage.js` | 227 | YES | GOOD | - |
| `umbrella-app/scripts/audit-umbrella-coverage.js` | 227 | YES | GOOD | - |
| `umbrella-app/scripts/build-cak-helper.js` | 23 | YES | GOOD | - |
| `umbrella-app/scripts/build-cross-generation-path-catalog.js` | 50 | YES | GOOD | - |
| `umbrella-app/scripts/build-current-workbench.js` | 41 | YES | GOOD | - |
| `umbrella-app/scripts/build-loader-only-installer.js` | 33 | YES | GOOD | - |
| `umbrella-app/scripts/build-native-linux.js` | 54 | YES | GOOD | - |
| `umbrella-app/scripts/build-owner-windows.js` | 73 | YES | GOOD | - |
| `umbrella-app/scripts/build-pac19-helper.js` | 26 | YES | GOOD | - |
| `umbrella-app/scripts/build-save-browser-page.py` | 39 | NO | ORPHANED | untracked |
| `umbrella-app/scripts/build-source-downloads.js` | 383 | YES | GOOD | - |
| `umbrella-app/scripts/build-standalone-windows.js` | 122 | YES | GOOD | - |
| `umbrella-app/scripts/build-true-portable-windows.js` | 160 | YES | GOOD | - |
| `umbrella-app/scripts/build-wwe2k26-catalog-from-registry.js` | 209 | YES | GOOD | - |
| `umbrella-app/scripts/build-wwe2k26-texture-headers.js` | 100 | YES | GOOD | - |
| `umbrella-app/scripts/caa-save-detector.js` | 118 | NO | ORPHANED | untracked |
| `umbrella-app/scripts/check-environment.js` | 41 | YES | GOOD | - |
| `umbrella-app/scripts/clean-dist.js` | 17 | YES | GOOD | - |
| `umbrella-app/scripts/create-final-portable-zip.ps1` | 133 | YES | GOOD | - |
| `umbrella-app/scripts/create-linux-archive.py` | 25 | YES | GOOD | - |
| `umbrella-app/scripts/create-workbench-zip.ps1` | 25 | YES | GOOD | - |
| `umbrella-app/scripts/generate-cak-known-paths.js` | 30 | YES | GOOD | - |
| `umbrella-app/scripts/generate-release-challenge.js` | 32 | YES | GOOD | - |
| `umbrella-app/scripts/helpers/create-test-zip.ps1` | 6 | YES | GOOD | - |
| `umbrella-app/scripts/import-missing-outer-source.js` | 123 | YES | GOOD | - |
| `umbrella-app/scripts/inspect-cak-string-table.js` | 38 | YES | GOOD | - |
| `umbrella-app/scripts/install-game-loaders.ps1` | 207 | YES | GOOD | - |
| `umbrella-app/scripts/live-secure-loader-acceptance.js` | 66 | YES | GOOD | - |
| `umbrella-app/scripts/merge-cak-catalogs.js` | 29 | YES | GOOD | - |
| `umbrella-app/scripts/owner-key.js` | 203 | NO | ORPHANED | untracked |
| `umbrella-app/scripts/prepare-installer-assets.js` | 50 | YES | GOOD | - |
| `umbrella-app/scripts/prepare-runtime-staging.js` | 103 | YES | GOOD | - |
| `umbrella-app/scripts/prepare-tool-library.js` | 39 | YES | GOOD | - |
| `umbrella-app/scripts/probe-2k22-header.js` | 74 | YES | GOOD | - |
| `umbrella-app/scripts/rebuild-working-cv-caks-oodle-test.js` | 132 | YES | GOOD | - |
| `umbrella-app/scripts/recover-cak-paths-from-2k26.js` | 167 | YES | GOOD | - |
| `umbrella-app/scripts/render-handbook-qa.py` | 52 | YES | GOOD | - |
| `umbrella-app/scripts/restore-workbench-runtime.js` | 35 | YES | GOOD | - |
| `umbrella-app/scripts/sample-cak-name-cipher.js` | 35 | YES | GOOD | - |
| `umbrella-app/scripts/shorten-library-paths.js` | 179 | YES | GOOD | - |
| `umbrella-app/scripts/summarize-capabilities.js` | 141 | YES | GOOD | - |
| `umbrella-app/scripts/sync-current-tools.js` | 32 | YES | GOOD | - |
| `umbrella-app/scripts/test-expand-names.js` | 20 | YES | GOOD | - |
| `umbrella-app/scripts/verify-cak-catalog-coverage.js` | 28 | YES | GOOD | - |
| `umbrella-app/scripts/verify-cak-extraction.js` | 54 | YES | GOOD | - |
| `umbrella-app/scripts/verify-cak20-reader.js` | 59 | YES | GOOD | - |
| `umbrella-app/scripts/verify-current-workbench-artifact.js` | 32 | YES | GOOD | - |
| `umbrella-app/scripts/verify-current-workbench-runtime.js` | 37 | YES | GOOD | - |
| `umbrella-app/scripts/verify-dds-converter.js` | 42 | YES | GOOD | - |
| `umbrella-app/scripts/verify-docx-structure.py` | 85 | YES | GOOD | - |
| `umbrella-app/scripts/verify-final-portable.js` | 169 | YES | GOOD | - |
| `umbrella-app/scripts/verify-installer.js` | 74 | YES | GOOD | - |
| `umbrella-app/scripts/verify-loader-only-installer.js` | 22 | YES | GOOD | - |
| `umbrella-app/scripts/verify-mod-manifest-manager.js` | 18 | YES | GOOD | - |
| `umbrella-app/scripts/verify-mod-workshop-services.js` | 130 | YES | GOOD | - |
| `umbrella-app/scripts/verify-pac19-helper.js` | 22 | YES | GOOD | - |
| `umbrella-app/scripts/verify-package.js` | 494 | YES | GOOD | - |
| `umbrella-app/scripts/verify-packaged-workbench.js` | 64 | YES | GOOD-WITH-FIXES | todo |
| `umbrella-app/scripts/verify-repackager.js` | 50 | YES | GOOD | - |
| `umbrella-app/scripts/verify-standalone-staging.js` | 32 | YES | GOOD | - |
| `umbrella-app/scripts/verify-tool-library.js` | 31 | YES | GOOD | - |
| `umbrella-app/tools/AuroraCakHelper/AuroraCakHelper.csproj` | 14 | YES | GOOD | - |
| `umbrella-app/tools/AuroraCakHelper/Program.cs` | 267 | YES | GOOD | - |
| `umbrella-app/tools/AuroraPac19Helper/AuroraPac19Helper.csproj` | 14 | YES | GOOD | - |
| `umbrella-app/tools/AuroraPac19Helper/Program.cs` | 612 | YES | GOOD | - |
| `umbrella-app/tools/AuroraPac19Helper/THIRD-PARTY-NOTICES.md` | 19 | YES | GOOD | - |
| `umbrella-app/website/README.md` | 45 | YES | GOOD | - |
| `umbrella-app/website/app.js` | 54 | YES | GOOD | - |
| `umbrella-app/website/beta3.html` | 18 | YES | GOOD | - |
| `umbrella-app/website/beta4.html` | 148 | YES | GOOD | - |
| `umbrella-app/website/cak-foundry.html` | 294 | YES | GOOD | - |
| `umbrella-app/website/downloads/README.txt` | 96 | YES | GOOD | - |
| `umbrella-app/website/downloads/SHA256SUMS.txt` | 9 | YES | GOOD | - |
| `umbrella-app/website/index.html` | 300 | YES | GOOD | - |
| `umbrella-app/website/install.html` | 235 | YES | GOOD | - |
| `umbrella-app/website/source.html` | 129 | YES | GOOD | - |
| `umbrella-app/website/styles.css` | 1470 | YES | GOOD | - |

---
Generated from comprehensive-review.py which read every file in full. Date: 2026-11-04.
