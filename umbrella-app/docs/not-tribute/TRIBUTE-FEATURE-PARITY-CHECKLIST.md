# Tribute 26 Feature-Parity Checklist

**Prepared:** 2026-11-07 (America/New_York)  
**Status re-audited:** 2026-11-08 against the current code and focused tests. Each target now ends with an **Evidence sweep 2026-11-08** block stating what is proven offline, what was not run, and the exact next action.  
**Scope:** The 17 rows under “Confirmed Tribute parity targets” in [`TRIBUTE-PARITY-MAP.md`](TRIBUTE-PARITY-MAP.md), checked against the current Aurora capability catalog and the evidence linked by the map. Aurora-only experimental capabilities are listed separately and do not count as Tribute parity. This tracks user-facing workflows, not source-code similarity. Tribute is a behavior reference; Aurora implementations must remain Aurora-owned.

> **Closed 2026-11-09.** Owner decision: 2.2.7 is the final 2-Series feature release. The 2-Series
> now receives bug fixes only, for code it already ships. Every item that was still open before
> 08:00 on 2026-11-09 is closed for the 2-Series and is carried by the **3-Series**. `[Closed - 3-Series]`
> marks those items; the evidence text under each one is kept so the 3-Series work does not repeat
> format discovery. Reopen an item only as 3-Series work.


## How to use this tracker

- Check a box only when the named operation has been completed to its stated evidence level. The tag is the current evidence-based state and may be updated as work is verified.
- **Done** means an Aurora user-facing path exists and suitable evidence proves that operation at the stated level. It does not silently mean the game accepted it.
- **Partial** means Aurora has a related path or verified subset, with named operations still missing.
- **Open** means repository evidence does not show an Aurora user-facing implementation of that operation.
- **Needs owner runtime check** means offline implementation evidence exists, but the remaining acceptance step requires the owner to run the app/game or inspect their own real data. Do not mark it Done until that observation is recorded.
- **Closed - 3-Series** means the item was still open when the 2-Series feature line closed on 2026-11-09. It is no longer 2-Series work; the 3-Series carries it.
- For every target, the short fields identify the Aurora route, implementation, evidence, and remaining work. “No runtime proof” means exactly that; a tutorial, static reader, synthetic fixture, or structural write test is not a game result.

## Confirmed Tribute parity targets

### 1. Character Slot / Roster Manager — [ ] [Partial]

**Aurora UI/route:** Roster & Registration Editors — `roster-editors.html#wrestler` (shown through the 100% Not Tribute hub).  
**Service / reader / writer:** `roster-editor-service.js`; preserved-graph JSFB appenders; reads and displays CharacterMapping IDs with resolved profile names. Character Mapping edits use `append-2k26-character-mapping-entry.js` and the selected-row form in `roster-editors.html`. New slot names use the single configured `ModsGoHere/Sdb/ENG.sdb` and the cloned `CharProfileTable` name field (index 7).  
**Verification evidence:** `roster-editor-service.test.js` verifies the slot row and optional profile/face rows append with backups; `append-2k26-character-mapping-entry.test.js` and the focused service test cover selected-row edits and new-row append. On the read-only v116 table, an in-memory append reopened from 931 to 932 rows while preserving every prior row; an in-memory field edit reopened and left an unrelated row unchanged. These are structural/offline checks only. Static trace of the isolated Tribute executable confirms its Create Character `REPLACE` checkbox, duplicate-ID rejection when unchecked, and coordinated profile/SDB/mapping/render/file/moveset operation route. The same form has separate entrance-template and victory-template ID fields plus template-picker buttons; its handler passes both values into `ProfileTable_Full_Start_FB_SDB` in that order. The callee copies formal arguments 2 and 3 to optional `uint16` values at `CharProfileParameters` byte offsets 498 and 528. Fresh decoded IL for `CreateCharProfileFromTemplate` and `ReplaceCharProfileFromTemplate` contains no direct reads at those offsets; it shows profile-copy and write helpers, but does not establish whether or how the selected IDs affect output records. See `.local/tribute-attire-parity-probe-20261107/CHARACTER-SLOT-TEMPLATE-PARAMETER-TRACE-20261107.md`. The routine builds the SDB path from `BakeMe/Sdb/`, `GetSDBLanguage()`, and `.sdb`, adds four strings, and saves. It also calls profile create/remove/update, roster-ID allocation/checks, character mapping, render-template/file-copy, file rename/move, and moveset/pro helpers. This confirms workflow scope and parameter flow, but not exact output files/records or named destination fields; no controlled before/after result exists. See `.local/tribute-attire-parity-probe-20261107/CHARACTER-SLOT-REPLACE-TRACE.md`.  
**Additional Character Mapping evidence:** Tribute's separate Character Mapping editor exposes all generated `CharMap` fields and supports Save Changes and Save New. Its field indexes map to u16 wrestler ID, u32 unknown, u8 attire number, seven u64 asset hashes, two u8 unknowns, and one u64 unknown. The handlers replace/append the mapping record, write the mapping table, and call a separate `CManager_RosterSave26` root-object save. Static IL shows it reads and rewrites a `CharProfileTable::RootObject`; decoded path fragments include `entVicConfig.dat`, but the resolved location, exact changed profile fields, and whether this file affects game payload remain unproven. Do not equate it with `Roster/CharProfileTable.jsfb` or the Steam Cloud save. See `.local/tribute-attire-parity-probe-20261107/CHARACTER-MAPPING-PROFILE-SAVE-TRACE-20261107.md`. Aurora's Roster & Registration Editors now show a selected-row form with Save Changes, Save New Mapping Row, and a separate Replace Wrestler ID action that changes only the selected row's u16 ID under duplicate/stale-selection refusal. The form displays the measured 13 fields when present; missing optional fields remain absent, unknown fields retain unknown labels, and row selection uses the vector index so repeated wrestler IDs can be edited separately. The service backs up CharacterMapping.jsfb before writing. The inspected 2K26 table has 931 rows and 26 record shapes. Parity remains partial because Aurora has not matched the distinct Tribute root-object side effect; application/loader/game acceptance is also unverified. Evidence: `.local/tribute-attire-parity-probe-20261107/CHARACTER-MAPPING-EDITOR-FIELD-TRACE-20261107.md`, `append-2k26-character-mapping-entry.test.js`, and the focused roster editor service test.

**Current template-link check (2026-11-08):** Slot creation now accepts separate entrance and victory template IDs, verifies each resolves uniquely in the selected project tables, and patches optional profile wire fields44/46 on the newly cloned profile before committing. The profile appender now supports the measured v116 164/108 child shape in addition to its earlier shapes. A copied-v116 service check created wrestler14000 from profile101 with both links set to101, wrote two backed-up tables, reopened the links, and left four external sources unchanged (`.local/tribute-roster-parity-probe-20261107/slot-template-links-vm8rnS/result.json`). This is offline structural evidence only. The appender and roster-service suites pass (23 tests in the earlier 2026-11-08 re-run: 12 roster-service + 11 appender; the readable-name additions below raise the roster suite to 17); stale hard-coded fixture counts were replaced with assertions based on the current fixture. Missing optional fields remain unsupported for other shapes.

**Readable name evidence (2026-11-08):** `Roster/CharProfileTable.jsfb` child field index 7 is a u32 English name id. On the read-only v116 profile table, 889 of 1,044 rows expose that field, and all 889 resolve in two independent native `ENG.sdb` copies (113,838- and 113,844-record files) to the wrestler's menu string — for example wrestler 100 → 1906255046 → "THE ROCK" and 101 → 4155270523 → "\"STONE COLD\" STEVE AUSTIN". `entvic-profile-2k26.js` already reads the same field as `nameId`, and the slot writer now proves the field on the exact template layout by requiring the clone's inherited name id to resolve in the configured SDB before overwriting it. Slot creation accepts an optional readable name: it appends or reuses one string in the single configured `ModsGoHere/Sdb/ENG.sdb`, refuses a name already owned by another profile row (naming the owner and id), patches only the four bytes of the cloned profile row's field 7, backs up every written file, and reopens both the SDB string and the profile link. `status()` resolves those names for the roster list and falls back to the ID; the same listing still works with no SDB configured. The focused roster suite is 17/17 and the mapping/profile appenders plus the Entry Studio roster action remain 15/15. Not proven: which string the game actually renders for a roster slot in its menus, the other three Tribute create-character strings, and any entrance/victory name write. Evidence: `roster-editor-service.test.js`, `append-2k26-character-mapping-entry.test.js`, and `append-2k25-charprofiletable-entry.test.js`.

**Remaining:** Associate prepared character/profile assets rather than merely cloning rows; establish the exact Tribute paired-profile save effect before adding an Aurora equivalent; verify a real package in game.

- [x] [Done] List/filter existing roster IDs; resolved profile names are shown beside the ID and unresolved slots fall back to the ID.
- [x] [Done] Create a new wrestler ID by cloning a selected CharacterMapping row in a working project.
- [x] [Done] Optionally append cloned profile-table, profile-pro, and face-texture rows for the new ID.
- [x] [Offline verified] Edit the selected 2K26 CharacterMapping row's measured fields or append a new row from its exact row shape, with backup, reopen, and unrelated-row preservation checks.
- [x] [Offline verified] Replace the selected CharacterMapping wrestler ID with duplicate-ID refusal, expected-row protection, and the existing verified backup. The Replace Wrestler ID action changes only the selected row's u16 ID, refuses a new ID that already exists (reporting both row indexes) and a stale expected ID before writing, and asserts every other field and row stays byte-identical. Profile, moveset, face, attire, SDB, and game-side replacement effects are not changed by this operation and remain open. Evidence: `append-2k26-character-mapping-entry.test.js`, `roster-editor-service.test.js`, and `.local/character-mapping-replace-id-20261108/verification-report.json` (931-row skeleton table, row 465 wrestler 908→15000: 2 bytes changed, all 930 other rows byte-identical, backup equal to the source, source file unchanged).
- [x] [Closed - 3-Series] Associate/import the prepared character and profile data as a coherent character package.
- [x] [Offline verified] Choose entrance and victory templates while creating a new wrestler slot. Aurora requires both IDs together, resolves each uniquely in the selected project tables, refuses missing template tables before writing, and writes the measured profile links44/46 for the newly cloned profile. Missing-field expansion, broader profile effects, and game acceptance remain unproven. Evidence: `roster-editor-service.test.js` and `.local/tribute-roster-parity-probe-20261107/slot-template-links-vm8rnS/result.json`.
- [x] [Offline verified] Create and display a readable character name with the new ID. The optional name is written to the one shared `Sdb/ENG.sdb`, linked through `CharProfileTable` child field 7 of the cloned profile row, refused when another profile row already owns it, backed up, and reopened; the roster list shows the resolved name and falls back to the ID. The exact menu-rendering path, the other Tribute create-character strings, and game acceptance remain unproven. Evidence: `roster-editor-service.test.js`.
- [x] [Closed - 3-Series] Resolve and match Tribute's separate root-object save after a CharacterMapping edit; static IL shows the writer serializes `CharProfileTable::RootObject` and path fragments include `entVicConfig.dat`, but the exact path and mutation are unknown. Do not substitute the game payload's `Roster/CharProfileTable.jsfb` without evidence that they are the same operation.
- [x] [Closed - 3-Series] Confirm a newly created slot and its attached assets are accepted and usable in WWE 2K26.

**Evidence sweep 2026-11-08:**
- Proven offline: `roster-editor-service.test.js` 17/17 on the current tree covers row listing with resolved names, mapping edit/new/replace, slot cloning, and readable-name creation/refusal/reuse/SDB-reopen; `append-2k26-character-mapping-entry.test.js` and `append-2k25-charprofiletable-entry.test.js` remain 11/11 and 3/3 (the combined appender/roster run was 15/15). The paired template write is recorded in `.local/tribute-roster-parity-probe-20261107/slot-template-links-vm8rnS/result.json`, and the replace-ID run in `.local/character-mapping-replace-id-20261108/verification-report.json` (931 rows, 2 bytes changed, backup equals source).
- Not run: package build, loader and game — not run. Tribute's separate `CManager_RosterSave26` root-object effect remains unmatched.
- Next action: implement prepared character/profile package association, then compare one Tribute create-slot/REPLACE output against an Aurora slot.

### 2. Attire Manager — [ ] [Partial]

**Aurora UI/route:** `roster-editors.html#attires` lists existing attire rows and provides preview/register for prepared native assets or separate-copy source-folder import, with readable name, automatic slot allocation, default/custom render, and optional original virtual-folder input. `gear-attire-studio.html` remains a separate prompt/project-brief builder.
**Service / reader / writer:** `roster-editor-service.js` coordinates plan/import/preflight helpers, preserved-graph Costume/CharacterMapping/profile appenders, and the one shared `ModsGoHere/Sdb/ENG.sdb`. `attire-file-transaction.js` verifies hashes, stages outputs and new assets, keeps external backups/journal, and performs guarded rollback. The baker converts supported 2D BC DDS and merges populated texture metadata. Material relocation is limited to measured MTLS TOC/Mate fields; a verified shared-material reference is retained without copying that shared file.
**Verification evidence:** `roster-editor-service.test.js` verifies the per-wrestler inventory and preserves absent optional values as “not set.” Static IL from isolated Tribute 26 v1.7.0 shows the Add Attire UI calls a combined language-selected BakeMe SDB/profile route. The Costume helper rejects duplicate `link_id`; otherwise it appends `link_id` (u32), `roster_id` (u16), `attire_num` (u16), and `unk_1=1` (u8). The caller passes the wrestler ID and chosen slot; Tribute computes `link_id = slot - ((wrestlerId - 100) * 25) + 10401053`. Generated schema and IL map `CharProfile.attiremenu` to field index 4 and identify `Attires.name` as u32, `unc_2` as u64, `unc_3`/`empty_field4`/`attire_id` as u8, `unc_name_6` as u32, and `render_hash` as u64. The helper copies the returned SDB ID into `name` and the computed Costume `link_id` into `unc_name_6` via native object offset +32; `attire_id` is not the link field and its meaning is unknown. A read-only v116 cross-audit found 240 unique CharacterMapping rows with fields 0–2 present; all 240 matched one CostumesTable row by wrestler ID and attire number, with field 1 equal to link_id (0 mismatches). The full v116 profile scan found 927 attire rows across 1,044 profiles; all 927 field-5 links match exactly one CostumesTable row for that wrestler. All 1,044 profiles expose the attire vector, 349 vectors are empty, and profile child tables use 30 observed size/vtable shapes. Therefore a writer must append to the selected existing vector and preserve its profile layout; a single cloned child shape is not a valid universal template. Field 6 (`render_hash`) is nonzero in 790/927 rows, but its write and default-render behavior remain unknown. Evidence: `.local/tribute-attire-parity-probe-20261107/ATTIRE-V116-MAPPING-CROSSLINK-20261107.md`. Formula equality with existing IDs was 0/935, which does not test allocation. A separate 1–25 candidate sweep over 1,043 roster IDs found one collision in 26,075 candidates (wrestler 101, slot 25 -> existing link 10401053 on wrestler 923, slot absent). Evidence: `.local/tribute-attire-parity-probe-20261107/v116-attire-link-formula-audit.json`. This is static executable evidence plus read-only v116 data, not a controlled before/after output diff or Aurora/game acceptance. Aurora still needs collision checks across CostumesTable, CharacterMapping, and the selected profile; a current-version output comparison; coordinated CharacterMapping/profile/SDB writing; profile-field and asset-hash mapping; prepared-file behavior; render/default-render behavior; exact character-file changes; and game acceptance.
**CharacterMapping writer trace (2026-11-08):** Static IL for `AddEntryToCharacterMapping_FB` shows it derives six u64 values with `GetHashDec` and passes them with its wrestler ID, slot, and a mode argument into `FB_AddCharacterMapping`. The click-handler arguments are mapped: `input_folderName` feeds the six path hashes, while `input_characterFolder` is passed separately to the combined profile/asset workflow. The six lowercase-path templates are `characters/{folder}_a{slot}`, its `{wrestlerId}_alt_attire` child directory, then that directory's `basemodel/basemodel.mcd`, `basemodel/basemodel.mtls`, `{wrestlerId}_attire.mcd`, and `{wrestlerId}_attire.mtls`. `GetHashDec` lowercases the null-terminated path then calls 64-bit FNV-1a (offset basis `0xCBF29CE484222325`, prime `0x00000100000001B3`); compare results against a generated row remains pending. `FB_AddCharacterMapping` writes wrestler ID at native offset 0 (u16), a `GetLastUsedUniqueID` result at offset 4 (u32), slot at offset 8 (u8), and six u64 values at offsets 16–56, then serializes the mapping table. Existing v116 mapping field 1 matches linked Costume IDs in all 240 checked rows; this does not prove the new-row allocator returns that ID. The combined helper’s default-render branch reuses an optional value read from the existing profile (or zero); its custom-render branch derives a DDS target under `BakeMe/UI/Assets/Roster/TypeA/` and hashes the corresponding `ui/assets/roster/typea/` `.tex` reference. Its render template is embedded in the executable (resource type 254 / ID 255); Tribute parses its hex bytes and writes them to a missing target DDS in binary mode. The `.tex` path hash is statically mapped to `render_hash`: IL stores the hash in the optional value at AttireParameters +40, then AddCharProfileAttire copies that region into the generated attire row. DDS validity, write-error handling, and game acceptance remain unverified. With `cb_DontMoveFiles` checked, it skips the template-load/missing-DDS-copy block but still builds the `.tex` reference. The shared file helpers receive input_characterFolder, render choice, folder name, wrestler ID, and slot; static IL shows folder scans for the ttire substring, directory creation under BakeMe_Characters/Characters with BaseModel/Textures/Materials paths, binary file writes, and 12 rename call sites. Exact input-file selection, source/destination pairs, checkbox gating, generated file validity, remaining fields, a controlled before/after result, and game acceptance remain unresolved. The six hash inputs align in order with CharacterMapping fields 3–8: character folder, attire folder, base model MCD/MTLS, and attire MCD/MTLS. Detailed IL offsets and limits: `.local/tribute-attire-parity-probe-20261107/ATTIRE-CHARACTER-MAPPING-WRITER-TRACE-20261108.md` and `.local/tribute-attire-parity-probe-20261107/CHARACTER-MAPPING-EDITOR-FIELD-TRACE-20261107.md`.

**Current implementation evidence (2026-11-08):** Real v116 source intake saved four linked tables and 46 source-preserved outfit files with 42 typed material-reference edits. The relocated CAK passed independent extraction/byte comparison for all 51 payloads. Actual hidden Electron HTML/preload/service runs passed default and custom-render branches (46/47 assets) and displayed the saved attire; this is not full production main bootstrap or installed-game acceptance. Receipts: `.local/tribute-attire-parity-probe-20261107/relocated-native-attire-integration-20261108.json`, `attire-electron-default-page-check-20261108.json`, and `attire-electron-custom-page-check-20261108.json`. Shared-material tests require a matching virtual-path hash and valid source reference, preserve its bytes/reference, and refuse missing/invalid/unresolved dependencies. Earlier trace paragraphs describe evidence at investigation time; outstanding implementation lists there are superseded by this current state.

**Remaining:** Broader native material/model coverage, a controlled Tribute output comparison, packaged/installed app acceptance, complete dependency/current-version compatibility, and owner-only in-game attire/render acceptance. No mesh conversion or universal material-schema coverage is claimed.

- [x] [Done] Load/list a wrestler’s CostumesTable rows, showing measured link/roster/attire fields and the uninterpreted `unk_1` value.
- [x] [Offline verified] Add an alternate attire from prepared native assets or import a supported native outfit into separate project copies.
- [x] [Offline verified] Set the readable menu name through the one shared English SDB and reopen its profile/Costume/mapping links.
- [x] [Offline verified] Reuse the first existing attire render or select a supported custom DDS render; save the exact TEX reference.
- [x] [Offline verified] Allocate and report an available attire number and collision-checked link/name IDs.
- [x] [Offline verified] Relocate measured local material references and preserve verified shared-material references without changing sources.
- [x] [Closed - 3-Series] Verify broader native layouts and full production installed-app behavior; resolve unsupported dependencies before accepting those inputs.
- [x] [Closed - 3-Series] Verify the new attire, menu name, and default/custom render together in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `prepare-2k26-attire.test.js` 2/2 when `AURORA_2K26_REFERENCE_ROOT` is set (the four-table v116 test skips without it), the other attire tool tests 19 pass/1 skip, and `roster-editor-service.test.js` 12/12; render receipts are `attire-electron-default-page-check-20261108.json` and `attire-electron-custom-page-check-20261108.json`.
- Not run: packaged/installed app, loader and game — not run; no controlled Tribute Add Attire before/after output.
- Next action: run a controlled Tribute Add Attire output comparison and resolve the remaining dependency/material variants.

### 3. Roster Attributes / Default Data — [ ] [Partial]

**Moveset transfer addition, 2026-11-08:** `roster-editors.html#movesets` now supports complete typed Aurora graph JSON and the measured named moveset format:401 named slots,314 primary-AI entries,48 combo-AI entries,ten sequences. Named import offers reference-style replacement defaults or supplied-values-only merge; both preserve graph-only target data. Production service and actual Electron page/preload/service checks pass on a copied v116 table, preserving all794 other wrestlers and the external source. Reference exporter/parser disagree on13 unknown-slot names; layouts are handled explicitly and ambiguous/mixed names rejected. Independent review found no actionable adapter defects. Full live-save transfer and controlled Tribute-output/game acceptance remain open; target stays Partial. Evidence: `.local/tribute-roster-parity-probe-20261107/MOVESET-WIRE-MAP-20261108.md` and named service/Electron receipts beside it.

**EntVic transfer addition, 2026-11-08:** Experimental Default-data entrance/victory JSON transfer is connected at `roster-editors.html#entvic`. Load/import/edit/export, Check Transfer and Save Linked Files coordinate entrance, victory, Superstar GFX and present profile links44/46. Typed template vector replacement preserves old bytes except its parent pointer, other graphs and nested lighting. Export follows entrance field9 for GFX, including absent->0; the independently identified wrong-row defect is fixed and regression-tested. The service prepares/reopens all four outputs, verifies four backups and refuses stale snapshots before recoverable save.45 focused tests passed, including rollback at every position in the four-member transaction. Actual production page/preload/service Electron transfer on copied v116 data preserved753 other entrance,718 victory and603 GFX graphs; local diagnostic profile links100/100 became101/101, external sources and SDB were unchanged, four backups verified, stale input rejected and zero renderer errors reported. Evidence: `.local/tribute-roster-parity-probe-20261107/ENTVIC-TRANSFER-MAP-20261108.md`, `entvic-electron-check-20261108.json` and `entvic-tests-20261108.log`. Absent profile fields44/46 cannot be expanded; full Tribute-output comparison, production main-file dialogs, actual installer/installed-app testing, live-save transfer and game acceptance remain open. This target remains Partial.

**Aurora UI/route:** Character Attributes and Character Details in `roster-editors.html#details`; linked Default-data profile transfer at `roster-editors.html#entvic`; generic JSON-member Save Browser at `save-browser.html`.
**Service / reader / writer:** `roster-editor-service.js` loads/saves mapped Default-profile attribute/AI bytes through `edit-2k26-profile-attributes.js`, with expected-file-hash checks and verified external backups. It also clones profile rows. The attribute writer detaches Attribute/vector storage at EOF, updates one selected parent pointer, and preserves all other old bytes; shared parent profiles are refused. `gamesave-service.js` edits readable JSON members in a separate supported container copy. No typed live-save/profile transfer is implemented; the separate Default-data EntVic subset is described above.
**Verification evidence:** `roster-editor-service.test.js` checks profile-row append; `gamesave-service.test.js` covers synthetic container/member operations. Static Tribute v1.7.0 IL confirms a dedicated Attributes Editor launched for a selected wrestler, a `CharProfileTable::AttributeT` model, Save Profile and Export File handlers, and a separate Defaults Import/Export handler. Their exact field mappings, file paths, and transfer behavior are not resolved. See `.local/tribute-roster-parity-probe-20261107/ROSTER-ATTRIBUTES-DEFAULT-TRACE.md`. Map facts `tribute-26-v130` and `character-registration-boundary` warn that save fields/offsets are version-sensitive.  
**Current attribute evidence (2026-11-08):** Tribute generated accessors map CharProfile.attributes to field 32 and Attribute.unc_1 to a byte vector. The AttributesEditor save handler maps controls attribute_1..24 to indexes 0..23 and AI controls to indexes 24..50 except 43, which it skips. Aurora exposes those 50 mapped bytes with labels traced through the load/save and form controls, leaving index 43 and trailing data read-only. Synthetic tests cover shared Attribute/vector isolation, invalid/unmapped input refusal, unrelated-byte preservation, service backup/stale checks and renderer stale-selection handling. Actual hidden Electron HTML/preload/real-service run on a copied v116 table rendered 51 fields and saved wrestler 101 Arm Power 90->91; the backup/source were unchanged and profile 100 remained unchanged. Original-file differences were only bytes 691660..691662 inside the selected four-byte pointer; new Attribute/vector storage was appended. Receipt `.local/tribute-roster-parity-probe-20261107/attributes-electron-check-20261108.json`. This is not actual installed main/bootstrap or game acceptance.

**HP/personality evidence (2026-11-08):** Generated accessors map CharProfile.hitpoints to field33 (HP scalar fields1..4 = Head/Body/Arms/Legs; field0 remains unknown) and personality_traits to field35 (Traits field0 byte-vector). Load/save IL maps six signed scales, −100..100, into the first six bytes; negative values retain their two's-complement representation. Aurora detaches changed HP/Traits storage, preserves the unknown HP field, optional presence and all trailing trait bytes, and leaves absent scalar fields disabled. Actual hidden Electron/service run rendered61 controls and saved Arm Power90->91, Head32->33 and Respectful-scale -75->-100; other profile, unmapped AI, six trailing trait bytes and external source/backup were unchanged. Only the three selected parent pointers changed inside the old file region. Report `.local/tribute-roster-parity-probe-20261107/attributes-hp-personality-electron-check-20261108.json`; immutable run report `electron-attributes-fsfoOI/verification-report.json` beside it. Earlier generic attributes-electron-check is a mutable latest-style report and now also describes this expanded run. No in-game result.

**Attribute exchange and OVR evidence (2026-11-08):** The editor now imports named attribute JSON into the form for explicit Save, exports current unsaved mapped values as a new JSON file without saving the project, and calculates reference OVR. `profile-attributes-json-2k26.js` implements measured `attributes`, `AI attributes`, `hitpoints`, and `personality_traits` keys, including the reference typo `Disicplined` and its Ground Grap/Ground Strike ordering. Unknown fields and HP `overall` are reported as excluded; optional absence markers preserve absent fields in Aurora round trips while exporting reference-format zero defaults. These files are not complete character profiles. `profile-ovr-2k26.js` uses24 recovered coefficients/44 inclusive thresholds; all constants match static IL and boundary tests cover every threshold. Native reference/game execution is not claimed. Actual Electron/service check exported unsaved attribute/HP/trait values without changing project bytes, imported a partial JSON while keeping other unsaved values, calculated97 reference OVR, then saved five intended changes with unknown/trailing/source/backup preservation.29 focused tests passed. Evidence `.local/tribute-roster-parity-probe-20261107/attributes-exchange-electron-check-20261108.json`, immutable `electron-attributes-DEj7G9/verification-report.json`, and `ovr-reference-data-check-20261108.json`.

**Remaining:** Other unsupported details and related profile-save effects, typed character/moveset/entrance-victory transfer between Default data and actual game saves, controlled reference output comparison, installed-app and owner-data/game acceptance.

- [x] [Offline verified] Load/edit 24 mapped character attributes and 26 mapped AI tendency bytes in Default profile data, preserving the skipped byte and unrelated data.
- [x] [Offline verified] Edit the four present hit-point ratio scalars and six signed personality scales while preserving unknown/absent/trailing data.
- [x] [Offline verified] Import/export mapped named attribute groups with explicit Save and preserved unknown/absent fields; calculate the recovered editor reference OVR.
- [x] [Offline verified] Transfer the measured Default-data entrance/victory/GFX JSON subset and existing profile links44/46 through a recoverable four-file save with backups and stale checks. This excludes live saves and absent profile-link expansion.
- [x] [Closed - 3-Series] Compare complete attribute operations against controlled reference outputs and confirm the game rating/behavior.
- [x] [Closed - 3-Series] Keep character setup in Default data outside the game save.
- [x] [Closed - 3-Series] Export/inject typed character, moveset, and entrance/victory profiles between save and Default data.
- [x] [Closed - 3-Series] Verify a supported profile change survives save reload and behaves correctly in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `edit-2k26-profile-attributes.test.js` 5/5 plus the combined moveset/attribute/EntVic/link suite 25/25 (typed moveset graph and named JSON, attribute JSON/OVR, profile links44/46); Electron receipts `attributes-exchange-electron-check-20261108.json` and `entvic-electron-check-20261108.json` cover copied-v116 page/preload/service runs.
- Not run: live save, installed app, loader and game — not run.
- Next action: trace Tribute's typed Default/save transfer schema; no typed save writer exists yet.

### 4. Entrance Template Editor — [ ] [Partial]

**Aurora UI/route:** Entry Studio — `entry-studio.html`.  
**Service / reader / writer:** `entry-studio-service.js` searches, edits, and saves a selected section-8 template as a new collision-checked row in its working copy; it backs up `EntranceListData.jsfb` before replacement and reloads the new row. English name edits use the app-wide `ModsGoHere/Sdb/ENG.sdb` setting, and Entry Studio CAKs omit private SDB copies.  
**Verification evidence:** `entry-studio-service.test.js` verifies selected-field preservation, source-row retention, byte-identical backup, and section-8 selection when the same numeric ID also occurs in an earlier vector. The byte-preserving clone writer and complete Electron service Save As path were run against a repository-local copy of the read-only v116 `Root/Entrances/EntranceListData.jsfb`. The source ID 1 exists in both an earlier vector and section 8; generic lookup returns the earlier occurrence. The service selected the correct section-8 template, appended ID 14000, preserved all 7,471 pre-existing row values across the nine sections, made a byte-identical backup, and reloaded ID 14000 as a section-8 row. The shared ENG.sdb and source-copy hashes were unchanged. Evidence script and JSON result: `.local/entry-studio-realfile-probe-20261107/verify-service-saveas-realfile.js` and `.local/entry-studio-realfile-probe-20261107/service-run-2026-11-07T12-09-55-030Z/verification-report.json`. This verifies the offline service path on one extracted v116 file; it does not prove current Steam-file compatibility or game acceptance. Tribute reference: `entrance-template-editor` lesson and supplied editor screenshot.  
**Assignment addition:** `roster-editors.html#entvic` now provides experimental coordinated Default-data entrance/victory/GFX transfer and assignment through existing profile link fields44/46. Copied-v116 production page/preload/service verification is recorded in section3 above; this does not complete advanced-profile parity.
**Remaining:** Absent profile-link expansion, advanced/manager/multi-person/alternate-attire workflows, full reference-output comparison, production dialogs, actual installer testing and owner runtime acceptance; test other supported file versions as needed.

- [x] [Done] Search/load supported templates by ID or display name in the working copy.
- [x] [Offline verified] Read/edit/save the supported fields: Template ID, Name SDB, Type, Entrance ID, Title Entrance, Double Champion, MITB, Music ID, and GFX Template ID. Reading and clone-preservation are tested, and a service-level edit now asserts each written value reopens from the row (motion→f4, title→f5, double champion→f6, MITB→f7, music→f8, GFX→f9) while untouched name/hide fields stay unchanged.
- [x] [Offline verified] Stage a baked entry into the mods folder without disturbing the other enabled mods. The manifest is merged rather than replaced: existing `cakOrder` and `packageOrder` are preserved, an already-enabled CAK keeps its position, a new CAK is appended, and the previous manifest is backed up. A corrupt or non-regular manifest refuses the whole operation before any file is touched, entries whose files are gone are reported instead of silently kept, and the file is written BOM-free.
- [x] [Partial] Save As from a selected template to a new ID. The complete service backup/reload path is verified on one read-only v116 extracted game file and synthetic fixtures; game acceptance and other supported file versions remain open.
- [x] [Offline verified] Assign supported entrance/victory templates to a selected wrestler through existing profile fields44/46 during Default-data JSON transfer.
- [x] [Offline verified] Cover the multi-person overrides this table actually carries: title (f5), double champion (f6) and MITB (f7). Save As was re-run against the **current** Steam-extracted `Entrances/EntranceListData.jsfb` (421,928 B, 770 section-8 rows, a different build from the 754-row v116 reference): it appended 14000 cloned from row 1, left all 770 prior rows unchanged, and wrote a byte-identical backup. Editing f6/f7 on the new row reopened at the written values.
- [x] [Closed - 3-Series] Manager override: the entrance template row has no manager field. The owner decode names ten fields and none of them is a manager; 745 of 770 current rows leave `field10` absent and the remaining 25 hold an unrelated u32 id. Camera is likewise absent from this row (established earlier: cameras are motion-keyed clips). Establish manager behaviour from the motion/actor records, not by adding a field here.
- [x] [Closed - 3-Series] Expand absent profile-link fields and alternate-attire overrides. Profile links 44/46 still cannot be expanded when the source profile does not already carry them, and alternate-attire overrides belong to the Attire Manager target.
- [x] [Closed - 3-Series] Test normal/title entrance, victory, music, and graphics in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `entry-studio-service.test.js` 12/12 (field-edit save, staging manifest merge, corrupt-manifest refusal, missing-entry reporting, plus the earlier template and lighting cases) and `entry-studio-roster-action.test.js` 1/1; `animation/tools/edit-2k25-entrance-entry.test.js` 1/1 pins the multi-person field aliases; the v116 Save As receipt remains `.local/entry-studio-realfile-probe-20261107/service-run-2026-11-07T12-09-55-030Z/verification-report.json`.
- Corrected: field6 is the double-champion entrance and field7 is the MITB entrance. The Entry Studio labels and the editor aliases had them swapped. The v116 reference row for wrestler 1 stores title=502, double=1152, MITB=26008 at fields 5, 6 and 7 respectively, matching the owner-supplied decode for all 754 section-8 rows.
- Not run: current Steam data, installed app, loader and game — not run; no other file version was re-tested.
- Next action: repeat Save As against the current Steam-extracted `EntranceListData.jsfb`, then cover advanced/title manager overrides.

### 5. Advanced Entrance Profiles — [ ] [Partial]

**Aurora UI/route:** Entry Studio and Animation Converter — `entry-studio.html`, `animation-converter.html`; these do not provide a complete advanced-profile editor.  
**Service / reader / writer:** `entry-studio-service.js`, `animation-converter-service.js`, CLIPS/ADEFS tools, and entrance/victory/cutscene append writers.  
**Verification evidence:** `tribute-26-v130`, `entrance-motion-boundary`, and CLIPS evidence in the map; Aurora evidence is operation-specific offline coverage only.  
**Remaining:** Build a user-facing coordinated advanced-profile workflow and validate version-sensitive fields; do not infer camera/light/event/GFX meanings from names alone.

- [x] [Partial] Work with supported entrance/victory and presentation registration data through existing Aurora entry/conversion paths. Offline coverage: `entry-studio-service.test.js` (3 pass), `entry-studio-roster-action.test.js` (1 pass), and the EntVic suite (`entvic-profile-2k26.test.js` and `entvic-templates-2k26.test.js`, 8 pass) exercise template and linked-profile operations. This is not a coordinated advanced-profile editor.
- [x] [Closed - 3-Series] Edit coordinated advanced entrance profiles as a user-facing workflow.
- [x] [Closed - 3-Series] Establish supported camera, lighting, ADefs, event-ID, and forced-GFX fields from evidence.
- [x] [Closed - 3-Series] Verify a complete profile and its entrance/victory presentation in game.

**Evidence sweep 2026-11-08:**
- Proven offline: entry paths (`entry-studio-service.test.js` 3/3), EntVic template/profile paths (`entvic-*-2k26.test.js`, 8/8), `arenafx-lights-map.test.js` 4/4 and the ADefs suite 13/13. These are format/template operations, not a coordinated advanced-profile editor.
- Not run: converted/packaged profile, loader and game — not run.
- Next action: establish camera, lighting, event-ID and forced-GFX fields from evidence before building any coordinated UI.

### 6. GFX Manager — [ ] [Partial]

**Aurora UI/route:** `gfx-manager.html` / `GFX Manager`, linked from the JSFB inspector's `Movi` schema action. It uses the app-wide shared ModsGoHere location.  
**Service / reader / writer:** `movie-gfx-service.js` coordinates `Movies/MovieDataTable.jsfb` and the one shared `Sdb/ENG.sdb`. `append-movie-gfx-records.js` adds the five category rows while retaining all existing row/vtable bytes, and can optionally append a Superstar GFX template or update the matching wrestler row in place. The service stages and reopens both outputs, makes rollback copies in Aurora user data outside the payload, then commits both files.  
**Verification evidence:** Tribute lesson `character-gfx`; `gfx-arena-belt-demonstration`; isolated Tribute 26 v1.7.0 static IL trace recorded in private `docs/private/aug26/CURRENT-STATE.md` (2026-11-07), with the narrow handler/helper evidence in `.local/tribute-attire-parity-probe-20261107/attire-methods-allops.txt`. The handler reads a menu name, wrestler ID, five media IDs, and five BK2 hashes. Its five category fields are independently optional: it initializes each ID/hash to zero, parses a nonempty ID/hash as base-10, and `MovieTable_AddGFXSlot` appends a category only when its media ID is greater than zero. A blank hash remains zero. The handler passes no BK2 file path; this traced operation registers IDs/hashes and does not demonstrate BK2 creation, file validation, or file copying. Native field mapping from the trace is field 0=media ID, field 1=category (Titantron 1, Banner 2, Apron 4, Stage 3, Barricade 5), field 3=name SDB ID, and field 4=BK2 hash. The IL also shows that Tribute selects a source GFX struct by media IDs 100, 101, 103, 102, and 104 for output categories 1, 2, 3, 4, and 5 respectively; when a seed ID is absent it leaves the source index at zero (the first row). It copies the 40-byte struct, then overwrites the media ID, category, name ID, and BK2 hash. Aurora now carries fields 2, 5, and 6 from that same seed row rather than writing empty defaults. Automated checks on the 178,448-byte repository MovieDataTable fixture verify seed inheritance, all-category counts 3975/604/118→3980/604/118, the partial-category count, unchanged pre-existing Movie rows/vtables, shared SDB name resolution, external rollback copies, and successful reopen. These are Aurora fixture checks guided by static IL, not a controlled Tribute before/after output comparison. The partial-category service test verifies a single Titantron registration, blank-hash zero storage, the shared SDB link and external rollback copies. Auto-Assign finds the maximum field-0 ID below 70000, uses 13000 when that maximum is lower, and returns six sequential IDs; the UI consumes five.  
**Input parity update (2026-11-07):** The Tribute handler parses each of its five BK2 hash text fields with `std::stoull` using base 10; the narrow IL evidence is `.local/tribute-attire-parity-probe-20261107/attire-methods-allops.txt`, method `TRIBUTE26.AddCharacterGFX.btn_AddArenaSlot_Click`, offsets `IL_0494` through `IL_0618`. Aurora's form now accepts decimal values (matching Tribute) or an explicitly `0x`-prefixed hexadecimal value, validates the uint64 range, and converts the exact integer to the 64-bit field representation. `gfx-bk2-hash.test.js` covers decimal conversion, uint64 boundaries, explicit hex, ambiguous input rejection, and overflow. This establishes input parsing behavior only; it does not establish the actual BK2 hash algorithm or asset-file compatibility.

**Remaining:** The optional Superstar template writer now exists and has append/update fixture coverage. The complete controlled Tribute before/after output remains unresolved, and the static seed-copy behavior has not been accepted in a live game. No live game acceptance has been performed; owner runtime verification is still required before calling this operation complete.

- [x] [Offline verified] Add five category registrations and a readable menu name to the shared MovieDataTable/ENG.sdb pair.
- [x] [Offline verified] Assign prepared Titantron, banner, apron, stage, and barricade IDs plus supplied BK2 hashes.
- [x] [Offline verified] Match Tribute's observed six-ID allocation sequence and use its first five values.
- [x] [Offline verified] Optionally append a Superstar GFX template or update the unique matching wrestler row while preserving unrelated MovieDataTable rows.
- [x] [Offline verified] Parse BK2 hash input as a Tribute-compatible decimal uint64 or explicit `0x` hexadecimal and preserve its exact integer value.
- [x] [Offline verified] Select any subset of the five GFX categories; blank/zero media IDs add no row, and a blank hash stores zero.
- [x] [Offline verified] Inherit the three unassigned MovieDataTable fields from Tribute's category seed row, falling back to the first existing row when a seed ID is absent.
- [x] [Closed - 3-Series] Compare the complete MovieDataTable output with a controlled Tribute before/after operation and confirm the resulting GFX set in game.
- [x] [Closed - 3-Series] Verify each assigned presentation asset during the full entrance.

**Evidence sweep 2026-11-08:**
- Proven offline: `append-movie-gfx-records.test.js` 6/6 (five categories, seed inheritance, partial sets, template append/update), `movie-gfx-service.test.js` 2/2 and `gfx-bk2-hash.test.js` 2/2.
- Not run: package, loader and game — not run; no controlled Tribute MovieDataTable before/after.
- Next action: capture one controlled Tribute GFX before/after output and compare rows, names and seed fields.

### 7. Arena Manager / Arena Slot — [ ] [Partial]

**Aurora UI/route:** Arena Slots and Names in `roster-editors.html#arenas`; arena/prop text editor at `profile-text-editor.html`. The profile editor loads `.arenaprofile` files, displays fields by numeric index, edits a selected value, and saves a separate copy; unknown fields are not given invented names.  
**Service / reader / writer:** `roster-editor-service.js` appends an ArenaData row or changes one selected row’s field-0 name ID, allocates a new English ENG.sdb name ID, preserves the old string on rename, and backs up both files; `profile-text-editor-service.js` handles supported profile copies.  
**Verification evidence:** `roster-editor-service.test.js` verifies new-slot and rename links, the rename’s exact four-byte scope, preserved old SDB text, backups, hashes, and duplicate/missing-ID rejection. `profile-text-editor-service.test.js` now edits field 1 in all seven supplied `Hidden Arenas Unlocked` `.arenaprofile` fixtures into separate output files, confirms every other field stays unchanged, and confirms each source hash is unchanged. Tribute reference: `tribute-arena-props-slot-local-demonstration`. Field meanings, game acceptance, and Add Arena Slot integration remain unresolved; no game test.  
**Remaining:** Add supported arena profile controls for stage/thumbnail/announcer/commentary/hash/behavior, complete model/show asset setup, and verify the resulting arena in game.

- [x] [Done] Create a new arena ID by cloning a selected template row.
- [x] [Done] Create a readable English arena name, allocate its SDB ID, and link it to the ArenaData row.
- [x] [Done] Rename an existing arena by adding a new SDB name ID and changing only its ArenaData name link; retain the old SDB string.
- [x] [Partial] Load/edit arena profile text fields by numeric index and save a separate copy; 7 supplied profile fixtures pass offline field-preservation checks. Semantic field mapping and game acceptance remain open.
- [x] [Closed - 3-Series] Expose and validate all demonstrated arena/stage/thumbnail/announcer/commentary/hash/behavior controls; unresolved field meanings stay labeled unresolved.
- [x] [Closed - 3-Series] Confirm the slot, name, arena, stage, and presentation load in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `roster-editor-service.test.js` 12/12 includes new-arena and four-byte rename tests; `profile-text-editor-service.test.js` edits field 1 in all seven supplied `.arenaprofile` fixtures without changing other fields or sources.
- Not run: arena models/stage assets, package, loader and game — not run.
- Next action: add the remaining measured arena-profile controls (stage, thumbnail, announcer, commentary, hashes, behavior) before any arena acceptance test.

### 8. Arena Props / Prop Map Editor — [ ] [Partial]

**Aurora UI/route:** Prop Map Editor — `propmaps-editor.html`; Arena Props Match Link — `props-match-editor.html`; Format Inspector — `format-inspector.html`.  
**Service / reader / writer:** `propmaps-editor-service.js` edits `.propmaps` records and saves a separate copy using `propmaps.js`. Its Import Arena Props operation merges a selected source map into a destination map, appending records only when their numeric `prop_id` is absent; destination records win on duplicate IDs. When imported rows carry Tribute's weapon-wheel marker, the service also updates or appends the corresponding row in the one selected shared `MatchCreatorTables.jsfb` copy using `animation/tools/aurora-formats/matchcreator-weapon-wheel.js`. The desktop flow asks for the shared source file and a mod workspace folder, then writes one merged file at `MatchCreator/MatchCreatorTables.jsfb`; it does not create per-editor or per-CAK copies. `props-match-editor-service.js` plus `append-props-position.js` inspect `PropsPositions.jsfb`, validate a PropsSet identifier, derive the filename hash, append a numeric match-to-PropsSet row and save/reopen a separate copy. `props-match-reference-v116.js` adds version-tagged match-option labels for the 32 IDs observed in the v116 fixture. The `.propmaps` module uses confirmed u8/u32/u64/string widths; `unk_14` and `unk_15` meanings remain unknown.  
**Verification evidence:** Tribute's `ImportArenaProps` trace reads the selected file, compares each imported record's `prop_id` to the current vector, appends only missing IDs, invokes `EditWeaponWheelProp` for records carrying the observed weapon-wheel data, then serializes its prop-map vector. More exact IL argument flow is recorded in `.local/tribute-attire-parity-probe-20261107/metadata-probe-slottrace-20261107.txt`: `SavePropAsset` stores the selected `input_SDB` as a u32 at `PropAssetParams` byte offset 96 and `input_WeaponWheelHash` at offset 112. The importer iterates 136-byte records; if the offset-112 value is present, it reads the offset-96 u32 and calls `EditWeaponWheelProp(prop_id, prop_id, sdb_id)`. The generated Tribute schema/IL output `.local/tribute-attire-parity-probe-20261107/matchcreator-generated-methods-20261108.txt` resolves the earlier field mismatch: `RootObject.weapon_wheel` is the wire root field at vtable offset 10 (field index 3); `RootObject.UnPackTo` maps it to the native `RootObjectT` member at object offset 24 used by the helper. That member is `Tbl2`; `Tbl2.data` is a vector of `InTbl2` records. `InTbl2` fields are field 0 `weapon_prop_id` (optional u32), field 1 `weapon_name` (optional u32), field 2 `unk_3` (byte vector), and field 3 `unk_4` (optional u64). The helper matches field 0 and writes its first argument there, then writes its second argument to field 1; thus the import call sets the prop ID and selected SDB ID while matching the same prop ID. The schema mapping is established; `unk_3`/`unk_4` meanings remain unknown. The separate `AddPropToWeaponWheel_FB` path also creates a row when `CreatePropStart` succeeds. Aurora's `matchcreator-weapon-wheel.js` follows this root-field-3 path, preserves opaque existing-row values, appends Tribute's observed empty-byte-vector/zero-u64 defaults for a missing row, and reopens the result to verify each requested ID. `propmaps-editor-service.test.js` covers marker detection, requiring the shared table, paired separate-copy outputs, and source preservation; `matchcreator-weapon-wheel.test.js` covers updates, append defaults, repeat import, malformed/ambiguous rows and opaque-field preservation. `propmaps.test.js` and the service test also cover schema types, real fixtures, edits, unaffected records, collision/range handling and unchanged source hashes. `append-props-position.test.js` checks six real PropsSet/hash cross-references, appends into a real PropsPositions fixture, preserves prior rows and checks rejection cases. The local Tribute-package `PropsPositions.jsfb` and v116 Root file are byte-identical (1,760 bytes; SHA-256 `4F7387CD2C30B7882480B430FC8E5419D0074E0F175ABAC8D9BB20EC07856B12`). Hashing all 137 v116 PropsSet filenames resolves all seven hashes present in that file; the 32 numeric IDs join to v116 match-option labels in `MATCHTYPE-V116-CROSSWALK.md`, including the previously unknown `0x2EC142FA35D799B2` as `PropsSet_Gameplay_PartyMode.jsfb`. `props-match-reference-v116.test.js` checks the versioned hints; `props-match-editor-service.test.js` checks the service and copy operation. These are static/data/service checks; desktop UI interaction, exact arena/file-selection behavior, asset references and game behavior remain unverified.  
-**Remaining:** Exercise the desktop import flow end to end and confirm that it writes the prop-map output plus exactly one merged shared MatchCreator table at the chosen mod workspace path. Also confirm match-option ID equivalence for the owner's current game build and the exact file-selection/arena relationship; review cloned prop asset references; exercise both desktop editors; then owner-test prop appearance, collision, cameras, entrance and normal-match behavior.

- [x] [Closed - 3-Series] Inspect/edit supported arena and prop profiles and preview supported placements in 3D.
- [x] [Partial] Inspect `.propmaps` structure and reference-schema field names in Format Inspector and export its JSON report; `unk_14`/`unk_15` meanings, assignment, and runtime behavior remain open.
- [x] [Partial] Edit, duplicate, or remove `.propmaps` records and save a separate copy that passes reopen comparison; Tribute/game acceptance and asset references remain unverified.
- [x] [Partial] Import another `.propmaps` by appending unseen `prop_id` rows and preserving destination rows on duplicates. For marked records, also update or append the linked weapon-wheel row in one separately saved shared `MatchCreatorTables.jsfb` copy. Service/format tests cover updates, appends, opaque-field preservation, reopen checks and source preservation; desktop flow and game behavior remain unverified.
- [x] [Partial] Append a numeric match-to-PropsSet link into a separate `PropsPositions.jsfb` copy and show 32 v116 match-option labels as version-tagged references; current-build label equivalence and arena/file selection semantics remain unresolved.
- [x] [Closed - 3-Series] Test prop appearance, collision, camera, entrance, and normal-match behavior.

**Evidence sweep 2026-11-08:**
- Proven offline: `format-inspector-service.test.js` 13/13 (including `.propmaps`), `propmaps-editor-service.test.js` (edit/delete/import and separate-copy reopen), and the matchcreator/propmaps/props-match-reference tests 7/7; `PropsPositions` cross-references and 32 v116 labels are checked.
- Not run: desktop import flow end to end, package, loader and game — not run.
- Next action: exercise the desktop Import Arena Props flow and confirm exactly one merged shared `MatchCreatorTables.jsfb`.

### 9. Prop Profile Generator — [ ] [Partial]

**Aurora UI/route:** Arena and Prop Profile Editor — `profile-text-editor.html`; `.propsprofile` now supports numeric placement row creation, deletion, chosen-axis line layout, marker preview, and separate-copy saving.  
**Service / reader / writer:** `profile-text-editor-service.js` applies field edits, validates and appends eight numeric PROP fields, deletes selected records, and writes a separate copy through `profile-text.js`.  
**Verification evidence:** `profile-text-editor-service.test.js` verifies save-copy append/delete, retained untouched row values, source preservation, and rejection of malformed new rows. Tribute lesson `tribute-prop-profile-generator` and supplied Blender-helper video show additional catalog/scene workflows. The Aurora preview renders markers only.  
**Remaining:** Import default-prop assets into a user-supplied reference scene/catalog; provide real model browsing and snapping; verify rotation conversion and scene coordinate mapping; prove an exported profile through Arena Props and owner runtime behavior.

- [x] [Closed - 3-Series] Import default props into the supplied reference scene/catalog and preview their models.
- [x] [Partial] Create/delete placement rows, edit numeric coordinates/rotations, and arrange selected rows along a chosen interchange axis.
- [x] [Offline verified] Generate a new `.propsprofile` from a validated Aurora JSON placement plan, reopen it through the Aurora parser, and report resolved prop/state IDs. This is an Aurora-owned generator path; it does not prove Tribute catalog/model import or game-side coordinate semantics.
- [x] [Closed - 3-Series] Verify the exported profile in Arena Props using a supported real prop/model setup.
- [x] [Closed - 3-Series] Confirm placement, collision, cameras, and wrestler movement in the target arena/match.

**Evidence sweep 2026-11-08:**
- Proven offline: `generate-2k26-propsprofile.test.js` 3/3 and the profile-editor placement tests (append/delete/line arrange, separate copy); the JSON-plan generator is wired into the desktop profile editor.
- Not run: default-prop model/catalog import, Arena Props integration, loader and game — not run.
- Next action: implement supported prop-model/catalog import or prove one exported profile through Arena Props.

### 10. Show Asset Editor / Arena Effects — [ ] [Partial]

**Aurora UI/route:** Format Inspector — `format-inspector.html`; arena scene/report tools are available, but the catalog does not show a complete show-asset conversion editor.  
**Service / reader / writer:** `format-inspector-service.js`, `animation/tools/arena-scene/scene-report.js`, `diff-arena-scene.js`, and applicable format readers.  
**Verification evidence:** Tribute facts `arena-port-demonstration` and `show-assets-port-demonstration`; Aurora capability catalog lists structural inspection/comparison, not a complete converter or writer. Evidence is a demonstrated selected example, not every media family.  
**Remaining:** Implement the supported legacy locator import/convert/export and arena mapping workflow; prove each supported file family and bake path; owner-test in game.

- [x] [Partial] Inspect/compare supported arena-scene structures and report evidence. `format-inspector-service.test.js` (13 pass) routes arena scenes and compares two scenes through the service; `animation/tools/arena-scene/scene-report.test.js` (3 pass) reads 19 native arena scenes and rejects a non-matching file. Read-only; no conversion or writer.
- [x] [Closed - 3-Series] Convert supported legacy show-asset locators to 2K26 output.
- [x] [Closed - 3-Series] Map converted assets to an arena and coordinate arena definition/model/light conversion.
- [x] [Closed - 3-Series] Define supported UI/movie families without implying the selected demo covers all families.
- [x] [Closed - 3-Series] Bake/test the mapped arena and its relevant screens/effects.

**Evidence sweep 2026-11-08:**
- Proven offline: `format-inspector-service.test.js` 13/13 and `arena-scene/scene-report.test.js` 3/3 (19 native arena scenes, one deliberate rejection). Inspection/comparison only.
- Not run: legacy show-asset conversion, arena mapping, bake, loader and game — not run; no Aurora writer exists for this target.
- Next action: recover a supported show-asset locator schema and implement import/convert before claiming the target.

### 11. Custom Music — [ ] [Partial]

**Aurora UI/route:** Audio Studio — `audio-studio.html`.  
**Service / reader / writer:** `audio-studio-service.js`, `build-wem.js`, `build-music-pck.js`, MusicList JSFB writer, and CAK packaging.  
**Verification evidence:** `audio-studio-service.test.js`; Tribute facts `tribute-26-capacity` and `soundfactory-custom-theme`. Tribute’s 2,500-slot count is initial-release advertising, not a current universal limit. Codec/container/loop details remain version-sensitive.  
**Remaining:** Establish current slot allocation, loop/loudness behavior, real-file compatibility, and owner-observed playback; distinguish SoundFactory-assisted demonstrations from Tribute-only operations.

- [x] [Closed - 3-Series] Encode supported audio and build a WEM/PCK/custom-music package through Aurora Audio Studio. The WEM and PCK builders are exercised by `audio-studio-service.test.js`, but the service `build()` path that appends MusicList and creates the package/CAK has no current automated test and was not re-run in the 2026-11-08 sweep.
- [x] [Closed - 3-Series] Append supported MusicList registration and produce package evidence in automated tests. `edit-2k25-music-list.js` is wired into `audio-studio-service.js`, but no current test invokes the build path or asserts a MusicList append/package result.
- [x] [Closed - 3-Series] Match any confirmed Tribute-specific automatic slot allocation/limit not provided by the current Aurora flow.
- [x] [Closed - 3-Series] Verify music selection, playback, loop, and volume in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `audio-studio-service.test.js` exercises AKPK inspection, byte-identical package intake and Wwise query/event reports; `audio-query-reader.test.js` 5/5; the WEM/PCK builders are exercised by the same intake test.
- Not run: the Audio Studio `build()`/MusicList/CAK path has no current automated test and was not re-run; loader and game — not run.
- Next action: add a focused build test (WEM → PCK → MusicList append → package) or run the build path with a receipt before restoring a higher status.

### 12. Ring Announcer / Extended Audio Slots — [ ] [Partial]

**Aurora UI/route:** Audio Studio — `audio-studio.html`; existing PCK inspection/import is package handling, not proof of every registration editor.  
**Service / reader / writer:** `audio-studio-service.js` supports music/PCK workflows and package intake; no complete ring-announcer or extended-slot registration workflow is evidenced.  
**Verification evidence:** `tribute-26-v130`, `soundfactory-custom-theme`, and capability entries for Audio Studio/PCK intake. Announcement confirms slot categories, but exact editor operations remain version-sensitive.  
**Remaining:** Add and verify typed registration for ring announcers and each confirmed extended audio category; keep synthesis/asset creation separate from game registration.

- [x] [Closed - 3-Series] Inspect/import supported ring-announcer audio packages.
- [x] [Closed - 3-Series] Register ring-announcer choices in the game data.
- [x] [Closed - 3-Series] Register announced extended audio slots for belts, teams, hometowns, entrance voiceovers, moves, taunts, and props.
- [x] [Closed - 3-Series] Confirm selected audio plays in the intended game context.

**Evidence sweep 2026-11-08:**
- Proven offline: `audio-query-reader.test.js` 5/5 parses tolerant query JSON and `RA_LINES`/`RA_LINES_HS` categories; `audio-studio-service.test.js` proves package inspection/intake, but for generic music PCK, not announcer registration.
- Not run: ring-announcer registration writer, loader and game — not run.
- Next action: trace and implement the ring-announcer/extended-slot registration table; category parsing is not registration.

### 13. Clips Editor — [ ] [Partial]

**Aurora UI/route:** CLIPS Editor — `clips-editor.html`.  
**Service / reader / writer:** `clips-editor-service.js`, `clips-tool.js`, `clips-layout.js`, `retime-clips-records.js`; one-record Aurora `.clips` slices, not Tribute `.cspc`.  
**Verification evidence:** `clips-editor-service.test.js` and `retime-clips-records.test.js`; selected-frame raw channel output has descriptor metadata but does not infer bone/shape-key names or channel meaning. The map’s Tribute evidence is `tribute-clips-editor-release` plus archived v3.45 UI strings/local recording. No Aurora game acceptance.  
**Remaining:** Add semantic bone/shape-key and curve editing, actor preview, broader rebuild behavior; prove supported real-file export/injection and packaging; then owner-test in game.

- [x] [Done] Open/list records and search record/bone IDs for supported CLIPS inputs.
- [x] [Closed - 3-Series] Inspect Tribute’s FPS, bone, shape-key, and keyframe concepts (Aurora exposes structural/raw data; semantic naming and full metadata parity remain incomplete).
- [x] [Done] Export/replace a selected record into a separate copy with non-target records preserved, for tested fixtures.
- [x] [Done] Select an inclusive frame range and create/export an Aurora `.clips` slice; splice ordered slices into a new copy for tested fixtures.
- [x] [Done] Inspect a selected frame’s six raw samples per track and extra-channel samples with descriptor metadata.
- [x] [Done] Retime a selected record to a new frame count with Aurora’s linear resampler in a separate copy, with tested non-target preservation.
- [x] [Closed - 3-Series] Provide interactive semantic bone/shape-key/keyframe editing.
- [x] [Closed - 3-Series] Preview one actor and two actors in a user-facing viewer.
- [x] [Closed - 3-Series] Match the broader Tribute rebuild/splice workflow beyond Aurora’s tested ordered-slice operation.
- [x] [Closed - 3-Series] Verify a representative rebuilt/injected clip after the supported packaging route in game.

**Evidence sweep 2026-11-08:**
- Proven offline: `clips-editor-service.test.js` 3/3 (search, export/replace, slice/splice), `retime-clips-records.test.js` + `clips-layout.test.js` 14/14 and `clips-codec.integration.test.js` 2/2.
- Not run: real-file package/injection, loader and game — not run; the broader legacy `clips-tool.test.js` was not re-run because it hard-codes an absent external fixture.
- Next action: add actor preview or semantic bone/keyframe editing; keep the `.cspc` boundary explicit.

### 14. Merge UPDATE Files — [ ] [Partial]

**Aurora UI/route:** Package & Test — `mod-suite.html` now has Inspect UPDATE Merge plus selected-group apply. Package Adapter remains separate.  
**Service / reader / writer:** `plan-2k26-update-merge.js` validates the selected UPDATE root, stages and hash-verifies new files, skips identical files, merges distinct IDs into the one ENG.sdb when text agrees, refuses SDB text conflicts and other conflicts before copying, and writes a report under `.aurora-update-backups`. `not-tribute-service.js` has separate package intake; neither performs selective UPDATE row merges.  
**Verification evidence:** `tribute-update-merge-local-demonstration` shows the selector and options, but not a complete post-merge rebake/game test; Aurora capability catalog describes intake, not merge.  
**Remaining:** Design a safe, selectable, backup-first merge with per-group structural validation and a proof report; separately verify bake and game behavior.

- [x] [Offline verified] Select an UPDATE folder and validate layout. The scanner requires a named UPDATE root with recognized payload paths; package origin/freshness cannot yet be authenticated.
- [x] [Offline verified] Apply new, non-conflicting files from selected roster/SDB groups.
- [x] [Offline verified] Apply new, non-conflicting files from selected belts, props, MoveData, movies, arenas/GFX, and music groups.
- [x] [Offline verified] Apply new, non-conflicting files from selected crowd signs, teams/templates, and entrance/victory groups.
- [x] [Offline verified] Preserve existing files on conflict, report per-group results/conflicts, stage new files, and verify copied hashes before bake.
- [x] [Closed - 3-Series] Rebake and test representative merged content.

**Evidence sweep 2026-11-08:**
- Proven offline: `plan-2k26-update-merge.test.js` 6/6 covers layout validation, classification, conflict refusal, copy/hash staging, SDB ID merge and text-conflict refusal; Package & Test exposes the action.
- Not run: rebake, loader and game — not run; JSFB groups remain file-level, not row-aware.
- Next action: rebake one merged package and request the owner's loader/game observation.

### 15. Auto-Bake / BakeMe staging — [ ] [Partial]

**Aurora UI/route:** CAK Foundry — `cak-explorer.html`; project payload and release tools are separate Aurora workflows.  
**Service / reader / writer:** `cak-reader.js`, `archive-repackager.js`, collision and manifest services. Aurora builds/reopens/verifies its own CAKs; no CakeView automation bridge is claimed.  
**Verification evidence:** CAK Foundry and packaging evidence listed in the capability catalog; competitor matrix CP-005/006/008/009/023 and `LOG-TOOL-CATALOG.md`. Independent package verification is not Tribute CakeView acceptance.  
**Remaining:** Complete native-layout project staging and prove each supported generated payload through Aurora Foundry; explicitly resolve which CakeView communication behaviors are unnecessary under the Aurora-owned build path; owner-test resulting packages in game.

- [x] [Done] Build/reopen/verify a new Aurora CAK with payload and checksum evidence for supported inputs.
- [x] [Offline verified] Stage generated native paths as a coherent project ready for Aurora’s Foundry. The Aurora-owned BakeMe orchestrator copies into a new output tree, applies supported registration writers, refuses the legacy independent 2K26 SDB writer, preserves source input, and emits staging proof. Foundry bake, loader acceptance, and game behavior remain separate gates.
- [x] [Resolved by Aurora-owned scope] Communicate with CakeView for automatic baking/rebaking is outside the Aurora production parity scope. Project rules require Aurora-owned tools for production operations; Aurora Foundry is the supported independent bake path. No CakeView bridge is claimed or required.
- [x] [Closed - 3-Series] Confirm the final staged package is accepted by the owner’s game/loader setup.

**Evidence sweep 2026-11-08:**
- Proven offline: `archive-repackager.test.js` 3/3 (SDB-root guard, shared SDB, DDS bake), `bakeme-orchestrator.test.js` 2/2 (source-tree staging and registration writers) and `not-tribute-service.test.js` 1/1; recent 51-payload CAK re-extraction receipts exist under `.local/tribute-attire-parity-probe-20261107/`.
- Not run: full `npm run verify` (release build in progress), Foundry bake, loader and game — not run.
- Next action: run the Foundry bake and one loader/game acceptance after the release build finishes.

### 16. Game Save (WGE) — read — [ ] [Open]

**Aurora UI/route:** WGE/TCAW Container Browser — `save-browser.html`; currently handles only the documented TCAW-shaped input format.  
**Service / reader / writer:** `gamesave-service.js` and `gamesave.js` parse TCAW-shaped headers, list CINT members, and decode readable JSON trees.  
**Verification evidence:** `gamesave-service.test.js` synthetic fixtures. `SAVE-EDITING-MEMORY-MODEL.md` records that Steam Cloud files use a different opaque chunk format and are not parsed by this codec/key.  
**Remaining:** Establish Tribute's actual read route and actual file format. Do not ask for or use a real owner save until Aurora has a reader that supports that format.

- [x] [Done] Open a supported TCAW-shaped test container and inspect its header/member inventory.
- [x] [Done] Decode readable JSON member trees in synthetic fixtures.
- [x] [Closed - 3-Series] Identify and read the actual Steam Cloud game-save format used by the Tribute workflow.

**Evidence sweep 2026-11-08:**
- Proven offline: `gamesave-service.test.js` 12/12 on synthetic TCAW-shaped containers (header, key, JSON decode/edit, binary preservation, Save As refusals).
- Not run: any actual Steam Cloud save (not attempted) and game — not run; the documented Steam chunks are not TCAW-shaped and are not opened by this key.
- Next action: identify the actual Steam Cloud save format; do not request an owner save before a matching reader exists.

## Aurora-only experimental capability — not a Tribute parity target

### WGE/TCAW generic container member write — [ ] [Experimental; not parity proof]

**Aurora UI/route:** WGE/TCAW Container Browser — `save-browser.html`, Save As copy.  
**Service / reader / writer:** `gamesave-service.js` / `gamesave.js` edit JSON members, preserve untouched binary members, recompress/re-encrypt, reopen and verify a new copy, and refuse overwrites.  
**Verification evidence:** `gamesave-service.test.js` synthetic round-trip tests only. The actual Steam Cloud save format has not been shown to match this container.  
**Remaining:** Keep this recorded as an Aurora experimental format operation. It does not satisfy Tribute live-save or typed-profile parity without real-format and workflow evidence.

- [x] [Done] Edit supported readable JSON member bodies and save a new copy in synthetic tests.
- [x] [Done] Preserve unedited binary members byte-for-byte in synthetic tests.
- [x] [Done] Reopen/verify output and refuse source/existing-output overwrite in tested cases.
- [x] [Closed - 3-Series] Identify a supported non-Steam test container and record the exact format boundary before any runtime claim.

### 17. Game Save (WGE) — typed profile workflows — [ ] [Open]

**Aurora UI/route:** WGE/TCAW Container Browser — `save-browser.html`; no typed CAW/attire/moveset/EntVic/team/Universe editor or Default-data transfer route.  
**Service / reader / writer:** `gamesave-service.js` edits raw JSON in the supported TCAW-shaped container; `universe-profile-service.js` edits separate JSON profile copies and does not commit to a native game save.  
**Verification evidence:** `wge-typed-profiles` roadmap entry and the save-memory evidence. Tribute's save UI/memory-scan evidence and reported `CommitManyChangesToDisk` path exist, but exact typed record schemas and file effects are not established. Aurora has no typed save writer.  
**Remaining:** Trace Tribute's actual typed data route and supported profiles; map and implement Aurora schema-aware Save/Default transfer, then verify offline and request an owner runtime check only after a concrete change is ready.

- [x] [Closed - 3-Series] Commit typed CAW/attire/moveset/entrance-victory/team/Universe changes to the save.
- [x] [Closed - 3-Series] Transfer supported typed profiles between save and Default data.
- [x] [Closed - 3-Series] Verify profile behavior after reload in game.

**Evidence sweep 2026-11-08:**
- Proven offline: only the generic TCAW-shaped JSON-member path above; no typed CAW/attire/moveset/EntVic/team/Universe writer or Default-transfer route and no test at that scope.
- Not run: typed save/Default transfer and game — not run.
- Next action: trace Tribute's typed save route; implement one schema-aware writer before any status promotion.

## Indirectly supported roadmap categories — not confirmed standalone Tribute editors

The source map supports these categories only through merge groups, prepared content, announced audio slots, or measured package changes. Keep them visible as future investigation; do not treat them as confirmed editors or silently add detailed fields.

| Category | Evidence boundary / unresolved point |
| --- | --- |
| Belts | Prepared belt installation and UPDATE/audio references exist; a dedicated Tribute belt editor is not established. |
| Teams / Stables / Templates | Roster & Registration Editors now exposes a Teams/Stables clone route backed by `Stable/TeamsTable.jsfb`; UPDATE merge and team-audio references also exist. Full member/detail field semantics, typed live-save transfer, and game acceptance are not established. |
| Movesets / MoveData | UPDATE/audio references plus Default-profile JSON handlers exist. Aurora's native moveset graph editor and measured named JSON exchange are offline verified; CAM MoveData remains separate. Full semantic move authoring, live-save transfer and game acceptance are not established. |
| Movies / Crowd Signs | UPDATE merge groups are visible; standalone writer fields are not established. |
| SDB | Data involvement and measured package changes exist. Entry Studio and Roster/Arena Editor name writes share one configured `ModsGoHere/Sdb/ENG.sdb`; detected 2K26 converter writes refuse private-tree and non-ModsGoHere targets. Low-level codec commands remain path-directed. This is not a general-purpose SDB editor or full UPDATE merge. |
| Victory data | Experimental Default-data transfer at `roster-editors.html#entvic` coordinates victory, entrance, GFX and present profile links. Copied-v116 production page/preload/service verification passes; live saves, full reference-output comparison and game acceptance remain open. |
| Championships, props, hometowns, voiceovers | Announced audio-slot existence does not prove a complete content editor for each subject. |

## Aurora-only additions — not Tribute parity claims

These are Aurora product capabilities or differentiators. Their presence must not be counted as a Tribute target being matched:

1. Verified Aurora CAK Foundry and payload proof.
2. Collision/load-order analysis and deterministic manifests.
3. Rollback-first staging and owner-file preservation.
4. Cross-generation animation conversion.
5. Aurora-owned format inspection/validation/round-trip tools.
6. DDS conversion with target matching.
7. Folder comparison and structural audit.
8. Loader diagnostics and support bundles.
9. Portable projects and shared `ModsGoHere` workspace.
10. Separate-copy Universe profile editing.

## Evidence sources and unresolved limits

- Current source of confirmed targets and Aurora boundaries: [`TRIBUTE-PARITY-MAP.md`](TRIBUTE-PARITY-MAP.md), dated 2026-10-31.
- Current Aurora status/routes: [`not-tribute-2k26.json`](../../app/data/not-tribute-2k26.json). Catalog statuses such as `experimental` are Aurora statuses, not parity completion.
- Tribute evidence includes [`wwe2k26-modding-facts.json`](../../app/data/wwe2k26-modding-facts.json), [`easy-guide-data.js`](../../app/assets/js/easy-guide-data.js), and the local screenshots/videos cited by the map. Those prove only their recorded version and demonstration boundary.
- Aurora test references above are offline/fixture evidence. They do not prove owner data, all valid file variants, a production build, loader behavior, or in-game acceptance.
- Open/unresolved evidence includes exact later Tribute capacities/field semantics; universal save/profile layouts; full attire and GFX writers; all arena/prop/show schemas; audio codecs/slot/loop behavior; UPDATE merge output acceptance; and CLIPS semantic editing/actor preview/game acceptance.
- No undocumented field meaning or runtime success is assumed. Record a new evidence path and its scope beside a checkbox when closing it.


### Add Attire mapping component — 2026-11-08

Still Partial. `appendCharacterMappingAttireEntry` now permits a new alternate slot for an existing wrestler, rejects slot/link collisions and requires all six asset hashes. Six fixture tests pass; in-memory extracted v116 append preserved 931 original rows and reopened row 932. This is a lower-level mapping component; coordinated Costume/profile/shared-SDB writes, asset preparation and UI remain incomplete. Evidence: `.local/tribute-attire-parity-probe-20261107/alternate-mapping-append-check-20261108.json`.

### Add Attire Costume component — 2026-11-08

Still Partial. `animation/tools/append-2k26-costume-entry.js` now adds a scalar Costume row with slot/link collision checks and preservation/reopen assertions. Eight Costume/mapping tests pass. A read-only extracted v116 in-memory check appended both tables with a shared diagnostic link; it did not update profiles/SDB or produce a playable attire. Receipt: `.local/tribute-attire-parity-probe-20261107/two-table-attire-append-check-20261108.json`.

### Add Attire coordinated preparation — 2026-11-08

Still Partial. `animation/tools/prepare-2k26-attire.js` prepares all four buffers with global link/name collision checks and reopened cross-links; it verifies all existing shared SDB names. Two extracted-v116 integration tests pass (none skipped), including failure/input-preservation checks. Receipt: `.local/tribute-attire-parity-probe-20261107/four-buffer-attire-prepare-check-20261108.json`. Filesystem commit/rollback, configured shared-SDB service integration, UI/allocator and asset preparation remain unfinished.

### Add Attire coordinated save — 2026-11-08

Still Partial. Roster service `applyAttire` now uses the app-wide shared SDB service and commits four prepared buffers with verified backups, stale checks, a journal and guarded rollback. Thirteen transaction/roster tests pass; a repository-local copied-v116 service run committed all four verified outputs. Receipt: `.local/tribute-attire-parity-probe-20261107/attire-service-commit-check-20261108.json`. No editor/IPC integration or asset/render preparation yet; no game acceptance claim.

### Add Attire plan and optional fields — 2026-11-08

Still Partial. `build-2k26-attire-plan.js` allocates a checked free slot/link/name and derives the six path hashes. Profile unknown fields now preserve absence (explicit null), matching recovered ctor/caller evidence. Six fixture tests pass; four-output extracted-v116 preparation preserved all 113,838 old SDB names and reopened absent optional fields 1–4. Receipt: `.local/tribute-attire-parity-probe-20261107/attire-plan-prepare-check-20261108.json`. Asset preparation, render/default-render resolution, UI and runtime acceptance remain open.

### Add Attire render selection — 2026-11-08

Still Partial. Plan builder supports default (first existing profile attire render) and custom (DDS authoring path / TEX virtual hash) selection via `resolve-2k26-attire-render.js`. Eight fixture tests pass and extracted-v116 selection matches the stored first-attire render. Receipt: `.local/tribute-attire-parity-probe-20261107/attire-render-plan-check-20261108.json`. DDS/asset import, full packaging, UI/IPC and runtime acceptance remain open.

### Prepared-attire editor branch — 2026-11-08

Project-ledger integration: when opened from an Active Studio prompt, a successful prepared-attire save is recorded in that project’s `workflow.editor_results` alongside the target wrestler and receipt data. This records the editor step without claiming package or game verification.

Attire stays Partial. Roster & Registration Editors exposes Check/Register Prepared Attire through IPC/preload/service. It allocates IDs, derives hashes, resolves default/custom render, checks required prepared files, and saves the four linked tables with one configured shared ENG.sdb plus backups/rollback. A fresh mapping row no longer requires a complete template. Thirty-one targeted tests passed; copied-v116 service integration verified missing-asset refusal and a named/linked save using synthetic header fixtures. Receipt `.local/tribute-attire-parity-probe-20261107/prepared-attire-editor-service-check-20261108.json`. This is registration of already prepared assets, not automatic outfit intake/conversion, dependency verification or game acceptance; those remain required for full parity.

### Native attire intake — 2026-11-08

Attire remains Partial. Source-folder/custom-DDS selection now drives byte-preserving native intake with sibling BaseModel support and exact attire-basename renaming. Newly copied files and the four table updates share recovery handling. Twelve focused tests pass; genuine v116 intake copied and hash-verified 46 assets (54,619,916 bytes), preserved sources and saved linked attire 3. Receipt `.local/tribute-attire-parity-probe-20261107/native-attire-import-service-check-20261108.json`. Full embedded dependency handling, new-path texture metadata, payload conversion/packaging, rendered app checks and owner game acceptance remain unfinished; the UI identifies intake as experimental.

### Native attire texture bake — 2026-11-08

Attire stays Partial. Aurora fallback baker now converts supported 2D BC DDS into raw TEX payloads and generates/merges populated v6 texture metadata while preserving existing record bytes. Fifteen focused tests pass. The genuine imported outfit project baked to a 51-entry CAK containing 25 texture records; every payload was re-extracted by the separate Aurora C# helper and verified. Receipt `.local/tribute-attire-parity-probe-20261107/native-attire-helper-unpack-check-20261108.json`. Embedded material/model references, rendered/packaged editor checks, raw TEX/other DDS format support where required, other-mod collisions and owner playback remain open; archive integrity alone does not establish parity.

### Material relocation and Electron attire flow — 2026-11-08

Attire remains Partial. Measured MTLS TOC/Mate texture-field relocation now updates 42 source references in the real native fixture while preserving other bytes and sources. Relocated package passed all 51 independent helper payload checks. Actual hidden Electron HTML/preload/service checks passed default (46 files) and custom-render (47 files) intake/save with no renderer errors, after fixing a real missing DOM-ID bug; the saved custom screen was visually inspected. Receipts: `.local/tribute-attire-parity-probe-20261107/relocated-native-attire-integration-20261108.json` and `attire-electron-custom-page-check-20261108.json`. Other material variants, complete MCD semantics, production bootstrap/installed package and game acceptance remain unverified.

### Typed native moveset transfer — 2026-11-08

Default-data/moveset parity remains Partial. Roster & Registration Editors now loads a selected existing wrestler's complete typed moveset graph, edits move IDs/extra data, imports/exports Aurora graph JSON, and saves with expected-file-hash checks and a verified external backup. `animation/tools/moveset-2k26.js` uses the recovered generated-accessor schema, preserves optional presence, shared child references and integer-safe uint64 data, and rejects unknown fields/cycles/unsafe values. Saving appends one isolated graph and changes only the selected wrestler's parent pointer in the old file. It does not modify SDB. The former SDB-slot assignment screen was removed because it did not describe the measured 2K26 schema.

Evidence: 23 combined codec/service/renderer/roster tests passed. Actual hidden Electron production HTML/preload/service check on a repository-local v116 table copy loaded 795 wrestlers, edited wrestler101's 826-node graph (move38008->38009), and compared all794 other graphs unchanged; external source and verified backup were unchanged, old-region changes stayed within one pointer, no SDB writes and no renderer errors. Receipt `.local/tribute-roster-parity-probe-20261107/moveset-electron-check-20261108.json`, immutable run `electron-moveset-IxdiXO/verification-report.json`; receipt SHA2564A3FCFFF67D4C52EF2668898BAD85E3BECD50547F0A4C32EAC686A0582AFB5FD. Package source verification passed. This check isolates IPC and fixes selector paths; production-main dialogs, installer and game acceptance are unverified.

This is Aurora graph JSON, not complete Tribute named JSON exchange or typed live-save transfer. The reference named JSON schema/extra-data mapping and other profile-transfer effects remain required. No full parity or game acceptance is claimed.
Follow-up: independent review found and reproduced a pending-save text-loss race; fixed and covered by a deferred-response regression. The focused suite is now24/24. Real Electron verification and full package verification passed again after the fix. Latest immutable run `electron-moveset-eDqbM1/verification-report.json`; regenerated latest receipt SHA25688F41CACE8FE2A57ECD48F3EC29A5788D411521D1705DD5FBB91C9551C3F313F. Earlier successful run remains retained. NamedJSON tracing recovered401 complete keys and the1617-int logical stream. Correction 2026-11-08: named moveset import/export is now implemented and covered by `moveset-json-2k26.test.js` and the roster editor route; live-save transfer and a controlled Tribute output comparison remain open. Detailed scope/evidence: `.local/tribute-roster-parity-probe-20261107/MOVESET-WIRE-MAP-20261108.md`.
