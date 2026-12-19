# Historical probe scripts (kept, not supported)

These are the one-off scripts written while mapping 2K26 JSFB tables: particles and pyro, match
types, superstar slot lists, entrance templates, SDB strings, and decode throughput. They are kept
because they document how each finding was produced. **They are not supported tools**: many point at
absolute paths under `D:\games\2k26-extracts-2\`, and several expect the temporary `particle/common.js`
helper that was never moved into this repository.

Promoted, supported equivalents live elsewhere and should be used instead:

- pyro effect catalogue and slot editor: `umbrella-app/electron/services/pyro-service.js`
- CAK reading/writing: `animation/tools/aurora-formats/cak.js`
- clips layout and retiming: `animation/tools/clips-*.js`
- ADefs editing: `animation/tools/adefs-file.js`
- CAK import scan/classify: `animation/tools/cak-import-scan.js`, `cak-import-fixes.js`

## Index

| Script | Header comment |
|---|---|
| `aggregate_manifests.py` | Build per-worker manifests from actual outputs |
| `aggregate_superstar_slots.js` | Aggregate all Particle/Superstar/*.jsfb slot lists: |
| `append_adefs_fix.py` | # ADefs type-6 parser gap fixed + inventory 5 of 6 - 2026-11-07 (America/New_York) |
| `append_backfill.py` | # Backfill - 2026-11-07 session actions that were not logged per-action (America/New_York) |
| `append_equivalents.py` | # Aurora equivalents: ParticleSet writer + equivalence status - 2026-11-07 (America/New_York) |
| `append_equivalents_done.py` | # Aurora equivalents shipped for all authoring tools - 2026-11-07 (America/New_York) |
| `append_matchtype_entry.py` | # Additive match-type writer + 6th plugin inventory - 2026-11-07 (America/New_York) |
| `append_rules_checkpoint.py` | # Rules review + session audit - 2026-11-07 (America/New_York) |
| `append_session_close.py` | # Session close + crossover package - 2026-11-07 (America/New_York) |
| `arena_names.js` | Try to find display names for arenas 320 / 322 / 950 / 965. |
| `arenas_with_particleset.py` | (no header comment) |
| `bench.py` | (no header comment) |
| `bench2.py` | pick fast-only speed samples by size bucket |
| `build_assignments.py` | dir output may include a "File Not Found" line |
| `build_effect_inventory.js` | Build the complete effect inventory: |
| `build_fog_test_cak.js` | Build the Blue Fog test CAK. |
| `build_fogtest_cak.js` | Build the FogTest package under the "add, never replace" rule. |
| `build_matchtype_cak.js` | Package the additive match-type candidate. Nothing is installed here. |
| `charmapping_test.js` | Does the Superstar slot-list id space match CharacterMapping ids? |
| `check_entrance_character_join.js` | (a) Does EntranceListData's wrestler_id line up with Particle/Superstar/<id>.jsfb? |
| `check_entrance_hits.py` | (no header comment) |
| `check_matchtype_names.js` | Are match-type display names present in ENG.sdb, and do their ids appear in |
| `check_procs.ps1` | (no header comment) |
| `check_slow.ps1` | (no header comment) |
| `check_type6.js` | Does the stock 2K26 adefs parse with the existing type6Width4 mode? |
| `cmp_api.js` | find first diff |
| `compare_matchtypedata_records.js` | Compare the nested vectors inside the four changed MatchTypeData records. |
| `count_tables.js` | Count-only JSFB table walker (no JSON output) for files exceeding the 200k cap. |
| `count_trunc.py` | (no header comment) |
| `crosspollinate.js` | (no header comment) |
| `crossref_full.py` | add Charlotte ids explicitly |
| `crossref_parse.py` | (no header comment) |
| `crossref_scan.py` | Build target SDB ids using the project's SDB codec via a small node call is |
| `ctx_cutscene_labels.js` | (no header comment) |
| `ctx_entrance_labels.js` | Show the exact context of the CHARLOTTE FLAIR label ids inside EntranceListData. |
| `decode_forge_part.py` | (no header comment) |
| `decode_jsfb_full.js` | (no header comment) |
| `decode_slow.py` | (no header comment) |
| `decode_slow_shard.py` | largest first, round-robin so the big ones spread across shards |
| `decode_trunc_shard.py` | (no header comment) |
| `describe_matchtype_group.js` | Recursive read-only description of MatchTypeGroup.jsfb so the row layout is known |
| `dissect_emitter_objects.js` | Dissect the Inferno_Match scene objects that use Volcano_Torch_Emitter / |
| `dump_2kptcllist.js` | 2Kptcllist: group structure and the full Create/Event id lists. |
| `dump_effect_catalogue.js` | Full effect catalogue from gamejptclconfig.jsfb: id -> pkfx path (+ object hash), |
| `dump_entrance_range.js` | (no header comment) |
| `dump_matchdata_full.js` | Full ArenaMatchData structure: every row in every root vector, all fields resolved. |
| `dump_particleset.js` | Decode the arena-level ParticleSet files (ArenaData field 103) in full, and |
| `dump_placement_files.js` | Two small, fully-decodable placement files: |
| `dump_sdb_pyro.js` | (no header comment) |
| `dump_sequences.js` | Extract every interactive entrance Sequence into a placement spec: |
| `dump_superstar_schema.js` | Full schema dump of one Superstar slot-list entry, including nested tables. |
| `dump_superstar_slots.js` | Dump Particle/Superstar/<id>.jsfb slot lists: slot id -> pkfx path. |
| `eq.py` | add one medium ~250KB from slow list |
| `finalize_decode.py` | (no header comment) |
| `find_charlotte.js` | scan sdb table directly for matching text |
| `find_charlotte2.js` | Targeted scan only |
| `find_inferno_referrers.js` | Who loads Inferno_Match.jsfb, and where else do the six inferno pkfx appear? |
| `find_particleset_arenas.js` | Which arenas reference ParticleSet (ArenaData field 103), and what are they called? |
| `fix_correction_order.py` | (no header comment) |
| `fnv_guids.js` | observed trigger hash + event guids |
| `group_pyro_labels.py` | (no header comment) |
| `hunt_create_ids.js` | Hunt for the CAE "Create" particle ids (5001..5153, from 2Kptcllist f2) in the |
| `identify_particleset_arenas.js` | Identify the four arenas that carry an arena-level ParticleSet. |
| `inspect_arena_matchdata.js` | ArenaMatchData.jsfb: the match-type -> environment binding table. |
| `inspect_cae_events.js` | (no header comment) |
| `inspect_cae_ui.js` | Deep read of the Create-An-Entrance UI project: strings, SDB-resolved ids, |
| `inspect_inferno.js` | Deep read of the Inferno Match particle setup: |
| `inspect_inferno_effects.js` | Where exactly the six inferno pkfx sit: parent table, sibling floats, and the |
| `inspect_matchtype_group.js` | Read-only: structure of the real match-type table(s). |
| `inspect_matchtype_names.js` | Resolve the small match-type name ids and inspect MatchCreatorTables for the |
| `inspect_particle_meta.py` | (no header comment) |
| `inspect_show_templates.js` | Do the CreateShow template tables carry the CAE pyro/firework template list? |
| `inspect_templates.js` | Inspect the two "template-ish" particle assets: |
| `kill_all_work.ps1` | (no header comment) |
| `kill_camdecode.ps1` | (no header comment) |
| `kill_cms2.ps1` | (no header comment) |
| `kill_hard.ps1` | (no header comment) |
| `kill_stale_cms.ps1` | (no header comment) |
| `list_decode_procs.py` | (no header comment) |
| `make_paths.py` | 1) plain text: one full output path per line |
| `make_report.py` | (no header comment) |
| `map_jtable.js` | collect all strings |
| `map_matchtype_ids.js` | Identify the ids Tribute appends inside MatchTypeData records by locating them |
| `map_matchtype_ids2.js` | Corrected: MatchTypeData nested entries are {1-byte kind, 4-byte id}. |
| `matchtype_particles.js` | For every match-type environment file referenced by ArenaMatchData.f2, |
| `patch_adefs_type6.py` | The strict grammar rejects it, so fall back once and record that the file |
| `patch_repackager.py` | (no header comment) |
| `plan_match_pyro.js` | 1) Every ArenaMatchData row: ids + all three asset fields resolved. |
| `process_worker01.py` | (no header comment) |
| `retry_remaining.py` | (no header comment) |
| `retry_unlimited.py` | (no header comment) |
| `scan_cae_help_strings.js` | broader: any string mentioning pyro/firework with a help/limit verb |
| `scan_emitter_names.py` | (no header comment) |
| `scan_sequence_names.js` | 1) Does any file reference the 8 interactive-entrance Sequence names? |
| `scan_superstar.py` | (no header comment) |
| `show_matchtype_index18.js` | Show field-level A/B for the match-type index that Tribute repurposes (18) and |
| `status_slowfull.py` | 32 cap-limited files |
| `superstar_key_test.js` | What key selects Particle/Superstar/<id>.jsfb: wrestler_id, entrance_id, or movie id? |
| `survey_closed_codecs.js` | Read-only PE survey of the closed binaries the authoring tools rely on. |
| `test_clone_append.js` | Prove the clone-append primitive on the real GameTypeData table: |
| `test_entrance_sdb.js` | Test: does EntranceListData.jsfb store SDB (localized string) ids? |
| `test_speed.py` | Use subprocess with proper args |
| `trace_matchtype_ids.js` | Where do the four MatchTypeGroup ids appear, and does MatchCreatorTables carry |
| `validate_unlimited_decoder.js` | Validate the streaming unlimited decoder against an existing fast-decoder |
| `verify_forge.py` | count decoded outputs |
| `verify_matchtype_output.js` | Independent verification of the appended match type. |
| `wrap_cam.py` | (no header comment) |
| `wrap_cms.py` | (no header comment) |
| `write_manifest01.py` | (no header comment) |
| `ysh.py` | technique names are NUL-separated at off..? print first 400 bytes ascii |
| `tmp-ui-jsfb-read.js` | (no header comment) |
