# SPEC — `tribute-jiggleforce-required-files`

Written 2026-11-10 (America/New_York) from static, read-only measurement of the input pack,
cross-checked against stock game files and the plug-in spec in
`addons/tribute-jiggleforce-v1-2/SPEC.md`. No file from the input set was copied, executed or
modified. Nothing here is a re-host of the pack.

---

## 1. What the item is

`TRIBUTE JiggleForce Required Files` is a BakeMe character-model overlay: **268 `.mcd` files**
(1,956,384,276 bytes) under `BakeMe/Characters/<character>/<attire>/*.mcd`, plus `BaseModel`
folders. It is the **content half** of the JiggleForce capability; the plug-in
(`TRIBUTE_JiggleForce.dlp`) is the runtime half and is already delivered.

The pack is not a new format. It is an ordinary 2K26 `.mcd` model container, version 4, with one
content change relative to the stock models (§5).

## 2. The plug-in ↔ MCD contract

The contract is **content vs. runtime**, and the two halves never touch each other's storage:

| Side | Owns | Reads | Writes |
|---|---|---|---|
| Plug-in (`TRIBUTE_JiggleForce.dlp`) | the live per-frame simulated-parameter records | the game's in-memory model records, its own INI | a **private** record buffer; the game's records are never written |
| MCD pack | the authored per-bone physics table and the skinning | nothing at runtime | nothing; the files are read-only content |

Measured facts behind this:

1. **The plug-in does not read the pack.** Its image contains no `.mcd` literal, no
   content-directory enumeration and no file read other than its own INI, the exe attributes and
   its own module path (`addons/tribute-jiggleforce-v1-2/RECON.md` §6). It operates entirely on
   the game's committed memory.
2. **The pack is a stock model plus a re-weight.** For every pair sampled, the MDL! chunk size and
   the total file size are identical to the stock file; the only byte differences are inside the
   `MBfD` mesh-buffer sub-stream (§5).
3. **The MCD carries the per-bone physics table.** A nine-record simulated-parameter table is
   embedded in the model (§4). It is byte-identical to the stock model's table, so the pack does
   not author it — the game ships it. The pack's added value is the skinning that makes the
   plug-in's forced bones visible.

So the answer to "do the files embed the sim records the plugin writes?" is: **the files embed
the authored per-bone parameters that the game loads into the model's record array; the plug-in
does not read the files and never writes them — it overrides the live copies at runtime.** The
plug-in's 28-byte in-memory record (`addons/tribute-jiggleforce-v1-2/SPEC.md` Part C.1) is the
runtime projection of this table, not a file layout.

## 3. MCD container layout (measured)

```
0x00  "MCD!"
0x04  u32  version (4 on every file sampled)
0x08  u32  chunk size
0x0C  char[4] chunk tag ("MDL!" on the first chunk)
0x10  ...  chunk payload
```

The payload contains tag-addressed sections. The ones this item depends on:

| Section | Tag | Notes |
|---|---|---|
| Name table | `TEXT` | `u32 size`, `u32 count`, `count × u32` string offsets, then NUL-terminated names. Offsets are relative to the start of the string data. Holds bone, camera and mesh names. |
| Bone table | `BONE` | `u32 size`, two floats, `u32` count, `u32` sub-count, then 33-byte bone entries. The nine-record sim table follows the bone entries inside this section. |
| Mesh buffer | `MBfD` | `u32 size`, then the mesh/skinning payload. The pack's only content change lives here. |
| Materials | `MTL!` | present, untouched. |
| LODs | `LODs` | present, untouched. |

The container also carries `HPL!` (Havok LOD), `WDF!` (combination mesh) and `LOD!`/`MESH`/`DATA`
sub-streams after the MDL! chunk. None of them is the sim data.

## 4. The simulated-parameter stream

Nine records, one per Jig bone, embedded in the `BONE` section. They are **not contiguous**; the
validator scans for them by signature.

### 4.1 Record layout (65 bytes, little-endian)

| Offset | Type | Field | Measured values |
|---|---|---|---|
| `+0x00` | `u32` | sim index | `0..8`, one per record |
| `+0x04` | `u8[8]` | two reserved `u32` slots | zero on every record sampled; the first is plausibly the plug-in's `active` flag, unproven |
| `+0x0C` | `f32` | blend | `0.8` on every record sampled |
| `+0x10` | `f32` | gain | per-bone, see §4.2 |
| `+0x14` | `f32` | damping | `0.02 .. 0.17` |
| `+0x18` | `f32` | stiffness | `0.02 .. 0.06` |
| `+0x1C` | `f32` | limit | `0.7 .. 0.85` |
| `+0x20` | `f32` | reserved | `5.0 .. 10.0` |
| `+0x24` | `u16` | bone name index | 1-based into `TEXT`; resolves to one of the nine Jig bones |
| `+0x26` | `u16` | parent name index | 1-based into `TEXT` |
| `+0x28` | `f32[6]` | tail | rest offset / rotation, semantics not established |
| `+0x40` | `u8` | trailing | `0 .. 192`, semantics not established |

The six floats at `+0x0C` are the same six values the plug-in's 28-byte record carries after its
`active` flag (`blend, gain, damping, stiffness, limit, reserved`). The extra fields are the
record's index, the two reserved slots, the bone/parent name indices and the tail.

### 4.2 Per-bone values (identical on every character sampled)

| idx | Bone | blend | gain | damping | stiffness | limit | reserved |
|---|---|---|---|---|---|---|---|
| 0 | `H_Gut_Jig_C` | 0.8 | 9.0 | 0.17 | 0.06 | 0.75 | 10.0 |
| 1 | `H_Gut_Jig_L` | 0.8 | 7.0 | 0.15 | 0.04 | 0.85 | 7.0 |
| 2 | `H_Gut_Jig_R` | 0.8 | 7.0 | 0.15 | 0.04 | 0.85 | 7.0 |
| 3 | `H_Lat_Jig_L` | 0.8 | 5.5 | 0.12 | 0.02 | 0.8 | 5.0 |
| 4 | `H_Lat_Jig_R` | 0.8 | 5.5 | 0.12 | 0.02 | 0.8 | 5.0 |
| 5 | `H_Pec_Jig_L` | 0.8 | 11.0 | 0.15 | 0.02 | 0.8 | 5.0 |
| 6 | `H_Pec_Jig_R` | 0.8 | 11.0 | 0.15 | 0.02 | 0.8 | 5.0 |
| 7 | `H_Quad_Jig_L` | 0.8 | 10.0 | 0.15 | 0.02 | 0.7 | 5.0 |
| 8 | `H_Quad_Jig_R` | 0.8 | 10.0 | 0.15 | 0.02 | 0.7 | 5.0 |

The gain column matches the plug-in's per-bone default table for seven of nine bones; the two Pec
bones are `11.0` here versus `5.5` in the plug-in's fallback table. The table is **identical on
male and female models** and identical to stock, so it is not gender data. The plug-in's
gender-detection thresholds (`addons/tribute-jiggleforce-v1-2/SPEC.md` Part B.4) therefore cannot
be reading this table directly; the game must project it into the in-memory records differently.
That projection is not proven here (it would need the game loader) and is recorded as an open
question in `REPORT.md`.

### 4.3 Signature used by the validator

```
u32 index in 0..8
u8[8] all zero
f32 0.8
f32 gain in 0..1000
f32 damping, stiffness, limit, reserved finite
u16 bone name index in 1..nameCount, resolving to one of the nine Jig bones
u16 parent name index
```

This signature matched exactly nine records on every character sampled and zero records on a prop
model (`9416_DM_Sword.mcd`), which is the expected negative control.

## 5. Delta versus stock

For each pair, the pack file and the stock file have the **same total size and the same MDL!
chunk size**. The differences are confined to the `MBfD` sub-stream and consist of small `u16`
bone-index changes in the skinning table — i.e. vertices re-bound from the stock chest volume
bones to the Pec Jig bones.

Sampled counts of `u16` references to each Jig bone inside the `MBfD` payload:

| Bone | 1031 pack | 1031 stock | Bull Nakano pack | Bull Nakano stock |
|---|---:|---:|---:|---:|
| `H_Gut_Jig_C` | 834 | 834 | 528 | 528 |
| `H_Gut_Jig_L` | 688 | 688 | 487 | 487 |
| `H_Gut_Jig_R` | 656 | 656 | 341 | 341 |
| `H_Lat_Jig_L` | 249 | 249 | 309 | 309 |
| `H_Lat_Jig_R` | 256 | 256 | 233 | 233 |
| `H_Pec_Jig_L` | **473** | **23** | **315** | **200** |
| `H_Pec_Jig_R` | **476** | **26** | **255** | **140** |
| `H_Quad_Jig_L` | 707 | 707 | 432 | 432 |
| `H_Quad_Jig_R` | 710 | 710 | 454 | 454 |

The Gut/Lat/Quad Jig bones are already skinned in the stock models; the pack adds the **Pec
(chest) Jig binding**. That is the content delta. It is what makes the plug-in's `Pec_L`/`Pec_R`
forcing visible on a stock-otherwise chest.

## 6. Compatibility contract for a user's MCD pack

A pack is compatible with the JiggleForce capability when all of the following hold:

1. **Container** — `MCD!`, version 4, first chunk `MDL!` with an in-range size.
2. **Name table** — the nine Jig bones are present: `H_Gut_Jig_C/L/R`, `H_Lat_Jig_L/R`,
   `H_Pec_Jig_L/R`, `H_Quad_Jig_L/R`.
3. **Sim stream** — exactly nine records, indices `0..8`, each bound to a distinct Jig bone,
   with the §4 layout. Missing, extra, duplicated or mis-bound records are incompatible.
4. **Skinning** — the `MBfD` payload references every Jig bone at least once. A bone with zero
   references is a warning (the plug-in's effect is invisible there), not a hard error, because a
   legitimate mesh may genuinely not use a bone.

The validator is `src/mcd_pack_validate.js`:

```powershell
node addons/tribute-jiggleforce-required-files/src/mcd_pack_validate.js validate <file.mcd> [--json]
```

It is read-only, works on a `Buffer` or a file, and never writes to the input. It exits `0` when
compatible and `1` when not.

## 7. Scope and non-goals

- **No writer.** The pack's re-weighting is a mesh-skinning edit; this item does not implement one.
  The validator is deliberately read-only and the repo contains no `.mcd` writer.
- **No re-hosting.** The 268 files are other people's work. Nothing from the pack is in the
  repository; the only fixtures are synthetic buffers built by our own test code.
- **No runtime claim.** Nothing here was validated in-game; no game was launched. The
  plug-in-side runtime behaviour is specified in `addons/tribute-jiggleforce-v1-2`.
- **No DRM / payment / anti-cheat relevance.** The pack is model content; it contains no code and
  no entitlement data.
