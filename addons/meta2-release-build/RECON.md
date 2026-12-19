# RECON — Meta2_Release_Build (Discovery Meta / Meta.Editor)

**Worker:** W17 · **Tier:** T2 (.NET, specification only) · **Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\Meta2_Release_Build\` — 243 files, 202,580,484 bytes
**Evidence:** `.local\addons-analysis\meta2-release-build\` (never committed)
**Hashes:** `.local\addons-analysis\meta2-release-build\input-hashes.csv` (SHA-256 of all 243 input files)

---

## 1. What the tool is

**Discovery Meta** (internal title `dot.Discovery Editor`, `Meta.Core.App.Version = "13.5.1"`,
XAML assembly `V1.0.5.32`) is a **.NET 10 WPF game-data editor for WWE 2K22 / 2K23 / 2K24 /
2K25 / 2K26**. It is the "Meta2_Release_Build" member of the Torip addon set.

It is a **schema-driven editor**: it loads a database of FlatBuffers schemas
(`Meta.Properties.db`), matches each game file by its 4-character `file_identifier`, and
deserializes the file into generated C# classes for a grid/property editor. It also ships a
**live memory editor** (reads/writes the running game's `Profile`/`Motion`/`Move` structures),
a **CAK bake/extract** service (Bakery), a **compare/diff** tool, and a **creation suite**
(new character / belt / motion).

It is **not** a mod loader, not a plugin for the game, and not an anti-cheat/DRM tool. It is a
normal offline editor plus an optional runtime memory editor.

---

## 2. Inventory (243 files)

| Category | Count | Notes |
|---|---|---|
| `.dll` | 116 | 109 .NET assemblies + 7 native (`crn2.dll`, `oo2core_9_win64.dll`, `vcsave_native.dll`, `SlugTextureRuntime.exe` is `.exe`, `flatc.exe`, `flatcnu.exe`) |
| `.dat` | 114 | tool lookup tables, XOR-0x0B JSON (see §4) |
| `.exe` | 4 | `Meta.Editor.exe`, `SlugRuntime\SlugTextureRuntime.exe`, `thirdparty\flatc.exe`, `thirdparty\flatcnu.exe` |
| `.db` | 1 | `Meta.Properties.db` — encrypted FlatBuffers schema database (see §5) |
| `.json` | 2 | `Meta.Editor.deps.json`, `Meta.Editor.runtimeconfig.json` |
| `.config` | 2 | `Meta.Editor.dll.config`, `Meta.Structures.Flatbuffers.dll.config` |
| `.dxbc` | 2 | Slug runtime shaders (`slug-vs.dxbc`, `slug-ps-02.dxbc`) |
| `.txt` | 2 | licences |
| **Total** | **243** | 202,580,484 bytes |

Sub-folders: `data\` (114 `.dat`), `plug-ins\` (38 plugin DLLs), `thirdparty\` (3),
`SlugRuntime\` (3), `licenses\` (2), `Libraries\` (1), `runtimes\` (1).

---

## 3. Assembly map by responsibility

### 3.1 Entry point and core (Aurora-relevant)

| Assembly | Size | SHA-256 (first 16) | Responsibility |
|---|---|---|---|
| `Meta.Editor.exe` | 182,823 | `C0F5392D…` | Native apphost; `Main` → `MetaEditor.App` |
| `Meta.Editor.dll` | 2,489,383 | `55E059D8…` | WPF shell, plugin host, grid/property editors, Bakery bridge, rendering, creation suite, compare, SDB/JSFB controls |
| `Meta.Core.dll` | 171,047 | `E3FE1A5B…` | Config, `App`, `PluginManager`, `MemManager` (live memory), `NativeReader/Writer`, `MetaData`, `GameConfiguration`, hashing, per-game `Profile`/`Moveset`/`Motion` classes |
| `Meta.Structures.Flatbuffers.dll` | 70,656 | `CFA19E26…` | `SchemaManager`, `FlatbufferSchema`, `FlatBufferConverter` (FlatSharp), generated `.fbs` classes for 2K23–2K25 |

### 3.2 Bakery library (9 assemblies, `Bakery.*`, all version 1.0.0)

| Assembly | Responsibility |
|---|---|
| `Bakery.Core.dll` (109,568) | CAK container: `CakeFileBuilder`, `CakeRegistryFile`, `CakeCryptor`, `CakeFileHeaderSection`, `CakeEntryLookup`, `BakeOptions`, `CompressedPayloadCache` |
| `Bakery.Crypto.dll` | `ChaCha20` (per-game-version keys), `RotateCryptV8_3`, `RotateCryptV9_9`, `MixCrypt`, `ScrambleCrypt`, `XXHashMixCryptor` |
| `Bakery.Compression.dll` | `Oodle` (P/Invoke `oo2core_9_win64`), `Crunch2` (P/Invoke `Libraries/crn2`), `CZLib` |
| `Bakery.Hashing.dll` | `FNV1A64`, `CRC32C`, `MetroHash`, `CustomSplitMix256Hash`, `Avx128BitHash` |
| `Bakery.PRNG.dll` | `SFMT` |
| `Bakery.GameFiles.dll` | `AnimProjectBin` (ADef/animation state machine), `MapBinary` (symbol map), `StringDatabase` (versioned string de-mangler) |
| `Bakery.GameFiles.Textures.dll` | `DdsHeader`, `TextureDatabase`, `TextureMeta`, `TextureUtils` |
| `Bakery.Shared.dll` | `AbstractVersionableCakeEntity` (version gate) |
| `Bakery.Utils.dll` | `Utilities` (byte/rotation helpers) |

### 3.3 Game plugins (`plug-ins\`, 38 DLLs)

Per-game, schema-generated table editors. Each is a `MenuExtension` plugin.

| Game | DLLs | Examples |
|---|---|---|
| WWE 2K24 | 12 | `ArenaManager`, `ArenaToolkit`, `CharacterManager`, `ShowEditor24`, `MovieEditor24`, `Easy*Installer`, `BonusFeatures`, `AutoMapper`, `WeaponPropManager` |
| WWE 2K25 | 12 | `ArenaManager25`, `CharacterManager25`, `MotionManager`, `ShowEditor25`, `MovieEditor25`, `MusicManager25`, `ProfileManager25`, `SDBManager`, `BeltManager25`, `MatchManager25`, `WeaponPropManager25`, `ArenaToolkit25` |
| WWE 2K26 | 15 | `ArenaManager26`, `ArenaToolkit26`, `BeltManager26`, `CharacterManager26` (312 types), `CrowdManager26`, `GameplayManager26` (867 types), `LogoManager26`, `MatchManager26`, `MotionManager26`, `MovieEditor26`, `ProfileManager`, `PropEditor26`, `ShowAssetManager26`, `ShowEditor26`, `WeaponPropManager26` |

The 2K26 plugins carry the generated schema classes for the 2K26 tables (the 2K23–2K25
generated classes live in `Meta.Structures.Flatbuffers.dll`).

### 3.4 Third-party (69 packages, from `Meta.Editor.deps.json`)

- **FlatBuffers:** `FlatSharp` 6.3.5, `FlatSharp.Runtime` 6.3.5, `flatc`/`flatcnu` (native compilers).
- **Serialization:** `Newtonsoft.Json` 13.0.1.
- **UI:** `MaterialDesignThemes` 4.7.1, `MaterialDesignColors` 2.1.1, `Extended.Wpf.Toolkit` 4.5.0,
  `PropertyTools.Wpf` 3.1.0, `Dsafa.WpfColorPicker` 1.3.0, `Ookii.Dialogs.Wpf` 5.0.1,
  `Notification.Wpf` 7.0.0.2, `Microsoft.Xaml.Behaviors.Wpf` 1.1.39, `WpfScreenHelper` 0.3.0.
- **Runtime/viewport:** `Silk.NET.*` 2.23.0 (Core/Direct3D9/11/DXGI/Maths/Compilers),
  `Vortice.*` 3.8.3 (Direct3D12/DirectX/DXGI/Mathematics), `SharpGen.Runtime` 2.4.2-beta.
- **Binary/IO:** `Syroot.BinaryData` 5.2.2, `ICSharpCode.SharpZipLib` 1.4.2, `Pfim` 0.11.3,
  `System.IO.Hashing` 10.0.5, `System.Data.HashFunction.CityHash` 2.0.0,
  `Microsoft.IO.RecyclableMemoryStream` 3.0.1.
- **Misc:** `Microsoft.CodeAnalysis*` 3.8.0 (Roslyn), `DiscordRichPresence` 1.2.1.24,
  `Humanizer.Core` 2.2.0, `CommunityToolkit.HighPerformance` 8.4.2,
  `Microsoft.Toolkit.Uwp.Notifications` 7.1.3, `vcsave` 1.0.0, `System.Management` 8.0.0.

### 3.5 Native binaries

| File | Size | Role |
|---|---|---|
| `Libraries\crn2.dll` | 1,000,448 | Crunch2 CRN→DDS decompressor (P/Invoke) |
| `oo2core_9_win64.dll` | 645,120 | Oodle LZ compress/decompress (P/Invoke) |
| `vcsave_native.dll` | 113,664 | native half of `vcsave.dll` (save-game identification) |
| `SlugRuntime\SlugTextureRuntime.exe` | 355,328 | D3D12 texture runtime host (Slug renderer bridge) |
| `thirdparty\flatc.exe` / `flatcnu.exe` | 3.5 / 3.4 MB | FlatBuffers schema compilers |

---

## 4. `.dat` format (114 files)

**Format:** every byte XOR `0x0B` (the code uses `key % 256` with `key = 693515`), then
UTF-8 JSON. Confirmed on all 114 files; e.g. `50 06 01 2B` → `5B 0D 0A 20` = `[\r\n `.

**Decoded evidence:** `.local\addons-analysis\meta2-release-build\dat-json\` (114 JSON files,
5,336,294 bytes total). The decode was already recorded in project knowledge
(`knowledge-harvest-2026-10-18/worker-05…/FINDINGS.md` F1); this recon re-verified it on the
current input and added the full inventory.

**Content:** name↔value lookup tables and game configuration. Per game group:

| Game | Tables |
|---|---|
| WWE 2K22 | CharacterClass, CrowdBalance, CrowdReaction, CrowdSigns (1733), EntranceMotions (583), Game, Genders, Height, Locations (729), MITBMotions, Payback, ScreenFilters, VictoryChampionshipMotions (68), VictoryMotions (508), Visibility, Weight |
| WWE 2K23 | + BeltType, Combos (117), MenuFlag, Moves (6975), Moves_Climb_Front/Rear, Movies (160), Playable |
| WWE 2K24 | + LightShow (102) |
| WWE 2K25 | + AI_Moves_Priority/Repetition/Timing, Double_Title, Victory_Double_Title; EntranceMotions 994, Moves 14135, Locations 3771 |
| WWE 2K26 | EntranceMotions **1080**, VictoryMotions **984**, Moves **8168**, MITB_Entrance (19), Double_Title (7), Victory_Double_Title (12), LightShow (103), Locations (3771), CrowdSigns (1396), Movies (160) |

**JSON shapes:**
- Most: `[ { "Value": <int>, "Name": "<str>" }, … ]` (case varies: `value/name`, `Name/Value`).
- `Locations*.json`: `[ { country, state, city, country_group, callname, index }, … ]`.
- `Movies.json`: `[ { Value, Titantron, Banner, Stage, Apron, Post, Barricade }, … ]`.
- `Game.json`: a single object with `Exe`, `Memory`, `Defaults`, `Folders` (see §6).

**Known project fact:** there is **no Dolph Ziggler entry** in the 2K26
`EntranceMotions` / `VictoryMotions` tables (prior knowledge F1; re-verified in the decoded
`dat-json\WWE 2K26\EntranceMotions.json`).

---

## 5. `Meta.Properties.db` — encrypted FlatBuffers schema database

**Size:** 2,607,168 bytes · SHA-256 `61F101AFC404AFCBC3E52E3EAD8C35B64425311EC6D17B333A6B3BD0624B4F2A`

**Recovery (cleanroom, this recon):** the file is **AES-256-CBC / PKCS7**, then every byte
XOR `0xA1` (`453025 % 256`). Key material is two ASCII constants in `Meta.Core.App`:

```
Schema    = "c8e9c05f5d3d3ff44ee4e8c58c3950e0"   (32 bytes = AES-256 key)
Schema_ID = "0123456789ABCDEF"                  (16 bytes = IV)
```

**Binary layout after decryption** (from `SchemaManager.Initialize`):

```
int32  num          // 5  -> group-name dictionary count
int32  num2         // 80 -> read but unused
int32  num3         // 1589 -> schema entry count
repeat num:
    int32 key; int32 len; byte[len] utf8          // {0:"WWE 2K22", 1:"WWE 2K23", 2:"WWE 2K24", 3:"WWE 2K25", 4:"WWE 2K26"}
repeat num3:
    int32 group; int32 c2,c3,c4,c5,c6;
    byte[c2] name; byte[c3] description; byte[c4] icon; byte[c5] identifier; byte[c6] schema
```

**Result:** 1589 schema entries · 5 groups (0=2K22, 1=2K23, 2=2K24, 3=2K25, 4=2K26) ·
**190 unique table names / 100 unique 4-char identifiers for 2K26**. Each `schema` blob is a
**FlatBuffers `.fbs` schema text** (e.g. starts `namespace Discovery;` / `table RootObject {`),
ending with `root_type RootObject; file_identifier "Entr"; file_extension "jsfb";`.

**Dumped evidence:** `.local\addons-analysis\meta2-release-build\schemas\group-{0..4}\*.fbs`
(190 files for group 4) + `manifest.json`. Decryption/parsing scripts:
`decrypt-properties-db.js`, `dump-schemas.js`.

**2K26 schema coverage (100 identifiers):** `Aren` (28 tables), `Asse` (58), `Audi` (22),
`ACMD` (10), `AltA` (14), `Anim` (7), `Base` (7), `Belt` (14), `BnkP` (7), `Book` (3),
`Bran` (3), `CABS` (5), `CASS` (5), `CAtt` (7), `CMov` (7), `Cham` (7), `Chan` (14),
`Char` (21), `Colo` (2), `Comm` (3), `Conf` (7), `Cont` (2: CdefDatabase, CsaDatabase),
`Cost` (7), `Crow` (2), `Cuts` (35), `Dama` (7), `Data` (12), `Dela` (7), `Dram` (3),
`Entr` (14: EntranceListData, EntranceParameterData, …), `Even` (7), `GAME` (7), `GMMo` (3),
`Game` (30), `Glob` (7), `GpGr` (7), `HPDa` (7), `Hall` (3), `Havo` (7), `Lega` (2),
`Logi` (3), `Logo` (7), `Mach` (9), `Majo` (7), `Mana` (10), `Mast` (35), `Matc` (38),
`Mods` (7), `Moti` (7), `Move` (12), `Movi` (14), `MrMo` (7), `Musi` (7), `Opti` (2),
`Perk` (3), `Phys` (7), `Play` (12), `Powe` (3), `Pres` (7), `Prom` (14), `Prop` (14),
`Prow` (9), `Purc` (7), `Refe` (7), `Ring` (25), `Rost` (5), `Rule` (7), `Scen` (7),
`Scou` (3), `Scre` (7), `Sett` (12), `Shak` (3), `Show` (7), `Soun` (17), `Spec` (14),
`StAl` (32), `StCo` (14), `StCr` (203), `StLo` (14), `Stab` (14), `Stor` (7), `Supe` (10),
`TagF` (7), `TagR` (7), `TblG` (2), `Team` (7), `Text` (2), `Trad` (3), `UIMo` (3),
`VCSe` (7), `Vict` (7), `Voic` (5), `Volt` (5), `Winn` (14), `Wres` (6), `_Tex` (2),
`yStD` (7).

**Entrance/victory-relevant 2K26 schemas recovered:** `Entr_EntranceListData`,
`Entr_EntranceParameterData`, `CMov_CAMMoveData`, `Cont_CdefDatabase`, `Cont_CsaDatabase`,
`Cuts_CutsceneNoRegistry`, `Vict_VictoryListData`, `Movi_MovieDataTable`,
`Movi_MovieRegistry`, `Musi_MusicList`, `Char_CharProfileTable`, `Char_CharMoveSetDataTable`,
`Cost_CostumesTable`, `Char_CharacterMapping`, `Team_TeamsTable`, `StLo_LocationsData`,
`Asse_PropsData_AssetMap`, `Aren_ArenaData`, `Matc_MatchTypeData`, `Game_GameTypeData`,
`TagR_TagRuleData`, `Stab_StableEntranceListData`, `Cham_ChamberEntranceHidePropData`,
`Chan_ChangeEntranceWMData`, `Spec_SpecialRingEntranceChangeData`.

---

## 6. `Game.json` — per-game runtime + CAK routing config

`data\<game>\Game.json` (XOR-0x0B JSON object) contains:

- `Exe` — process name (2K26: `WWE2K26_x64`).
- `Memory.Regions` — `ProfileSize` 18808, `ProfileOffset` 60, `MotionSize` 5736,
  `MotionUniverseSize` 144, `MotionStatic` 63286120.
- `Memory.AOB` — byte patterns for `Profile` and `Gameplay` (wildcards `??`).
- `Memory.ProfileOffsets` — 24 named offsets into the live profile (Ring_Name 0, Full_Name 4,
  Entrance_Name 12, …, Attributes 15773, Allies 15914, Enemies 15924).
- `Memory.MotionOffsets` — ~50 named offsets into the live motion blob (Entrance_Music 104,
  Titantron_Movie 36, Motion_Intro 9480, …, Victory_DoubleTitle_Motion 9668).
- `Memory.MoveOffsets` — ~100 named offsets into the live moveset.
- `Defaults` — **41 `{cak, file}` pairs mapping each `.jsfb` to its `bakedfileNN.cak`**
  (e.g. `Entrances/EntranceListData.jsfb` → `bakedfile02.cak`, `Sdb/ENG.sdb` →
  `bakedfile03.cak`).
- `Folders` — 65 game folder names.

This is the authoritative answer to "which CAK holds which table" for 2K26.

---

## 7. Plugin contract

- `PluginManager` loads every `plug-ins/**/*.dll` with `Assembly.LoadFile`.
- An assembly registers a menu entry with `[RegisterMenuExtension(typeof(X))]` where
  `X : MenuExtension`; the entry point is `X.MenuItemClicked` (an `ICommand`).
- Assembly metadata attributes: `PluginDisplayName`, `PluginAuthor`, `PluginVersion`,
  `PluginIcon`, `PluginImage`, `Category`.
- A plugin exposes `DataBank` (data model), `TabSpec`/`ColumnSpec`/`MenuItemSpec` (UI),
  and generated `Plugins.*` table classes (FlatSharp-serializable POCOs with
  `[JsonProperty(Order = n)]`).
- `SchemaManager.GetTag(file)` reads the first 4 bytes then a string → the schema identifier
  used to look up `Meta.Properties.db`.

---

## 8. Startup flow

1. `MetaEditor.App` ctor: `EnsureBankAndBackup()`, `PluginManager`, `SchemaManager`
   (loads/decrypts `Meta.Properties.db`), `FlatbufferSerializeQueue`.
2. `SplashWindow`: `Config.Load()`, `MemManager.Load()`, then
   `Directory.GetFiles("data", "*.dat")` → `ReadF(file, 693515)` (XOR-0x0B) →
   `JsonConvert.DeserializeObject` → `App.FileData[game][table]`.
3. `MainWindow`: schema-driven grid, plugin menu, memory watch, bake, compare.

---

## 9. Bakery primitives — which are actually used by Meta2

Grep across all decompiled assemblies (evidence: `.local\addons-analysis\meta2-release-build\ilspy\*.cs`):

| Primitive | Used by Meta.Editor / plugins? |
|---|---|
| `ChaCha20`, `RotateCryptV9_9` | yes (CAK/SDB crypto; Aurora already owns an equivalent) |
| `Oodle` | yes (CAK compression; Aurora already owns) |
| `CRC32C` | yes (72 hits in Meta.Editor + plugins) |
| `StringDatabase` (v9.9 de-mangler) | yes (Meta.Editor; Aurora's `sdb-2k26.js` is an equivalent transform) |
| `MapBinary` | yes (Meta.Editor) |
| `BakeryService` / `BakeryAsset` | yes (CAK bake/extract; Aurora has `cak-foundry`) |
| `AnimProjectBin` (ADef) | yes (Meta.Editor; Aurora has `adefs-*`) |
| `CZLib`, `MixCrypt`, `RotateCryptV8_3`, `ScrambleCrypt`, `XXHashMixCryptor`, `MetroHash`, `CustomSplitMix256`, `Avx128`, `SFMT`, `Crunch2` | **no** — only self-references inside their own Bakery assembly |

So the Bakery surface Meta2 actually exercises is small, and Aurora already owns the
important parts (SDB container + string transform, Oodle, CAK bake/extract, ADef).

---

## 10. Prior-knowledge cross-reference

- `knowledge-harvest-2026-10-18/worker-05-wwe2k26-resources-main/FINDINGS.md` F1/F18/F24/F25:
  `.dat` XOR-0x0B (re-verified here), plugin architecture, `Meta.Properties.db` previously
  marked **opaque** (this recon decodes it), `Meta2_Release_Build.zip` previously unextracted.
- `animation/tools/sdb-container-2k26.js` header cites a prior "Discovery Meta Bakery" derivation
  (2026-11-02); this recon independently confirms the ChaCha20 key/IV/sigma and RotateCryptV9_9.
- No Dolph Ziggler in the 2K26 entrance/victory motion tables (F1; re-verified).

---

## 11. Evidence index

| Path | Contents |
|---|---|
| `input-hashes.csv` | SHA-256 of all 243 input files |
| `ilspy/*.types.txt` | type lists for Meta.Editor, Meta.Core, Bakery.*, Meta.Structures.Flatbuffers, all plugins |
| `ilspy/*.decompiled.cs` | decompiled C# for Meta.Editor, Meta.Core, Bakery.*, 2K26 plugins |
| `ilspy/type__*.cs` | targeted decompiles (plugin contract, SchemaManager, BakeryService, …) |
| `ilspy/plugins/2K26__*.cs` | decompiled 2K26 plugin assemblies |
| `dat-json/` | 114 decoded `.dat` JSON files |
| `decrypt-properties-db.js`, `dump-schemas.js` | cleanroom recovery scripts |
| `Meta.Properties.decrypted.bin`, `*.schemas.json` | decrypted schema DB + parsed manifest |
| `schemas/group-{0..4}/*.fbs` | 1589 recovered `.fbs` schemas |
| `decrypt-log.txt` | decryption/parse log |
