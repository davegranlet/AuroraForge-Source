# AUTHORITATIVE LOCATION RULE — OWNER, 2026-10-16

ALL code, scripts, tests, working documentation, evidence and build outputs must be developed inside `C:\nt100-codebasemain`. `C:\AFnt100b3` is an alias to this same tree. Do not develop under `C:\nt100-codebasemain\docs\private\aug26`, the old Codex workspace, or Temp/opencode. External game/resource files are read-only inputs. Missing legacy code must be recovered INTO this repository before editing or running it.

Animation conversion is CLOSED (owner, 2026-11-14, restated 3×). The 2K19 entrance and victory importer works,
shipped in the 2-Series, and 2-Series is feature-complete. `animation\workflows\dolph-ziggler-1-2k19`,
`victory-6100-2k19` and the other `animation\workflows\*` trees are **finished evidence**, not active work and not a
pending task. The only animation work that remains is supporting game years other than 2K19.
Canonical shared tools: `C:\nt100-codebasemain\animation\tools`.
Current private state: `C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md`.
Byte-preserved legacy imports: `.local/consolidation-2026-10-16/sources/` — historical only, never an alternate active codebase.

Private imported research/evidence is locally excluded from Git; this is not permission to publish it. Do not commit or push during consolidation. The location rule supersedes old paths in historical documents.

# Aurora Forge — Agent Guide

Updated 2026-10-16 (America/New_York). This guide contains standing rules, not a build-status ledger. Read `C:\nt100-codebasemain\docs\private\aug26\CURRENT-STATE.md` for the current state and exact artifacts.

## Mission and scope

- Owner clarification, 2026-10-21: the finished workflow must use Aurora Forge-owned tools for every operation. External tools may be used as independent test/reference tools; implement missing production capabilities inside this repository.
- Owner clarification, 2026-10-23: when a required tool/capability is missing, search the internet for an existing implementation or authoritative technical reference first. If no suitable solution exists, create the missing Aurora Forge capability in this repository automatically; do not stop to ask whether to make it. External tools may remain independent test/reference tools only.
- **Owner decision, 2026-11-09: 2-Series 2.2.7 is the final feature release of the free line.** From 2.2.7 onward the 2-Series receives **bug fixes only, and only for code already shipped in it**. No new features, tools or editors go into the 2-Series. All development, including everything after 2.2.7, is **3-Series only**. A 2-Series patch build must carry the same version line and must not absorb 3-Series features.

- **Animation conversion is delivered, not open — owner, 2026-11-14.** The 2K19 → 2K26 converter for entrances *and* victory is complete, shipped, and verified in game repeatedly (`umbrella-app/VERSION-HISTORY.md`, 3.0.9 entry: "The 2K19 to 2K26 animation converter is marked ready. It has been completed and verified in game repeatedly; the experimental label was stale."). **The 2-Series is feature-complete: everything published on that line works.** The 3-Series is an expansion of the same codebase, so every working 2-Series feature is present in the 3-Series unless proven otherwise; there is no separate 3-Series animation task. The `animation/workflows/dolph-ziggler-1-2k19` and `victory-6100-2k19` workspaces are the evidence trail for that delivery, not pending work.
- Any *future* conversion still follows the fidelity rule below: preserve the source choreography, root travel, legs/feet, timing and required companion behaviour; a diagnostic containing native animated companions is labelled incomplete.
- Owner clarification: **compiled binaries are usable even without source code**. Inspect or decompile useful CakeView, Tribute, Clips Editor, AnimationEditor or other existing tools when needed. Reuse code, format knowledge and tools; source-code availability is not a prerequisite. This is not permission to substitute borrowed choreography.
- Target-game skeleton identifiers, headers, container structure and compatible registration scaffolding are usable. Explain the difference between structural scaffolding and animated content.
- **Owner directive, 2026-11-13: project lead is this OpenCode session.** The 2026-10-17 "Codex is restored as
  project lead" directive is superseded. This session coordinates work, reviews it independently, stages or
  publishes under the authorisation it has been given, and communicates acceptance. The safeguards in this guide
  are unchanged: location rule, no commits or pushes or releases without explicit owner authorisation, private
  material is never published, only the owner launches games, and every status ends with **Next step (owner)**.
  Other OpenCode sessions remain implementation/review workers under this session's direction; up to eight are
  authorised, and no unrelated project is delegated.

## Literal execution — owner, 2026-11-16 (no prompt, no per-task instruction from the owner)

The owner must never have to restate an instruction or paste a compliance prompt. These obligations are automatic:

1. **Quote the instruction back verbatim** in the reply before acting, then act on that text.
2. **Use the owner's values.** If they name a field, a date, a file, a number, a mechanism or a source of truth, use
   that exact one. Never substitute a default, a range, a grace period or a design of my own choosing.
3. **Ask once, then wait** when a literal reading is genuinely ambiguous. Never pick the reading I prefer and proceed.
4. **Do not extend scope.** Finish the instruction given and stop; do not add adjacent work because it seems related.
5. **No behavioural claim without execution** — a run, a harness assertion, an opened package or the owner's own eyes.
6. **Record the instruction and the values used in the ledger**, so a substitution is visible after the fact.
7. If I notice myself about to substitute or extend, say so and stop instead.

Violations are a rule breach, not a judgement call.


## Editor standard — owner, 2026-11-15 (standing rule, restated four times)

**Every editor must be able to edit every field of the data it manages.** Not "some fields", not "numeric fields",
not "a copy you then apply". Concretely:

- Numeric fields, string fields, flags and ids are all editable from the screen that owns the table.
- A save writes into the workspace file (backup first) and is read back before it is reported.
- If a value genuinely cannot be written yet, the screen says **which** value and **why** — it does not silently
  offer a box that fails, and it does not ship as "done" without that note.
- A fix that makes one field editable is not an answer to this rule. The unit of work is the whole record type.

Editors still short of this must be named as short, in `CURRENT-STATE.md`, until they meet it.


## Mod flow — owner-stated, authoritative (2026-11-15)

One shared workspace, one shared CAK:

- `app-editor-BAKEME` is the **ModsGoHere** folder. Every editor edits files there.
- Baking packs **the entire ModsGoHere folder** into one CAK, places it in the game's `mods\` folder and enables it in
  the manifest. The next bake **updates and replaces** that same CAK; it is not a per-editor artefact.
- Optionally the user can bake a **separate CAK containing only that editor's modifications** (`all .jsfb` and the
  other files from that one mod), to ship a single mod on its own.
- **Our loaders scan every CAK listed in the manifest. If two CAKs provide the same file, the app refuses to load and
  shows a popup reporting the conflict.** No silent overwrite and no load-order guesswork.

Consequences for any editor, including Audio Studio:

1. Output belongs in ModsGoHere first, then the shared bake — not written straight into `mods\`.
2. Nothing may bypass the conflict check by dropping a CAK into `mods\` itself.
3. `.pck` sound packages are the documented exception: the package must physically exist in `sound\` and be named in
   `manifest.json` `packageOrder`. The music CAK still carries `Audio/MusicList.jsfb`.

### Owner answers, 2026-11-15 (these settle the four open points)

- `aurora-2k25-replace-mod.cak` is **not** the shared bake. It is old junk we produced. Do not treat it as canonical.
- The shared CAK **does not exist yet**. Name it ourselves (the working name is `app-editor-BAKEME.cak`), one file that
  every bake replaces.
- **Custom music keeps its own CAK.** No other editor may change it, and a music CAK made by our editor is safe to run
  alone with zero conflicts.
- Conflict refusal happens **at bake time and at load time**. Load-time matters because Tribute-modded CAKs can be
  imported too, so the loaders must refuse any file conflict regardless of who made the CAK.
- **Music may be written directly** into `mods\` (with its `.pck` into `sound\`); it does not go through the shared bake.


## Canonical locations

| Name | Location / meaning |
|---|---|
| THE BASE / active code | `C:\nt100-codebasemain` |
| Legacy alias | `C:\AFnt100b3` is a junction to THE BASE, not another code copy |
| THE DOCS | `C:\nt100-codebasemain\docs\private\aug26` — private working documentation |
| THE ARCHIVE | `D:\old-code` — read-only historical references |
| Public code repository | `AuroraForge-NT100` — active code for published products; not a destination for private research |
| Finished 2K19 evidence (not active work) | `C:\nt100-codebasemain\animation\workflows\dolph-ziggler-1-2k19` and `victory-6100-2k19` — kept only as the delivery trail; erasing them changes no status |
| Resource audit | workspace `outputs\6th-resource-audit\` |
| Original 2K19 source file | `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k25-replace-mod-2k19-extracted\entrance\273.bin` |
| Existing bake tree (reference; do not write without staging authorization) | `D:\Program Files (x86)\Steam\steamapps\common\WWE 2K19\aurora-2k26-library-v4-BakeMe` |
| Native reference extraction | `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` — v116 reference, not automatically the current Steam data |
| Game/mod slot | `C:\SteamLibrary\steamapps\common\WWE 2K26\mods\aurora-2k25-replace-mod.cak` |
| Loader log | `C:\SteamLibrary\steamapps\common\WWE 2K26\DataCtrlLink.log` |

Never store a supposedly current installed hash in this standing guide. Hash the actual file and record the observation in the continuation document. Resolve actual paths before use; historical C: and D: game paths are not interchangeable.

## Before work

Owner priority,2026-10-16: when a working converted sample and its authoring software are supplied, reproduce that authoring workflow before building another interpretation. Existing tool operation may be used directly; reimplementation is not a prerequisite. Identify the exact failed operation before further reverse engineering.

1. Read this guide and the entire current continuation document. Historical logs are explicitly non-authoritative; consult a specific entry only for evidence or an unresolved question.
2. **Search all prior project knowledge before every new investigation or test.** Run `node scripts/repo-knowledge/aurora-project-history-search.js "<specific terms>"` with the game/version, component/IDs, prior error/result wording, and candidate name. By default it searches project documentation/results plus `.local` historical notes and imported research; add `--all` to include source code. Read the matching report/ledger entries and linked evidence. For path/purpose discovery, also use `node scripts/repo-knowledge/aurora-knowledge-query.js "<term>"` when its local metadata index exists. Record the query and relevant hits in the active ledger. Do not repeat a test with an already-recorded result unless new evidence creates a distinct question and the proposed test discriminates between stated outcomes.
3. Locate existing implementations and evidence before creating scripts or repeating discovery. Use the available filesystem tools (`rg`, `rg --files`, verified paths); use `local-files` if available, but its absence is not a blocker. Do not guess layouts.
4. Check existing inventories first: resource audit, tool map and existing analysis/notes; the historical asset CSV is `C:\Users\dgran\Desktop\fuuuuuuuuuck.csv`. Resolve old paths under THE BASE where applicable. Do not start another broad inventory when a targeted lookup suffices.
5. Establish the exact source, control, candidate, hashes and expected behavioral change. A previous playable control and the requested source conversion are different artifacts when their source/provenance differs.
6. Preserve successful work. Do not restart registration, loader, SDB or codec investigations already supported by evidence unless a new failure specifically implicates them.

## Implementation and verification

- **Editor-first:** parameterized functions/CLIs with explicit inputs/outputs, validation and useful error reporting. Prototypes should become editor operations, not accumulate as alternate production pipelines. Canonical code lives in THE BASE; workspace scripts may serve as reviewed evidence/prototypes pending integration.
- Never rebuild stock JSFBs with the old lossy writers. Preserve the existing graph/rows and apply tested append/in-place operations. New format-specific writers require round-trip/unchanged-record evidence.
- New IDs start at 14000, collision-checked against relevant tables. Historical SNME rule (section max +3000 =16086) is a different game-era recipe, not the current 2K26 slot rule. `6185` is occupied. Do not change current 14002 without cause.
- Treat clip record IDs and bone IDs as distinct identities. Lowercased-name FNV-1a64 is established for current clip fixtures; do not assume every numeric field uses that hash. Use BigInt/integer-safe parsing for 64-bit values.
- Identify the body by an explicit unique bone-ID-set match; do not select the largest record or assume record 0. RingIn body is record 1 in the current native273 layout.
- Preserve source timing. Do not squeeze motion into a donor duration, smooth genuine choreography away, or use an encode/decode agreement with the same model as proof that the source interpretation is correct.
- Validate actual outputs and unpack every baked CAK. Every intended payload must extract byte-identically; generated files must be validated separately. A helper failure is unresolved until diagnosed.
- Bake directly under the intended final basename. **Never rename a baked CAK**: filename participates in key derivation. Keep manifests/diagnostics/backups outside payload roots.
- 2K26 `.sdb` uses its own offset-keyed cipher and must be stored raw in the archive. Use existing `animation\tools\sdb-2k26.js` and append tooling, not the historical 2K25 rolling-XOR path.
- Current WO005 diagnostic uses an uncompressed bake because the compressed repackager path produced an invalid large-payload chunk layout. Do not generalize that finding into a claim that the game cannot read compressed clips.
- Do not blanket-rekey CutsceneNoRegistry fields. Earlier broad f7 edits damaged valid library rows. Preserve existing valid keys and verify any targeted change against its exact field/schema. Field-number labels are table-specific.
- Offline verification gates runtime requests. Ask for a targeted owner observation only after a concrete substantial change or discriminating diagnostic is ready. No per-edit recording loop. Full source-vs-output entrance review is required for final fidelity acceptance; one or two screenshots cannot establish motion quality.
- **Game-launch handoff rule (owner, 2026-10-23):** If runtime testing requires the owner to launch WWE 2K26, say exactly what to test (for example, “Please launch the game and test Victory 14004 / motion 14003”) and stop all work that depends on the runtime result. The owner will launch as soon as possible and report back. Do not keep researching, editing, staging, or repeatedly checking process/window state while waiting, and do not monitor or poll for the owner’s launch. Resume only after the owner reports the outcome. Continue unrelated work only if the owner explicitly asks for it.
- Report separately: structural validity, source fidelity, editor reopen, archive integrity, loader acceptance and owner-observed playback. None implies the others. Do not claim a crash fix from static reasoning.

## Installation, publishing and protected areas

- Current work is offline. No install/active-slot or bake-tree writes until that specific step is authorized. Only the owner launches games. Never overwrite files while the game is running.
- Preserve a hash-verified rollback before authorized staging. Copy, do not move. Keep the CAK basename unchanged and verify destination hashes.
- Preserve owner mods and their manifest order. Historical “only one CAK total” experiments are superseded: current owner manifest has CustomMusic, 2ndtest-cv, 3rdtest-cv, then the experimental CAK, plus Custom_Music.pck. Limit new experimental registry-changing packages to one controlled test and account for overlapping tables; do not remove owner mods to satisfy an old note.
- Manifest JSON must be UTF-8 without BOM. Do not use PowerShell 5.1 `Set-Content -Encoding UTF8` for it; use explicit BOM-free encoding.
- **Never touch or ship `Hide\HideCtrlData.hidelink.jsfb`.** Entitlement data is outside scope. Never enter `forge2\`, never touch `D:\zips`; do not edit archived snapshots. Reference tool folders remain read-only unless a separate change is needed and authorized.
- No commits, pushes or releases without explicit owner authorization. Research notes, calculations, private handoffs, logs, dumps and secrets must not be published. Public content is limited to approved binary releases and code for published items. Patreon verifier remains private. Historical publishing approvals do not authorize a new push.
- **Auto-update release rule:** Every release must preserve the existing update channel for that product line and support a small differential update from the immediately preceding published version. Before publishing, inspect the previous version's embedded updater configuration, build the new `latest.yml` and blockmap from the same channel, and verify that the previous version resolves the new release without crossing into another product line. A full installer is a fallback artifact, never the only update path. If the previous build cannot discover the new feed, repair the feed or ship a dedicated migration update before calling the release complete. Record the old version, new version, channel, updater repository, patch artifacts, and verification result in the release ledger.
- Preserve the frozen/private projects and retired-repository boundaries documented in the historical guide. Do not recreate or republish retired research repositories.

## Reporting and continuity

- Maintain a concise current-state ledger as work happens: actual commands/actions, reason, result, hashes, evidence path, unresolved questions and exact next action. Record observable reasoning summaries, not private deliberation. Do not prepend contradictory “READ FIRST” snapshots indefinitely.
- On handoff/context pressure, save the current evidence and next command before continuing. Do not turn this into repeated “nothing to do” reports while authorized work remains.
- Every status/handoff ends with **Next step (owner)**: a specific action or an honest statement that none is needed. Do not make the owner find source files, repeat answered questions, or relay messages between agents unnecessarily.
- **Owner rule, 2026-11-14: every single response must answer these five questions explicitly, at the end, before "Next step (owner)".** No exceptions, no short replies without them:
  1. Did I re-read the rules this turn?
  2. Did I name the ledger entry?
  3. Is every claim backed by something I opened or ran?
  4. Did I omit anything that previously existed?
  5. Does it end with Next step (owner)?
  An honest "no" is allowed and expected when true; a false "yes" is the worst possible answer. If any answer is "no", say what is missing and when it will be fixed.
- **Owner rule, 2026-11-14 (mandatory response layout).** Every response is laid out in exactly this order, with no part omitted — including one-line replies and replies that only answer a question:
  1. **GATE** — `RULES:` how the rules were re-read this turn; `LEDGER:` which entry applies; `CLAIM:` the exact files to be touched; `VALUES:` every value the task will use, and beside each one `OWNER` (quoted from their instruction) or `MINE` (chosen by me — which stops the task and becomes a question); `DOING:` the action and the rule permitting it; `WRONG IF:` what would make it a breach.
  2. **Work result** — the outcome with evidence: command output, hashes, file contents, or the link checked.
  3. **The five questions** — answered plainly.
  4. **Next step (owner):** — a real action or an honest "none".
  A response missing the GATE block is a rule breach even when it is a single sentence. The only permitted variation is a response that is entirely blocked: then the GATE still appears, with `DOING: nothing — blocked on ...`.
- Use dates and times in America/New_York for owner-facing status. Separate observed facts from worker reports and hypotheses. Unknowns stay explicitly unresolved.
- The old full guide/log are preserved under THE DOCS `history\` for traceability, not as current instructions.

## Current reference and concise memory policy

Read `C:\nt100-codebasemain\docs\private\AURORA-FORGE-CURRENT-REFERENCE-2026-10-21.md` for the product-level scope, current 2K19 273 → new 2K26 14002/test557 objective, component completion matrix, and authoritative current artifact status. It supplements this guide and the live ledger; it does not authorize staging or supersede a newer owner instruction.

Keep test memory compact: record test name/scope, ran/pass/fail/not-run, and the evidence path/hash. Retain verbose failure output only when it is needed to resolve an active blocker. Keep observable action intent/outcome and next step in the active ledger; do not store private chain-of-thought or repeat raw transcripts. Historical documents under `C:\AuroraForge-Aug26` are read-only evidence, and older project targets/paths are superseded by the current canonical repo and dated reference unless a specific historical comparison requires them.
