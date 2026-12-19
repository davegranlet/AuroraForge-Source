
---

# Source-coverage audit and truth map

This section was added after checking the five authoritative report documents named for this task. It explains what each document contributes and resolves places where the documents describe their own coverage differently.

## The five report sources

| Source | What it contributes | Direct status |
|---|---|---|
| `C:\nt100-codebasemain\AGENTS.md` | Standing rules, canonical locations, safeguards, workflow rules, acceptance gates, and project authority | Authoritative operating rules |
| `C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md` | The chronological live ledger: completed work, failed tests, runtime observations, hashes, artifacts, open questions, and next actions | Authoritative current-state ledger |
| `C:\nt100-codebasemain\ELI5-COMPLETE-GUIDE.md` | Plain-English architecture, folder map, pipeline explanation, glossary, common tasks, and quick reference | Readable synthesis; not a replacement for evidence |
| `C:\nt100-codebasemain\APP-UNDERSTANDING.md` | File-level understanding inventory, tool families, services, formats, and claimed read status | Useful map, but its read-status claims must be reconciled with the master review |
| `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\MASTER-REPORT.md` | Repository-wide review scope, area reports, good code, risks, duplicates, generated/decompiled boundaries, and review conclusions | Review summary and coverage authority for the audit |

## What the project is, in simple words

Aurora Forge is a tool family for inspecting, converting, authoring, packaging, and loading WWE game assets. The important path is not one program. It is a chain:

1. The desktop Electron app gives the operator a user interface.
2. Services connect UI actions to conversion, inspection, archive, audio, entry-studio, and format operations.
3. Animation tools decode WWE 2K19 PAC/entrance data and turn it into intermediate animation records.
4. The clips codec reads and writes bone motion, timing groups, dense values, and entropy-coded values.
5. ADefs describe how animation pieces are organized and played.
6. SDB stores 2K26-specific indexed data and uses its own offset-keyed cipher.
7. JSFB tables register or append the resulting records without rebuilding valid stock data with lossy writers.
8. CAK tooling packages the payload into a game archive.
9. The loader makes the package available to WWE 2K26.
10. Offline checks and, only when authorized, owner-run game tests determine whether the result is structurally valid and actually plays.

A file can pass one step and fail another. A valid archive is not proof that the animation is faithful. A successful loader acceptance is not proof that the owner saw the correct entrance. Runtime playback is not proof that the source motion was preserved exactly.

## The current project truth

The documents describe a historical conversion target of WWE 2K19 wrestler `273 / DOLPH ZIGGLER 1` into WWE 2K26 slot `14002 / test557`. The standing rules require preservation of source choreography, root travel, legs and feet, timing, and companion behavior. They prohibit silently replacing the source with unrelated native motion.

The user has since stated that the entrance and victory conversions already played successfully and that the project has moved on. That later owner statement is not the same thing as the older ledger’s earlier acceptance gates, so this guide keeps both facts separate: the documents record the historical investigation and the owner’s later project-status correction supersedes the old implication that those conversions were still the current objective.

The newest ledger entries in `CURRENT-STATE.md` are dated 2026-11-02 and concern extracted-tool compatibility and QOL skip runtime verification. They record QOL Skip installed and owner-runtime-verified, plus multiple extracted-tool compatibility passes. Those are newer than the older entrance-conversion investigation entries.

## Fact labels used in this guide

- **Rule:** an instruction that controls future work, primarily from `AGENTS.md`.
- **Observed:** a directly recorded command result, file state, hash, runtime observation, or test result.
- **Worker report:** a result written by another analysis or review worker; useful evidence, but still checked against current files.
- **Hypothesis:** a proposed explanation that is not proven.
- **Historical:** true about an earlier state but not automatically true now.
- **Unknown:** the supplied material does not prove the claim.

## Repeated knowledge

These themes appear in multiple sources:

- `C:\nt100-codebasemain` is the canonical active repository.
- `AGENTS.md` supplies the standing rules; `docs\private\aug26\CURRENT-STATE.md` supplies the live ledger.
- `animation\tools\` is the strongest/current animation implementation area.
- The conversion chain involves 2K19 extraction and decoding, clips, ADefs, SDB, JSFB registration, CAK packaging, loader handling, and runtime validation.
- Source choreography and timing must be preserved; structural scaffolding is not the same as animated content.
- Successful static parsing, archive integrity, loader acceptance, editor reopening, and owner-observed playback are separate gates.
- The project has many historical, generated, decompiled, duplicated, and archived files. Their presence does not make them active production code.
- Protected areas, private research, installed game files, and owner mods must not be casually edited or published.
- The project uses evidence ledgers, hashes, rollback copies, explicit paths, and dated status entries to prevent accidental loss of known-good work.

## Unique knowledge by source

### AGENTS.md uniquely supplies

- The authoritative-location rule and the `C:\AFnt100b3` alias relationship.
- The exact canonical active workflow and tool roots.
- Rules for IDs, hash identity, body-record selection, timing preservation, raw SDB storage, archive basename/key derivation, and protected files.
- The owner-only runtime handoff rule: when a game launch is required, state the exact test and stop waiting for the owner’s result.
- No-commit, no-push, no-release boundaries.

### CURRENT-STATE.md uniquely supplies

- The dated chronological history of experiments, failures, rollbacks, runtime results, worker handoffs, and current priorities.
- Exact artifact names, evidence locations, hashes, and next-step records.
- The newest extracted-tools compatibility and QOL Skip verification entries.
- Corrections to earlier conclusions, which is why the document must be read chronologically rather than treated as one undifferentiated status paragraph.

### ELI5-COMPLETE-GUIDE.md uniquely supplies

- The child-simple explanation of the folder map and format pipeline.
- The glossary for CAK, clips, ADefs, SDB, JSFB, PAC, FNV-1a64, phases, companions, Electron, IPC, SLERP, Ghidra, and FlatBuffers.
- Common task recipes for converting an entrance, fixing a tool, adding a format, and investigating a format.
- The quick-reference table for locating the rules, status, tools, app, loaders, CAK tools, documentation, research, and history.

### APP-UNDERSTANDING.md uniquely supplies

- A named inventory of core animation files and their roles.
- The file families for clips, ADefs, SDB, JSFB, format detection, audio, YCL, gamesave, and companion timelines.
- The Electron service inventory and integration points.
- A read-status table that is useful for navigation but must not be treated as stronger than the master review’s explicit scope and characterization boundaries.

### MASTER-REPORT.md uniquely supplies

- The review-area report list and repository scale: approximately 381,636 files on disk, about 65 GB, and approximately 26,425 non-binary code/note files after exclusions.
- The distinction between files read in full and generated/decompiled/build/binary categories characterized rather than individually line-read.
- The strongest-code assessment: clips codec, ADefs, 2K19 processing, SDB, JSFB append tooling, format detection, loaders, and Electron patterns.
- The risk inventory: hardcoded machine paths, stubs, duplicate loader code, corrupted `operation-journal.js`, stale entry-studio paths, inconsistent exports, uneven tests, duplicate CAK reports, and `.git.embedded-backup` bloat.
- The orphaned/lost/duplicate inventory and area-report structure.

## Important contradictions and how to read them

1. **Line count for CURRENT-STATE.md:** one document says `8,567` lines while the current file read during this guide build contains `8,562` lines. Use the current file’s measured count for the current filesystem; treat older counts as historical snapshots.
2. **“Complete read” language:** `APP-UNDERSTANDING.md` lists some large files as only partly read, while `MASTER-REPORT.md` describes a broader review and explicitly distinguishes full reads from characterization. Do not collapse these into one claim. The master report’s scope statement governs the review’s categories; each file-level claim remains subject to its stated limitation.
3. **Historical entrance status versus later owner correction:** older ledger entries describe unfinished or rejected diagnostic stages. The owner later stated that the entrance and victory conversions played successfully and that the project moved on. The later owner statement changes project priority; it does not erase the historical evidence.
4. **“Good code” versus “finished product”:** the master report calls several modules strong and tested, but that does not mean every feature using them is runtime-accepted or production-complete.
5. **Files on disk versus active code:** a file can be present in the repository and still be historical, generated, decompiled, build output, private evidence, or protected input. Presence alone is not authorization or proof of relevance.

## The safe mental model

Think of the project as a factory with a recipe book, a live shift log, machines, shipping boxes, and a game that must finally run the product. The recipe book is `AGENTS.md`. The shift log is `CURRENT-STATE.md`. The readable tour is this guide. The review report is an inspection of the factory. The machines are the tools and services. The boxes are CAKs and related archives. The game is the final real-world test.

Never use the recipe book as proof that today’s machine produced a good result. Never use a successful box shipment as proof that the product inside behaves correctly. Always connect the claim to the evidence that actually proves that claim.

## Completion check for this guide

- All five named report files were read from the current repository paths.
- The guide contains an explanatory synthesis rather than only a verbatim dump.
- The guide names the exact source paths and their roles.
- Repeated knowledge is separated from source-unique knowledge.
- Facts, historical claims, worker reports, hypotheses, and unknowns are distinguished.
- Contradictory line counts and read-status claims are called out rather than silently merged.
- Exact paths, IDs, commands, and evidence references remain available in the source documents and the guide’s quick-reference sections.
- No project source, game file, mod, archive, or protected area was modified by this guide update.
