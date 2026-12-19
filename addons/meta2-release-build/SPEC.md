# SPEC — Meta2_Release_Build (Discovery Meta / Meta.Editor)

**Worker:** W17 · **Tier:** T2 (.NET, specification only) · **Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Meta2_Release_Build\`
**Evidence:** `.local\addons-analysis\meta2-release-build\` · **Hashes:** `input-hashes.csv`
**Implementation agent:** must be a **different agent** than the author of this spec (handoff §2.3).

---

## 1. Purpose and scope

Specify the behaviour and formats of Discovery Meta well enough for an Aurora-owned
implementation to be written **without** Meta2's assemblies, and define the concrete
capability slice Aurora needs. No Meta2 source, resources, schemas or assets may be copied
into the repo; all recovery is done from the input at implementation time.

Discovery Meta is a **schema-driven game-data editor** for WWE 2K22–2K26. Its core loop is:

1. Load `Meta.Properties.db` → a database of FlatBuffers `.fbs` schemas.
2. Load `data\<game>\*.dat` → XOR-0x0B JSON lookup tables + per-game runtime config.
3. For a game file, read its 4-byte `file_identifier`, look up the matching schema, deserialize
   the FlatBuffers `.jsfb` into generated classes, edit in a grid, re-serialize.
4. Optionally bake/extract CAK (`Bakery`), edit `.sdb` strings, edit `.mcd`/`.dds`, or read/write
   the running game's memory.

---

## 2. Behaviour to reimplement (capability, not UI)

### 2.1 Must have (Aurora's actual need)

- **B1 — Schema database reader.** Decrypt and parse `Meta.Properties.db`; expose the 1589
  schema entries (group, identifier, name, description, `.fbs` text) as JSON.
- **B2 — `.fbs` schema registry.** Parse the recovered `.fbs` text into Aurora's own schema
  description (table → ordered fields with FlatBuffers vtable slot, type, default). This is the
  piece Aurora does not own: its current JSFB tools hardcode offsets per table.
- **B3 — Generic `.jsfb` FlatBuffers reader/writer driven by B2.** Must handle the 2K26
  FlatBuffers dialect used by these files: 4-byte `file_identifier`, `root_type RootObject`,
  signed `soff` (tables may precede their vtable), vectors, nested tables, strings, arrays of
  structs, enums with negative defaults.
- **B4 — `.dat` codec + lookup loader.** XOR-0x0B encode/decode; load the 114 tables; expose
  name↔value lookups and the per-game `Game.json` config (memory offsets, AOBs, CAK routing).
- **B5 — CAK routing table.** Expose `Game.json` `Defaults` (which `.jsfb` lives in which
  `bakedfileNN.cak`) so Aurora can resolve a table to its archive.

### 2.2 Optional / only with a concrete need

- **B6 — Missing Bakery primitives** (only if a target file needs them): `CZLib` container,
  `MetroHash`, `XXHash`/`CustomSplitMix256`, `Avx128BitHash`, `CRC32C`, `MixCrypt`,
  `RotateCryptV8_3`, `ScrambleCrypt`, `XXHashMixCryptor`, `SFMT`.
- **B7 — ADef/AnimProjectBin reader** (`ver_`/`sizc`/`sizu`/`type`/`args`/`stmr`/`adef`,
  Deflate-compressed state machine) — Aurora already has `adefs-*`; only extend if a gap is found.

### 2.3 Explicitly NOT in scope (Aurora already owns it, or it is runtime-only)

| Capability | Aurora owner |
|---|---|
| 2K26 SDB container (ChaCha20 + RotateCryptV9_9) | `animation/tools/sdb-container-2k26.js` |
| 2K26 SDB string transform | `animation/tools/sdb-2k26.js` |
| Oodle compression | `animation/tools/*` (105 hits) |
| CAK bake / extract | `cak-foundry` |
| ADef / animation state machine | `animation/tools/adefs-*` |
| 2K19 PAC / HSPC / SHDC | `animation/tools/extract_2k19_pac.py`, `inspect_2k19_shdc.py` |
| MCD / DDS / texture | `animation/tools/mcd-2k26.js`, `texture-2k26.js`, `jewel-dds.js` |
| JSFB append/clone primitives | `animation/tools/jsfb-append-lib.js`, `jsfb-clone-append.js` |
| Live memory editor (Profile/Motion/Move offsets, AOBs) | **runtime-only, owner-launched**; document offsets but do not build a memory editor |

Do not reimplement a WPF shell, a plugin host, a Discord client, or a compare UI.

---

## 3. Formats

### 3.1 `.dat` (114 files)

```
bytes[i] = utf8_json_bytes[i] XOR 0x0B
```

- Key derivation in the original: `key % 256` with `key = 693515` → `11`.
- Content: JSON arrays/objects. Shapes vary (see RECON §4). `Game.json` is an object.
- Entry counts and per-game inventory: RECON §4. Decoded copies: evidence `dat-json/`.

### 3.2 `Meta.Properties.db`

```
AES-256-CBC / PKCS7 decrypt (key = "c8e9c05f5d3d3ff44ee4e8c58c3950e0",
                              iv  = "0123456789ABCDEF")
then: plain[i] ^= 0xA1          (453025 % 256)
```

Binary layout (little-endian):

```
int32 num = 5;  int32 num2 = 80;  int32 num3 = 1589;
for i in num:  int32 key; int32 len; char[len] name;      // 0..4 -> "WWE 2K22".."WWE 2K26"
for j in num3: int32 group; int32 c2,c3,c4,c5,c6;
               char[c2] name; char[c3] description; char[c4] icon;
               char[c5] identifier; char[c6] fbs_schema;
```

- `num2` is read but unused.
- Multiple entries share one `identifier` (e.g. `Entr` × 14, `StCr` × 203); the identifier is
  the 4-char `file_identifier`, and `name` is the table name.
- The `fbs_schema` blob is the FlatBuffers `.fbs` text, ending with
  `root_type RootObject; file_identifier "XXXX"; file_extension "jsfb";`.

### 3.3 `.jsfb` (FlatBuffers)

- 4-byte `file_identifier` at offset 0, then a string (the schema identifier) — see
  `SchemaManager.GetTag`.
- Standard FlatBuffers: `uoffset` root, vtable `soff` is a **signed i32** (negative when the
  table precedes its vtable), vectors are `uoffset` + `u32` length, strings are `uoffset` +
  `u32` length + UTF-8 + NUL.
- Defaults may be negative (`byte = -1`, `short = -1`, `float = -1.0`, `ubyte = 255`).
- Schema examples recovered (evidence `schemas/group-4/`):
  - `Entr_EntranceListData_WWE2K26.fbs` — `RootObject` with `entrance_motions:
    Regular_Data_Container`, `entrance_template_data: Motion_Container`,
    `entrance_template_data_2: Motion_Container_Two` (fields include `entrance_motion`,
    `entrance_title_motion`, `entrance_double_title_motion`, `entrance_mitb_motion`,
    `entrance_music`).
  - `Vict_VictoryListData_WWE2K26.fbs` — `Victory_Data_Container_Data` with
    `victory_motion_face`, `victory_motion_heel`, `victory_title_motion_face`,
    `victory_title_motion_heel`, `victory_double_title`, `entrance_music`.
  - `Cuts_CutsceneNoRegistry_WWE2K26.fbs` — `Cutscene_Listing` with `motion_id` and
    `assigned_to: [ushort]`, plus `Category` enum (Entrance=1, MITB_Entrance=3,
    Victory_Face=4, Victory_Heel=5, Title_Victory_Face=6, Title_Victory_Heel=7,
    Title_Tag_Team=8, Title_Double=9).
  - `CMov_CAMMoveData_WWE2K26.fbs` — `RootObject{ move_data: [IO] }`, `IO` has `move_name`,
    `move_id`, `category`, `unknown_hash_0`, `move_categories`, `signature_flag`,
    `finisher_flag`, `move_damage`, `move_range`, …
  - `Cont_CdefDatabase` / `Cont_CsaDatabase`, `Char_CharProfileTable`,
    `Char_CharMoveSetDataTable`, `Cost_CostumesTable`, `Char_CharacterMapping`,
    `Team_TeamsTable`, `StLo_LocationsData`, `Asse_PropsData_AssetMap`,
    `Movi_MovieDataTable`, `Movi_MovieRegistry`, `Musi_MusicList`, `Aren_ArenaData`,
    `Matc_MatchTypeData`, `Game_GameTypeData`, `TagR_TagRuleData`.

### 3.4 `.sdb` (2K26)

- Container: `RotateCryptV9_9( ChaCha20( rawSdb )[0..256] )` — Aurora owns
  (`sdb-container-2k26.js`). Key material: ChaCha20 key/nonce/sigma constants and the
  per-entry file-mangling key derived from archive key + `CompressedSize` + `DataOffset`.
- String payload: 64-step keyed state machine seeded by the record's absolute pool offset —
  Aurora owns (`sdb-2k26.js`).
- **Do not** use the historical 2K25 rolling-XOR path.

### 3.5 Bakery primitives (only if needed)

- `ChaCha20`: 32-byte key, 12-byte nonce, 16-byte sigma; per-game-version constants
  (v8, v9.1, v9.3, v9.9). v9.9 key/nonce/sigma are the ones in `sdb-container-2k26.js`.
- `RotateCryptV9_9`: first 256 bytes, keyed by per-entry mangling key.
- `Oodle`: `oo2core_9_win64.dll` `OodleLZ_Compress`/`OodleLZ_Decompress`; formats
  `Kraken`, `Mermaid`, `Selkie`, `Hydra`, `Leviathan`.
- `CZLib`: magic `ZLIB` (`5A 4C 49 42`) + `u16` + `u16` + `u32` compressed size +
  `u32` uncompressed size + zlib stream (SharpZipLib `Inflater`).
- `Crunch2`: `crn_decompress_crn_to_dds` (native `Libraries/crn2.dll`).
- `StringDatabase`: header byte, `IsMangled` bool, skip 2, `u32` count, then `count × 12-byte`
  records (`u32` offset, `u32` length, `u32` labelId); v9.9 de-mangler is a keyed byte
  transform (equivalent to Aurora's `sdb-2k26.js`).
- `AnimProjectBin`: `ver_`, `sizc`, `sizu`, `type`, `args`, `stmr`, `adef` chunks, Deflate.
- Hashing: `FNV1A64`, `CRC32C`, `MetroHash`, `CustomSplitMix256`, `Avx128`.

### 3.6 `Game.json` runtime config

See RECON §6. Fields: `Exe`, `Memory.Regions`, `Memory.AOB`, `Memory.ProfileOffsets`,
`Memory.MotionOffsets`, `Memory.MoveOffsets`, `Defaults` (CAK routing), `Folders`.
**Document only** — do not build a memory editor.

---

## 4. Capability Aurora needs

### 4.1 Primary: the 2K26 FlatBuffers schema set (B1 + B2 + B3)

Aurora's JSFB tooling is **targeted**: each appender hardcodes one table's offsets. Meta2's
real product is the **schema database** — 1589 `.fbs` schemas covering every 2K22–2K26 table.
That is the missing capability: an Aurora-owned schema registry + generic reader/writer, so
Aurora can read/write any table (including the ones it has no tool for today: belts, logos,
crowd/audience defs, match/game-type rules, show/UI tables, props) without reverse-engineering
each file.

The schemas are recoverable at implementation time from `Meta.Properties.db` using §3.2; the
implementer must **re-derive** them, not copy this spec's descriptions.

### 4.2 Secondary: the full `.dat` lookup set (B4)

Aurora owns entrance/victory motion tables but not the whole 2K26 set (Movies, LightShow,
MITB_Entrance, Double_Title, Locations, CrowdSigns, Payback, ScreenFilters, AI_Moves_*,
Combos, BeltType, Genders, Height, Weight, CharacterClass, Visibility, MenuFlag, Playable).
These are needed for name↔ID resolution in entrance/victory work.

### 4.3 Tertiary: missing Bakery primitives (B6)

Only if a concrete target file needs them. Do not implement speculatively.

### 4.4 Not needed

Live memory editing (runtime/owner-only), WPF shell, plugin host, compare UI, Discord, CAK
bake/extract (owned), SDB container/string transform (owned), ADef (owned), Oodle (owned).

---

## 5. Implementation plan (5 lines)

1. **`meta-schema-db.js`** — AES-256-CBC + XOR-0xA1 decrypt, parse the schema table, emit
   `{group, identifier, name, description, fbs}` JSON; validate against 1589 entries / 5 groups.
2. **`meta-fbs-parse.js`** — parse `.fbs` text into Aurora's own schema IR (table → ordered
   fields with vtable slot, type, default, enum); no FlatSharp dependency.
3. **`meta-jsfb-codec.js`** — generic FlatBuffers reader/writer over the IR, reusing
   `animation/tools/jsfb-append-lib.js` primitives (negative-soff aware); byte-identical
   round-trip on synthetic fixtures.
4. **`meta-dat-codec.js`** — XOR-0x0B codec + lookup loader; `meta-game-config.js` — `Game.json`
   parser exposing memory offsets + CAK routing.
5. **CLI** (`addons/meta2-release-build/src/cli.js`) with `dump-schema-db`, `list-tables`,
   `dump-jsfb`, `edit-jsfb`; skip real-file checks when `AURORA_ADDONS_INPUT` is unset.

---

## 6. Test plan (offline, synthetic fixtures only)

| # | Test | Fixture | Pass criterion |
|---|---|---|---|
| T1 | Schema DB decrypt/parse | real `Meta.Properties.db` (hash-checked) | 1589 entries, 5 groups, `dict = {0:WWE 2K22,…,4:WWE 2K26}` |
| T2 | `.fbs` parse | synthetic `.fbs` with nested tables, negative defaults, enums | IR matches hand-written expectation |
| T3 | `.jsfb` round-trip | synthetic FlatBuffers built with `flatc` from a recovered schema | read → write → byte-identical |
| T4 | `.jsfb` dialect | synthetic file with table-before-vtable (negative soff) | resolves correctly |
| T5 | `.dat` codec | synthetic JSON → XOR-0x0B → XOR-0x0B | round-trip identical; first bytes `5B 0D 0A 20` for a JSON array |
| T6 | Lookup loader | synthetic `.dat` set | name↔value resolution correct |
| T7 | `Game.json` parser | synthetic config | offsets + CAK routing parsed |
| T8 | Bakery primitive (if needed) | synthetic bytes | known test vector (e.g. ChaCha20 RFC 8439; CZLib container) |
| T9 | Cleanroom | `addons/_tools/verify-cleanroom.mjs` | no input root, no copied literals |

**No game launch. No writes to the installed game. Real-file checks gated on
`AURORA_ADDONS_INPUT`; skip cleanly when unset and say so in `REPORT.md`.**

---

## 7. Unknowns (explicit)

1. **AES key/IV stability** — the key/IV are ASCII constants in `Meta.Core.App`; whether they
   change across Meta builds is unknown. Test T1 must be re-run on any new build.
2. **Schema completeness/accuracy** — many fields are named `uN`/`unk`; the `.fbs` schemas are
   the tool's own reverse-engineered view, not ground truth. Validate against real files before
   trusting a field.
3. **Duplicate identifiers** — 1589 entries but only 190 unique table names / 100 identifiers
   for 2K26; the selection rule for which entry `Exist()` returns is not documented. Likely
   "first match wins"; confirm.
4. **`num2 = 80`** in the schema DB header is read but unused — purpose unknown.
5. **`Meta.Properties.db` build delta** — this input's DB is 2,607,168 bytes; prior knowledge
   recorded 864,096 bytes for a different Discovery Meta build. Treat as build-specific.
6. **Live memory offsets/AOBs** — `Game.json` offsets are for a specific game build; unverified
   at runtime (owner-only) and not needed for offline work.
7. **SlugTextureRuntime / vcsave** — native interfaces not analyzed; not needed for the Aurora
   capability slice.
8. **`.dat` provenance** — the tables are part of the Meta2 distribution; the data itself may be
   extracted from game files. Do not republish the data; use it as a lookup reference only.

---

## 8. Decision recommendation

**Implement** the bounded slice B1–B5 (schema DB reader, `.fbs` registry, generic `.jsfb`
codec, `.dat` codec, CAK routing). **Integrate-existing** for SDB/Oodle/CAK/ADef/MCD/DDS.
**Decline** the WPF shell, plugin host, compare UI, live memory editor, and Discord integration
(no capability value; runtime-only or out of scope). **Defer** B6 until a concrete file needs it.
