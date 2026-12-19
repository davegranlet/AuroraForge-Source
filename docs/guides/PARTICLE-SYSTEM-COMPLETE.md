# WWE 2K26 — Particle System — Complete Reference

**Written:** 2026-11-05 (America/New_York)
**Status:** Authoritative consolidation of all verified particle-system findings. Nothing here was run in-game by the author of this document; runtime behaviour is marked owner-observed or inference where applicable.
**Source of truth (read-only):** `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` (v116 extract, 317,813 files / ~289 GiB)
**Hash dictionary (authoritative):** `C:\nt100-codebasemain\umbrella-app\app\data\cak-known-paths.json` (393,413 keys; 660 `.pkfx` hashes)
**All paths below are relative to the extract root unless absolute.**

## Confidence legend

| Tag | Meaning |
|---|---|
| **[E]** | Read directly from bytes / counted / file-verified in this project |
| **[E-scan]** | Result of a named bulk scan (counts and tool given in §15) |
| **[O]** | Owner-observed in-game (launch log in `docs\private\aug26\WAVES-FOG-HANDOFF-20261104.md`) |
| **[I]** | Inference, explicitly marked |
| **[X]** | Contradiction between documents — both readings preserved in §16 |

Nothing in this document authorizes staging, installs, or game launches. All referenced work was read-only inspection of the extract and of repo files.

---

## 1. The system at a glance

### 1.1 `Particle/` tree inventory **[E]** (PARTICLE-MAP.md §1.1, files.json/census.json)

`Particle/` = **2,084 files, 1,198,500,090 bytes (1.12 GiB)**.

| Extension | Count | Bytes |
|---|---:|---:|
| `.jsfb` | 1,056 | 836,520 |
| `.pkfx` | 667 | 60,894,012 |
| `.dds` | 313 | 1,122,540,524 |
| `.mcd` | 19 | 12,447,080 |
| `.pkma` | 11 | 46,882 |
| `.mtls` | 11 | 6,540 |
| `.pkri` | 3 | 202,991 |
| `.pkvf` | 3 | 1,056,948 |
| `.pkmm` | 1 | 468,593 |

**All 667 `.pkfx` in the entire extract live under `Particle/`.** No particle effects exist under `Props/`, `Arena/`, `Orion/`, etc.; those systems only *reference* them. **[E]** path census.

### 1.2 Subtree map **[E]** (PARTICLE-MAP.md §1.2)

| Path | Files | Bytes | Purpose |
|---|---:|---:|---|
| `Particle/Popcorn/Game/Particles/` | 1,318 | 60,952,548 | 659 effect pairs (`.pkfx` + sibling `.jsfb`) |
| `Particle/Popcorn/Game/Textures/FX/**` | 303 | 1,121,099,044 | Effect textures (97 % of subtree bytes) |
| `Particle/Popcorn/Game/Meshes/**` | 35 | 13,971,421 | 19 `.mcd`, 11 material sets, 1 `.pkmm`, 4 textures |
| `Particle/Popcorn/Game/Library/PopcornFXCore/**` | 36 | 644,945 | 11 `.pkma`, 3 `.pkri`, 6 default textures, 8 templates |
| `Particle/Popcorn/Game/VectorFields/` | 3 | 1,056,948 | 3 `.pkvf` vector fields |
| `Particle/Popcorn/Game/TestEnvironments/` | 1 | 832 | unused test env |
| `Particle/Popcorn/Common/` | 1 | 1,292 | `effects.jsfb` — authoring sample, 14 pkfx by **string**, 0 referrers |
| `Particle/Popcorn/Event/` | 1 | 2,112 | `ParticleEvent_Arena501_GM.jsfb` (GM-mode choreography) |
| `Particle/Superstar/` | 383 | 711,916 | 347 per-character slot lists + 35 suffixed variants + 1 nested (`0337/GameObjects.jsfb`) |
| `Particle/` root | 3 | 59,032 | `2Kptcllist.jsfb`, `gamejptclconfig.jsfb`, `GameObjects.jsfb` |

### 1.3 Effect-name families (`.pkfx` count = sibling pairs) **[E]** (PARTICLE-MAP.md §1.3, census.json)

| Family | pkfx | What it is |
|---|---:|---|
| `Superstar/` | 420 | Per-character/shared entrance + cutscene effects (77 numeric dirs + 8 `VFX_RTCS_*` shared libraries, 458 files) |
| `gamePlay/` | 92 | Gameplay effects: sweat, venom, fog, inferno match, table fire, cauldron, confetti, search light, hammer, DLC4 teleports/stun, 2K26 Street-Fighter DLC |
| `Env/` | 54 | Ambient: `2k25_env_FX`, `2k26_env_FX/*`, `Orion_amb_FX/*`, water drip, arena smokes |
| `PartyMode/` | 17 | Buff effects (FlamingFists, HealthShield, …) |
| `Test/` | 32 | Authoring tests |
| `myRise/` | 12 | Story-mode props |
| `UI/` | 9 | Menu smoke/sparks |
| `CAR/` | 6 | Create-a-Ring stage smoke |
| `GM/` | 5 | GM-mode fireworks |
| `lighting/` | 4 | `vfx_laser_1..4` — the effects used by arena scenes in bulk |
| `prop/` | 4 | `footprint/`, `cloth/` jacket smoke |
| `SDKTest/`, `wwe_templates/`, root `Basic_Fountain`, `VectorField` | 1 each | PopcornFX SDK samples |

### 1.4 Referrers of particle assets, by system **[E]** (PARTICLE-MAP.md §1.4 / PARTICLE-SYSTEM.md §1.1)

| System | Edges to `.pkfx` | Notable |
|---|---:|---|
| `Arena/` | 54 unique (file,effect) pairs / **501 record occurrences** | 36 scene files; mostly `vfx_laser_*` + torches/candles/fireflies/fireballs |
| `Orion/` | 545 pyro-set edges (19 effects; 6 in `OrionRootTable.jsfb` + 539 in `Worlds/*`); 33 unique (file,effect) pairs across all pkfx | `OrionRootTable`, overworld/interior environments |
| `Gameplay/` | 17 edges (3 `GameplayGroup.jsfb` + 1 `MatchTypeGroup.jsfb` + 13 `PartyModefx.jsfb`) | `GameplayGroup` (sweat chain), `PartyModefx` (power-ups), `MatchTypeGroup` (teleport) |
| `Environment/` | 12 | `Inferno_Match` (12 edges / 6 effects); `ParticleSet_322/950` self-carry the water-drip hash (not counted in the v2 edge scan) |
| `Props/` | 3 | `2989_HHH_Sledgehammer`→spark, `4116_Light_Tube`→urn ash, `9430_Stun_Grenade`→party impact |
| `UI/` | 8 | (graph-edge count; UI files contain **zero** `.pkfx` strings — see §12.3) |
| `Global/` | 1 | `GlobalRootTable.jsfb` → `gamejptclconfig.jsfb` |
| `Entrances/`, `Cutscene/`, `CreateShow/`, `Characters/`, `Features/`, `LightShow/`, `CAS/` | **0 by hash-scan**; **8 string-path references in `Cutscene/Sequences/*.jsfb`** (§10.2) | see §12 and §16 |

Orphans: **169 of 667 `.pkfx` have no resolved inbound edge**; 7 of those are a dictionary gap (2K26 Street-Fighter DLC); the rest are loaded by naming convention or unused. **[E]**

---

## 2. File formats and the hash convention

### 2.1 The hash convention — read before editing anything **[E]**

- Asset references are **FNV-1a 64** over the path, stored little-endian, inline in JSFB/`.pkfx`/`ParticleSet`/`Event` tables.
- Base rule: lowercase, forward-slash, full relative path; offset `0xcbf29ce484222325`, prime `0x100000001b3`.
  Verified: `Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb` → `11d904526e95a447` = the bytes at `GMModeRootTable.jsfb` offset 312. **[E]**
- **Texture exception [E]:** DDS files can be hashed either as `<path>.dds` or as `<path>.tex`.
  - 4,939 manifest dependency edges re-hashed: **2,588 `.tex`, 1,235 `.dds`, 1,116 non-DDS real extension, 0 mismatches**.
  - Example: `Characters/_Global/Textures/Blood/BloodDecalArray.dds` is stored as `0777baa287eada64` = FNV of `characters/_global/textures/blood/blooddecalarray.tex`, not of the `.dds` spelling (`93c645a2d7e0038c`).
  - Consequence: for writes, **copy the dictionary key**, never invent one.
- 7 `gamejptclconfig` ids (562–567, 569) point at 2K26 DLC effects absent from the dictionary; brute-force FNV against the extract resolves them to `2k26DLC/vfx_SF_*.pkfx`. **[E]**

### 2.2 `Effe` — the effect dependency manifest **[E]**

Every `.pkfx` has exactly one sibling `.jsfb` of the same basename (**667/667**). **[E]**

```
offset  size  meaning
0x00    4     u32 rootOffset = 20 (all 667)
0x04    4     "Effe"
0x08    4     0
0x0C    2     0
0x0E    2     vtable size = 6
0x10    2     object size = 8
0x12    2     field 0 relative offset = 4
0x14    4     root table soffset = 6
0x18    4     uoffset to vector (4)
0x1C    4     vector count n
0x20    8*n   n × u64 FNV-1a-64 dependency hashes
```

- File size is exactly `32 + 8n`; observed n = 0…22 (mode 8; 41 files with n = 14). **[E]**
- The only exception: `Particle/Popcorn/Common/effects.jsfb` (1,292 B) is `Effe` with a **vector<Table>** of 14 placements (string pkfx path + transform + scale). 0 referrers; authoring sample. **[E]**
- The 10 zero-dependency files are the eight `Library/PopcornFXCore/Templates/*.jsfb` plus two empty test/template jsfbs. **[E]**
- Dependency kinds: `.dds` 3,823 · `.pkma` 1,073 · `.mcd` 28 · `.mtls` 12 · `.pkvf` 2 · `.pkmm` 1 · **unresolved 74**. **[E]**
  - 14 unresolved = the Common/effects special layout.
  - 60 unresolved = 3 fixed hashes repeated across 20 "array geometry" effects in `Particles/Superstar/VFX_RTCS_*` and `Test/SkinModel.jsfb`: `079d3058953ae0f6`, `ce38483b696e3aa0`, `86508546e0f562b1`. Not in the dictionary, no matching extract path — most likely engine/plugin assets. **[E]**
- The manifest is the **only** place the effect→texture/material/mesh mapping exists. A `.pkfx` contains **zero** path hashes of its dependencies (0/667 tested). **[E]**

### 2.3 `.pkfx` — PopcornFX effect package **[E]**

All 667 files share the same 12-byte signature: `11 0B 00 CA 02 13 07 01 00 61 00 00` = magic `0xCA000B11`, version `0x01071302`, then `0x6100`, `0x0000`. **[E]**

```
0x00 u32  magic        0xCA000B11        (667/667)
0x04 u32  version      0x01071302        (667/667)
0x08 u16  0x6100
0x0A u16  0
0x0C u32  section A offset (varies: 174…1209)
0x10 u32  n = number of header (value,index) pairs (17…22; templates 5)
0x14 u32  string-pool offset (varies; always < file size)
0x18 8 bytes zero
0x20 n × (u32 value, u32 index)
…        section A: attribute/default values (contains f32 arrays)
@0x14    string pool: u32 poolBytes, then u8-length-prefixed strings,
         first string is always "CParticleEffect" (667/667)
…        compiler/bytecode blobs to EOF
```

Parseable from a pkfx:
- The **string pool**: class names (`CParticleEffect`, `CParticleAttributeList`, `CParticleAttributeDeclaration`, `CLayerGraphCompileCache*`, `CResourceDescriptor_*`), **layer names** (`sweat_center`, `sweat_drops`, `explody fire`, `flame fire`, `hair_A`), **attribute names** (`Diffuse.Color`, `Transparent.Type`, `Atlas.SubDiv`, `LifeSpan`, `FirstSpawnDelay`), **source texture paths**, **material paths** (`Library/PopcornFXCore/Materials/Default_Billboard.pkma`). **[E]**
- **222 of 667** pkfx declare user attributes (`CParticleAttributeDeclaration`) — the attributes a runtime plugin can drive per instance. **[E]**
- `.pkfx` string extraction totals: **93,810 strings** (len ≥ 4) across **146 groups**; generated 2026-11-04; method = raw byte scan for printable ASCII runs. (`CODE-REVIEW-2026-11-04\pkfx-strings-full-read.md`) **[E]**

Opaque without PopcornFX 2.19 tooling: the serialized bytecode/VM program and the exact byte layout of each attribute value (no type tags). **[E/I]**

A `.pkfx` does **not** name a bone, socket or attach point. A scan for `J_Wrist`, `J_Hand`, `bone` across all 667 pkfx found only one effect family with a bone-ish **attribute name**: `spry_bone_pos_offset` in `Superstar/3130/vfx_3130_hair_drop.pkfx` and `Superstar/3610/vfx_3610_spary.pkfx` — the engine feeds a bone position offset as a user attribute. **[E]**

### 2.4 `.pkma` / `.pkri` — plain text **[E]**

`Version = 2.19.x;` then a PopcornFX object graph. `$XXXXXXXX` are 32-bit PopcornFX ids (not FNV/CRC32), self-resolving within the file. Renderer features reference `Library/PopcornFXCore/Materials/Interface/Editor.pkri` etc. **[E]**

### 2.5 `.pkmm`, `.pkvf`, `.mcd`, `.mtls` **[E]**

- **`.pkmm`** (`Meshes/rock_flameBase/rock_flameBase.popcorn.pkmm`, 468,593 B): `u32 1`, `u32 6`, length-prefixed strings (`rock_base`, `transform1`, `Position`, `Normal`, `Color`, `Texcoord`), then vertex/index arrays. Partially parseable. **[E]**
- **`.pkvf`** (3 files): magic `PKVF`, `u8 version=1`, `u8 channels`, `u8 0x04`, `u8 0xC1`, f32 (rate-like), then `u32 x,y,z,frames`. Examples: 16×16×16×20 and 64×64×64×1. **[E]**
- **`.mcd`** meshes and **`.mtls`** material sets are the game's own formats; `.mtls` has a reader (`mtls.js`), `.mcd` only a 12-byte header (`inspectMcd`). **[E]**

---

## 3. Effect registry — how effects are enumerated and loaded

### 3.1 The wiring table (definitive load edges) **[E]** (PARTICLE-MAP.md §3.1, graph + `dump-at.js`)

| Registry file | Loaded by | Field / offset |
|---|---|---|
| `Particle/gamejptclconfig.jsfb` | `Global/GlobalRootTable.jsfb` | `ROOT.f29.f60` → offset **1032**, hash `a685a857ed289a32` |
| `Gameplay/GameplayGroup.jsfb` | `Global/GlobalRootTable.jsfb` | `ROOT.f6[]` (vector[27] of `{u32 id, u64 path}`), entry `T@6128` |
| `Gameplay/PartyMode/PartyModefx.jsfb` | `Global/GlobalRootTable.jsfb` | same `ROOT.f6[]`, entry `T@6144` |
| `Characters/_Global/CharacterTextures.jsfb` | `Global/GlobalRootTable.jsfb` | `ROOT.f0[]` entry `T@7584` |
| `Characters/_Global/BloodGroups.jsfb` | `Global/GlobalRootTable.jsfb` | `ROOT.f0[]` entry `T@7520` |
| `Characters/_Global/BloodDecalPlacements.jsfb` | `Global/GlobalRootTable.jsfb` | `ROOT.f0[]` entry `T@7504` |
| `Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb` | `GMMode/GMModeRootTable.jsfb` | `u64 @312` |
| `Particle/2Kptcllist.jsfb` | **nothing** | 0 inbound edges in 23,325 JSFBs |
| `Particle/Superstar/<id>.jsfb` | **nothing** | 0 inbound edges → naming convention |

`GlobalRootTable.f29` is a 69-entry master asset list; the particle config is one slot in it. `GlobalRootTable.f0` is the 17-entry global-singleton list that boots the character texture/blood data. **[E]**
`GlobalRootTable.jsfb`: 7,656 B, ident `Glob`, SHA-256 `AA898EC801E7B9CF75EC1943C8D3C3853363B0E59990E55ABD67F76B0A3C2AE8`, 110 tables; contains `0xA685A857ED289A32` (confirmed by Global full-read). **[E]** (`CODE-REVIEW-2026-11-04\global-jsfb-full-read.md`)

### 3.2 `gamejptclconfig.jsfb` (26,304 B, ident `Part`) **[E]**

```
ROOT
├─ f0 vector[168] : effect entries
│    { f0: config table, f1: u32 id (sparse 1…569), f2: string (always ""),
│      f3: { f0: u64 pkfx path, f2: "", f7: "" },
│      f4: u32 object hash   <-- only on ids 532…555 }
├─ f1 vector[42]  : id groups (vector<u32>), e.g. [532…543], [544…555], [394…397]
└─ f2 u64         : Particle/GameObjects.jsfb  (bbaa286602540e73, @32)
```

- **168 entries; 137 carry a pkfx; 38 distinct pkfx.** **[E]** `gpc-entries.json`
- **24 entries (ids 532–555) carry no pkfx**; they carry a 32-bit *object hash* in `f4`, grouped 12 + 12. These are the object ids used by `GameObjects.jsfb`'s 28 placements. **[E]**
- 138 pkfx hash occurrences in the file (deduplicated ref tables). **[E]**
- 7 hashes absent from the dictionary (ids 562–567, 569); resolve to `2k26DLC/vfx_SF_*.pkfx`. **[E]**
- 42 groups; groups 1–2 are the 24 object ids; the rest group effect ids by feature. **[E]**
- The 38 effects are the **gameplay effect catalogue**: sweat, spit, venom (3 colours), salt throw, apple spit, urn ash, light-tube debris, car glass, search-light spark, hammer spark, table fire, red mist, camera flash, soul-siphon (start/loop/end), fireball (trail/no-trail), party impacts, DLC4 teleport/stun/electronic body, 2K26 DLC energy ball/thunder, water drip, debug axis, laser test, glow loop. **[E]**
- File facts: ident `Part`, 1,219 tables, 45 u64 candidates (incl. `0xBBAA286602540E73`), 0 strings. (`CODE-REVIEW-2026-11-04\particle-jsfb-full-read.md`) **[E]**

#### 3.2.1 The 24 object hashes (ids 532–555) **[E]** (PYRO-TRIGGERS.md §C.2)

| id | entry offset | objectHash | | id | entry offset | objectHash |
|---|---:|---|---|---|---:|---|
| 532 | 13832 | `0x933eb24f` | | 544 | 12152 | `0xef5b6552` |
| 533 | 13692 | `0x6155314c` | | 545 | 12012 | `0x1d30e651` |
| 534 | 13552 | `0xb59f55a7` | | 546 | 11872 | `0x0e6015a5` |
| 535 | 13412 | `0x47f4d6a4` | | 547 | 11732 | `0xfc0b96a6` |
| 536 | 13272 | `0x54a42550` | | 548 | 11592 | `0xa218aa82` |
| 537 | 13132 | `0xa6cfa653` | | 549 | 11452 | `0x50732981` |
| 538 | 12992 | `0xf8dc9a77` | | 550 | 11312 | `0x3b636a3a` |
| 539 | 12852 | `0x0ab71974` | | 551 | 11172 | `0xc908e939` |
| 540 | 12712 | `0x08680bfd` | | 552 | 11032 | `0xda581acd` |
| 541 | 12572 | `0xfa0388fe` | | 553 | 10892 | `0x283399ce` |
| 542 | 12432 | `0xe9537b0a` | | 554 | 10752 | `0xfcf9fd25` |
| 543 | 12292 | `0x1b38f809` | | 555 | 10612 | `0x0e927e26` |

These are the join keys to the 28 `GameObjects.jsfb` placements — the closest thing in the data to an "object → effect" trigger. A gameplay system asks for object hash X; `GameObjects.jsfb` supplies effect + world transforms. There is no per-entry on/off byte. **[E]**

### 3.3 `GameObjects.jsfb` (4,512 B, ident `Game`) **[E]**

```
ROOT { f0 u32 objectHash, f2 vector[28] Placement, f3 u32 16, f6 u32 4 }
Placement { f0 u32 tag = 0x3A (58), f1 EffectRef, f2 transform 3×f32 }
EffectRef { f0 u64 pkfx, f2 u32 payloadSize 20|24, f7 string "" }
```

- 28 placements at fixed world positions: x = −1000 … −770 (step 10), y = −10, z = −800. **[E]**
- **12 use `vfx_wwe22_sweat`, 16 use `vfx_wwe22_sweat_Heavy`**; the object hash in each entry matches the `f4` of `gamejptclconfig` ids 532–555 for the first 24, and 4 further hashes exist only here. **[E]**
- This is a **line of 28 emitter objects in world space** — a test/demo layout, not body attachment. The constant tag `0x3A` is the only extra key. **[E]** layout, **[I]** "test/demo".
- `Particle/Superstar/0337/GameObjects.jsfb` is a smaller per-character instance of the same file name (2 refs, one unresolved). **[E]**
- Full-read facts: 253 tables, 2 u64 candidates (`0xBE65FA7FFB6F0E14` = sweat `be65fa7ffb6f0e14`, `0xBAE7DC67D18ECB1C` = sweat_Heavy `bae7dc67d18ecb1c`), no strings. **[E]** (`particle-jsfb-full-read.md`)

### 3.4 `GameplayGroup.jsfb` (287,448 B, ident `GpGr`) **[E]**

- 74 root fields, >16,000 tables — almost entirely numeric tuning. **[E]**
- Only **one** root field holds u64 path refs:
  - `ROOT.f27` (T@104292) = `{f0: vfx_wwe22_sweat, f1: vfx_wwe22_sweat_Heavy, f2: PartyMode/StiffBlow_Impact}`. **[E]**
- Additional pkfx refs elsewhere in the file: `prop/footprint/vfx_2k26_footprint`, `2k25_dlc4/vfx_2k25_dlc4_teleport_out` (2 edges). **[E]**
- Adjacent `ROOT.f28` (T@102644) is a parameter block that reads like sweat tuning:
  - `f0` = 3 floats `90, 110, 120`; `f1` = `55.0`;
  - `f2` = vector[11] of ramps `{vector<3 u32> (0,0,0)…(50,62,75)}, f1 f32 1.25/1.75/2.5/3.5/5/6/7, f2 3 floats, f3 3 floats}`;
  - `f3` = `824` (0x338), `f4` = {2,6}, `f5` = {30,5,10}, `f6` = vector[10] of `{u8 id 0…6/18, u8 8, vector<3> {u8 1,u8 10}}`;
  - **[E]** bytes; **[I]** semantics = "sweat starts at 55, 11 intensity ramps, 10 body/emitter regions".
- `ROOT.f28` is not referenced by the particle system otherwise; it is the only plausible per-gameplay sweat parameter source in data. **[E]**
- The Gameplay full-read (`inspect-jsfb-graph.js`, v1 structural reader) found **zero string references** to particle/fog/sweat/etc. in all 14 Gameplay files — the sweat wiring is only visible to a parser that handles **negative soffsets** (`jsfb-lite.js`). **[E]** (`CODE-REVIEW-2026-11-04\gameplay-jsfb-full-read.md`)

### 3.5 `PartyModefx.jsfb` (888 B, ident `Part`) **[E]**

```
ROOT { f0: vector[14] { f0 u64 pkfx (some 12-byte padded), f1 u8 flag, f2 string SFX event },
       f1 u64, f2 u64, f3 u64, f4 u64 }
```

- 18 effects total; the extra four are `Superstar/0432/vfx_lightning`, `ItemBlockIdle`, `ItemBlockCollect`, `FlamingFists_Smoke`. **[E]**
- Every entry pairs an effect with an audio event, e.g. `[9] FlamingFists.pkfx` ↔ `"Play_sfx_RingOfFire_lp"`; `[0] AIinterference` ↔ `Play_sfx_S4_CS655_glitch_01`; `[8] HealthShield` ↔ `Play_sfx_MyFaction_MysteryNode`. **[E]**
- This is the **power-up → (effect, sound)** table. `GameplayGroup` separately references the matching HUD icons. **[E]**
- `f1` = 1 on entries 5, 6, 8, 10, 11; absent on the other 9 incl. FlamingFists (9). `f1` is a real per-entry flag but not a match/entrance switch. **[E]** (PYRO-TRIGGERS.md §C.1)
- `FlamingFists.pkfx` (`222b4c08294ad633`) is at **offset 360**; `FlamingFists_Smoke.pkfx` (`8253c0520bdc27b1`) at offset 56. **[E]** (PYRO-TRIGGERS.md §B.3, Gameplay full-read confirms strings `Play_sfx_RingOfFire_lp` etc.)

### 3.6 `2Kptcllist.jsfb` (28,216 B, ident `Part`) **[E]**

```
ROOT f0..f3 : vectors of { string "<32 hex GUID>@<virtual path>.jtable" }
f0 =   1  Particle\gamejptclconfig.jtable
f1 = 183  Particle\Superstar\<id>.jtable      ids 0102 … 9510
f2 = 153  Particle\Create\<id>.jtable         ids 5001 … 5321
f3 =  15  Particle\Event\<id>.jtable          ids 3015 … 3950
```

- **352 GUID-keyed jtable package references** (1 + 183 + 153 + 15). **[E]** (`particle-jsfb-full-read.md`: 353 tables, 352 strings; sample first/last ids recorded there; full-read lists all 352).
- **No `.jtable` is present in the extract** (0 files). **[E]**
- **0 inbound references** — no JSFB points at it. It is loaded by hard-coded name, or is authoring residue. **[E/I]**
- The 183 superstar jtable ids only overlap **113** of the 347 per-character `.jsfb` ids — the jtable list is not a 1:1 index of the loose files. **[E]**
- `Particle/Create/*` and `Particle/Event/*` effects are **not extractable** — the biggest data gap for entrance/CAS particles. **[E]**
- The four jtable families are keyed by GUID, not by FNV path hash. The `Event` jtable namespace (ids 3015–3950) is a **different mechanism** from `Particle/Popcorn/Event/ParticleEvent_*.jsfb`; no data links the two. **[E]** (PARTICLE-SYSTEM.md §1.2)
- `ParticleEvent_*.jsfb` vs jtables: only one `ParticleEvent_Arena501_GM.jsfb` exists; `<mode>` values present in data = `{ GM }` only. **[E]**

### 3.7 `ParticleEvent_Arena501_GM.jsfb` (2,112 B, ident `Part`) **[E]**

92 validated tables, no strings except the identifier, no version field.

```
ROOT                         (3 fields; f0 present)
└─ f0: vector[3]  EventBlock
   EventBlock                (vtable 2038, 3 fields)
   ├─ f0: u32  tag
   ├─ f1: vector<N> Frame
   └─ f2: f32  duration seconds
      Frame                  (vtable 1744, 2 fields)
      ├─ f0: vector<M> Placement      (sometimes a 1-field wrapper, vtable 1922)
      └─ f1: f32  time seconds
         Placement           (vtable 2038/2010, 3 fields)
         ├─ f0: u32  slot tag
         ├─ f1: EffectRef
         └─ f2: Transform  → table of 3 × f32 (x, y, z)
            EffectRef        (vtable 2064 os20, or 1808 os24)
            ├─ f0: u64  FNV-1a-64 of the lowercased .pkfx path (LE)
            ├─ f2: u32  payload size (20 or 24)   [E observed]
            └─ f7: empty string
```

Three event blocks: `0xB8CC12D7` (6 frames, 5.0 s), `0x6802B1FC` (6 frames, 5.0 s), `0xFC239BCF` (1 frame, 30.0 s). Frame times: block 0 = 0.2…1.0; block 1 = all 0.2; block 2 = 0.2. The `tag` values do **not** resolve in the 64-bit path dictionary and are 32-bit slot ids of unknown meaning; the same tag pairs with different effects in different blocks, so the tag identifies a *slot*, not an effect. **[E]** bytes, **[I]** meaning.

The four pkfx hashes (all resolve through the dictionary):

| u64 (LE read) | Resolved path |
|---|---|
| `acc92216c173d046` | `Particle/Popcorn/Game/Particles/GM/fireworks_burst_long_gm.pkfx` |
| `f37bb715693cf90c` | `Particle/Popcorn/Game/Particles/GM/fireworks_burst_long_wide_gm.pkfx` |
| `fc57a2e65dfa62ee` | `Particle/Popcorn/Game/Particles/GM/medium_match/vfx_0144_fireworks_up.pkfx` |
| `a69c893d41e8836a` | `Particle/Popcorn/Game/Particles/GM/low_match/vfx_gm_spark_curtain.pkfx` |

All 25 placement records reference these four (12 + 12 + 1). Positions are world-space cm-like units; e.g. block 0 frames alternate `burst_long` / `burst_long_wide` at x = −100…−600 (left) and +100…+600 (right), y ≈ −20…−35, z = 3000; block 2 = one `vfx_gm_spark_curtain` at (−1000, −1000, 3000), tag `0xE11363D2`. **[E]** (PARTICLE-SYSTEM.md §2.3, byte-verified)

### 3.8 Who loads `ParticleEvent_Arena501_GM`? (definitive) **[E-scan]**

Scan: every file in the extract except `.dds/.bk2/.bik/.usm/.mcd/.mfc/.ycl/.clips/.slug/.fntpck/.ywa/.pck/.bdy` and files > 200 MB — **114,861 files, 1,416.2 MB** — searched for (a) ASCII substring `ParticleEvent_Arena501` and (b) the 8-byte LE hash `47 A4 95 6E 52 04 D9 11` and its big-endian form. **Exactly one hit:**

```
GMMode/GMModeRootTable.jsfb   u64le @ byte 312   47A4956E5204D911 -> Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb
```

`GMModeRootTable.jsfb` (320 B, ident `GMMo`) has exactly 3 tables:

```
ROOT (f0, f1)
├─ f0: pair table (2 fields)
│    ├─ f0 = 3c984f075c27c036 = UI/Screens/MyGM/MyGM_Screens.jsfb
│    └─ f1 = 11d904526e95a447 = Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb
└─ f1: 25 file hashes = the GMMode data model (…)
```

**Answer:** the game loads it as the *particle half of the GM-mode screen package* — a fixed `{screen, particle-event}` pair in the GM root. Loading is table-driven by 64-bit path hash, not by filename or arena id. There is no arena id in the file and no arena-side reference to it. **Arena 501 is not in the main arena registry** (`Arena/ArenaData.jsfb` holds 200 ids; 501 absent, 627 present). **[E]**

**Implication:** creating `ParticleEvent_Arena627_GM.jsfb` and changing nothing else loads nothing. The only in-data way to load a different event file in GM mode is to rewrite the `f1` hash of that pair (byte 312). **[E]**

---

## 4. Arena scene records — 501 occurrences, 22 effects, 36 files, 12 variants

### 4.0 How they were found (and why the v1 reader saw nothing) **[E-scan]**

The v1 structural reader (`inspect-jsfb-graph.js`) recorded **"Files with keyword observations (0)"** for all 1,966 Arena `.jsfb` files — because scene effect references are raw u64 hashes, not strings. The v2 pass re-hashed **all 667 `.pkfx` paths** with FNV-1a-64 and brute-scanned all 1,966 scene files for those 667 hashes; the result is **exactly 501 hits**, identical to the dictionary-based scan — no reference is missed to a dictionary gap, and no literal `.pkfx` string exists in any scene file (0 files). **[E]** (`SCENE-OBJECTS.md` coverage; `PARTICLE-MAP-V2.md` §1; `arena-jsfb-full-read.md`)

All 1,966 `.jsfb` files under `Arena/` were scanned (recursive: Commonness, Main, Stadium, Parts; Header/Minitron/Titantron/Wall_* live under Commonness). **36 scene files contain at least one u64 that resolves to a `.pkfx`; 501 effect-record occurrences; 22 distinct effects; 54 distinct (file, effect) pairs.** **[E]**

2 of the 36 files (`Arena/Commonness/Floor/00184_WrestleMania_42/Floor.jsfb`, `Arena/Commonness/Titantron/00061_RAW_2021/Titantron.jsfb`) are not referenced by any `Environment/ArenaDefs/ArenaDefinition_*.jsfb`; no ArenaData row maps to them. **[E]**

### 4.1 What the record actually is **[E]** (SCENE-OBJECTS.md §1, PARTICLE-MAP-V2.md §2)

Every hit is an ordinary JSFB **table** whose vtable is stored *after* the data (negative soffset):

```
T+0        i32  soffset -> vtable  (negative; vtable later in the file)
T+4..6     pad 00 00 00
T+7        u8   flag               (only in some variants)
T+8 or +4  u32  sizeA              = os-4 when the u8 field is present, else os
T+12 or +8 f32  param1             (optional)
T+16 or +12 f32 param2             (optional; only 3 records in the corpus)
T+?        u32  sizeB              = bytes from the sizeB word to the end of the table
T+?        u64  pkfx FNV-1a-64
T+?+8 ..   u32  trailer word(s)    (0..2; every observed value is 0x00000000)
```

`sizeA`/`sizeB` are arithmetic consequences of the table layout (verified on all 501 rows), not semantic fields. The vtable is authoritative. Example — Crown Jewel floor record at `T=190992` (vtable at 207788, `vs=20 os=24`):

```
f0 rel=16  u64ref  c41e4babcf853728  Particle/.../lighting/vfx_laser_2.pkfx
f2 rel= 8  u32     20                (sizeA)
f3 rel= 7  u8      0                 (flag)
f7 rel=12  u32     12                (sizeB)
```

**[E]** `Arena/Commonness/Floor/00176_Crown_Jewel_2025/floor.jsfb:190992`

### 4.2 The 12 variants **[E]** (PARTICLE-MAP-V2.md §3; full per-record table in `SCENE-OBJECTS.md`)

| Variant | size | u8 | f32 params | trailers | count | example |
|---|---:|---|---|---:|---:|---|
| V01 | 20 | – | 0 | 0 | 130 | `Header/00159_Money_in_the_Bank_2025/Header.jsfb@552` |
| V02 | 32 | 0 | 1 | 1 | 86 | `Floor/00060_Thunderdome/Floor.jsfb@3728` |
| V03 | 24 | 0 | 0 | 0 | 71 | `Floor/00155_WrestleMania_41/Floor.jsfb@194024` |
| V04 | 24 | – | 1 | 0 | 70 | `Main/00087/00087.jsfb@5816` |
| V05 | 28 | 0 | 1 | 0 | 50 | `Floor/00060_Thunderdome/Floor.jsfb@3160` |
| V06 | 24 | – | 0 | 1 | 48 | `Header/00159_Money_in_the_Bank_2025/Header.jsfb@1128` |
| V07 | 28 | 0 | 0 | 1 | 33 | `Floor/00155_WrestleMania_41/Floor.jsfb@196864` |
| V08 | 28 | – | 1 | 1 | 7 | `Main/00087/00087.jsfb@5536` |
| V09 | 32 | – | 2 | 1 | 2 | `Main/00088/00088.jsfb@4112` |
| V10 | 32 | 1 | 1 | 1 | 2 | `Main/00860/00860.jsfb@344` |
| V11 | 28 | – | 2 | 0 | 1 | `Main/00088/00088.jsfb@4344` |
| V12 | 28 | 1 | 1 | 0 | 1 | `Main/00860/00860.jsfb@728` |

- **The u8 is effect-family specific, not arena-state specific:** 0 on 240 records (all lasers; a further 31 laser records omit the field — **271/271 laser records never carry u8 = 1**); 1 on the 3 `vfx_env_860_smk_pipe` records only (V10/V12); absent on the other 258 records. **No non-laser record carries u8 = 0.** **[E]**
- Ambient torch/candle/smoke/firefly records never carry the u8; they may carry 0–2 f32 params and 0–1 trailer. **[E]**
- f32 values cluster by effect: lasers 0.05 / 0.2 / 0.5; `vfx_orion_aztec_torches` 25; `vfx_orion_flame_lg` 5; smoke 0 / 3 / 5 / 6 / 10 / 150. **[E]**
- **There is no match-vs-entrance flag.** Checked: every record field, group tables (`f0` u32 id — 167 distinct; `f2` integer 140…768; `f3` placement vector; `f6` u32 vector), and ROOT (`f0`, `f2`, `f3`/`f6`). **[E]**
- Placement (floor/header/wall/minitron/titantron/stadium) does **not** select a variant; `vfx_laser_2` appears as V01/V02/V03/V05/V07 across 13 files. **[E]**

### 4.3 The in-world object that owns the record **[E]**

```
group table  { f0 u32 groupHash, f2 u32 groupSize, f3 vector<Placement>, f6 vector<u32> }
  └─ Placement (tag 0x3A = 58)
      └─ wrapper { f0 -> effect record }
          └─ effect record (§4.1/4.2)

sibling placements in the same group (tag 0x66 = 102, …)
  └─ object-metadata table { f0 name string, f4 audio-event string, f5 u32=8, f6 u8=0, f8 u8=2, f9 u32=1 }
```

Fully named example — the only fully named effect object in the corpus, `Arena/Stadium/The_619_Arena/The_619_Arena.jsfb`:

| item | value | offset |
|---|---|---|
| group | `T@12120`, f0=`0x0551F0F0`, f2=256, f3=vector[3] | 12120 |
| effect placement | `T@12276`, tag `0x003A` | 12276 |
| effect record | `T@12296`, V04, sizeA 24 / sizeB 12 / f32 **25.0** | 12296 |
| pkfx | `vfx_orion_aztec_torches.pkfx` (`9a52de6925bd5df3`) | **12312** |
| sibling object | `T@12164`, tag `0x0066` → `T@12176` | 12164 |
| name | `Torch vfx sfx emitter` | 12248 |
| audio | `Play_sfx_torch_lp` | 12216 |

**[E]** The effect is attached to an **arena scene object with its own name and sound event**, not to a character. The Crown Jewel floor shows the same pattern with 36 name components `..\Aim Light_1` (at 191228) and 36 `..\Light_Renderer_24` (at 191384); the 860 smoke pipe has no name component. **[E]**

Object identity is `group.f0` (a 32-bit hash-like value, 167 distinct in the corpus). `group.f2` is a small integer (140…768) that varies per group; it is not a boolean and does not correlate with effect type. **[E] bytes; [I] scene-graph semantics.** No data field selects the phase.

### 4.4 Per-file summary — all 36 scene files **[E]** (SCENE-OBJECTS.md §4)

| file | records | effects | arenas (id, `*` = has ArenaData field 103) |
|---|---:|---|---|
| `Arena/Commonness/Floor/00060_Thunderdome/Floor.jsfb` | 4 | vfx_laser_4 | 23, 85, 558, 576–579, 588, 594, 671 |
| `Arena/Commonness/Floor/00153_Saturday_Night_Main_Event_2025/Floor.jsfb` | 10 | vfx_laser_2 | 933 |
| `Arena/Commonness/Floor/00155_Royal_Rumble_2025/Floor.jsfb` | 22 | vfx_laser_2 | 436, 616 |
| `Arena/Commonness/Floor/00155_WrestleMania_41/Floor.jsfb` | 26 | vfx_laser_2 | 940, 941 |
| `Arena/Commonness/Floor/00156_Elimination_Chamber_2025/Floor.jsfb` | 18 | vfx_laser_2 | 617 |
| `Arena/Commonness/Floor/00156_NXT_Roadblock_2025/Floor.jsfb` | 4 | vfx_laser_2 | 624 |
| `Arena/Commonness/Floor/00157_NXT_Stand_and_Deliver_2025/Floor.jsfb` | 8 | vfx_laser_4 | 615 |
| `Arena/Commonness/Floor/00158_Money_in_the_Bank_2025/Floor.jsfb` | 16 | vfx_laser_2 | 604, 688 |
| `Arena/Commonness/Floor/00161_NXT_Battleground_2025/Floor.jsfb` | 4 | vfx_laser_2 | 612 |
| `Arena/Commonness/Floor/00163_NXT_Great_American_Bash_2025/floor.jsfb` | 2 | vfx_laser_2 | 632 |
| `Arena/Commonness/Floor/00176_Crown_Jewel_2025/floor.jsfb` | 26 | vfx_laser_2 | **627** |
| `Arena/Commonness/Floor/00184_WrestleMania_42/Floor.jsfb` | 32 | vfx_laser_1, vfx_laser_2 | UNREFERENCED |
| `Arena/Commonness/Header/00158_New_Years_Evil_2025/Header.jsfb` | 10 | vfx_laser_2 | 614 |
| `Arena/Commonness/Header/00159_Money_in_the_Bank_2025/Header.jsfb` | 16 | vfx_laser_2 | 604 |
| `Arena/Commonness/Header/00161_Battleground_2025/Header.jsfb` | 15 | vfx_laser_2 | 612 |
| `Arena/Commonness/Minitron/00060_Thunderdome/Minitron.jsfb` | 4 | vfx_laser_1 | 23, 85, 558, 576–579, 588, 594, 671 |
| `Arena/Commonness/Minitron/00067_NXT_2/Minitron.jsfb` | 2 | vfx_laser_1 | 502, 530, 568, 569, 586, 592, 730 |
| `Arena/Commonness/Minitron/00067_NXT_2/Minitron_Mutiny.jsfb` | 2 | vfx_laser_1 | 953 |
| `Arena/Commonness/Titantron/00061_RAW_2021/Titantron.jsfb` | 10 | vfx_laser_1 | UNREFERENCED |
| `Arena/Commonness/Titantron/00128_RAW_2024/Titantron.jsfb` | 8 | vfx_laser_1 | 556, 574, 575, 587, 593, 602, 606, 614, 619, 628, 645, 724, 726, 734, 900, 901, 930, 959 |
| `Arena/Commonness/Titantron/00128_RAW_2024/Titantron_MyFaction.jsfb` | 8 | vfx_laser_1 | 875 |
| `Arena/Commonness/Titantron/00157_NXT_Vengeance_Day_2025/Titantron.jsfb` | 8 | vfx_laser_1 | 611 |
| `Arena/Commonness/Wall_L/00060_Thunderdome/Wall_L.jsfb` | 4 | vfx_laser_3 | 23, 85, 558, 576–579, 588, 594 |
| `Arena/Commonness/Wall_R/00060_Thunderdome/Wall_R.jsfb` | 4 | vfx_laser_3 | 23, 85, 558, 576–579, 588, 594 |
| `Arena/Main/00087/00087.jsfb` | 2 | UI_sparks_2k25, UI_smk_start_up_2k25 | 87 |
| `Arena/Main/00088/00088.jsfb` | 14 | UI_smk_start_up_2k25, UI_sparks_2k25, cs_smk_blue_ground, vfx_fireball_trail, vfx_3125_SmokeRing01, orion_smk_building_fast, orion_smk_lingering_01, orion_smk_boat, vfx_3125_SmokeStage02_b, vfx_orion_fireflys, vfx_orion_flame_lg | 88 |
| `Arena/Main/00180/WyattSwamp_Arena.jsfb` | 17 | vfx_orion_fireflys, vfx_orion_candle | 180 |
| `Arena/Main/00320/The_Scrapyard.jsfb` | 48 | vfx_orion_candle, vfx_orion_medTorch | **320*** |
| `Arena/Main/00435/00435.jsfb` | 7 | vfx_orion_medTorch | 435 |
| `Arena/Main/00860/00860.jsfb` | 7 | vfx_env_860_amb_smk, vfx_env_860_smk_pipe | 860 |
| `Arena/Stadium/NXT/NXT.jsfb` | 2 | vfx_laser_1 | 631, 632, 644 |
| `Arena/Stadium/NXT/NXT_extended_crowd.jsfb` | 2 | vfx_laser_1 | 686 |
| `Arena/Stadium/NXT_2_0/NXT_2_0.jsfb` | 2 | vfx_laser_1 | 502, 530 |
| `Arena/Stadium/NXT_2_0/NXT_2_0_Mutiny.jsfb` | 2 | vfx_laser_1 | 953 |
| `Arena/Stadium/The_619_Arena/The_619_Arena.jsfb` | 70 | vfx_orion_aztec_torches, vfx_orion_flame_lg, vfx_orion_teleport_lg | 421 |
| `Arena/Stadium/The_OrderofShadows_Arena/The_OrderofShadows_Arena.jsfb` | 65 | vfx_orion_flame_sml, vfx_orion_candle | 422 |

The full 501-row table (offsets, variants, trailers) is in `C:\nt100-codebasemain\.local\particle-system\SCENE-OBJECTS.md`; machine form in `PARTICLE-MAP-V2.json`. **[E]**

### 4.5 The 22 scene effects **[E]** (PYRO-TRIGGERS.md §B.1)

| effect | hash | records | files | arenas (`*` = field 103) |
|---|---|---:|---:|---|
| `lighting/vfx_laser_2.pkfx` | c41e4babcf853728 | 195 | 13 | 436, 604, 612, 614, 616, 617, 624, **627**, 632, 688, 933, 940, 941 |
| `Env/Orion_amb_FX/amb_pyro_fx/vfx_orion_candle.pkfx` | ca98a0f816f38687 | 118 | 3 | 180, 320*, 422 |
| `lighting/vfx_laser_1.pkfx` | 0d085ae68834a2f3 | 56 | 12 | 23, 85, 502, 530, 556, 558, 568, 569, 574–579, 586, 587 … |
| `Env/Orion_amb_FX/vfx_orion_aztec_torches.pkfx` | 9a52de6925bd5df3 | 53 | 1 | 421 |
| `Env/Orion_amb_FX/amb_pyro_fx/vfx_orion_flame_lg.pkfx` | 898494f1e367a1e7 | 17 | 2 | 88, 421 |
| `lighting/vfx_laser_4.pkfx` | 7e0bbdc5facab0c2 | 12 | 2 | 23, 85, 558, 576–579, 588, 594, 615, 671 |
| `Env/Orion_amb_FX/vfx_orion_medTorch.pkfx` | 1f971fe4d7d80097 | 9 | 2 | 320*, 435 |
| `lighting/vfx_laser_3.pkfx` | 676f359955e5ad3d | 8 | 2 | 23, 85, 558, 576–579, 588, 594 |
| `Env/Orion_amb_FX/amb_pyro_fx/vfx_orion_flame_sml.pkfx` | 08f8458fb5469e7a | 8 | 1 | 422 |
| `Env/Orion_amb_FX/amb_orion_smk/orion_smk_building_fast.pkfx` | bcb5a3ec924c2d20 | 4 | 1 | 88 |
| `Env/vfx_env_860_amb_smk.pkfx` | 901cf256c3f9e1d0 | 4 | 1 | 860 |
| `Env/Orion_amb_FX/amb_Insects_FX/vfx_orion_fireflys.pkfx` | 6f2f029cbe4a1fd9 | 3 | 2 | 88, 180 |
| `Env/vfx_env_860_smk_pipe.pkfx` | 797668a4744ff4f2 | 3 | 1 | 860 |
| `UI/UI_sparks_2k25.pkfx` | 04255afbc26c1cb5 | 2 | 2 | 87, 88 |
| `UI/UI_smk_start_up_2k25.pkfx` | 86d4d3b644e78f1d | 2 | 2 | 87, 88 |
| `Superstar/0608/Smoke_area/cs_smk_blue_ground.pkfx` | 9afdfa1d3906aec6 | 1 | 1 | 88 |
| `gamePlay/wwe24_gamePlay/vfx_fireball_trail.pkfx` | 737a430347f6bb95 | 1 | 1 | 88 |
| `CAR/3125/vfx_3125_SmokeRing01.pkfx` | e9eefda75a238964 | 1 | 1 | 88 |
| `Env/Orion_amb_FX/orion_smk_lingering_01.pkfx` | 8b81cf796e5d76d1 | 1 | 1 | 88 |
| `Env/Orion_amb_FX/amb_orion_smk/orion_smk_boat.pkfx` | 8868b9142983649f | 1 | 1 | 88 |
| `CAR/3125/vfx_3125_SmokeStage02_b.pkfx` | 29959b847e3b39c0 | 1 | 1 | 88 |
| `Env/Orion_amb_FX/amb_magic_Fx/vfx_orion_teleport_lg.pkfx` | dd39889ee850bd0e | 1 | 1 | 421 |

**21 of the 22** scene effects match the pyro keyword set; the non-matching one is `vfx_orion_teleport_lg.pkfx`. **22 of 22** scene-object effects are referenced by at least one arena whose ArenaData lacks field 103. **Arena 627 itself reaches exactly 1**: `vfx_laser_2` (via its own `floor.jsfb`). Arena 320 has field 103 **and** 48 scene records — field 103 and scene records are independent mechanisms. **[E]**

### 4.6 Crown Jewel 2025 / arena 627 — exact layout **[E]**

Arena 627 is **Crown Jewel 2025**: `ArenaData.jsfb` record id 627 → `logo_0627_CROWNJEWEL_25.dds`, `ArenaDefinition_00627.jsfb` (`Environment/ArenaDefs/ArenaDefinition_00627.jsfb:232` references the floor scene). Record@36536; field 103 absent; 53 present fields. **[E]**

`Arena/Commonness/Floor/00176_Crown_Jewel_2025/floor.jsfb` (211,712 B, ident `Game`, 11,160 tables) carries **26** `vfx_laser_2.pkfx` records = **18 × V03** (os 24, no trailer) + **8 × V07** (os 28, one trailer). The 8-byte hash offsets:

```
191008 191576 192144 192712 193280 193848 194416 194984 195552 196120
196696 197264 197832 198400 198968 199536 200616 201184 201752 202320
202888 205520 206088 206672 207240 207824
```

This file is referenced by **exactly one** file (`ArenaDefinition_00627.jsfb`), so editing it cannot leak to another arena. The 26 laser slots **do not spawn in a normal match** (owner-observed; see §14). **[E]** + **[O]**

### 4.7 `ArenaData` field 103 — the `ParticleSet` route **[E]**

`Arena/ArenaData.jsfb` records are 104–160 bytes with up to ~120 fields. **Field 103 is a ParticleSet path (8 bytes).** Only **4 of 200** arenas have it:

| Arena | Field 103 | Field offset |
|---|---|---|
| 320 | `Environment/ParticleSet/ParticleSet_322.jsfb` | 71384 |
| 322 | `Environment/ParticleSet/ParticleSet_322.jsfb` | 71384 |
| 950 | `Environment/ParticleSet/ParticleSet_950.jsfb` | 9472 |
| 965 | `Environment/ParticleSet/ParticleSet_322.jsfb` | 71384 |
| 627 | **absent** | — |

`ParticleSet_322` and `_950` are **byte-identical**: one placement of `Env/vfx_env_water_drip.pkfx` (`4af4c46fde70c1e0`) at `(-238.857, -578, -1776.8)`; hash at byte **120**; position floats at **72/76/80**. Root is `{f0 u32 128, f1 vector[1] entry, f2 u32 1}`; the entry also carries tag `0x29454D6C` and a transform. **The vector is fixed at 1** — you can replace the one ambient effect, but not add a second without a writer. **[E]**

---

## 5. Character particle lists — `Particle/Superstar/<id>.jsfb`

### 5.1 What `<id>` is **[E]**

4-digit zero-padded **character id**, proven by content matching:
- `0102` contains `HHH_smk`, `HHHWater`, `HHHWater_mouth`, `HHHWater_down`, `vfx_HHH_smk_up` → **102 = Triple H** (`Characters/102_Triple_H_2019` exists). **[E]**
- `0145` = 145 Shawn Michaels; `0337` = 337 Vader (`Characters/337_Vader`). **[E]**
- `Characters/CharacterMapping.jsfb` is the master table: **931 records, 689 distinct u16 ids, 100…1917**, each linking id → `Characters/<id>_<name>` → base/attire `.mcd`/`.mtls`. **[E]**
- **234 of 347** numeric Superstar ids are absent from CharacterMapping, and 4800/8000/26006 exceed its max. Those are alternate/DLC/entrance ids (e.g. `8000_wm39.jsfb`); `9510` is the highest jtable id. So `<id>` is the character id where the character exists, and a broader "superstar slot" id otherwise. **[E]** + **[I]**
- Naming variants: `0107_wg.jsfb`, `0293_wm39.jsfb`, `0377_TBD.jsfb`, `0707_MITB.jsfb` (35 files) = alternate attires/events, same numeric id. **[E]**

### 5.2 File schema (382 parsed files; 383 incl. nested) **[E]**

```
ROOT { f0: vector<Entry>, f1: u32 = 4 }            (381 files; one has 3 root fields / f1=12)
Entry {
  f0 : config table (instance limits; observed f1=12, f4=4)
  f1 : u32 slotId                       <-- THE attachment key, 1…511
  f2 : string  "<sourceId>\<Group>"      (only 8 files carry a name)
  f3 : { f0: u64 pkfx path, f2: string "", f4: f32 5, f7: string "" }
}
```

- 4,480 effect references, **0 unresolved**. **[E]**
- Slot ids are **sparse and reused**, not sequential: e.g. 0102 uses `1, 2, 10, 15, 30, 31, 40`; global range **1…511**; only 3 files have duplicate slot ids. **[E]**
- Entry counts range 0…152 (mode 1). **[E]**
- The only human-readable semantics are the 8 `f2` names: `0145`/`0425` → `"0425\FireWorks"`, `0181` → `"0180\FireWorks_U"`, `0568` → `"0105\FireWorks"` ×2, `0573` → `"0573\Stage_Fire"`, `4805` → `"4801\FireWorks5"`, `"4805\FireWorks8"`, `"4801\FireWorks3"`. Note `0145` (Michaels) reuses 425's fireworks — effects are shared. **[E]**
- Full-read facts: 1,056-file census lists the Superstar family; all 382 parsed without truncation. (`particle-jsfb-full-read.md`) **[E]**

### 5.3 There is no bone/socket field — proof **[E]**

1. The entry schema has only `slotId`, optional name, and the effect ref. No string other than `f2`; no extra u64. **[E]**
2. A byte scan of **all 23,310 JSFBs** for `J_Wrist` returns **4 files: the four AnimSystem skeletons only**. **[E]**
3. A scan of all 40,664 `.jsfb/.clips/.adefs` for the 8-byte FNV hashes of `J_Wrist_R`, `J_Wrist_L`, `J_MiddleF0_R`, `J_Root` returns **0 hits**. **[E]**
4. A scan of all 667 `.pkfx` for bone names finds only the user attribute `spry_bone_pos_offset` (2 effects). **[E]**
5. `Entrances/`, `Cutscene/`, `CreateShow/` contain **0** u64-hash `.pkfx` references (**but see §10.2**: 8 `Cutscene/Sequences/*.jsfb` name `.pkfx` by **string path**). **[E]** + **[X]**

**Conclusion:** the data expresses attachment as **a numeric slot id per character**, and the mapping slot → transform/bone lives in the executable (or in the un-extracted `Particle/Create|Event/*.jtable` packages). **[E for absence, I for where it lives]**

### 5.4 Bone naming, for reference **[E]**

`AnimSystem/wwe/characters/assets/skeletons/skel_male_std.jsfb` (and `skel_fem_std`, `skel_male_wide`, `skel_fem_lyra_valkyria`) contain **73** `J_*` names. There is **no `J_Hand`**; the fist is the wrist + finger chain:

```
J_Clavicle_R → J_Shoulder_R → J_Elbow_R → J_Wrist_R → J_IndexF0_R / J_MiddleF0_R / J_RingF0_R / J_PinkyF0_R / J_ThumbF1_R …
```

A "fist" attach point is **`J_Wrist_L` / `J_Wrist_R`** (or `J_MiddleF0_*` for the knuckles). **[E]**

### 5.5 Fog effects referenced by Superstar slot lists — exact edges **[E-scan]** (v2 `pyro-inventory.json` refs)

| effect | hash | edges → file@offset |
|---|---|---|
| `gamePlay/vfx_wwe26_fog_hovering_blue.pkfx` | e1165f1760dd96fc | `0879.jsfb@88`, `0879.jsfb@240`, `1452.jsfb@88`, `1452.jsfb@240` |
| `gamePlay/vfx_wwe26_fog_hovering_yellow.pkfx` | 2a71cd54b8baa10c | `0895.jsfb@88`, `0895.jsfb@240` |
| `gamePlay/vfx_wwe26_fog_hovering_red.pkfx` | b78266cd410697ef | `0897.jsfb@88` |
| `gamePlay/vfx_wwe26_fog_90.pkfx` | 4ccebde881ada846 | `1427.jsfb@88`, `1427.jsfb@240` |
| `gamePlay/vfx_wwe25_fog_90_red.pkfx` | 5e265662092d9547 | `0364.jsfb@720`, `0364.jsfb@896`, `0849.jsfb@720`, `0849.jsfb@896`, `0897.jsfb@720`, `0897.jsfb@896`, `1163.jsfb@720`, `1163.jsfb@896` |
| `gamePlay/vfx_wwe25_fog_90_purple_opaque.pkfx` | 85f17df38f392fa6 | `0848.jsfb@1208` |
| `gamePlay/vfx_wwe25_fog.pkfx` | ddf01cfc20c1c5df | `3180.jsfb@616` |
| `gamePlay/vfx_wwe25_fogPoof.pkfx` | 9484bc192e0099eb | `3180.jsfb@264` |
| `gamePlay/vfx_wwe25_fog_opaque.pkfx` | f2fd6f8eb4b9fad1 | `3180.jsfb@432` |
| `gamePlay/vfx_wwe25_fog_fading.pkfx` | bed0d69d359e1597 | `3180.jsfb@96` |
| `Superstar/0337/vfx_wwe25_fog_337.pkfx` | 2e588a269892e336 | `0337.jsfb@448` |
| `Superstar/0337/vfx_wwe25_fog_90_337.pkfx` | 148ed4ef7fa2fd78 | `0337.jsfb@264` |

All 12 edges are inside `Particle/Superstar/<id>.jsfb` slot lists; attachment semantics per §5.3 (slotId → bone mapping is in the executable). **[E]**

### 5.6 How a hand/fist attachment would be expressed **[E/I]**

| Route | Expressible in data? | How |
|---|---|---|
| Reuse a shipped slot | **Yes, but blind** | Point a `Particle/Superstar/<id>.jsfb` entry at a blue pyro pkfx with the slot id whose transform is the hand. Which id that is **cannot be determined from data** (§13 gap 1). |
| Reuse the PartyMode hand effect | **Yes, globally** | `PartyMode/FlamingFists.pkfx` is the shipped "flame on fists" power-up effect. Replace/retint it → blue flame on fists during the buff (RECIPES B). |
| True per-character hand pyro | **No** | Needs a runtime plugin to resolve `J_Wrist_R` and spawn/attach the effect. |

---

## 6. Sweat — two independent mechanisms

### 6.1 Mechanism 1: skin shader (body sheen) **[E]**

```
Gameplay damage/stamina/heat (numeric, in GameplayGroup)
   └─ engine sets per-material params
        └─ CAS/Body/00000/Body_00000.mtls   (9 sub-materials: arm_l, arm_r, feet,
           │                                 hand_l, hand_r, leg_l, leg_r, torso, waist;
           │                                 each uses shader "yCh_skin")
           ├─ g_sweatiness        (float)
           ├─ g_liquidLevel       (float)
           ├─ g_liquidUVRatio     (float)
           └─ liquid / liquid@ref (texture slot)
                └─ YukesShaders/model/yCh_skin.ysh
                     ├─ g_sweatParam1, g_sweatParam2, g_sweatParams_0, g_sweatParams_1, g_f4DropPara0
                     ├─ SweatNormalTex
                     ├─ SweatMaskTex
                     └─ SweatFaceMaskTex
                           └─ Characters/_Global/CharacterTextures.jsfb  (global texture table)
                                → Characters/_Global/Textures/Sweat/*.dds
```

The 10 sweat textures (all `ATI1`=BC4 mask or `ATI2`=BC5 normal — **no colour channel**), all verified by `dds-meta.js`:

| File | Size | Format |
|---|---|---|
| `Characters/_Global/Textures/Sweat/body_mask.dds` | 1024×512 | BC4, 11 mips |
| `body_drop_mask.dds` | 1024×1024 | BC4, 11 |
| `body_drop_normal.dds` | 1024×1024 | BC5, 11 |
| `body_streak_mask.dds` | 64×64 | BC4, 7 |
| `body_streak_normal.dds` | 64×64 | BC5, 7 |
| `face_mask.dds` | 512×512 | BC4, 10 |
| `face_drop_mask.dds` | 1024×1024 | BC4, 11 |
| `face_drop_normal.dds` | 1024×1024 | BC5, 11 |
| `face_streak_mask.dds` | 16×16 | BC4, 5 |
| `face_streak_normal.dds` | 16×16 | BC5, 5 |

`yCh_head.ysh` carries the same sweat parameters for the face (16 hits in the byte scan). **[E]**

### 6.2 Mechanism 2: particle droplets **[E]**

```
Gameplay/GameplayGroup.jsfb  ROOT.f27 (T@104292)
   ├─ f0 vfx_wwe22_sweat.pkfx        (be65fa7ffb6f0e14)
   ├─ f1 vfx_wwe22_sweat_Heavy.pkfx  (bae7dc67d18ecb1c)
   └─ f2 PartyMode/StiffBlow_Impact.pkfx (c2d6bf6e9c397795)
        │
        ├─ Particle/GameObjects.jsfb 28 emitter placements (12 sweat / 16 heavy),
        │     whose object ids are defined by gamejptclconfig ids 532…555
        │
        └─ <effect>.pkfx  + sibling <effect>.jsfb (Effe manifest)
              ├─ Textures/FX/fluid/vfx_sweat_drops_blurred_4x4.png → .dds (256², BC3, 9 mips)
              ├─ Textures/FX/fluid/vfx_sweat_fills_a.png         → .dds (1024², BC3, 11 mips)
              ├─ Textures/FX/fluid/vfx_blood_spurt_tip.png       → .dds (512², BC3, 10 mips)
              ├─ Textures/FX/fluid/vfx_sweat_center.png          → .dds (2048², BC3, 12 mips)  [Heavy]
              ├─ Textures/FX/fluid/vfx_fluid_water_splash_dissolve.dds (512², BC3, 10 mips)
              ├─ Library/PopcornFXCore/Materials/Default_Billboard.pkma
              └─ Library/PopcornFXCore/Materials/DefaultTextures/Distort.dds
```

Layer names inside the sweat effect: `sweat_center`, `sweat_center_x`, `sweat_drops`, `sweat_drops_quick_x`, `sweat_drops_quick_z`, `sweat_drops_neg_z`, `sweat_fills`, `__sampler_01`. **[E]**

Note: **the sweat effect's droplet layer uses `vfx_blood_spurt_tip.png`**. `vfx_wwe22_sweat` and `vfx_wwe22_sweat_Heavy` are the **only two pkfx in the entire extract whose text contains "blood"**. **[E]**

`GameplayGroup` also carries the adjacent sweat tuning block `ROOT.f28` (see §3.4): `55.0`, `90/110/120`, 11 ramps, 10 region entries. **[E]** bytes / **[I]** meaning.

### 6.3 The chain in one line **[E]**

`GameplayGroup.jsfb ROOT.f27` → `vfx_wwe22_sweat(.Heavy).pkfx` (plus `GameObjects.jsfb` 28 placements whose object ids are defined by `gamejptclconfig` 532–555) → manifest → `vfx_sweat_*` / `vfx_blood_spurt_tip` DDS. **This is the only proven in-match particle flow.** **[E]** (WAVES-FOG-HANDOFF §7)

---

## 7. Blood — five mechanisms, **NO particle effect**

There are five independent blood mechanisms and none of them spawns a particle. They do not share a trigger path in data. **[E]**

### 7.1 Skin bruising **[E]**

```
damage → engine sets
  bruiseEnable, g_bruise0 … g_bruise7, bruises, bruises@ref
    on the same 9 Body_*.mtls sub-materials (shader yCh_skin)
      └─ Characters/_Global/Textures/Bruises/bruise_color_body_{A..H}.dds   (BC3, 4096×2048, 13 mips)
         Characters/_Global/Textures/Bruises/bruise_color_head_{A..H}.dds   (BC3, 2048×2048, 12 mips)
```

**There is no `blood` parameter in character materials** — body "blood" is the bruise stack. **[E]** (`Body_00000.mtls`: `bruise` ×88 occurrences; `yCh_skin.ysh`: `g_bruiseParam`, `g_bruiseTexture`)

### 7.2 Arena/ring decals (90 world placements) **[E]**

```
Global/GlobalRootTable.jsfb f0[7]  → Characters/_Global/BloodGroups.jsfb        (1,044 B, ident "Bloo")
Global/GlobalRootTable.jsfb f0[8]  → Characters/_Global/BloodDecalPlacements.jsfb (5,576 B, ident "Bloo")

BloodGroups:
  ROOT f0 vector[4] groups
    group = vector<N> { f0 u8 severity 1…3, f1 vector<u32> decal ids }
  4 groups: 11 + 3 entries, repeated twice (two identical pairs)

BloodDecalPlacements:
  ROOT f0 vector[90]
    entry { f0 u32 decal id, f1 table {4 × f32}, f2 u32 index 0…89,
            f3 u64 BloodDecalArray.dds (0777baa287eada64),
            f4 table {3 × u8, observed 25,0,0} }
```

- Positions are arena-scale: x −8100…8159, y −581…8800, z −10000…9704 (cm) — **world-space stains on the arena**, not body decals. **[E]**
- Texture: `Characters/_Global/Textures/Blood/BloodDecalArray.dds`, **256×256 ATI1/BC4, 9 mips** → single-channel **mask**, no colour. **[E]**
- No `.mtls`/`.jmtl` in the extract contains the BloodDecalArray string or its u64; the decal pass is engine-side (built-in decal renderer). **[E]** (55,338 materials scanned)

### 7.3 Environment screen-space splatter **[E]**

`YukesShaders/preRender/EnvironmentBlood.ysh` (55,512 B) implements a screen-space blood simulation: `EnvironmentBloodSim_T`, `pEnvironmentBloodSim`, `g_fBloodPlacementRadius`, `g_fBloodPlacementAmount`, `g_uSplatterMaskIndex`, `g_uBloodColorOffset`, `RandomBloodColors`, `In_BloodSplatterMask`, `BloodCopy_SS`. **[E]**
Texture: `Global/Textures/Blood_Splatter_mask.dds` (512×512 DXT1, 1 mip), loaded through `Global/Textures/GlobalTextures.jsfb`. **[E]**

### 7.4 HUD overlay **[E]**

```
Camera/CameraEffect/CameraScreenEffects.jsfb
   └─ UI/Projects/2k22_HUD/FX_Blood.jsfb        (widget: BloodV4, Splatter, Splatter_2, Vignette, Edges, Corners)
        └─ UI/Assets/Animations/Gameplay_Hud/ScreenFx/AS_HUD_FX_Blood.jsfb
             └─ UI/Assets/CommonUI/Common/FxOverlay/HUD_FX_Blood1.dds / HUD_FX_Blood2.dds
                (1920×1080, DXT5, 1 mip)
```

### 7.5 Rules **[E]**

`MatchCreator/MatchCreatorTables.jsfb` → `MatchCreator/DisabledSettings/RuleSettings/BloodEnabled.jsfb` and `.../WinConditions/FirstBlood.jsfb`. Both are 28-byte `Opti` toggles with a single zero field — they gate the *match rules*, not the rendering. **[E]**
No other file in the corpus contains gameplay blood logic: a byte scan for `Blood` across 23,310 JSFBs hits only cutscene titles containing the team name "Bloodline", the HUD file, and GM/audio data. **[E]**

### 7.6 The exhaustive blood/sweat asset list **[E]** (PARTICLE-MAP.md §5.8)

| Asset | Role |
|---|---|
| `Characters/_Global/BloodGroups.jsfb` (1,044 B) | severity grouping of arena decals |
| `Characters/_Global/BloodDecalPlacements.jsfb` (5,576 B) | 90 world-space decal placements |
| `Characters/_Global/Textures/Blood/BloodDecalArray.dds` (256² BC4) | decal mask atlas |
| `Characters/_Global/Textures/Bruises/bruise_color_body_{A..H}.dds` (8 × 4096×2048 BC3, 13 mips) | body bruise colour |
| `Characters/_Global/Textures/Bruises/bruise_color_head_{A..H}.dds` (8 × 2048×2048 BC3, 12 mips) | head bruise colour |
| `Characters/_Global/CharacterTextures.jsfb` (1,800 B) | global texture table (blood + sweat + bruise + teeth/eye) |
| `Characters/_Global/Textures/Sweat/*` (10 files, BC4/BC5) | sweat masks/normals |
| `Global/Textures/Blood_Splatter_mask.dds` (512² DXT1) | environment blood sim mask |
| `Global/Textures/GlobalTextures.jsfb` | loads the splatter mask |
| `YukesShaders/preRender/EnvironmentBlood.ysh` (55,512 B) | screen-space blood sim |
| `YukesShaders/model/yCh_skin.ysh` (366,072 B) | `g_bloodParam`, `g_bruiseParam`, `g_bruiseTexture`, sweat params |
| `YukesShaders/model/yCh_head.ysh` (399,688 B) | same for the face |
| `UI/Projects/2k22_HUD/FX_Blood.jsfb` + `AS_HUD_FX_Blood.jsfb` | HUD blood widget |
| `UI/Assets/CommonUI/Common/FxOverlay/HUD_FX_Blood1.dds`, `HUD_FX_Blood2.dds` (1920×1080 BC3) | HUD blood overlay |
| `MatchCreator/.../BloodEnabled.jsfb`, `.../FirstBlood.jsfb` | rule toggles |
| `Particle/.../gamePlay/vfx_wwe22_sweat(.Heavy).pkfx` + manifests | the only effects that reference `vfx_blood_spurt_tip.dds` |
| `Particle/.../Textures/FX/fluid/vfx_blood_spurt_tip.dds` (512² BC3) | red droplet texture inside the sweat effect |
| `Particle/.../Textures/FX/fluid/vfx_sweat_*.dds` (13 files) | sweat particle textures |

**There is no asset named `bleed`, `crimson` (except MyFaction badge icons), `wound` (except a MyFaction billboard) or `cut` (except cutscene naming).** **[E]** path census.

### 7.7 The 5-line chain (summary) **[E]**

1. **Sweat particles:** `GameplayGroup.jsfb ROOT.f27` → `vfx_wwe22_sweat(.Heavy).pkfx` (plus `GameObjects.jsfb` 28 placements, object ids from `gamejptclconfig` 532–555) → manifest → `vfx_sweat_*`/`vfx_blood_spurt_tip` DDS.
2. **Sweat skin:** `Body_00000.mtls` (`g_sweatiness`, `g_liquidLevel`, `liquid`) → `yCh_skin.ysh` (`SweatMaskTex`, `SweatNormalTex`, `SweatFaceMaskTex`) → `Characters/_Global/Textures/Sweat/*`.
3. **Blood body:** `g_bruise0..7` + `bruiseEnable` on `Body_*.mtls` → `Bruises/bruise_color_{body,head}_{A..H}.dds`.
4. **Blood arena:** `BloodGroups.jsfb` (severity 1–3) + `BloodDecalPlacements.jsfb` (90 world decals) → `BloodDecalArray.dds`; `EnvironmentBlood.ysh` + `Blood_Splatter_mask.dds` for screen-space splatter.
5. **Blood HUD:** `CameraScreenEffects` → `FX_Blood` → `HUD_FX_Blood1/2.dds`.

---

## 8. Fire / smoke / pyro / laser — counts and where each is referenced

### 8.1 Counting method (reproducible) **[E]**

Case-insensitive substring match on the **full relative path** of each of the 667 `.pkfx` files under `Particle/`:

| Query | Files |
|---|---:|
| `fire` (path) | **224** |
| `smoke` OR `smk` (path, union) | **198** |
| `pyro` (path) | **38** |
| `vfx_laser_1..4.pkfx` (exact core lasers) | **4** |
| `laser` (path, all incl. `*_laser_down*`, `vfx_laser_test`) | 9 |
| `fog` (path) | 16 |
| name-only counts: `fire` 177 · `smoke` 44 · `smk` 152 · `pyro` 32 · `laser` 9 · `flame` 17 · `spark` 33 · `firework` 101 | — |

Name-only matches undercount because many fire/smoke effects live in directories (e.g. `gamePlay/wwe26_gamePlay/...`) or use `smk` spelling.

### 8.2 The pyro set used for edge analysis **[E]** (PYRO-TRIGGERS.md §B.0)

- **477 of 667** pkfx match the keyword set by **effect name** (`pyro|fire|flame|spark|firework|explosion|laser|fog|smoke|smk|torch|candle|inferno|lava|ember|burn`, case-insensitive).
- Another **117** match only inside their string pool (texture paths / layer names) and are **excluded** (e.g. the sweat effects sampling `Textures/FX/pyro/*`).
- Reference edges: every `.jsfb` under `Arena/`, `Props/`, `Gameplay/`, `Environment/`, `Orion/`, `Particle/`, `Global/`, `Entrances/`, `Cutscene/`, `CreateShow/` ≤ 40 MB (**16,550 files, 54.3 MB**) was scanned for each effect's 8-byte LE FNV hash. **4,119 edges** found. **[E-scan]**
- `FlamingFists.pkfx` matches no keyword; it is hand-added to the analysis (the single most relevant hand-flame effect). **[E]**

### 8.3 Where the pyro set is referenced **[E-scan]** (PYRO-TRIGGERS.md §B.2/B.5)

| Class | Effects | Edges | Notes |
|---|---|---:|---|
| Arena scene object records | 21 | 500 pyro edges (501 total incl. the 1 non-pyro `vfx_orion_teleport_lg` record) | lasers 1–4, candles/torches/flames/fireflies, 860 smoke, UI smoke/sparks, car smoke |
| Character slot lists (`Particle/Superstar/<id>.jsfb`) | 320 | **2,719** edges across **341** files | the overwhelming majority; entrance/cutscene pyro |
| `gamejptclconfig` | 6 | 31 | `vfx_fireball_trail` ×8, `vfx_spark_searchLight` ×8, `vfx_fireball_notrail` ×8, `vfx_spark_hammer` ×4, `vfx_table_fire` ×2, `vfx_laser_test` ×1 (exact offsets in §3.2) |
| `PartyModefx` | 1 | 1 | `FlamingFists_Smoke` (offset 56); plus hand-added `FlamingFists` (offset 360) |
| `Props/*_PropConfig.jsfb` | 1 | 1 | `vfx_spark_hammer` → `Props/2989_HHH_Sledgehammer/2989_PropConfig.jsfb@936` |
| `Environment/Match_Types/Inferno/Inferno_Match.jsfb` | 6 | 12 | 6 effects ×2 (X/Z variants) — offsets 1616/2240/2864/3512/4280/4904/5544/6256/6640/6960/7296/7672 |
| `Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb` | 4 | 25 | GM mode only (§3.7/3.8) |
| `Particle/Popcorn/Game/TestEnvironments/Test.jsfb` | 1 | 1 | `vfx_orion_fireplace.pkfx` @200 |
| Orion environment scene files | 19 | 545 (6 OrionRootTable + 539 Worlds; see §12.6) | same in-world record format as arena scenes |
| **Everywhere else** | 0 | 0 | no other file class carries a pyro pkfx hash |

### 8.4 Fire/smoke/pyro/laser — the "where" in one table **[E]**

| Kind | Example assets | Referenced by |
|---|---|---|
| Lasers (4 core) | `lighting/vfx_laser_1..4.pkfx` (hashes `0d085ae68834a2f3`, `c41e4babcf853728`, `676f359955e5ad3d`, `7e0bbdc5facab0c2`) | Arena scene records only (§4.5) — 195/56/8/12 records; `vfx_laser_2` also in `gamejptclconfig`? **No** — `vfx_laser_test` is (@2208). Props: none. |
| Arena ambient fire/torch/candle | `vfx_orion_candle` (118 records), `vfx_orion_aztec_torches` (53), `vfx_orion_flame_lg` (17), `vfx_orion_flame_sml` (8), `vfx_orion_medTorch` (9) | Arena scene records (§4.5); Orion scenes (§12.6) |
| Character entrance pyro | `vfx_fireworks_single_stand` (398 edges/42 files), `VFX_RTCS_SID_fire_sm` (152/1), `vfx_4800_firework_Blue` (75/3), `vfx_fireworks_yellow_2side` (71/6), `vfx_2k25_pyro_pearls_lg_array` (70/10), `vfx_fireworks_center_massive` (65/4) … | `Particle/Superstar/<id>.jsfb` slot lists (§5); interactive entrance Sequences (§10.2); GM event (§3.7) |
| Stage smoke | `vfx_stage_smk_*`, `vfx_smk_*` (hundreds of `smk` files) | `Particle/Superstar/*` lists; Orion scenes; `00860`, `00088` arenas |
| Gameplay fire | `gamePlay/.../vfx_fireball_trail.pkfx`, `vfx_fireball_notrail.pkfx`, `vfx_table_fire.pkfx` | `gamejptclconfig` (§3.2; offsets in §8.3) |
| Inferno match fire | `vfx_wwe26_infernoFlareUp_X/Z`, `vfx_wwe26_infernoMatch_X/Z`, `vfx_wwe26_infernoOff_X/Z` | `Environment/Match_Types/Inferno/Inferno_Match.jsfb` (12 edges) |
| Interactive entrance fireworks | `vfx_ring_firework_{sm,med,lg}.pkfx`, `vfx_stage_firework_{sm,med,lg}.pkfx`, `vfx_0406_fireworks_center.pkfx`, `vfx_fireworks_single_stand.pkfx`, `SFire01.pkfx` | `Cutscene/Sequences/*.jsfb` **by string path** (§10.2) |
| GM-mode fireworks | `fireworks_burst_long_gm`, `fireworks_burst_long_wide_gm`, `vfx_0144_fireworks_up`, `vfx_gm_spark_curtain` | `ParticleEvent_Arena501_GM.jsfb` ← `GMModeRootTable.jsfb@312` only |

### 8.5 String-pool-only matches (117, not counted as pyro) **[E]**

These effects contain pyro/fire/fog strings inside the `.pkfx` but their own name is unrelated; most sample a `Textures/FX/pyro/*` texture. Listed in `v2/pyro-inventory.json` under `pyroEffects` with `pathHit:false`. Examples: `vfx_wwe22_sweat.pkfx` (uses `vfx_blood_spurt_tip` + pyro-library shaders), `Superstar/0102/HHHWater.pkfx`. They are reachable (they have normal edges) but are not fire/fog effects. **[E]**

---

## 9. Fog — files, references, and physical props

### 9.1 The fog `.pkfx` assets (16) **[E]**

All under `Particle/Popcorn/Game/Particles/`. Graph-verified edge counts (`v2/pyro-inventory.json`) and hashes as printed in PYRO-TRIGGERS.md §B.3 (hashes are FNV-1a-64 of the lowercase path; do not recompute — copy dictionary keys):

| # | Path | Hash (as recorded) | refs |
|---|---|---|---:|
| 1 | `gamePlay/vfx_wwe25_fog.pkfx` | `ddf01cfc20c1c5df` | 1 |
| 2 | `gamePlay/vfx_wwe25_fogPoof.pkfx` | `9484bc192e0099eb` | 1 |
| 3 | `gamePlay/vfx_wwe25_fog_90.pkfx` | not recorded | 0 |
| 4 | `gamePlay/vfx_wwe25_fog_90_opaque.pkfx` | not recorded | 0 |
| 5 | `gamePlay/vfx_wwe25_fog_90_purple.pkfx` | not recorded | 0 |
| 6 | `gamePlay/vfx_wwe25_fog_90_purple_opaque.pkfx` | `85f17df38f392fa6` | 1 |
| 7 | `gamePlay/vfx_wwe25_fog_90_red.pkfx` | `5e265662092d9547` | 8 |
| 8 | `gamePlay/vfx_wwe25_fog_fading.pkfx` | `bed0d69d359e1597` | 1 |
| 9 | `gamePlay/vfx_wwe25_fog_hovering.pkfx` | not recorded | 0 |
| 10 | `gamePlay/vfx_wwe25_fog_opaque.pkfx` | `f2fd6f8eb4b9fad1` | 1 |
| 11 | `gamePlay/vfx_wwe26_fog_90.pkfx` | `4ccebde881ada846` | 2 |
| 12 | `gamePlay/vfx_wwe26_fog_hovering_blue.pkfx` | `e1165f1760dd96fc` | 4 |
| 13 | `gamePlay/vfx_wwe26_fog_hovering_red.pkfx` | `b78266cd410697ef` | 1 |
| 14 | `gamePlay/vfx_wwe26_fog_hovering_yellow.pkfx` | `2a71cd54b8baa10c` | 2 |
| 15 | `Superstar/0337/vfx_wwe25_fog_337.pkfx` | `2e588a269892e336` | 1 |
| 16 | `Superstar/0337/vfx_wwe25_fog_90_337.pkfx` | `148ed4ef7fa2fd78` | 1 |

(The 16-path list itself is identical in the dictionary and the 667 union — both counted and verified in the ADefs scan. `vfx_wwe26_fog_hovering_blue.pkfx` is the designated blue-fog asset for the Waves goal.) **[E]** (`adefs-particle-scan.md` §4; PYRO-TRIGGERS.md; PARTICLE-SYSTEM.md §4)

### 9.2 Where fog is referenced **[E-scan]**

| Where | Evidence |
|---|---|
| `Particle/Superstar/0879.jsfb`, `1452.jsfb` | `vfx_wwe26_fog_hovering_blue` ×2 each (@88, @240) |
| `Particle/Superstar/0895.jsfb` | `vfx_wwe26_fog_hovering_yellow` ×2 (@88, @240) |
| `Particle/Superstar/0897.jsfb` | `vfx_wwe26_fog_hovering_red` ×1 (@88) + `vfx_wwe25_fog_90_red` ×2 (@720, @896) |
| `Particle/Superstar/1427.jsfb` | `vfx_wwe26_fog_90` ×2 (@88, @240) |
| `Particle/Superstar/0364.jsfb`, `0849.jsfb`, `1163.jsfb` | `vfx_wwe25_fog_90_red` ×2 each (@720, @896) |
| `Particle/Superstar/0848.jsfb` | `vfx_wwe25_fog_90_purple_opaque` ×1 (@1208) |
| `Particle/Superstar/3180.jsfb` | `vfx_wwe25_fog` @616, `vfx_wwe25_fogPoof` @264, `vfx_wwe25_fog_opaque` @432, `vfx_wwe25_fog_fading` @96 |
| `Particle/Superstar/0337.jsfb` (Vader) | `vfx_wwe25_fog_337` @448, `vfx_wwe25_fog_90_337` @264 |
| Arena scene records | **none** — no arena scene file references any fog pkfx |
| `gamejptclconfig` | **none** — no fog pkfx is in the 168-entry gameplay catalogue |
| ADefs | **none** (§11.1) |
| All 39 non-JSFB/non-ADefs file types | **none** (§11.2) |
| `Cutscene/Sequences/*.jsfb` | **none** (§10.2) |

### 9.3 Physical fog props (not particles) **[E]**

- `Props/9290_Fog_Cannon/` — `9290_Fog_Cannon.mcd`, `.mtls`, `havok/Template.hkt`, `Textures/Fog_Cannon_col*.dds`, `Fog_Cannon_nrm*.dds`. **No `9290_PropConfig.jsfb` exists.**
- `Props/9342_Fog_Machine/` — `9342_Fog_Machine.mcd`, `.mtls`, `havok/fog_machine.hkt`, `Textures/fog_machine_c*.dds`, `fog_machine_n*.dds`. **No `9342_PropConfig.jsfb` exists.**
- `PropsData/PropsData.jsfb` lists both as prop ids (strings) among the ~250 registered props, alongside `6009_DX_pyro_cannons`, `6011_Fire_Stick`, `6041_Blayze_Pyro`, `6050_Kane_Ring_Pyro`, `6070_Goldberg_Pyro_Cannons`, `9108_Pyro_Cannon`, `9415_Penta_Pyro_Spinner`, `9416_Penta_Pyro_Stand`, `9462_Rey_Fenix_Pyro_Stand`, `9470_BeadsParticles_in_Bag`, `0139_Fire_Extinguisher`. **[E]** (`CODE-REVIEW-2026-11-04\props-jsfb-full-read.md`, `PropsData.jsfb` entry and strings list; directory listings verified on disk 2026-11-05)
- Neither fog prop references any particle asset; they are static mesh/Havok/texture packages. **[E]**

### 9.4 How fog gets triggered during an entrance **[E] + [I]**

The entrance path that can carry fog in shipped data is:

1. **Character slot list** — `Particle/Superstar/<id>.jsfb` entries whose `f3.f0` is a fog pkfx hash (exact offsets in §9.2). Attachment key = `slotId` (1…511); the slotId→bone/transform mapping is **not in the data** (§5.3, §13 gap 1). The engine's slot spawner receives a transform per slot id; which slot id is e.g. "at the entrance smoke jets" is not derivable from the extract. **[E]** absence / **[I]** spawner model.
2. **Interactive entrance Sequences** — `Cutscene/Sequences/*.jsfb` name pyro pkfx **by string path** (§10.2). No shipped Sequence names a fog pkfx; fog could be added there only by editing/adding a Sequence (untested). **[E]** contents.
3. **`ParticleEvent_Arena501_GM`** — GM-mode only; no fog pkfx placed. **[E]**
4. **ADefs trigger fields** — ruled out: **zero** fog pkfx hash matches across 465,488 parsed trigger hashes and the full aligned-u64 byte sweep. **[E-scan]** (§11.1)
5. **Entrance editor data (`Entrances/`)** — zero particle references of any kind. **[E]** (§10.1)
6. **`2Kptcllist.jsfb` → `Particle\Event\<id>.jtable` / `Particle\Create\<id>.jtable`** — the likely home of Create-a-superstar/entrance-editor particle assignments; **not present in the extract**; unverifiable. **[E]** absence / **[I]** role.

**In-match (non-entrance) fog during Waves testing:** catalogue registration tested **negative** for in-match visibility on 627 (fogpreload mounted twice in stable play; no fog observed — **[O]**); the 26 Crown Jewel laser scene slots **do not spawn in a normal match** (**[O]**); the fixed-position `GameObjects.jsfb` route (12 placements retargeted to blue fog in `Waves-200.cak`) is **unresolved, not rejected** — no fog observed in reviewed play, cause unknown (spawn gate vs culling vs distance) (**[O]** + §14).

---

## 10. Entrances, CreateShow, and the entrance editor

### 10.1 `Entrances/` — zero particle references **[E]** (`CODE-REVIEW-2026-11-04\entrances-jsfb-full-read.md`)

All 3 `.jsfb` under `Entrances\` were fully traversed (max vector entries raised to 2080 for `EntranceListData.jsfb`):

| File | Size | Identifier | Tables | Particle/pyro/fog/laser refs |
|---|---:|---|---:|---|
| `EntranceListData.jsfb` | 416,144 B | `Entr` | 29,366 | **none** — no string refs, no raw-ASCII hits |
| `VictoryListData.jsfb` | — | `Entr` | — | **none** |
| `SuperStarTronSetup.jsfb` | — | `Entr` | — | **none** |

"Any particle/pyro/fog/laser behaviour for these entrances is therefore **not encoded as readable name refs in these files**." (report's own conclusion) **[E]**
`VictoryListData.jsfb` / `SuperStarTronSetup.jsfb` likewise contain no particle/pyro/fog/laser/smoke/spark/beam/trail/glow/light/effect strings. **[E]**

### 10.2 `Cutscene/Sequences/*.jsfb` — the only entrance-side files that name particles, by **string path** **[E]** (`CODE-REVIEW-2026-11-04\cutscene-jsfb-full-read.md` lines 13591–13613; bytes re-verified 2026-11-05)

`Cutscene/` has **12,342** JSFBs; **8** files under `Sequences/` reference `.pkfx` by **ASCII string path** (not by hash):

| File | Size | Strings referencing `.pkfx` |
|---|---:|---|
| `Sequences/RheaFireworks.jsfb` | 768 | `Particle/Popcorn/Game/Particles/Superstar/0406/vfx_0406_fireworks_center.pkfx` (×4) + `Play_sfx_pyro_RheaRipley_406` |
| `Sequences/RingFireworkSmall.jsfb` | 800 | `.../Interactive_Entrances/vfx_ring_firework_sm.pkfx` ×3 + `Play_sfx_ENT_InteractiveRing_pyro_01` |
| `Sequences/RingFireworkMedium.jsfb` | 816 | `.../vfx_ring_firework_med.pkfx` ×3 + `Play_sfx_ENT_InteractiveRing_pyro_02` |
| `Sequences/RingFireworkLarge.jsfb` | 820 | `.../vfx_ring_firework_lg.pkfx` ×4 + `Play_sfx_ENT_InteractiveRing_pyro_03` |
| `Sequences/StageFireworkSmall.jsfb` | 856 | `.../vfx_stage_firework_sm.pkfx` ×3 + `vfx_fireworks_single_stand.pkfx` ×4 + `Play_sfx_ENT_InteractiveStage_pyro_01` |
| `Sequences/StageFireworkMedium.jsfb` | 876 | `.../vfx_stage_firework_med.pkfx` ×3 + `vfx_fireworks_single_stand.pkfx` ×4 + `Play_sfx_ENT_InteractiveStage_pyro_02` |
| `Sequences/StageFireworkLarge.jsfb` | 856 | `.../vfx_stage_firework_lg.pkfx` ×4 + `vfx_fireworks_single_stand.pkfx` ×4 + `Play_sfx_ENT_InteractiveStage_pyro_03` |
| `Sequences/StageFlames.jsfb` | 1,824 | `vfx_fireworks_single_stand.pkfx` ×8 + `Superstar/0107/SFire01.pkfx` ×8 + `Play_Pyro_Kane_Corner_79`, `Play_sfx_ENT107_Kane_pyro_1` |

All referenced pkfx **exist in the extract** (verified on disk 2026-11-05, e.g. `Particle/Popcorn/Game/Particles/gamePlay/wwe26_gamePlay/Interactive_Entrances/vfx_ring_firework_lg.pkfx`, `.../Superstar/0107/SFire01.pkfx`). `Sequences/LaserDemoSequence.jsfb` (228 B) has an `obs=laser` flag but **no strings**. The other `Sequences/*.jsfb` (AnimFace/AnimHeel/Taunt*/SimpleTaunt/LightShow) contain no pkfx references. **[E]**

**[X] Contradiction:** earlier documents (PARTICLE-MAP.md §6.1, PARTICLE-SYSTEM.md §1.1, PYRO-TRIGGERS.md) claimed Cutscene had **0** pkfx references — those passes scanned for u64 LE hashes. These 8 files carry the reference as a **string**, so hash-scans see nothing. Cite the 2026-11-05 full-read + byte re-verification as authoritative. **[E]**

These are **interactive entrance pyro sequences** (Kane, Rhea Ripley, ring/stage interactive pyro). Whether/how the entrance editor UI assigns them is not visible in data; the assignment mechanism is not extractable from the files. **[E]** contents / **[I]** role.

### 10.3 `CreateShow/` — zero particle references **[E]** (`createshow-jsfb-full-read.md`)

All 33 files parsed (`truncated=false`); raw-byte keyword scan (particle, pyro, fog, laser, smoke, spark, fire, explosion, beam, flare, glow, dust, confetti, strobe, light, effect, fx, trail, burst, flash, haze, mist, ray, gobo, sparkle): **no token occurs in any file**. Only `spark`, in 4 files (`CopyrightData.jsfb`, `MatchUpScreenAsset.jsfb`, `NameplateData.jsfb`, `ReplayData.jsfb`) — nameplate-theme labels (`30020_spark` / `MatchUp_orgSpark_2K19`), unrelated. **[E]**

---

## 11. Verified zero-match scans (exhaustive)

### 11.1 ADefs — 8,449 files, **zero** particle trigger hashes **[E-scan]** (`adefs-particle-scan.md`)

| Metric | Value |
|---|---|
| `.adefs` files enumerated | **8,449 / 8,449** (all found, all decoded, all swept) |
| Wrappers valid | 8,449 / 8,449 (`_rev` v6, `czis` == len − 24, all Oodle-compressed; 0 zlib members) |
| Decompressed | 40,959,471 B → 371,575,352 B; **0 decode failures** |
| Trigger hashes examined | **465,488** (452,948 default-parse across 8,276 parseable files + 12,540 supplementary `{type6Width4:true}` across the 171 type-6 files) |
| Files with ANY particle pkfx hash match | **None** — 0 for the 660-dictionary set and the 667 dictionary∪catalog set |
| Fog-related matches | **None** — the fog subset (16 pkfx, same 16 in both sets) matched nowhere |
| Parseable / unparseable | 8,276 / 173 (default grammar). After supplementary pass: **8,447 / 8,449** parsed; **2** unparseable — both still byte-swept clean: `AnimSystem/wwe/wwe.adefs` (expanded **131,497,953 B**, exceeds `parsePayload`'s 64 MiB cap; not corruption) and `Animation/CaeAdvanced/1016040.adefs` (`Expected girt at 23744, found "bKN|"`; under separate investigation) |
| Raw aligned-u64 census | the earlier whole-extract raw census (`wwe2k26-particle-map-20261104/adefs-particle-ref-scan.json`, 2026-11-05 01:04 ET) swept every 4-byte-aligned u64 in all 8,449 decoded payloads against the same 667 targets — also **0 references** |
| Interpretation | If ADefs reference effects at all, they do so through a non-trigger channel (non-trigger event payload / command arguments, or external JSFB/registry bindings), **not** through trigger hashes. The "ADefs trigger hash → pkfx path hash" hypothesis is ruled out. **[E]** |

Scan tooling: `animation\tools\adefs-payload.js` (`parsePayload`), `adefs-container.js` / `adefs-file.js`, Oodle via `umbrella-app\app\tools\cak-helper\AuroraCakHelper.exe` + `C:\SteamLibrary\steamapps\common\WWE 2K26\oo2core_9_win64.dll`; hash set `remaining-files-particle-hashes-667.json`; dictionary SHA-256 `25ccb0488cc7ca77840f48f66aaec8392fe7c6aee6f14ad56826b27beb4a103c`; installed catalog `wwe2k26-particle-map-20261104\installed-particle-assets-catalog-v2.json` SHA-256 `df79998fd981fbf6060a92ecd848d4a9f9e8eb7a8cc46d199c90869274e81e14`. **[E]**

The **667 = 660 + 7** precision: `cak-known-paths.json` filtered to `.pkfx` yields **660** unique hashes (393,413 total entries); the 667 figure is the union with **7 installed-catalog-only 2K26 DLC pkfx**: `3ecff1284faec8c9` (vfx_SF_energyball_blast), `9475bce62792bbf9` (vfx_SF_energyball_loop), `851ca0c0aa3ab79a` (vfx_SF_Psycho_Crusher_sprks), `e7b2572be2d8f290` (vfx_SF_Psycho_Crusher), `6615aa92bb0cd43d` (vfx_SF_Shoryuken_Lingering), `85c75e6c936a5d7b` (vfx_SF_Shoryuken), `63efbebfcc89d3bb` (vfx_SF_spiralArrow). Both sets checked; identical result. **[E]**

Note: an earlier first-pass tool (`adefs-particle-scan.js`) did not decompress and reported all-8,449 "parse failures" against un-inflated wrappers; its counts are superseded and must not be cited. **[E]**

### 11.2 Remaining file types — 119,447 files, **zero** matches **[E-scan]** (`remaining-files-particle-scan.md`)

Scan: read-only byte scan of the extract; **all 39 requested file types, 119,447 files, 52,302,504,531 bytes (48.71 GiB)**, searched as 8-byte little-endian sequences for all **667** hashes. **No file contains any of the 667 particle `.pkfx` path hashes. 0 read errors; nothing skipped or sampled.** Scanner: C# Aho-Corasick byte automaton (`remaining-files-particle-scan.ps1`), validated on a synthetic fixture before the run. Scan time 1,412.5 s. Target list `remaining-files-particle-hashes-667.json` SHA-256 `530c43296caf53132348b5e63c3eb416d76f5740c19aaebb4243e89a96f8d66e`; result JSON SHA-256 `c459d54a36e22a39110b886b33d62efb1d210183e4f2c3af1001fdbaf2c6e31c`. **[E]**

Per-extension totals (all zero matches):

| Extension | Files | Bytes | | Extension | Files | Bytes |
|---|---:|---:|---|---|---:|---:|
| .clips | 8,917 | 4,325,827,256 | | .speedtree | 52 | 69,225,176 |
| .jmtl | 30,978 | 5,689,408 | | .ywa | 27 | 12,306,324 |
| .mtls | 24,360 | 16,041,472 | | .morphregiondata | 24 | 642,320 |
| .mskinfo | 23,734 | 2,278,464 | | .tbl | 22 | 6,600 |
| .mcd | 23,254 | 45,204,434,644 | | .adb2 | 22 | 6,501,320 |
| .ycl | 3,660 | 1,225,077,968 | | .sdb | 12 | 52,223,159 |
| .hkt | 1,986 | 39,961,500 | | .pkma | 11 | 46,882 |
| .bdy | 594 | 5,931,504 | | .db | 7 | 163,964 |
| .idx | 594 | 991,766 | | .cbin | 6 | 42,422,792 |
| .mfc | 562 | 2,029,236 | | .alembic | 4 | 77,964,640 |
| .ysh | 165 | 34,492,128 | | .hpl | 3 | 348 |
| .txt | 160 | 5,440,889 | | .pkri | 3 | 202,991 |
| .inst | 99 | 14,810,708 | | .pkvf | 3 | 1,056,948 |
| .fntpck | 94 | 782,670,844 | | .bngt | 2 | 1,068,692 |
| .slug | 81 | 319,111,600 | | .casglobal | 2 | 47,613,644 |
| | | | | + .json/.midb/.tdb/.shc/.audioquery/.jsnd/.iff/.ini/.pkmm (1 each) | | |
| **TOTAL** | **119,447** | **52,302,504,531** | | | | |

What this does **not** show: it does not rule out references via big-endian byte order, 4-byte truncated hashes, name strings instead of hashes, or indirection tables; and it says nothing about file types not in the list (e.g. `.jsfb`, `.adefs`, `.golm`, textures), which were covered by separate scans (`.jsfb` §12; `.adefs` §11.1; textures not scanned). **[E]**

### 11.3 Character/weapon/other hash scans **[E]**

- Byte scan of all **23,310** JSFBs for `J_Wrist` → **4 files** (the four AnimSystem skeletons). **[E]**
- Scan of all **40,664** `.jsfb/.clips/.adefs` for the 8-byte FNV hashes of `J_Wrist_R`, `J_Wrist_L`, `J_MiddleF0_R`, `J_Root` → **0 hits**. **[E]**
- Scan of all 667 `.pkfx` for bone names → only `spry_bone_pos_offset` (2 effects; §2.3). **[E]**
- Byte scan of 8,911 `.clips` and 8,449 `.adefs` for `particle|vfx_|PKFX` → one false positive in 8 MB of binary noise. **[E]**
- `Blood` byte scan across 23,310 JSFBs → only cutscene titles with team name "Bloodline", the HUD file, GM/audio data. **[E]**

---

## 12. Every other area — scan results

### 12.1 Arena (1,966 files) **[E]** (`arena-jsfb-full-read.md`)

Identifier counts: `Aren` 626, `Game` 1,146, `IBLP` 174, `yStP` 13, `LiDa` 2, `Data` 1, `Rule` 1, `Slop` 1, `Spec` 1, `Volu` 1. **"Files with keyword observations (0)"** — because references are u64 hashes (see §4.0). The v2 brute-force pass found the 501 records in 36 files. **[E]**

### 12.2 Gameplay (14 files) **[E]** (`gameplay-jsfb-full-read.md`)

No string references to particle/pyro/fog/laser/sweat/blood anywhere (case-insensitive, strings + raw ASCII). `fire` appears only in descriptive text (FiremanCarry, RingOfFire sfx). `GameplayData.jsfb` hit the 10,000-table inspection cap (truncated). The sweat wiring lives in `ROOT.f27` as u64 hashes (§3.4), invisible to string scans. **[E]**

### 12.3 UI (2,422 files) **[E]** (`ui-jsfb-full-read.md`)

- **0** literal `.pkfx` strings in any UI file. **[E-scan]** (grep over the full read)
- ~559 particle-ish keyword hits — all are **UI animation container names** (`EdgeFog`, `FogFXAnim`, `vfx\Fog`, `RotFog`, `ConfirmationFXContainer\Fog01`, `FTUEModal_Fog_AnimStates.jsfb`, `HUD_FX_Blood*` etc.), i.e. UI FX/animation assets, **not** PopcornFX references. **[E]**
- The 8 UI "edges" counted in the wiring table (§1.4) are graph-edge counts from the v1 graph reader, not pkfx path references; UI contains no `.pkfx` references. **[E]**

### 12.4 Features (2,320 files) **[E]** (`features-jsfb-full-read.md`)

"**No file in the Features tree references particle, pyro, fog or laser in any form detectable by byte scan, filename scan, or validated-string analysis.**" Raw-byte substring scan (raw + UTF-16LE + filenames): **0 hits**. Closest signals are unrelated (e.g. "fire" in descriptive text). **[E]**

### 12.5 LightShow (1,251 files) **[E]** (`lightshow-jsfb-full-read.md`)

Keyword scan (`particle|pyro|fog|laser|smoke|ember|flame|fire|spark|glow|beam|strobe|haze|mist|explod|burst|lens|flare|gobo|corona|volumetric|bloom|shaft`): **Zero hits in all 1,251 files.** LightShow is pure light/fixture choreography data with no effect asset references. **[E]**

### 12.6 Orion (258 files) **[E]** (`orion-jsfb-full-read.md`)

- Totals: 258 files, 194,490 tables, 21,378 u64 fields, 1,030 inspect strings.
- Textual particle/pyro/fog/laser references appear only in `Worlds/Overworld_26/Ring_Of_Anarchy/Ring_Of_Anarchy_Environment.jsfb` (`col_Fire_Lrg`, `Anarchy Bonfire Audio Emitter`, `Play_sfx_anarchy_bonfire_lp`, `Stop_sfx_anarchy_bonfire_lp`) and `Ring_Of_Anarchy_Lights.jsfb` (`Play_sfx_anarchy_light_spark`) — names/sfx, not pkfx references. **[E]**
- Orion environment scene files reference pkfx by u64 hash using the **same in-world object record format as arena scenes**: **545 pyro-set edges / 19 effects** — 6 in `Orion/OrionRootTable.jsfb` (offsets 184…312: `vfx_2k26_fire_palettes`, `vfx_2k26_fireDead_palettes`, `vfx_2k26_fireStart_palettes`, `vfx_2k26_matchFlame_palettes`, `vfx_wwe26_fireExtinguisher_palettes`, `vfx_wwe26_fireExtinguisherSecondary_palettes`) + 539 in `Orion/Worlds/*`. Per-effect counts (PYRO-TRIGGERS.md §B.2): `vfx_orion_candle` 380, `vfx_env_smk_2k26` 59, `vfx_orion_fireflys` 37, `vfx_orion_flame_sml` 20, `vfx_orion_medTorch` 17, `vfx_orion_fireplace` 6, `vfx_car_smoke_2k26_vertical_sm` 6, `vfx_sparks_light_2k26` 4, `vfx_sparks_falloff_light_2k26` 4, `vfx_orion_car_fire` 2, `vfx_sparks_light_side_2k26` 2, plus 7 × 1 (`vfx_orion_car_fire_big`, `vfx_2k26_fire_palettes`, `vfx_2k26_fireDead_palettes`, `vfx_2k26_fireStart_palettes`, `vfx_2k26_matchFlame_palettes`, `vfx_wwe26_fireExtinguisher_palettes`, `vfx_wwe26_fireExtinguisherSecondary_palettes`, `vfx_orion_fireflies_small`). The v1 graph reader's "33" for Orion = unique (file,effect) pairs; actual edge occurrences = 545. **[E-scan]** (v2 `pyro-edges.json` / `pyro-inventory.json`)

### 12.7 Global (27 files) **[E]** (`global-jsfb-full-read.md`)

- `GlobalRootTable.jsfb` — see §3.1 (contains `0xA685A857ED289A32` = gamejptclconfig; Global full-read confirms the value at candidate list line; offset 1032 from PARTICLE-MAP.md). 26 of 27 files: observations `(none)`; one file has `LF_Glow` / `LF_GlowStrong` strings (light fixture names, not particles). **[E]**

### 12.8 CAS (131 files, 17,302,368 B) **[E]** (`cas-jsfb-full-read.md`)

Every unique string in every file (1,580 total) scanned case-insensitively for `particle`, `pyro`, `fog`, `laser`, `smoke`, `spark`, `fire`, `trail`, `aura`, `glow`, `pkfx` → **zero hits**; raw bytes also scanned as ASCII → **zero hits**. `GRP_blacklight` in `PartMaterialData.jsfb` / `SuperstarHairMaterialData.jsfb` is a blacklight material grouping, unrelated. `Defaults\*SuperstarArchetypes.jsfb` carry base64-like mask strings (seat/slot masks), not particles. **[E]**

### 12.9 Characters (13 files) **[E]** (`characters-jsfb-full-read.md`)

No references to particle/pyro/fog/laser/smoke/spark/fire/trail/aura/glow anywhere. The only textual strings are hair-parameter names (CharacterHairSettings) and wrinkle/blendshape names (WrinkleDefinitions). `BloodDecalPlacements.jsfb` / `BloodGroups.jsfb` verified structurally (90 decal entries; 4 groups × 11 + 3). **[E]**

### 12.10 Props (263 files, 255 subdirs) **[E]** (`props-jsfb-full-read.md`)

Identifier counts: `Conf` 255, `Asse` 1, `Brea` 1, `Ladd` 1, `Lice` 1, `RTCS` 1, `Repl` 1, `TagL` 1, `Weap` 1. Files with keyword observations (4): `2816_Bray_Wyatt_Lantern` (fire — `Play_sfx_fire_extinguisher_drop`), `9171_Fiend_Lantern` (fire — same sfx), `9430_Stun_Grenade` (spark — `Play_elec_box_sparks`), `PropsData` (particle, pyro, fog, fire — prop-id strings listed in §9.3). **No PropConfig references a fog pkfx.** The 3 pkfx-referencing props (all verified in v2 edge scan):

| Prop | Edge | Effect |
|---|---|---|
| `Props/2989_HHH_Sledgehammer/2989_PropConfig.jsfb@936` | `table@932 field 3` (u64 `802308BA9D44F24B`) ↔ `vfx_spark_hammer.pkfx` (`4bf2449dba082380`) | sledgehammer impact sparks |
| `Props/4116_Light_Tube/4116_PropConfig.jsfb@960` | urn-ash effect | light-tube debris |
| `Props/9430_Stun_Grenade/9430_PropConfig.jsfb@816` | party-impact effect | stun grenade |

(`2989` is the only one in the pyro set.) **[E]** (PARTICLE-MAP-V2.md §7; PYRO-TRIGGERS.md §B.2; props full-read)

### 12.11 Environment (588 files) **[E]** (`environment-jsfb-full-read.md`)

- `Match_Types/Inferno/Inferno_Match.jsfb` (23,704 B, ident `Game`, 1,342 tables): strings `"..\..\Ring_Center_Target"`, `"..\Ring_Target"`, `"Play_sfx_torch_small_lp"`, `"Volcano_Torch_Emitter"`; u64 candidates include the six inferno pkfx hashes (`187C551541AEC1CB`, `251379CE6B0F7417`, `4D05F9B786D8D88F`, `62A8E8BA232FA449`, `740B8C6C8B714395`, `8BE871225525D8D1`) **plus** five unidentified hashes (`2E448EB3C53BEC17`, `32ACD8E020A2460F`, `7199AB38955A9795`, `82FEB1B6B9A1FA09`, `A868807DAD33CB8F`, `CE8EFAE88EB40768`). **[E]**
- `ParticleSet/ParticleSet_322.jsfb`, `ParticleSet_950.jsfb` (144 B, ident `Part`, 4 tables each): u64 candidate `0x4AF4C46FDE70C1E0` (water drip) — "path keyword match". **[E]**
- Everything else (201 PostProcess files, 200 ArenaDefs, …): observations "none". **[E]**

### 12.12 Cutscene (12,342 files) **[E]** (`cutscene-jsfb-full-read.md`)

8 files name pkfx by string (§10.2); the other 12,334 contain none (0 `.pkfx` byte matches outside `Sequences/`; the file is 16.8 MB of per-file entries). **[E]**

### 12.13 Remaining jsfb (896 files) **[E]** (`remaining-jsfb-full-read.md`)

Scope: every `*.jsfb` under `Root\` except the 14 covered areas. Files parsed 895, failed 0, protected/skipped 1. Keyword scan (`particle, pyro, fog, laser, smoke, spark, fire, trail, aura, glow, pkfx`) in resolved strings **and** raw ASCII: **no real hits** — the 882 particle-ish lines are all "no particle/…" observation lines. Identifier distribution recorded (`Game` 98, `Pede` 77, `Mach` 75, `Logo` 60, `Ques` 45, …). **[E]**

### 12.14 `.clips`, `.adefs`, `.mcd` and other binary types **[E-scan]**

See §11.1 (ADefs) and §11.2 (remaining types incl. `.clips` 8,917 / 4.33 GB, `.mcd` 23,254 / 45.2 GB). No particle pkfx hash appears in any of them. Note: `.mcd` mesh blobs were never ruled out as carriers of *other* kinds of references (e.g. truncated hashes) — only the 667 full-u64 targets were scanned. **[E]**

---

## 13. What is NOT possible from the data (explicit gaps)

| # | Gap | Why | Single probe that answers it |
|---|---|---|---|
| 1 | **Slot id → bone/transform map** (`Particle/Superstar` ids 1…511) | no bone names in any particle file; only the skeleton files name bones | Load a character with a distinctive slot effect and log the world transform the spawner passes for each slot id (one hook on the slot spawner). |
| 2 | **Whether `FlamingFists` is attached to hands, and to which bone** | name + HUD icon + PartyMode context only; no bone field | Trigger the PartyMode FlamingFists buff and log the effect instance's parent/attach node. |
| 3 | **`Particle/Create/*` and `Particle/Event/*` jtable contents** | not extracted; `2Kptcllist` only lists GUIDs | Open the CAK and extract `Particle/Create/*.jtable`, `Particle/Event/*.jtable`. |
| 4 | **What loads `2Kptcllist.jsfb`** | 0 inbound references | Runtime module list / file-open trace for that path. |
| 5 | **Meaning of `GameplayGroup.ROOT.f28`** (55.0, 90/110/120, 11 ramps, 10 regions) | no strings/labels | Correlate heat/stamina with `g_sweatiness`/`g_liquidLevel` values in a match. |
| 6 | **Colour source for arena blood decals** | `BloodDecalArray` is BC4; no material references it | Inspect the decal pass constant buffer / shader `g_bloodParam` at runtime. |
| 7 | **Whether `vfx_wwe22_sweat` is body-attached or world-spawned** | `GameObjects` positions are a straight line, not a body | Watch a sweating wrestler: are droplets spawned at the body surface or at fixed world points? |
| 8 | **pkfx attribute value layout** (which float is `Diffuse.Color`) | no type tags / no PopcornFX 2.19 editor | Author one 1-float change in the PopcornFX editor and diff the pkfx bytes. |
| 9 | **`.mcd` mesh references** (could a mesh embed a pkfx hash?) | 43.1+ GiB of `.mcd` — only the 667 hashes were scanned, and meshes were in scope of §11.2 (0 hits); but 4-byte truncated hashes were not tested | Targeted scan of the 19 particle meshes (12.4 MB) for hashes/strings. |
| 10 | **Exact trigger conditions for blood/sweat** | engine logic, not data | Match test: measure `g_bruise*`, `g_liquidLevel`, `g_sweatiness` over damage/stamina. |
| 11 | **Which scene records are live in a match** (and the meaning of u8) | no phase/state/enable field; u8 correlates with effect family | Flip u8 at `T+7` on one 627 laser; load a normal match. (**Owner-tested 2026-11-03: crashed at the versus→arena transition — the byte is a record-variant field, not an enable.** §14) |
| 12 | **Meaning of `group.f0` / `group.f2`** | 32-bit ids, no names | Dump the scene-graph object at runtime. |
| 13 | **Prop event that spawns `vfx_spark_hammer`** | code-side | Trigger a sledgehammer throw and log the spawn. |
| 14 | **`EnvironmentBlood.ysh` decal colour** (same as #6) | mask-only texture | Runtime constant-buffer inspection. |

**No claim in this document is final until the corresponding probe is run.** Everything above is what the shipped bytes say; runtime behaviour (attachment, thresholds, colour) is inferred where the data is silent. **[E]** for absence, **[I]** for the rest.

### 13.1 What a clean-room tool would need (if insertion is required) **[E]**

- **Scene writer** for ident `Game`: locate the enclosing container of the 26/501-slot arrays, find the count word (not yet identified), grow it, shift the tail, repair every uoffset/vtable that crosses the insertion point — the algorithm `jsfb-append-lib.js` already implements for vectors (`spliceAppend` + `applyShiftRepair` + `verifyRefs`).
- **ParticleEvent writer**: the schema is fully known; a writer only needs to clone a block/frame and append a `Placement` (u32 tag, `EffectRef` u64, transform 3×f32) then fix the parent vector count.
- Either way, the only missing piece is *container discovery*, not layout knowledge.
- **Byte-safe (same-size) edits**: replace one effect (8-byte u64), change an f32 param (4 bytes), flip u8 (1 byte — proven crash, §14). **Adding a new effect object to a scene is not byte-safe** (vector growth + offset repair). **[E]** (188/860/Crown Jewel longest zero runs 75–83 B, none adjacent to the effect vectors)

---

## 14. In-game observations relevant to particles (owner-observed)

From `docs\private\aug26\WAVES-FOG-HANDOFF-20261104.md` (2026-11-03/04, America/New_York). These are **[O]** owner-observed, not data-derived:

- **Catalogue registration tested negative for in-match visibility on 627.** `Waves-fogpreload.cak` (Waves-200 + exactly one payload: `Particle\gamejptclconfig.jsfb`, 26,304 B, sha-256 `982CDDCEAF6BC0A43FD2BE3D4F9E2B2EA3A0B8A8DDD686FDEC410756B2C004C4`; diff vs stock = 32 bytes: four catalogue entries at offsets **4368 / 4512 / 4656 / 4800** (144-byte stride) where stock LE `789d235fac32eff0` (`vfx_wwe25_urnAsh.pkfx`, FNV verified, dictionary key `0xf0ef32ac5f239d78`) was replaced with LE `fc96dd60175f16e1` (blue fog `e1165f1760dd96fc`)) mounted twice in stable play; **no fog observed**. (Hashes as recorded in the handoff; not re-verified by this document.) **[O]**
- **Laser scene-slot swap (26 laser→fog)** — slots don't spawn in match (loaded fine, no fog). **Rejected route.** **[O]**
- **T+7 record byte = 1** — world-load crash (versus→arena transition). The byte is a record-variant field, not an enable. **Rejected route.** **[O]** (crash 21:00/21:03 runs; WER not recorded; video proved versus→desktop)
- **Fixed-position route (12 `GameObjects.jsfb` world placements retargeted to blue fog, in `Waves-200.cak`)** — STANDING, not rejected; never produced visible fog in reviewed play; cause unresolved (spawn gate vs culling vs distance). **[O]**
- **Blue fog asset hash**: `e1165f1760dd96fc`, LE bytes `FC 96 DD 60 17 5F 16 E1`. Alternate: `vfx_wwe25_fog_90_opaque`. **[E]**
- **Waves-200.cak**: pool floor textures + arena-200 clone + Cartman thumbnails + 26 floor laser→fog slots + 12 GameObjects sweat→fog retargets + 4 unreferenced `ParticleEvent_Arena627*.jsfb` (all four identical, 5 fog placements each; referenced by NOTHING — proven 0 inbound refs). Mounted, played, **no fog**. sha-256 `581AFE06692E09B298D52627A36E1E4DCC9DE4DB8A41FB15A7D518204B6D88FC` (not in manifest). **[O]**
- **Character-attached fog (superstar-slot idea)** — OWNER-KILLED (raised 3×, rejected 3×): fog would trail the wrestler instead of sitting at ringside. **Do not re-propose.** **[O]**
- **Texture DDS swaps inside `Particle/Popcorn/Game/Textures/**`** with non-matching pitch/caps → mount rejection. **[O]**
- **NoticeOverlay plugin** — crash cause; keep disabled. **[O]**

The fog goal remains **INCOMPLETE** — no owner-observed in-match fog on Waves as of the handoff. Two residual branches (runtime spawner plugin; possibly A1-informed) require explicit owner authorization before any further spend. **[O]**

---

## 15. Verification facts appendix (scans, counts, hashes)

| # | Item | Value | Source |
|---|---|---|---|
| V1 | Extract root | `D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root` (v116, 317,813 files, ~289 GiB) | KNOWLEDGE-AUDIT.md; SCENE-OBJECTS.md |
| V2 | Hash dictionary | `C:\nt100-codebasemain\umbrella-app\app\data\cak-known-paths.json`; SHA-256 `25ccb0488cc7ca77840f48f66aaec8392fe7c6aee6f14ad56826b27beb4a103c`; 393,413 keys; 660 `.pkfx` | adefs-particle-scan.md |
| V3 | Installed particle catalog | `C:\nt100-codebasemain\animation\workflows\wwe2k26-particle-map-20261104\installed-particle-assets-catalog-v2.json`; SHA-256 `df79998fd981fbf6060a92ecd848d4a9f9e8eb7a8cc46d199c90869274e81e14` | adefs-particle-scan.md |
| V4 | Particle tree census | 2,084 files / 1,198,500,090 B; `.jsfb` 1,056; `.pkfx` 667 (60,894,012 B); `.dds` 313; `.mcd` 19; `.pkma` 11; `.mtls` 11; `.pkri` 3; `.pkvf` 3; `.pkmm` 1 | PARTICLE-MAP.md §1.1 |
| V5 | 667 pkfx ↔ 667 sibling Effe manifests | exact basename match, 667/667 | PARTICLE-MAP.md §1; particle-jsfb-full-read.md |
| V6 | pkfx signature | `0xCA000B11` / version `0x01071302` / 667/667 | PARTICLE-MAP.md §2.3 |
| V7 | Effe manifest | size `32 + 8n`, n = 0…22 (mode 8); 667/667 rootOffset=20, ident `Effe` | PARTICLE-MAP.md §2.2 |
| V8 | Dependency census | `.dds` 3,823 · `.pkma` 1,073 · `.mcd` 28 · `.mtls` 12 · `.pkvf` 2 · `.pkmm` 1 · unresolved 74 | PARTICLE-MAP.md §2.2 |
| V9 | pkfx user attributes | 222 of 667 declare `CParticleAttributeDeclaration` | PARTICLE-MAP.md §2.3 |
| V10 | Texture hash rule | 4,939 edges: 2,588 `.tex` / 1,235 `.dds` / 1,116 non-DDS / 0 mismatches | PARTICLE-MAP.md §2.1 (`verify-hash-rule.js`) |
| V11 | `.pkfx` hash coverage | `cak-known-paths.json`: 660 `.pkfx`; union with 7 catalog-only DLC = **667** | adefs-particle-scan.md §0 |
| V12 | ADefs scan | 8,449 files; 452,948 + 12,540 = **465,488** trigger hashes; **0 matches**; fog subset 16 → 0; 2 files byte-swept clean (`AnimSystem/wwe/wwe.adefs` 131,497,953 B > 64 MiB cap; `Animation/CaeAdvanced/1016040.adefs`) | adefs-particle-scan.md |
| V13 | Remaining-types scan | 39 extensions, **119,447 files**, **52,302,504,531 B**, **0 matches**, 0 read errors; scanner SHA-256 `0199db6cb440d98aae1944223692d125b25b144378076d25c1e57b722db89499`; result JSON SHA-256 `c459d54a36e22a39110b886b33d62efb1d210183e4f2c3af1001fdbaf2c6e31c`; target list SHA-256 `530c43296caf53132348b5e63c3eb416d76f5740c19aaebb4243e89a96f8d66e` | remaining-files-particle-scan.md |
| V14 | Arena scene scan | 1,966 `.jsfb` brute-scanned with all 667 re-hashed pkfx → **exactly 501 hits** (same as dictionary scan); 36 files; 22 effects; 54 (file,effect) pairs; 12 variants; 2 files unreferenced by any ArenaDefinition | SCENE-OBJECTS.md; PARTICLE-MAP-V2.md |
| V15 | JSFB scans (full-read files, 2026-11-04/05) | UI 2,422 (0 `.pkfx` strings) · Features 2,320 (0) · LightShow 1,251 (0) · CAS 131 (0) · Remaining 896 (895 parsed, 0) · Gameplay 14 (0) · Entrances 3 (0) · CreateShow 33 (0) · Characters 13 (0) · Arena 1,966 (0 keyword obs; refs are hashes) · Environment 588 (ParticleSet ×2, path keyword) · Orion 258 (text refs only) · Global 27 (GlobalRootTable contains gpc hash) · Props 263 (3 pkfx props) · Cutscene 12,342 (**8 string-path pkfx refs in Sequences**) | `CODE-REVIEW-2026-11-04\*-jsfb-full-read.md` |
| V16 | `2Kptcllist.jsfb` | 28,216 B, ident `Part`, 353 tables / 352 strings; f0=1 (`gamejptclconfig.jtable`), f1=183 Superstar, f2=153 Create, f3=15 Event; **0 inbound refs in 23,325 JSFBs**; 0 `.jtable` files in extract; 183 Superstar jtable ids overlap only 113 of 347 per-char jsfb ids | PARTICLE-MAP.md §3.6; particle-jsfb-full-read.md |
| V17 | `gamejptclconfig.jsfb` | 26,304 B, ident `Part`, 1,219 tables; 168 entries (f0), 42 groups (f1), f2→`GameObjects.jsfb` (`bbaa286602540e73` @32); 137 pkfx refs / **38 distinct**; ids 532–555 carry u32 objectHash in `f4` (24 entries, 12+12); 138 pkfx hash occurrences; 7 dict-missing DLC hashes (ids 562–567, 569) → `2k26DLC/vfx_SF_*.pkfx`; loaded via `GlobalRootTable.f29.f60` @1032 (`a685a857ed289a32`) | PARTICLE-MAP.md §3.2; particle-jsfb-full-read.md; global-jsfb-full-read.md |
| V18 | `GameObjects.jsfb` | 4,512 B, ident `Game`, 253 tables; 28 placements; 12 sweat + 16 sweat_Heavy; x −1000…−770 step 10, y −10, z −800; tag `0x3A`; first 24 object hashes match gpc 532–555 | PARTICLE-MAP.md §3.3; particle-jsfb-full-read.md |
| V19 | `GMModeRootTable.jsfb` | 320 B, ident `GMMo`, 3 tables; byte 312 = `47 A4 95 6E 52 04 D9 11` (LE `11d904526e95a447`) → `ParticleEvent_Arena501_GM.jsfb`; f0 pair = `MyGM_Screens.jsfb` + event; f1 = 25 file hashes | PARTICLE-SYSTEM.md §3; PARTICLE-MAP.md §3.1 |
| V20 | `ParticleEvent_Arena501_GM.jsfb` | 2,112 B, ident `Part`, 92 tables; 3 blocks (`0xB8CC12D7`/`0x6802B1FC`/`0xFC239BCF`; 5/5/30 s); 25 placements; 4 distinct pkfx (hashes in §3.7) | PARTICLE-SYSTEM.md §2; particle-jsfb-full-read.md |
| V21 | ArenaData field 103 | only 4/200 arenas: 320, 322, 965 → `ParticleSet_322.jsfb`; 950 → `ParticleSet_950.jsfb`; 627 absent. `ParticleSet_322` ≡ `ParticleSet_950` (byte-identical, 144 B); water drip `4af4c46fde70c1e0` @byte 120; floats @72/76/80 = −238.857/−578/−1776.8 | PARTICLE-MAP.md §6.2 |
| V22 | CharacterMapping.jsfb | 931 records, 689 distinct u16 ids, 100…1917; 234 of 347 Superstar ids absent; 9510 highest jtable id | PARTICLE-MAP.md §4.1 |
| V23 | Superstar files | 383 files (347 numeric + 35 variants + 1 nested `0337/GameObjects.jsfb`); schema §5.2; 4,480 effect refs, 0 unresolved; slot ids 1…511 sparse; duplicates in only 3 files; entry counts 0…152 | PARTICLE-MAP.md §4; particle-jsfb-full-read.md |
| V24 | Fog edges in Superstar lists | 12 edges with exact offsets (§9.2); fog assets 16 (§9.1) | pyro-inventory.json refs; adefs-particle-scan.md §4 |
| V25 | Interactive entrance Sequences | 8 files under `Cutscene/Sequences/` reference `.pkfx` by **string path**; all referenced pkfx exist in extract; re-verified at byte level 2026-11-05 | cutscene-jsfb-full-read.md; this document |
| V26 | `Arena/Commonness/Floor/00176_Crown_Jewel_2025/floor.jsfb` | 211,712 B, ident `Game`, 11,160 tables; 26 laser records (18 V03 + 8 V07); hash offsets listed in §4.6; sole referrer `ArenaDefinition_00627.jsfb` | PARTICLE-MAP-V2.md; SCENE-OBJECTS.md |
| V27 | Blue fog | `vfx_wwe26_fog_hovering_blue.pkfx` = `e1165f1760dd96fc`; LE `FC 96 DD 60 17 5F 16 E1` | WAVES-FOG-HANDOFF §3; PARTICLE-MAP.md §8c |
| V28 | `Waves-fogpreload.cak` | 1,302,644 B; sha-256 `55F3CAC520BE980D7A9628A3889C2D95C17C272FA5FF9EA02C021F722658B25D`; sole payload `Particle\gamejptclconfig.jsfb` (sha-256 `982CDDCEAF6BC0A43FD2BE3D4F9E2B2EA3A0B8A8DDD686FDEC410756B2C004C4`); 32-byte diff vs stock (4 catalogue entries @4368/4512/4656/4800, 144-byte stride, urnAsh→blue fog) | WAVES-FOG-HANDOFF §2/§3 |
| V29 | Catalogue test result | in-match fog on 627: **not observed** (owner) | WAVES-FOG-HANDOFF §5/§9 |
| V30 | `AnimSystem` skeletons | 4 files contain all `J_*` names (73 names in `skel_male_std`); only files in the extract with `J_Wrist` | PARTICLE-MAP.md §4.3/4.4 |
| V31 | Full `.jsfb` corpus decode (2026-11-07) | **23,295** files in `D:\forge-files\tmp-full-v116-extract-fast`; **23,294 decoded**, 0 decode errors, 1 excluded (`Hide/HideCtrlData.hidelink.jsfb`). 22,707 capped decode + 587 over-200 KB (555 complete, 32 at the 200,000-table cap) + unlimited/streaming re-decode of the cap-limited set | `animation\workflows\forge-v116-jsfb-decode-20261106\FINDINGS-LEDGER-20261107.md` §1 |
| V32 | Streaming decoder equivalence | `inspect-jsfb-graph-unlimited.js` vs the original reader, same file, recursive deep-equal incl. key sets: **true** (4,999 tables) | `validate_unlimited_decoder.js` run 2026-11-07 |
| V33 | SDB pyro-label reference scan | 212 `ENG.sdb` records matched by keyword; corpus-wide scan of all decoded files: **0 references to any `RAMP/STAGE/RING/CORNER PYRO NN`** label; only movie/UI/audio/entrance-name/logistics header uses (§19.2) | `results\sdb-pyro-labels.json`, `results\crossref-pyro-full.json` |

---

## 16. Corrections and contradictions between documents (honesty section)

| # | Earlier claim | Corrected / current fact | Sources |
|---|---|---|---|
| 1 | "`Cutscene/` has 12,342 JSFBs; 0 pkfx references" | **8** `Cutscene/Sequences/*.jsfb` reference `.pkfx` **by string path** (§10.2). Hash-scans missed them; string scans of the full-read + byte re-verification (2026-11-05) found them. All referenced pkfx exist in the extract. | `cutscene-jsfb-full-read.md`; this document |
| 2 | "Arena→pkfx: 54 unique edges" / "54 pkfx edges" | **54 is the number of distinct (file, effect) pairs. Actual record occurrences: 501** (graph reader de-duplicated identical (from,to) pairs). | PARTICLE-MAP-V2.md §7 |
| 3 | "Arena scene hit is a 20/24-byte record `[u32 20\|24][u32 12\|16][u64 pkfx][u32 0]`; all 26 Crown Jewel slots follow it exactly" | It is a JSFB **table** with a vtable after the data; **12 variants, 20–32 B**. Crown Jewel's 26 records = **18 × V03 + 8 × V07**; no record body is 20 B. The leading pair are serializer length words, not record/payload semantics. | PARTICLE-MAP-V2.md §2/§7 |
| 4 | "Prefix pair is size/payload" | sizeA/sizeB are arithmetic consequences of table layout (`sizeB = os − rel(sizeB)`; `sizeA = os−4` iff u8 declared); they carry no trigger information. | PARTICLE-MAP-V2.md §2 |
| 5 | "`00000100` is part of the record" | **No** — it is a u16 field of the *next* table. | PARTICLE-MAP-V2.md §2.1/§7 |
| 6 | "`Props: 3 edges`" | Confirmed exactly 3 across 253 `*_PropConfig.jsfb`: `2989@936` (`vfx_spark_hammer`), `4116@960` (urn ash), `9430@816` (party impact). Only 2989 is in the pyro set. | PARTICLE-MAP-V2.md §7 |
| 7 | "PartyModefx: 18 effects" | Confirmed: 14 vector entries + 4 extra hashes at offsets 32/40/48/56. | PARTICLE-MAP-V2.md §7 |
| 8 | "`gamejptclconfig`: 31 edges / 8 effects" (PARTICLE-MAP-V2.md §5) vs "6 effects / 31 edges" (PYRO-TRIGGERS.md §B.5, and the exact edge list §B.2) | The exact edge list accounts for **6 effects / 31 edges** (fireball_trail 8, spark_searchLight 8, fireball_notrail 8, spark_hammer 4, table_fire 2, laser_test 1). The "8 effects" wording in V2 §5 is inconsistent with its own detail tables; use **6/31**. | PYRO-TRIGGERS.md §B.2/§B.5 vs PARTICLE-MAP-V2.md §5 |
| 9 | "`Particle/Superstar/<id>.jsfb` — 382 files" vs "383" | 383 files on disk (347 numeric + 35 named variants + 1 nested); 382 parse as slot lists (the nested one is `0337/GameObjects.jsfb`, a different schema). | PARTICLE-MAP.md §1.2; verified directory census |
| 10 | "2Kptcllist has 0 inbound references in 23,325 JSFBs" vs "23,310 JSFBs" (same docs, different sections) | Both numbers were recorded at different times/scopes; either way the conclusion (0 inbound) is unchanged. | PARTICLE-MAP.md §0/§3.6/§4.3 |
| 11 | Prior `PARTICLE-SYSTEM.md`: "Wrapper is tiny (56–96 B), 5 × u64" | Wrapper is `Effe` with a **variable** count: **0–22** u64 deps (mode 8); 667 of 668 are exactly `32 + 8n` bytes. The "5" was one file. | PARTICLE-MAP.md §0 |
| 12 | Prior report: "`GameObjects.jsfb` resolves 2 effects" | Confirmed: 28 placements, 12 × `vfx_wwe22_sweat`, 16 × `vfx_wwe22_sweat_Heavy`. | PARTICLE-MAP.md §0/§3.3 |
| 13 | Prior report: "ArenaData field 103 is a ParticleSet hash; 320/322/950/965 have it" | Confirmed, and **965 also points at `ParticleSet_322`** (not its own). Only **4 of 200** arenas have field 103. | PARTICLE-MAP.md §0/§6.2 |
| 14 | "No `.jtable` exists in the extract" | Confirmed; also `2Kptcllist` has **0 inbound references** in 23,325 JSFBs. | PARTICLE-MAP.md §0 |
| 15 | "FNV-1a-64 lowercased path hash verified" | True for `.jsfb`/`.pkfx`/`.pkma`/`.mcd`. **Textures are mixed**: 2,588 `.tex` vs 1,235 `.dds` vs 1,116 other; never recompute a hash for an existing asset — copy the dictionary key. | PARTICLE-MAP.md §0/§2.1 |
| 16 | "Cutscene/0, Entrances/0, CreateShow/0 pkfx references" (hash-scan based) | Entrances/CreateShow: still **0** (string scans also clean). Cutscene: **8 string-path refs** (see #1). | entrances/createshow/cutscene full-reads |
| 17 | PA: "T+7 byte is the enable flag" (implied by earlier Waves builds) | Owner-tested: **world-load crash**; the byte is a record-variant field. Rejected. | WAVES-FOG-HANDOFF §5/§6 |
| 18 | "Laser scene slots are inert in a match" vs "no data field proves it" | Data proves no enable field exists (§4.2); owner-observed play proves the 26 Crown Jewel lasers produced **no visible effect** in a match (and their swap to fog produced none either). Both statements stand; neither is contradicted. | SCENE-OBJECTS.md; WAVES-FOG-HANDOFF §5/§6 |
| 19 | Two machine inventories disagree on scope | `v2/pyro-inventory.json` = all **594** keyword-or-name matches (477 `pathHit` + 117 `poolHit`); its `refs` array = **4,119** edge records. `v2/pyro-edges.json` = the **477 `pathHit`** subset with per-effect edge classes — this is what `PYRO-TRIGGERS.md` §B.2/B.3/B.5 totals are computed from (2,719 Superstar edges / 341 files; 500 scene edges / 21 effects; 545 Orion edges / 19 effects; 31 gpc edges / 6 effects; 25 GM edges / 4 effects; 12 Inferno edges / 6 effects; 1 prop edge / 1 effect; 1 PartyModefx edge / 1 effect; 1 `Test.jsfb` edge — sums to 3,835; the remaining 284 of the 4,119 belong to the 117 poolHit-only effects). Cite `pyro-edges.json` for the pyro subset; cite `pyro-inventory.json` for raw scan coverage. | v2/pyro-inventory.json; v2/pyro-edges.json; gen-pyro-md.js |
| 20 | "Entrance `296` maps to `CHARLOTTE FLAIR 2`, so the pyro/entrance label join is established" (earlier worker note, 2026-11-06) | **It is a name join, not a pyro join.** `EntranceListData` `table@262904` is `f0=296, f2=751290311` where `751290311` is the `ENG.sdb` record `"CHARLOTTE FLAIR 2"`; the owner-supplied semantic decode shows `entrance_templates` = `wrestler_id, entrance_name_sdb, hide_id, entrance_id, title_entrance_id, double_champion_ent_id, mitb_entrance_id, music_index_id, movie_wrestler_id, light_show, entrance_type` — **no pyro or particle field**. `298`/`1066873907` is the same structure for `"CHARLOTTE FLAIR 1"`. See §19.2. | 2026-11-07 full-corpus pass; `FINDINGS-LEDGER-20261107.md` §4 |
| 21 | "`Particle\Create\<id>.jtable` (153 slots 5001–5153) is the CAE pyro assignment" | Not demonstrated. `2Kptcllist` does list those 153 Create names, but **no `.jtable` file exists in either extract** (0 hits in `tmp-full-v116-extract-fast` and in the v116 `Root`), and no entrance-side table references 5001–5153: the only 10 hits in `EntranceListData` are `f0` cutscene ids whose rows carry `f8 = 1141034915` = `"CUTSCENE %d"`. Storage of the chosen CAE pyro option remains unknown. See §19.3. | 2026-11-07 |

---

## 17. Quick answers

| Question | Answer |
|---|---|
| Where is the particle event? | `Particle/Popcorn/Event/ParticleEvent_Arena501_GM.jsfb` (2,112 B, ident `Part`) |
| How many pkfx does it use? | 4 distinct, 25 placement records |
| Who references it? | `GMMode/GMModeRootTable.jsfb` byte 312, hash `11d904526e95a447` — and nothing else |
| Is it name-loaded? | No evidence; all loading is by 64-bit path hash |
| Mode suffixes in data | `_GM` only |
| Fully decoded particle formats | `ParticleEvent_*.jsfb`, `ParticleSet_*.jsfb` (same placement shape), `2Kptcllist.jsfb` (strings only) |
| Existing tools | `aurora-formats/particle-set.js` (read-only, `ParticleSet` only); no `ParticleEvent` tool |
| Blue fog asset | `Particle/Popcorn/Game/Particles/gamePlay/vfx_wwe26_fog_hovering_blue.pkfx` = `e1165f1760dd96fc` |
| Where is fog referenced in-match relevant data? | Only `Particle/Superstar/<id>.jsfb` slot lists (12 edges, §9.2) + GM event (no fog) + Sequences (no fog) — **nowhere else** |
| Does blood spawn particles? | **No.** Five mechanisms, all non-particle (§7) |
| How does sweat work? | Skin shader sheen (BC4/BC5 masks) **and** droplet particles via `GameplayGroup.ROOT.f27` (§6) |
| Are arena lasers match-triggered? | No data enable field; owner-observed: inert in match (§14) |
| Can fog be added to an entrance from data alone? | Only via superstar slot lists (blind slotId→bone) or a new/edited interactive Sequence (untested) — the entrance editor's own data has **zero** particle refs (§10.1) |
| What is definitively **not** possible from data? | slotId→bone mapping; jtable contents; `2Kptcllist` loader; pkfx attribute layout; a proven scene-record enable flag (§13) |
| Are the CAE pyro dropdown labels in a data table? | **No.** The labels (`RAMP/STAGE/RING/CORNER PYRO NN`) exist only as `ENG.sdb` localization records; no decoded file references any of them (§19.2) |
| Where is the chosen CAE pyro option stored? | **Not found in any decoded table.** `EntranceListData` entrance templates are `wrestler_id / entrance_id / variant ids / music / movie / light_show` — no pyro field (§19.3) |
| Do `CHARLOTTE FLAIR 1/2` prove an entrance→pyro join? | **No** — they are the entrance's *name* labels (`f2 = 751290311` / `1066873907`) on rows whose id is 296 / 298 (§19.3) |
| Does `Particle\Create\5001…5153.jtable` hold the pyro choices? | Unknown; **no `.jtable` file exists** in either extract, and no table references those ids (§19.4) |
| Which files name particle assets by string, corpus-wide? | Exactly **9**: `Particle/Popcorn/Common/effects` + the 8 `Cutscene/Sequences/*` interactive-entrance sequences (§19.5) |
| Was the whole `.jsfb` corpus actually decoded? | **23,294 of 23,295** — the single exclusion is `Hide/HideCtrlData.hidelink.jsfb`, never touched (§19.1) |

---

## 18. Primary sources (all paths absolute)

**Scan reports / full reads (this consolidation's inputs):**
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\particle-jsfb-full-read.md` (1,056 Particle `.jsfb`)
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\pkfx-strings-full-read.md` (667 `.pkfx` string extraction, 93,810 strings)
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\adefs-particle-scan.md` (+ `-result.json`, `-type6-supplement.json`, `-unparseable-list.md`)
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\remaining-files-particle-scan.md` (+ `.ps1`, hashes JSON, result JSON, size-survey CSV)
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\arena-jsfb-full-read.md` (1,966 files)
- `C:\nt100-codebasemain\CODE-REVIEW-2026-11-04\gameplay-jsfb-full-read.md` (14) · `props-jsfb-full-read.md` (263) · `environment-jsfb-full-read.md` (588) · `orion-jsfb-full-read.md` (258) · `global-jsfb-full-read.md` (27) · `characters-jsfb-full-read.md` (13) · `ui-jsfb-full-read.md` (2,422) · `features-jsfb-full-read.md` (2,320) · `lightshow-jsfb-full-read.md` (1,251) · `cas-jsfb-full-read.md` (131) · `cutscene-jsfb-full-read.md` (12,342) · `remaining-jsfb-full-read.md` (896) · `entrances-jsfb-full-read.md` (3) · `createshow-jsfb-full-read.md` (33)

**Deep-dive analyses (authoritative for method and offsets):**
- `C:\nt100-codebasemain\docs\private\aug26\waves-fog-complete-handoff\02-game-system-map\PARTICLE-SYSTEM.md`
- `C:\nt100-codebasemain\docs\private\aug26\waves-fog-complete-handoff\01-particle-system\PARTICLE-MAP.md` / `PARTICLE-MAP-V2.md` / `PYRO-TRIGGERS.md` / `SCENE-OBJECTS.md` / `RECIPES.md` / `KNOWLEDGE-AUDIT.md`
- Machine data: `C:\nt100-codebasemain\.local\particle-system\{PARTICLE-MAP.json, PARTICLE-MAP-V2.json, v2\pyro-inventory.json, v2\pyro-edges.json, v2\records2.json, v2\arena-map.json, v2\arena-scene-hits.json, v2\gpc-entries.json}`

**Handoff / session logs (owner-observed results):**
- `C:\nt100-codebasemain\docs\private\aug26\WAVES-FOG-HANDOFF-20261104.md`
- `C:\nt100-codebasemain\docs\private\aug26\waves-fog-complete-handoff\` (00-MASTER … 08-historical-sessions-review; evidence frames under `06-evidence-frames\`)

**Tools:** `C:\nt100-codebasemain\animation\tools\{inspect-jsfb-graph.js, adefs-payload.js, adefs-container.js, adefs-file.js, aurora-formats\particle-set.js, aurora-formats\mtls.js, aurora-formats\dds-meta.js}`; `C:\nt100-codebasemain\.local\game-system-map\` readers; `C:\Users\dgran\AppData\Local\Temp\opencode\particle\` (common.js, jsfb-lite.js, …); `C:\nt100-codebasemain\animation\workflows\wwe2k26-particle-map-20261104\`

---

## 19. Full-corpus verification pass — 2026-11-07

**Why this section exists:** §1–§18 were built from targeted full-reads (specific trees, capped
vector scans). On 2026-11-06/07 the *entire* `.jsfb` corpus was decoded with no table cap, so
every claim below is now a corpus-wide result rather than a per-tree scan.

### 19.1 Coverage and method

| Item | Value |
|---|---|
| Corpus | `D:\forge-files\tmp-full-v116-extract-fast` (B extract) |
| `.jsfb` files | **23,295** |
| Decoded | **23,294** — 22,707 with the capped fast decoder + 587 over-200 KB (555 complete, 32 at the 200,000-table cap) + unlimited re-decode of the cap-limited set |
| Excluded by standing rule | **1** — `Hide/HideCtrlData.hidelink.jsfb` (never touched) |
| Decoder | `animation\tools\inspect-jsfb-graph-fast.js`; cap-free retries use the streaming `inspect-jsfb-graph-unlimited.js` |
| Validation | streaming decoder output is structurally identical (recursive deep-equal incl. key sets) to the original reader at equal caps — 4,999-table fixture `Arena/Commonness/Ceiling_Lighting/Classic/Ceiling_Lighting_Dim_Lighting.jsfb`, **match true** |
| Outputs | `animation\workflows\forge-v116-jsfb-decode-20261106\outputs\{part-01…part-10, slow, slow-full}`; ledger `FINDINGS-LEDGER-20261107.md` |

Two hard limits were hit and solved (they are V8/runtime limits, not truncation):

- `Invalid string length` — a single pretty-printed JSON document exceeding V8's maximum
  string length (~512 MB). Fixed by streaming one table at a time to disk.
- `Map maximum size exceeded` — unbounded offset caches exceeding the engine Map limit. Fixed
  by bounding each cache at 2,000,000 entries.

### 19.2 The CAE pyro labels are localized names only

`Sdb/ENG.sdb` holds **212** records matching `pyro|firework|fireball|smoke|smk|fog|laser|flame|spark|torch|candle`
(`results/sdb-pyro-labels.json`). Grouped:

| Family | Count | Numbers present |
|---|---:|---|
| `STAGE PYRO` | 43 | 1–42 (+ the unnumbered base) |
| `RING PYRO` | 19 | 1–18 (+ base) |
| `RAMP PYRO` | 17 | 1–17 |
| `CORNER PYRO` | 11 | 1–11 |
| `SPARKLE` | 27 | 1–25 (+ `Sparkle n` duplicates) |
| `FIREBALL RAMP PYRO` / `FIREBALL STAGE PYRO` | 2 / 2 | 1–2 each |
| `ALPHA SMOKE/SPARKLE/FIREWORKS/FLAMES` | 4/3/1/1 | — |
| `RAMP/STAGE/RING SMOKE <colour>`, `ALL SMOKE <colour>` | 12 | white/red/blue/purple |
| `KANE NO PYRO`, `PYROMANIAC`, `ADVANCED/BASIC PYROTECHNICS`, `FIREWORKS CUSTOM STAGE`, `(DEBUG) FIREWORKS/FIREWORKS (HIGH/MEDIUM/LOW)`, `ELIMINATION CHAMBER FOG` | 9 | — |
| narrative / UI strings that merely contain the words | ~60 | commentary lines, MyRise text, `PYRO EFFECTS`/`FOG EFFECTS` logistics headers |

Corpus-wide reference scan of **all** those ids against **all** decoded files:

| Referencing file | Labels resolved |
|---|---|
| `Movies/MovieDataTable`, `Movies/MovieRegistry` | `ALPHA FIREWORKS`, `ALPHA FLAMES`, `ALPHA SMOKE 1–4`, `ALPHA SPARKLE 1–3`, `SPARKLE 1–25`, `SPARK`, `THROUGH THE FLAMES` |
| `Entrances/EntranceListData` | `LASER`, `LASERBEARD`, `SMOKE`, `SMOKED`, `SPARKS`, `THE RED FLAME`, `CHARLOTTE FLAIR 1/2` — **all name tokens**, see below |
| `Cutscene/CutsceneNoRegistry` | `CHARLOTTE FLAIR 1/2` (cutscene registry name rows) |
| `CreateShow/ShowLoadMenuAssetData` + 4 sibling menu-asset files | `SPARKLE 1–25`, `SPARK` |
| `UI/Screens/**` | `FIREBALL`, `FOG` (icon names) |
| `Audio/AudioCASSoundIds` | `LASER`, `LASERBEARD`, `SMOKE`, `SMOKED`, `SPARKS` (sound ids) |
| `GMMode/Logistics/LogisticsAssetData` | `PYRO EFFECTS`, `FOG EFFECTS` (headers) |
| `Roster/CharProfileTable`, `AI/.../CharAI_TopNode` | `THE RED FLAME`, `@SparkAndFlame`, `@redflame_lucha`, `FIREBALL` (nicknames/handles) |

**No decoded file references any `RAMP/STAGE/RING/CORNER PYRO NN` record.** The CAE dropdown
list is therefore constructed engine/UI-side from localization, not from a data table.

Two label families need care when reading this table:

- `SPARKLE 1–25` are **Create-a-Show theme names**, not effects: `CreateShow/ShowLoadMenuAssetData`
  resolves them alongside `80s 1`, `CLASSICAL 1`, `TRADITIONAL 1`, `CANDIES 1`, `SPACE 7`,
  `FUTURISTIC 1` (313 SDB texts total).
- The `ALPHA *` family appears in `Movies/MovieDataTable` / `MovieRegistry`, i.e. movie titles.

So “a pyro-ish word resolves in a data table” does not imply a particle binding. The only
pyro-labelled records that resolve anywhere are names (entrances, movies, show themes, audio).

### 19.3 `CHARLOTTE FLAIR 1/2` are entrance names, not pyro

Exact tables (full decode, untruncated):

```
EntranceListData.jsfb  table@262904   f0=296  f1=2888587635  f2=751290311 ("CHARLOTTE FLAIR 2")  f7=296
EntranceListData.jsfb  table@262872   f0=298  f2=1066873907 ("CHARLOTTE FLAIR 1")                f7=298
```

Owner-supplied semantic decode (`C:\Users\dgran\Downloads\EntranceListData.json`) gives the row
schema: `entrance_templates.data` = **754** entries of
`wrestler_id, entrance_name_sdb, hide_id, entrance_id, title_entrance_id,
double_champion_ent_id, mitb_entrance_id, music_index_id, movie_wrestler_id,
light_show{4 groups × 6 lights}, entrance_type`.

**There is no pyro, particle or effect field.** The file's other sections are name-token
dictionaries: 7,464 of its `u32` values resolve as `ENG.sdb` records and read as first/last
names (`AARON`, `ABBOTT`, `ACE`, …). So a pyro-ish *label* appearing here says nothing about a
pyro *binding*.

### 19.4 `2Kptcllist.jsfb`, and why `.jtable` is not the missing link

28,216 B, ident `Part`, 353 tables / 352 strings. Root vectors:

| Field | Entries | Names |
|---|---:|---|
| f0 | 1 | `Particle\gamejptclconfig.jtable` |
| f1 | 183 | `Particle\Superstar\<id>.jtable` |
| f2 | 153 | `Particle\Create\<id>.jtable` — ids **5001…5153** |
| f3 | 15 | `Particle\Event\<id>.jtable` — **3015, 3385, 3391, 3401, 3410, 3430, 3435, 3475, 3520, 3525, 3850, 3865, 3870, 3945, 3950** |

`.jtable` exists as a file **nowhere**: recursive scan of both
`D:\forge-files\tmp-full-v116-extract-fast` and the v116 `Root` returned **0** files. The
entries are virtual/routing names. And `EntranceListData` contains no 5001–5153 slot reference:
the 10 numeric matches are cutscene ids (`f8 = 1141034915` = `"CUTSCENE %d"`). So the
"Create jtable = stored CAE pyro choice" idea is **not supported by the data**, only the
existence of the names is.

### 19.5 String-level naming, whole corpus

| Pattern | Files | Where |
|---|---:|---|
| `pkfx` (any case) | **9** | `Particle/Popcorn/Common/effects` + the 8 `Cutscene/Sequences/*.jsfb` |
| `.jtable` | **1** | `Particle/2Kptcllist` |
| `jptcl` | **2** | `2Kptcllist`, `gamejptclconfig` |
| `ParticleEvent` | **1** | `Particle/Popcorn/Event/ParticleEvent_Arena501_GM` |
| `Particle\` | **1,054** | all under `Particle/` (Effe manifests + Superstar slot lists) |

Outside `Particle/` itself, the eight interactive-entrance sequences are still the **only**
string-path particle references in the game — the §10.2 finding now holds corpus-wide, not just
for the previously read trees.

### 19.6 Consequence for the "where does entrance pyro come from?" question

The data gives three linkable layers — effect package (`pkfx` + `Effe`), catalogue
(`gamejptclconfig`), and trigger sources (arena/Orion scene records, Superstar slot lists,
GameplayGroup/PartyModefx/Inferno, 3 props, GM event, 8 interactive sequences) — and it gives
**no layer that binds an entrance (or a CAE pyro option) to an effect**. Anything that claims a
specific entrance's pyro is recoverable from the shipped data is unsupported. The remaining
candidate channels are the engine/executable mapping and the unshipped `.jtable` routing, both
of which require runtime observation, not files.

---

## 20. In-match particles: the match-type layer — 2026-11-07

This closes the biggest remaining question — *does the engine run particles during a match at
all, and what turns them on?* Answer: **yes, and the switch is the match type.**

### 20.1 The binding table

`Arena/Match_types/ArenaMatchData.jsfb` (720 B, ident `Rule`, 27 tables) maps each match type to
its assets:

```
row table:  f0 = mesh/template (.tbl / .mcd)     f1 = collision (.ycl)     f2 = environment (.jsfb)
```

Rows present (resolved through the hash dictionary):

| Match type row | f2 environment file |
|---|---|
| Inferno | `Environment/Match_Types/Inferno/Inferno_Match.jsfb` |
| Underground | `Arena/Match_types/Underground/Underground.jsfb` |
| Chamber | `Arena/Match_types/Chamber/Chamber.jsfb` |
| Chamber_New | `Arena/Match_types/Chamber_New/ChamberDark.jsfb` |
| Cage (4 variants) | `Arena/Match_types/Cage/Cage.jsfb` |
| WarGames | `Arena/Match_types/Cage/Wargames.jsfb` |
| Ladder (11 variants) | `Arena/Match_types/Ladder/*.tbl` (no f2) |
| Cell (3 variants) | `Arena/Match_types/cell*.tbl` (no f2) |

This is the **only** place a match type is bound to an environment/effect set. There is no
enable flag on arena scene records (§4.2); the match type decides which file is live.

### 20.2 Inferno — the only match type that carries particles **[E]**

Scanning every file referenced by `ArenaMatchData.f2` for resolved `.pkfx` hashes:

| Environment file | PKFX found |
|---|---:|
| `Environment/Match_Types/Inferno/Inferno_Match.jsfb` | **6 (2 placements each)** |
| `Arena/Match_types/Underground/Underground.jsfb` | 0 |
| `Arena/Match_types/Chamber/Chamber.jsfb` | 0 |
| `Arena/Match_types/Chamber_New/ChamberDark.jsfb` | 0 |
| `Arena/Match_types/Cage/Cage.jsfb` | 0 |
| `Arena/Match_types/Cage/Wargames.jsfb` | 0 |

`Inferno_Match.jsfb` — 23,704 B, ident `Game`, 1,342 tables, not truncated — contains:

| Kind | Asset | Refs |
|---|---|---:|
| loop flames | `vfx_wwe26_infernoMatch_X.pkfx`, `..._Z.pkfx` | 2 each |
| ignition burst | `vfx_wwe26_infernoFlareUp_X.pkfx`, `..._Z.pkfx` | 2 each |
| extinguish | `vfx_wwe26_infernoOff_X.pkfx`, `..._Z.pkfx` | 2 each |
| physical tray | `Arena/Parts/Inferno_Flame_Tray/Inferno_Flame_Tray.mcd` (+ `.mtls`, `Materials/...jmtl`) | **8 trays** |
| ring mat | `Arena/Commonness/Ring_Mat/Black/Ring_Mat.mtls` | 1 |
| light jitter | `Curves/Jitter_Light_01.jsfb` | **32** |
| heat post-process | `Gameplay/MatchTypes/Inferno/PostProcess_Inferno.jsfb` | 1 |

Attach-point strings in the same file: `..\..\Ring_Center_Target` (8×), `..\Ring_Target` (4×),
`Volcano_Torch_Emitter` (8×), plus `Play_sfx_torch_small_lp` (8×) for the torch loop.

So the flame setup is: 8 physical trays around the ring, each with a looping flame emitter, a
flare-up burst and an off/extinguish event, driven by 32 jittering lights and one heat
post-process. The three-state naming (`Match` loop / `FlareUp` / `Off`) is the ignition
lifecycle, and it is data, not inference.

**Why this matters for the fog work:** this is a proven, shipped example of particles running
*continuously during a match*, selected by match type. The earlier fog attempts targeted the
global catalogue (`gamejptclconfig`) and arena scene slots — neither is the match-type layer.
That is a new, untested route: a match-type environment file that carries a looping effect on a
ring/target anchor. It is untested, not endorsed: it has never been run in-game.

### 20.3 Correction: the “five unidentified” Inferno hashes

§12.11 previously listed five unidentified hashes. Re-resolved 2026-11-07 against
`cak-known-paths.json`:

| Hash | Now identified as |
|---|---|
| `2E448EB3C53BEC17` | `Arena/Commonness/Ring_Mat/Black/Ring_Mat.mtls` |
| `32ACD8E020A2460F` | `Arena/Parts/Inferno_Flame_Tray/Materials/Inferno_Flame_Tray.jmtl` |
| `CE8EFAE88EB40768` | `Curves/Jitter_Light_01.jsfb` |
| `7199AB38955A9795` | `Gameplay/MatchTypes/Inferno/PostProcess_Inferno.jsfb` |
| `82FEB1B6B9A1FA09` | `Arena/Parts/Inferno_Flame_Tray/Inferno_Flame_Tray.mcd` |
| `A868807DAD33CB8F` | still unresolved |

### 20.4 The global catalogue is a *gameplay* registry, not an entrance pyro list

Full extraction of `gamejptclconfig.jsfb` (`results/effect-catalogue.json`): 165 entries,
136 with a resolvable `.pkfx`, **36 distinct effects**, plus 24 entries that carry an object
hash instead of a path (ids 532–555, the `GameObjects` sweat placements) and 5 catalogue-only
DLC hashes.

| Effect group | Examples |
|---|---|
| gameplay | `vfx_spark_hammer`, `vfx_spark_searchLight`, `vfx_car_broke_glass`, `vfx_red_mist`, `vfx_table_fire`, `vfx_wwe25_urnAsh`, `vfx_fireball_trail/notrail`, venom ×3, spit, salt throw, apple spit, cam flash, light-tube debris, `vfx_glow_loop` |
| story/DLC | `2k25_dlc4_*` (teleport in/out, stun, electronic body p2–p5), `2k26DLC/vfx_SF_energyball_generation`, `vfx_wwe26_electricThunder` |
| PartyMode | `StiffBlow_Impact`, `StunGrenadeImpact` |
| debug/env | `Test/debug_axis`, `Env/vfx_env_water_drip`, `vfx_wwe26_secondWind` |

**There is no ring/ramp/stage/corner pyro, no firework and no fog in the catalogue.** So the
catalogue cannot be the entrance-pyro list either; entrance effects are per-character (§20.5).

### 20.5 Where entrance effects actually live — slot lists with a global slot space

Full aggregation of all **382** parsed `Particle/Superstar/*.jsfb` lists
(`results/superstar-slot-map.json`):

| Metric | Value |
|---|---:|
| files parsed | 382 (0 failures) |
| effect references | 4,241 |
| distinct slot ids | **154** |
| slot id ranges | **1–151 contiguous**, plus **500**, **510**, **511** |
| most used slots | 1 (273 files), 2 (198), 3 (168), 4 (163), 5 (139) |

Entry schema: `f1` = slot id, `f3.f0` = u64 pkfx path hash, `f0` = an opaque nested parameter
block, `f2` = a small integer. The slot ids being a **contiguous global range (1–151)** rather
than per-character numbering means the slot space is one shared emitter table; a character's
file is a partial assignment over it. The engine, not the data, knows where slot *n* is.

Worked example — `Particle/Superstar/0107.jsfb` (Kane), 20 entries:

| Slots | Effect | Reads as |
|---|---|---|
| 1 | `Superstar/0876/876_ringPyro_2k26.pkfx` | ring pyro |
| 2–8 | `Superstar/0876/876_ringPyro_2k26.pkfx` | ring pyro ring-wide |
| 10–13 | `Superstar/0348/vfx_0348_SFire01.pkfx` | stage fire |
| 14–21 | `Superstar/VFX_RTCS_Emitter_stnd_geo/vfx_fireworks_single_stand.pkfx` | stand emitters |

Family totals across all 382 files: other 1,670 · fireworks/stand template 1,526 ·
fire/pyro 504 · smoke/fog 340 · stage fire 150 · ring pyro 23 · spark 15 · ramp 11 · laser 2.
(The large “fireworks/stand” figure is the shared `vfx_fireworks_single_stand` emitter template,
not 1,526 distinct fireworks.)

### 20.6 The entrance-editor UI *is* present, and it is only a layout

`UI/Projects/2K23_Create/2K23_CreateAnEntrance.jsfb` — 102.5 KB, ident `Scre`, 108 tables — is
the Create-An-Entrance screen. Full read: 49 non-empty strings, all widget paths
(`ContentContainer_Advanced\TimelineContainer\...`, `Create_TLCell01…`, `Timeline_SubTrackList`,
`OptionsListContainer`, `Lighting_Pallete`), **no pyro/firework label, no particle reference, no
resolved `ENG.sdb` text** (1 unique SDB hit, not a pyro term).

Also confirmed: `UI/Projects/` contains `CAE`, `CAC`, `CAA`, `CAS`, `common_create`,
`2K21_CREATE`, `2K23_Create`, `CreateAShow` — so the absence of a pyro binding is not an
extraction gap for the editor UI. The option list is populated engine-side.

### 20.7 Corrected end-to-end model

| Layer | What it is | How it is selected |
|---|---|---|
| Effect package | `.pkfx` + `Effe` dependency manifest (textures/materials/meshes) | by FNV-1a64 path hash |
| Gameplay catalogue | `gamejptclconfig.jsfb` — 165 entries / 36 distinct gameplay effects | loaded globally via `GlobalRootTable.f29` |
| **Match-type layer** | `ArenaMatchData` → `Environment/Match_Types/<type>/*.jsfb` (Inferno only one with particles) | **match type selection** |
| Arena ambience | in-world scene records (501 records / 22 effects in 36 files) | arena definition |
| Character/entrance | `Particle/Superstar/<id>.jsfb` — slot lists over a global slot space 1–151 (+500/510/511) | character / entrance asset |
| Interactive entrance | 8 `Cutscene/Sequences/*.jsfb`, naming pkfx by string | interactive entrance trigger |
| CAE-authored | `Particle/Create/<id>.jtable` — names listed, files absent | user save / engine |
| Camera/UI/gameplay one-offs | `GameObjects` (sweat), `PartyModefx`, `Props` ×3, GM event | system-specific |

---

## 21. Interactive entrance pyro — the coordinate-bearing layer (2026-11-07)

This is the most actionable layer for entrance work: eight files under `Cutscene/Sequences/`
that name their effects **by string path** and carry **explicit world coordinates and timing**.

### 21.1 What each sequence contains

All eight are 768–1,824 B, ident `Sequ`, 12–32 tables. Structure: one root table
(`f0` = vector of placements, `f1` = effects, `f2` = pkfx path string), then per-placement
tables holding `f0` = pkfx path (string) + `f1,f2,f3` = world X/Y/Z floats, then step tables
with integer step ids and time values, then a sound table holding a `Play_…` string.

| Sequence | Effect | Placements (X, Y, Z) | Sound |
|---|---|---|---|
| `RingFireworkSmall` | `gamePlay/wwe26_gamePlay/Interactive_Entrances/vfx_ring_firework_sm.pkfx` | 4 ring corners: (±29.4, −25, ±29.4) | `Play_sfx_ENT_InteractiveRing_pyro_01` |
| `RingFireworkMedium` | `.../vfx_ring_firework_med.pkfx` | same 4 corners | `..._Ring_pyro_02` |
| `RingFireworkLarge` | `.../vfx_ring_firework_lg.pkfx` | same 4 corners | `..._Ring_pyro_03` |
| `StageFireworkSmall` | `.../vfx_stage_firework_sm.pkfx` + `VFX_RTCS_Emitter_stnd_geo/vfx_fireworks_single_stand.pkfx` | 4: (±30, −0.35, 260) | `..._Stage_pyro_01` + `Play_sfx_pyro_RheaRipley_406` |
| `StageFireworkMedium` | `.../vfx_stage_firework_med.pkfx` + stand emitter | same 4 | `..._Stage_pyro_02` + Rhea sfx |
| `StageFireworkLarge` | `.../vfx_stage_firework_lg.pkfx` + stand emitter | same 4 | `..._Stage_pyro_03` + Rhea sfx |
| `StageFlames` | `Superstar/0107/SFire01.pkfx` + stand emitter | **12**: (±20, ±30, ±40 with/without Y=−0.35, all Z=260) | `Play_sfx_ENT107_Kane_pyro_1`, `Play_Pyro_Kane_Corner_79` ×2 |
| `RheaFireworks` | `Superstar/0406/vfx_0406_fireworks_center.pkfx` | 4: (±15, −5, 288), (±40, −5, 288) | `Play_sfx_pyro_RheaRipley_406`, `Play_sfx_crowds_match_oneshots_short` |
| `LaserDemoSequence` | none | — | — (only an `obs=laser` flag, 228 B) |

Coordinates are world-space and consistent across the ring family (ring corners at ±29.4,
Y=−25) and the stage family (stage at Z=260). `StageFlames` is the widest: six stage columns
× two heights. One placement carries an extra float `f5 = 15` (Ring/Large) and one `f5 = 180`
(Stage/Medium) — the only extra scalar seen; its meaning is not established.

### 21.2 The CAE model, from the game's own text

Two `ENG.sdb` records state the rule set exactly:

| SDB id | Text |
|---:|---|
| `444613762` | “You can only assign fireworks in **two sections** of your custom entrance.” |
| `1898347604` | “A maximum of **2 pyrotechnics fireworks** can be added to a custom entrance.\nSelecting this template will remove all other pyrotechnics effects.\nProceed?” |

That matches the data exactly: two sections = **ring** and **stage**, each with small/medium/
large variants, and “template” = choose one of these sequence setups, which replaces the others.

### 21.3 What this resolves, and what it does not

**Resolved:** the *shape* of the CAE pyro system (2 slots · 2 sections · template replacement),
and the fact that the effect, the coordinates and the sound cue all live in data.

**Not resolved:** the index that the CAE writes when you pick an option. No decoded file
references the sequence names (only the sequences themselves contain them), so the
option-index → sequence mapping is engine-side, and the saved choice is not in the extract
(§19.4: no `.jtable` file exists).

**Practical consequence for entrance work:** these eight files are the only entrance-side
construct that binds an effect, a position and a sound in plain, editable data. Any custom
entrance pyro that must land at a specific place should target this layer rather than the
per-character slot lists (whose positions are engine-side, §20.5).

---

## 22. The placement schema family — how every effect site is written (2026-11-07)

Every particle site in the game is some form of *placement*: an effect reference plus a
transform, with optional timing. Two encodings exist, and knowing which is which is what
separates an editable site from an engine-driven one.

### 22.1 Hash-keyed placements (no positions apart from the transform)

| Site | File | Shape |
|---|---|---|
| Arena ambience | 36 scene files | table with `u64 pkfx` + f32 transform, 12 variants, 20–32 B |
| Orion worlds | `Orion/Worlds/*` | same shape |
| Gameplay | `GameplayGroup`, `PartyModefx`, `MatchTypeGroup`, `Inferno_Match` | `u64 pkfx` + params |
| GM event | `ParticleEvent_Arena501_GM` | block → step → placement (below) |
| Character/entrance | `Particle/Superstar/<id>` | `f1` slot id + `f3.f0` `u64 pkfx` + opaque `f0` block |
| Props | `*_PropConfig.jsfb` | `u64 pkfx` at a fixed offset in the config |

### 22.2 String-keyed placements (positions and sound included)

| Site | File | Shape |
|---|---|---|
| Interactive entrance | `Cutscene/Sequences/*.jsfb` | `f0` = pkfx **path string**, `f1..f3` = X/Y/Z, step ints, `Play_…` sound string |
| Authoring sample | `Particle/Popcorn/Common/effects.jsfb` | 1 placement, `Particles/Basic_Fountain.pkfx` + transform + vectors |

### 22.3 The GM event, fully decoded (`ParticleEvent_Arena501_GM.jsfb`)

2,112 B, ident `Part`, 92 tables. Root `f0` = 3 blocks; each block has a duration (`f2`) and a
step vector (`f1`); each step has a normalized time (`f1` = 0.2 … 1.0) and a placement vector;
each placement is `{effect table, position table}`; the position table is `X, Y, Z` floats.

| Block | Duration | Steps | Placements | Effects | Coordinates |
|---|---:|---:|---:|---|---|
| @1096 | 5 s | 6 | 12 | `fireworks_burst_long_wide_gm.pkfx`, `fireworks_burst_long_gm.pkfx`, `vfx_0144_fireworks_up.pkfx` | X −600…600 (step 100), Y −20…−200, Z 3000 |
| @144 | 5 s | 6 | 12 | same family | X −600…600, Y −20…−200, Z 3000 |
| @36 | 30 s | 1 | 1 | `vfx_gm_spark_curtain.pkfx` | X −1000, Y −1000, Z 3000 |

25 placements total, matching the previously recorded count. The Z = 3000 plane confirms this
is GM-mode staging, not a ring: effects are fired on a large backdrop far from the ring origin.

### 22.4 What “editable” means here

- Editing **hash-keyed** placements is byte-safe as long as the replacement hash has the same
  asset type (8 bytes in, 8 bytes out) — this is what all previous in-place swaps did.
- Adding a placement is not byte-safe: it grows a vector and requires the offset-repair writer
  (`jsfb-append-lib.js`).
- **String-keyed** placements are the friendliest target: the effect is identified by a plain
  path, and the transform and sound are readable values, so a new interactive-entrance effect can
  be authored without inventing a hash.

---

## Next step (owner)

None required to keep this reference accurate. The open items are unchanged and remain owner-gated: (A1/A2) the two unresolved 2026-11-03/04 run endings and any fog seen by eye; (B2) the fixed-position GameObjects route is standing and unresolved; (B3) a runtime spawner plugin requires explicit owner authorization. No further scans or edits are needed for the reference itself; if the owner wants the two unparseable ADefs files (`AnimSystem/wwe/wwe.adefs` — 125 MB expanded, needs a streamed/large-file parser path; `Animation/CaeAdvanced/1016040.adefs` — grammar mismatch) covered semantically, say so and they will be handled specifically.
