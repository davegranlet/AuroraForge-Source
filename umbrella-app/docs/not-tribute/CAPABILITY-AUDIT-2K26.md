# AuroraForge NT100 — WWE 2K26 capability audit

Audited 2026-10-31 from the current `C:\nt100-codebasemain` source. This is a source-capability inventory, not a claim that every backend operation has a finished user-facing editor or current-build in-game acceptance.

## Status definitions

- **Working UI:** a user-facing route invokes a real Aurora-owned read/write/build operation.
- **Experimental UI:** the route invokes a real writer, but supported inputs, schema coverage, or runtime acceptance remain limited.
- **Backend-only:** real source and tests exist, but the current app does not expose the operation as a complete focused editor.
- **Read-only:** inspection, validation, comparison, or preview only.
- **Prompt-only/planned:** no game-data writer; never count this as an editor.

## Current user-facing 2K26 operations

| Capability ID | User-facing name | Status | Inputs | Outputs / manipulation | Current route | Implementation evidence | Limits |
|---|---|---|---|---|---|---|---|
| `cak-foundry` | CAK Archive Explorer and Foundry | Working UI | WWE 2K26 `.cak`; native-path payload folder | Search/extract copies; build and verify a new CAK | `cak-explorer.html` | `umbrella-app/electron/cak-reader.js`; `umbrella-app/electron/archive-repackager.js`; handlers `desktop:cak-explorer-*`, `desktop:repackager-*` | Does not edit an existing installed CAK. Protected `Hide/HideCtrlData.hidelink.jsfb` is blocked. |
| `dds-converter` | DDS and PNG Converter | Working UI | `.dds`, `.png`, optional untouched reference DDS | Separate converted DDS/PNG output; format, size, mip and reference matching | `dds-converter.html` | `desktop:dds-converter-*` in `umbrella-app/electron/main.js`; bundled DirectXTex `texconv.exe` | Texture conversion, not material-link/model registration editing. |
| `audio-studio` | Custom Music Audio Studio | Working UI | WAV/MP3/FLAC/OGG/M4A; MusicList base | Wwise Opus `.wem`; Custom Music `.pck`; appended MusicList `.jsfb`; `CustomMusic.cak`; manifest order | `audio-studio.html` | `umbrella-app/electron/services/audio-studio-service.js`; `animation/tools/build-wem.js`; `build-music-pck.js`; `edit-2k25-music-list.js` | Custom music pipeline; not a general BNK/Wwise event or announcer editor. |
| `mod-manifest` | Mod Manifest and Load-Order Manager | Working UI | Direct-child mod CAKs and custom PCKs | Validated `mods/manifest.json`, CAK/PCK order, rollback journal | `mod-workshop.html` | `umbrella-app/electron/services/mod-manifest-manager.js` | Writes installed manifest only while the game is closed; does not alter CAK payloads. |
| `entry-studio` | Entrance Entry Studio | Experimental UI | decoded 2K19 entrance/victory `.bin`; extracted 2K26 authority/tree | new EntranceList/VictoryList rows, SDB name, converted `.clips`/`.adefs`/cutscene assets, CAK bake/stage | `entry-studio.html` | `umbrella-app/electron/services/entry-studio-service.js`; Entry Studio IPC handlers | Real writer, but conversion/schema/runtime coverage is not universal. Staging currently creates a minimal manifest and therefore needs preservation hardening before it should be called production-safe. |
| `animation-converter` | 2K19 → 2K26 Animation Converter | Experimental UI | WWE 2K19 install; WWE 2K26 install | decoded source library; additive 2K26 animation entries; output CAK | `animation-converter.html` | `umbrella-app/electron/services/animation-converter-service.js`; `app/data/conversion-matrix.json` | Matrix currently authorizes only 2K19 → 2K26; structural success does not establish every converted motion's runtime fidelity. |
| `universe-profile` | Universe Profile Merge and Copy Editor | Experimental UI (merge/save controls wired; not yet tested) | Aurora Universe profile JSON and overlay JSON | inspect, validate, preview merge, save validated separate JSON copy without overwriting | `universe-editor.html` | `umbrella-app/electron/services/universe-profile-service.js`; `animation/tools/aurora-formats/universe-profile.js`; Universe save-copy IPC | This is Aurora Universe profile JSON, not a native WWE save-game writer or complete Tribute Save/Default profile editor. |
| `folder-audit` | ModsGoHere/BakeMe Audit | Working UI | folder tree | inventory, known-root/extension checks, optional text report | `mod-suite.html` | `auditModSuiteFolder` and `desktop:mod-suite-*` in `electron/main.js` | Structural only; does not prove IDs, schemas, archive integrity, or runtime behavior. |
| `mod-file-inspector` | Original-vs-Modified Folder Inspector | Read-only | two local folder selections | SHA-256 change comparison, DDS header inspection, texture-reference report, downloadable TXT | `mod-file-inspector.html` | `app/assets/js/mod-file-inspector.js` | Browser read-only; no binary edits. |
| `character-preview` | Character OBJ Preview | Read-only | `.obj` plus browser-decodable image textures | 3D preview and PNG screenshot | `character-viewer.html` | `app/assets/js/character-viewer.js` | The viewer does **not** decode DDS directly; its texture inputs use `FileReader` + `TextureLoader`. Convert DDS first. |
| `tool-library` | Aurora Tool Library | Advanced/experimental | selected tool-specific files/arguments | runs included Node CLIs in a selected working folder | `tool-library.html` | `electron/services/tool-library-service.js`; generated current tool catalog | This is an expert launcher, not a substitute for focused validation and input forms. Tool-level status must remain visible. |

## Real writers that exist but need focused editor surfaces

These are capabilities the project **can** perform now. They should appear in the 100% Not Tribute inventory as `backend-only` or `experimental`, not as `planned`, while the dedicated interface is built.

| Capability ID | Actual operation | Formats / tables | Evidence | Required focused editor |
|---|---|---|---|---|
| `entrance-registration` | clone/append and targeted edit of additive entrance rows | `Entrances/EntranceListData.jsfb` | `append_2k25_entrance_clone_graph.js`; `edit-2k25-entrance-entry.js`; Entry Studio | Entrance registration editor with collision check and before/after row |
| `victory-registration` | clone/append and targeted edit of Victory rows | `Entrances/VictoryListData.jsfb` | `append_2k25_victory_entry.js`; `append_2k26_victory_entry.js`; `edit-2k25-victory-entry.js` | Victory registration editor with field labels proven per table |
| `sdb-strings` | append a named string using the 2K26 SDB path | `Sdb/*.sdb` | `sdb-2k26.js`; `append_2k26_sdb_string.js`; `sdb-name.js` | String/name editor that never uses the older 2K25 cipher for 2K26 |
| `character-mapping` | append a cloned row; edit selected row fields | selected CharacterMapping JSFB in Roster & Registration Editors | `append-2k26-character-mapping-entry.js`; `applyCharacterMappingEdit` / `applyCharacterMappingNew` | User-facing selected-row edit and new-row forms; tests verify backup, reopen, shape and unrelated-row preservation. Tribute's paired profile-save behavior and runtime acceptance remain open. |
| `character-profile-table` | append cloned character profile-table row | CharProfileTable JSFB | `append-2k25-charprofiletable-entry.js` and test | Wrestler slot/profile editor |
| `character-profile-pro` | append cloned character profile-pro row | CharProfilePro JSFB | `append-2k25-charprofilepro-entry.js` and test | Wrestler details/profile editor |
| `face-texture-registration` | append cloned face-texture registration row | FaceTextures JSFB | `append-2k25-face-textures-entry.js` and test | Face texture registration editor |
| `team-registration` | append cloned team row | Teams JSFB | `append-2k25-teams-entry.js` and test | Team/stable editor |
| `cam-move-registration` | append CAM move record with explicit size fields | CAMMove JSFB | `append-2k25-cammove-entry.js` and test | Move registration editor |
| `character-moveset-slot` | append character moveset/SDB slot linkage | CharMoveSet JSFB | `append-2k25-charmoveset-slot.js` and test | Moveset assignment editor |
| `cdef-csa-registration` | append CDef and CSA entries used by additive animation packages | `.jsfb` | `append_2k26_cdef_entry.js`; `append_2k26_csa_entry.js` and test | Advanced animation registration panel |
| `music-list` | append/remove music picker rows | `Audio/MusicList.jsfb` | `edit-2k25-music-list.js` | Already consumed by Audio Studio; reusable focused table editor is possible |
| `clips-build-replace` | construct imported clips and replace a record from a source | `.clips` | `clips-codec/build-imported-clips.js`; `replace-clips-record-from-source.js`; clip layout/codec tests | Clips editor with explicit record/bone identity, timing, and validation |
| `adefs-container` | decode/re-encode container and manipulate supported definition/event structures | `.adefs` | `adefs-container.js`; `adefs-file.js`; `adefs-tool.js` and tests | ADefs tree/event editor |
| `cutscene-assembly` | build 2K26 cutscene assembly and pair tables | Cutscene `.jsfb` | `build_2k26_cutscene_assembly_from_scratch.js`; `build_2k26_pair_tabl_from_source.js` and tests | Cutscene/animation package editor |
| `tdb-writer` | write and merge texture database entries | `.tdb` | `aurora-formats/tdb.js` | Texture database editor |
| `tcaw-encoder` | encode supported TCAW container members | `.tcaw` | `aurora-formats/tcaw.js` and tests | TCAW container editor |
| `profile-text-writer` | parse, validate, encode and create separate arena/props text profiles | arena/props profile text | `aurora-formats/profile-text.js` and tests | Arena/prop profile editor |
| `cross-generation-animation` | ACTS/ANIMS/YANM/TBUF conversions covered by specific tools | 2K19/20/22/23 animation formats | `convert-acts22-to-anims23.js`; `convert-yanm19-to-yanm20.js`; `convert-yanm20-to-tbuf22*.js`; tests where present | Version-aware animation conversion panel; do not imply 2K26 runtime acceptance from container conversion alone |

## Corrections required in `app/data/not-tribute-2k26.json`

1. Split `format-tool` into a **read-only general format inspector** and named backend writers. The CLI currently exposes `detect`, `inspect`, `validate`, and `roundtrip`; it does not expose the catalog's claimed general “JSON export” or “supported targeted edits.” Its round-trip command is limited to text profiles (and an MTLS no-op identity audit).
2. Change the Universe entry to “read-only UI + save-copy backend” until merge/output controls are actually wired in `universe-editor.html`.
3. Remove `.dds` from Character Viewer inputs. Direct DDS preview is not implemented there.
4. Add the seven Entry Studio roster/table operations as backend-only/experimental capabilities instead of leaving wrestler/team/moveset registration entirely under `planned`.
5. Split “Entrance and victory assignment/template editor” parity: additive entrance/victory registration backends already exist, while a complete plain-language assignment/template editor remains incomplete.
6. Do not describe `ModsGoHere/Audio/MusicList.jsfb` as Audio Studio's current final output. Audio Studio writes MusicList into `CustomMusic.cak` and the PCK into the game `sound` folder; a workspace export/copy action is still needed if `ModsGoHere` is to be the universal target contract.
7. Treat `ModsGoHere/**` in output paths as a desired integration contract unless the editor actually accepts that workspace root. Entry Studio and Audio Studio currently use their own user-data work trees.

## Prompt-only pages that are not game-data editors

The creative studio pages (complete character, face texture, tattoo, luchador mask, gear/attire, entrance gear, material/fabric, normal/shader, logo/emblem, reference cleanup, championship belt, arena/ring branding, faction pack) generate planning/handoff outputs. They can be valuable workflows, but they must not be counted as native WWE 2K26 writers until each page calls a tested writer and emits the expected game-relative payload.

## Recommended user-facing inventory model

Each editor card should carry four independent fields:

1. **Operation maturity:** working / experimental / backend-only / read-only / planned.
2. **Integration target:** writes directly to `ModsGoHere`, exports a separate copy, writes its own internal work tree, or writes installed state.
3. **Acceptance:** unit-tested, round-trip tested, archive-verified, editor-reopen tested, or owner/runtime tested.
4. **Scope:** exact supported tables/formats and explicitly unsupported operations.

This prevents “a writer exists” from being mistaken for “the complete Tribute-equivalent editor is finished,” while still making all real Aurora-owned capabilities discoverable.
