# SPEC — `bloodoverhaul-0-15-0-test`

**Author:** W3, 2026-11-09. **Source of every statement:** `BloodOverhaul.asi`
(SHA-256 `078DA457…8B808D`), `BloodOverhaul.ini`, `README.txt`, `mods\blood.cak`.
**Method:** Ghidra 12.2 headless (`export/decompiled.c`, 900 functions) cross-checked with
Capstone disassembly of the RIP-relative reference sites, a static dump of the `.rdata`
descriptor tables, `pefile` for the image facts, `cak-foundry` + the repo's `tdb.js` for the
content pack. Everything below was read out of the binary; nothing was copied into `src/`.
**Cleanroom:** behaviour, formats, offsets and constants only. No strings, resources or code
from the reference are reproduced in our implementation.

---

## 1. Purpose

A cosmetic blood overhaul for WWE 2K26: brighter/longer-lived mat pools, face and body blood
with relief and spread, blood on hands, eyebrows and beard, blood on gear driven by a
user-supplied splatter atlas, and an NBA-2K-style sweat look. It is a **data + shader** mod,
not a memory patcher: it writes simulation parameters into the game's own `EnvBlood` objects
and substitutes character shader code.

## 2. Two modules, one image

| Module | Entry | What it owns |
|---|---|---|
| data | `DllMain` worker thread | INI, anchor resolution, the 25 blood-simulation fields, the bleed-chance tables, hotkeys, dumps |
| DX | export `dxhook_start` | own D3D12 device, 12 vtable hooks, shader substitution, shader-visible heap growth, gear-stain texture |

`dxhook_start` is called by the CakeHook-family host with `(plugin_dir, game_base, game_size)`.

## 3. Hook / anchor set

### 3.1 DX module — D3D12, by vtable pointer swap

No inline detours and no MinHook. `dxhook_start`:

1. waits ≤ 4 s for `mod_menu.dlp` (so its hooks sit *above* the mod menu's),
2. `LoadLibraryA("d3d12.dll")`, `GetProcAddress("D3D12CreateDevice")`, `LoadLibraryA("dxgi.dll")`,
   `GetProcAddress("CreateDXGIFactory2")`, enumerates an adapter, calls
   `D3D12CreateDevice(adapter, 0xB000, IID_ID3D12Device, &dev)`,
3. creates a private device object, copies the device vtable and replaces **12 entries** with
   our stubs (stub RVAs `0x9620 0x97B0 0x9E30 0xA030 0xBA20 0xBD50 0xC6E0 0xC8D0 0xCB50 0xCE20 0xD1C0 0xD320`),
   then swaps the object's vtable pointer,
4. finds the **real** device under a wrapper (ReShade / `mod_menu.dlp`) via
   `D3D12GetInterface` + the device factory, and hooks that too,
5. hooks command-queue and command-list creation, and the command-list `Reset` / `Close` /
   `ExecuteCommandLists` sites (log strings "at Execute" / "after Execute" / "after Reset" /
   "after Close"),
6. wraps `ID3D12Device::GetDesc` so the game believes the shader-visible descriptor heap has
   `HeapExtra` (default 512) more slots than it does; the private slots are used for the
   gear-blood shader/descriptor pairs.

Each stub forwards through one shared re-entrancy-guarded trampoline that re-dispatches to the
original method at the same vtable index (the trampoline reads the original table from the
per-thread map keyed by the object pointer).

The live hook path is **specified, not implemented** in this item: it can only be validated
against a running D3D12 device, and the rules forbid a game launch.

### 3.2 Data module — five game-image anchors

The plugin never patches code. It resolves five **anchors** (globals inside the game image),
reads pointers out of them, and writes into the heap objects they point at.

| Anchor | Known-build RVA | Meaning | Followed as |
|---|---:|---|---|
| `EnvBlood manager` | `0x04A4DB90` | global holding the blood-settings manager pointer | `p = *(void**)(base+RVA)`; 25 float fields at `p+0x15C..0x200`; instance array at `p+0x128`; instance count at `p+0x13C` |
| `EnvBlood vtable` | `0x0426D310` | manager vtable | sanity / dump only |
| `decal table` | `0x04D0A6C0` | pointer to the liquid-decal definition array | `*(void**)(base+RVA)`, entries of `0x38` bytes |
| `decal count` | `0x04D0A6D4` | `u32` entry count | `*(u32*)(base+RVA)` |
| `game data` | `0x04A38590` | global used by the damage system | `q = *(void**)(base+RVA)`; bleed-chance percent tables reached from `q+0x528` |

These are **RVAs**, added to the game module base obtained from `GetModuleHandleW(NULL)`; they are
seeded in `.data` at `0x1FC000..0x1FC02A`. Two independent feature gates follow:
`matBlood = manager && vtable`, `decalColour = manager && decalTable`.

### 3.3 Update-proof fallback: 19 signatures in 5 groups

If the game's `PE.TimeDateStamp` is not `0x6AB5B298`, the plugin sleeps 15 s and scans the
game's `.text`/`.data` (and `.arc`/`.xcode` when asked) for a table of 19 byte signatures:

| Group | Anchor | Signatures |
|---|---|---:|
| 0 | `EnvBlood manager` | 5 |
| 1 | `EnvBlood vtable` | 2 |
| 2 | `decal table` | 5 |
| 3 | `decal count` | 4 |
| 4 | `game data` | 3 |

Each signature is a hex string with `??` wildcards plus the byte offset of a `disp32` operand
(`3` for `48 8B 0D disp32`-style instructions, `2` for `39 1D disp32`). The resolved value is
the standard RIP-relative target `insn + len + disp32`. Firewall rules, all of which we
reproduce:

* **agree-or-reject** — every signature in a group must resolve to the *same* target, otherwise
  the whole group is discarded ("patterns disagree - not used");
* the target must lie inside the module image (`[base, base+SizeOfImage)`), otherwise discarded;
* a discarded anchor sets its dependent feature off; an undiscarded anchor keeps its other
  features running.

### 3.4 Measured against the installed game image (2026-11-09)

`C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` (1,027,510,048 B):
`machine 0x8664`, 22 sections, `SizeOfImage 0x3DC2E000`, image base `0x140000000`,
**`PE.TimeDateStamp = 0x6AD18546`**, i.e. **not** the baked-in `0x6AB5B298`. On this install the
reference therefore takes the pattern path after its 15 s delay.

All 19 signatures match exactly once in the on-disk image (`verify_anchors.py`, evidence folder),
and the resolved RVAs are:

| Group | Signatures | Resolved RVA(s) | Baked RVA | Delta |
|---|---:|---|---:|---:|
| 0 manager | 5/5 agree | `0x4A541C0` | `0x4A4DB90` | `+0x6630` |
| 1 vtable | 2/2 agree | `0x4273750` | `0x426D310` | `+0x6440` |
| 2 decal table | 4 → `0x4D10E40`, 1 → `0x44CE640` | **disagree** | `0x4D0A6C0` | `+0x6780` |
| 3 decal count | 3 → `0x4D10E54`, 1 → `0x44CE654` | **disagree** | `0x4D0A6D4` | `+0x6780` |
| 4 game data | 3/3 agree | `0x41FC410` | `0x4A38590` | `-0x83C180` |

Two facts matter for Aurora:

1. **The baked address table is stale for the installed build.** Every anchor moved, so the
   "known build" fast path is dead and the pattern path is the one in use. A capability that
   only stored RVAs would be broken today.
2. **The decal groups genuinely disagree on this build**: a second table/count pair exists
   `0x842800` lower (`0x44CE640`/`0x44CE654`, `0x14` apart, exactly like the primary pair).
   Under the reference's own strict rule both decal anchors are discarded, i.e. the face-blood
   colour tweak is off on this build. Our matcher reproduces that (fail-closed) and reports both
   observed targets so a human can see which signature disagreed.

## 4. The 25 floor / simulation fields

Object offsets and the vanilla values the plugin expects (the plausibility table at
`.rdata 0x61070/0x610A0`, tolerance = 1 % of the value except `GravityX` = 1e-6):

| # | Offset | Set_/Mult_ name | Vanilla | Tol |
|---:|---:|---|---:|---:|
| 0 | `0x15C` | BlurParamX | 12 | 0.12 |
| 1 | `0x160` | BlurParamY | 2 | 0.02 |
| 2 | `0x164` | BlurParamZ | 2.5 | 0.025 |
| 3 | `0x1A4` | FadeInTimeA | 0.5 | 0.005 |
| 4 | `0x1A8` | FadeInTimeB | 6 | 0.06 |
| 5 | `0x1AC` | FadeInStartAlpha | 0.25 | 0.0025 |
| 6 | `0x1B0` | FadeInMidAlpha | 1 | 0.01 |
| 7 | `0x1B4` | FadeInFinalAlpha | 0.4 | 0.004 |
| 8 | `0x1BC` | SimTimeRandom | 5 | 0.05 |
| 9 | `0x1C0` | SimGravityTimeLimit | 2 | 0.02 |
| 10 | `0x1C4` | SimVelocityTimeLimit | 3 | 0.03 |
| 11 | `0x1C8` | GravityX | 0 | 1e-6 |
| 12 | `0x1CC` | GravityY | 15 | 0.15 |
| 13 | `0x1D0` | SimSpeed | 2 | 0.02 |
| 14 | `0x1D4` | BloodPlacementRadius | 6 | 0.06 |
| 15 | `0x1D8` | BloodPlacementAmount | 0.002 | 2.1e-5 |
| 16 | `0x1DC` | SimVelocityScale | 10 | 0.1 |
| 17 | `0x1E0` | GravityCenterVelocity | 5 | 0.05 |
| 18 | `0x1E8` | CenterDarkeningFactor | 0.9 | 0.009 |
| 19 | `0x1EC` | SplatterRadius | 25 | 0.25 |
| 20 | `0x1F0` | SplatterSpeed | 3 | 0.03 |
| 21 | `0x1F4` | EdgeClampFactorA | 2 | 0.02 |
| 22 | `0x1F8` | EdgeClampFactorB | 0.8 | 0.008 |
| 23 | `0x1FC` | EdgeClampFactorC | 0.95 | 0.0095 |
| 24 | `0x200` | EdgeRMultiplier | 0.35 | 0.0035 |

**Gate.** On every new manager pointer the plugin captures the 25 values and counts how many
satisfy `|v - vanilla| <= tol`. Fewer than **18 of 25** → log
"the layout changed, mat blood tweaks OFF", clear the gate, write nothing. This is the single
most important safety property of the data module and it is what our implementation reproduces.

**Apply order** (per field, per `ApplyIntervalMs` tick):

```
planned = captured * Mult_<id>                 (Mult default 1.0)
if id == 0x1C0 || 0x1C4 : planned = captured * SpreadTime
if id == 0x1D0          : planned = captured * FlowSpeed
if id == 0x1D4 || 0x1D8 : planned = captured * PoolSize
if id == 0x1EC          : planned = captured * PoolSize, then min(planned, MaxSplatterRadius)
if id == 0x200          : planned = captured * EdgeRed
if Set_<id> is present  : planned = Set_<id>   (Set wins over every multiplier)
write only if planned != current and the 4-byte target is RW private heap
```

`Set_<id>` is stored as `NaN` when absent, which is how "unset" is represented.

**Only these 25 ids exist.** `Set_%X` / `Mult_%X` look like an open key space, but the loader
probes exactly the 25 ids above; `Set_9FF=1` is silently ignored.

## 5. Face blood colour (decal table)

Each `0x38`-byte liquid-decal definition:

| Offset | Field |
|---:|---|
| `0x00` | `u64` decal id |
| `0x10` | texture pointer |
| `0x18` | `u32` (rect index / i18) |
| `0x1C..0x2B` | `u,v,w,h` (4 floats) |
| `0x2C, 0x30, 0x34` | colour `R,G,B` (3 floats) |

`[Face] DecalMult_2C/30/34` multiply the three colour components of every entry;
`[Face] BloodBrightness` multiplies all three afterwards. If fewer than a majority of entries
look like colours the plugin logs "decal colours do not look like colours - face blood colour
tweak OFF" and skips. `DecalMult_*` are read but are **not documented in the shipped INI**.

## 6. Bleed chance

`[Face] BleedChance` scales the per-hit bleed percentages in tables reached from the
`game data` anchor (`by-health` and `by-level` variants, at most 16 entries each, values 0..100).
Per entry: `v' = min(BleedChanceMax, max(v, round(v * BleedChance)))`, then `v' < 1 → 0`.
Tables whose values are not percentages are left alone. The originals are captured first, so a
hot reload restores from the captured values rather than compounding.

## 7. Configuration

`Plugins\BloodOverhaul.ini`, read with `GetPrivateProfileStringA/IntA`. A value of `""` means
"use the built-in default". All floats go through `atof` (no range check in the reference).

### 7.1 Core keys (data module)

| Section | Key | Type | Default |
|---|---|---|---|
| General | ApplyIntervalMs | int | 500 |
| Floor | NoFade | int | 1 |
| Floor | PoolSize | float | 1.35 |
| Floor | FlowSpeed | float | 1.5 |
| Floor | SpreadTime | float | 1.3 |
| Floor | EdgeRed | float | 0.5 |
| Floor | MaxSplatterRadius | float | 48 |
| Floor | `Set_<id>` / `Mult_<id>` | float | unset (NaN) / 1.0 |
| Face | BleedChance | float | 2.0 |
| Face | BleedChanceMax | int | 100 |
| Face | BloodBrightness | float | 0.75 |
| Face | DecalMult_2C / _30 / _34 | float | 1.0 |
| Normals | Enabled | int | 1 |
| Normals | FirstScanDelayMs | int | 0 |
| Normals | FastScanForMs | int | 240000 |
| Normals | RescanIntervalMs | int | 20000 |
| Normals | Set | string | `normal` |
| Gear | Enabled | int | 0 |
| GearBlood | Enabled | int | 1 | (read with the int API, outside the 75-key table)
| DX | Enabled | int | 1 |
| DX | HeapExtra | int | 0x200 |
| Debug | DevTools | int | 0 |
| Debug | PatternCheck | string | `""` |
| Keys | ReloadIni / Snapshot / ShaderScan | int (VK) | 0x78 / 0x77 / 0x7A |
| Scan | Keywords | string | see note — our default is empty |
| Shaders | HeadBody | int | 1 |

Note the built-in float defaults are **the mod's tuned values**, not the game's vanilla ones:
a missing INI reproduces the shipped look, not the vanilla game.

### 7.2 DX module schema — 75 keys, table-driven

The DX module walks a 75-entry table of `{section, key, slot, default}` and, for every key
**missing from the INI, writes the default back into the INI** (`WritePrivateProfileStringA`).
It then reads floats from that table. Sections and keys (defaults are the table's, which can
differ from the shipped INI — the INI wins):

| Section | Keys (default) |
|---|---|
| GearBlood | Strength .95, DebugView 0, BodyGain 3.5, HeadGain 3.5, TintR .45, TintG .012, TintB .016, MinAmount .04, DarkR .25, DarkG .007, DarkB .011, StainScale 1, GrowthSoftness .04, TransSoak .5, FaintStart .3, FullAt .85, StartAt .4, WaitForMatBlood 1, MatFadeIn 3, OnlyBloodiest .5, OnlyBloodiestSoftness .15, OnlyBloodiestMin .002 |
| FloorColor | R .28, G .008, B .012, Mix .9, AlphaBoost 2, Enabled 1 |
| BodyRelief | Strength 3, Mip 1, Flatten 0, Enabled 1 |
| HeadRelief | Strength 25, Mip 0, Flatten .5, Enabled 1 |
| Sweat | BodyDropSize 2.6, BodyBuildup 2.7, BodyDropRoughness .12, BodySheen 1.6, FaceDropSize 4.5, FaceBuildup 2.7, FaceDropRoughness .12, FaceSheen 1.6, DropFull 1, Floor 0, SheenGloss .6, SheenRoughness .22, DropGlossEverywhere 1, MaxCoverage .75, FarGlossFadeStart 2.5, FarGlossFadeRange 2, FarGlossFade 1, Enabled 1 |
| SkinBlood | Brightness .8 |
| HairBlood | Resist .35, RoughStart .6, RoughRange .3, Enabled 1 |
| HandBlood | Gain 3.5, Coverage .45, NoiseScale 24, R .3, G .012, B .012, Edge .1, Enabled 1 |
| FaceBloodSpread | Spread 1.5, Mip 3, AlphaGain 1.25, Enabled 1 |
| BloodSpread | Spread 1.5, Mip 3, AlphaGain 1.25, Enabled 1 |

### 7.3 Keys that are read but effectively ignored

* `[Gear] Enabled` — reads into a flag that only gates the **experimental heap material-table
  scan thread** (the one that logs "Gear: material table #n"). Gear *blood* is `[GearBlood] Enabled`.
* `[Debug] PatternCheck` — read only to decide whether to re-run the anchor check and to store
  the game build stamp; it changes no behaviour.
* `[Normals] Enabled/Set/FirstScanDelayMs/FastScanForMs/RescanIntervalMs` — the CPU shader-swap
  path. Shipped as `Enabled=0` and superseded by the baked `.cak` shaders; enabling it requires a
  `BloodOverhaul_shaders\<set>\*.dxbc` folder that a normal install does not have.
* `Set_<id>`/`Mult_<id>` for any id outside the 25 listed in §4 — never read.
* `[Scan] Keywords` — only used by the DevTools shader dump.
* Any unknown section/key — never read, never reported.

## 8. Gear-stain texture chain (the asset question)

There is **no hash, material reference or INI path** for the texture. The binding is a
**filename next to the plugin**:

```
<plugin_dir>\BloodOverhaul_gearstains.dds      (plugin_dir = the folder holding the .ini)
```

Loaded lazily, once, inside a hooked device method, at first gear draw. Accepted only if all of:

| Check | Constraint |
|---|---|
| file size | `> 0x95` and `< 0x6000000` |
| magic | `DDS ` (`0x20534444`) |
| `dwMipMapCount` (hdr+0x1C) | `< 15` and ≥ 1 |
| DDS_HEADER_DXT10 present | fourCC `DX10` (`0x30315844`) at hdr+0x54 |
| `DXGI_FORMAT` (DX10 hdr+0x80) | `28` = `R8G8B8A8_UNORM` |
| `resourceDimension` | `3` = `TEXTURE2D` |
| width, height | `> 3` and `≤ 0x2000` |
| full mip chain | computed size must fit the file |

It is then uploaded into the plugin's own texture and SRV, and referenced only from the
plugin's private descriptor-heap slots. Consequences for us:

* a user can supply **any** DDS meeting those constraints — no author asset is required;
* the texture is *not* in the `.cak`, and `_textures.tdb` inside the `.cak` is empty, so the
  archive is not a texture-binding path;
* the atlas is a single square-ish image whose stages/scale are selected in the shader by
  `StainScale` / `GrowthSoftness`, not by slicing the file.

## 9. Content pack (`mods\blood.cak`) — what it actually does

Four payloads (catalog in RECON §5). The three `YukesShaders/model/yCh_*.ysh` are **drop-in
replacements for the game's character shader containers**: same 17 technique names
(`Normal`, `TexAlpha_Only`, `ThinGBuffer`, `ThinGBuffer_A2C`, `Caruncle`, `Normal_RomanCandle`, …)
with rewritten DXBC that adds blood relief / spread / hand blood / gear-stain sampling.
`_textures.tdb` is a v6 texture-DB header with **zero entries**.

Therefore:

| Combination | Result |
|---|---|
| `.asi` only | data module works (pool size/flow/colour/bleed chance, mat blood, gear stain *gating*); the relief/spread/sweat shader effects fall back to the game's own shaders, gear stains have no shader to sample them |
| `.cak` only | the game draws the modified character shaders, but nothing tunes the blood simulation, no gear atlas is uploaded, no data fields are written — visually close to vanilla with some shader-side blood that has no parameters |
| both | the intended result |

Neither file is usable alone for the full feature, and neither is DRM-, payment- or
anti-cheat-related.

## 10. Failure modes seen in the reference

| Condition | Reference behaviour |
|---|---|
| unknown game build, patterns disagree | anchor dropped, dependent feature off, logged |
| manager pointer captured but values implausible (<18/25) | all floor writes off for that object |
| write target not RW private heap | write refused, logged (max 20 log lines) |
| DDS missing / malformed | logged, gear blood runs without stains |
| game shader hash not matched | logged, that hook path uses the game's shader |
| `d3d12.dll`/`dxgi.dll` missing | DX module off, data module still runs |
| `mod_menu.dlp` absent | proceeds after 4 s |
| `GetPrivateProfile*` missing key | uses built-in default; DX module also rewrites the INI |

## 11. What Aurora does instead (3-Series)

1. **Config/rules model** (`src/blood_config`, `src/blood_plan`): the full §7 schema with
   explicit clamping, unknown-key reporting and the §4 apply plan + plausibility gate, so a
   user's INI can be validated before anything touches a running game.
2. **Anchor matcher** (`src/blood_anchor`): signature compile (hex + `??`), section scan,
   RIP-relative resolution, **agree-on-one** grouping, in-image validation, and a fail-closed
   result type. This is the reusable piece for every future "update-proof address" plugin.
3. **DDS gate** (`src/blood_config`: `validate_gearstain_dds`): the §8 constraint set as a
   standalone header validator, so Aurora can tell a user whether *their* atlas will load.
4. **Not implemented:** the live D3D12 hook set, the descriptor-heap growth, the shader
   substitution and the `.ysh` container writer. Each needs a running device or a second
   format item; they are specified here and left out with that reason.

## 12. Unresolved (explicit)

* **U1** — the exact 12 device vtable indices are not mapped to their methods; the stub table
  was located (`0x62D70`, count 12) but the index/element pairing needs a device to confirm.
* **U2** — `[Floor] NoFade` reaches the shader path (pool alpha over time); the data-side
  branch on field `0x1B4` computes the same value either way, so its data-side effect is not
  established. Our plan exposes `noFade` as a flag and does not invent a field write for it.
* **U3** — `[GearBlood]` curve constants (`FaintStart`/`FullAt`/`StartAt`/`OnlyBloodiest*`) are
  documented semantics from the INI, not verified shader arithmetic. Our rules model implements
  the documented shape; it is not claimed to be pixel-equivalent.
* **U4** — `EnvBlood vtable` and `game data` anchors are resolved and logged but their
  consumers were only partly traced (`game data+0x528` → bleed tables). Enough for the matcher,
  not enough to claim full behavioural parity.
* **U5** — on the installed build the decal-table and decal-count groups disagree (§3.4). Whether
  the reference really disables face-blood colour there, or whether one of those two signatures
  is meant to be excluded, cannot be decided without a run; our behaviour is the strict one.
* **U6** — the `game data` anchor moved `-0x83C180`, an order of magnitude more than the others.
  Either that object legitimately lives in a different section on this build or the signature is
  matching a different site; recorded, not resolved.
