# SPEC — `tribute-cas-editor-v1-0`

**Written by:** W18, 2026-11-10, from the decompiled assembly only (18,341 files; 106 KB DLL).
**Status:** specification for a **different agent** to implement (handoff §2.3). No code is
included beyond what is needed to state a format rule. **3-Series only.**
**Evidence addresses** are `File.cs → member` in
`.local/addons-analysis/tribute-cas-editor-v1-0/ilspy/`.

---

## 1. What the tool is

A standalone WPF .NET 9 app (`netcoreapp9.0`, x64) that edits **CAW attire** inside a community
export container:

* **Input A — `.tcaw` pack**: an encrypted, compressed container (`CawPackCodec`).
* **Input B — folder export**: `CAWSlot<N>.json` + `<base>.attire.json` + `<base>.meta.json`,
  the output of `WGE_ExportCAWSlotToJson` (`PackService.Open`).
* **Output**: rewrites the same form it opened. `.tcaw` → new `.tcaw`; folder → only the
  `.attire.json` is rewritten.

It does **not** read or write the game’s raw CAS/CAW object files, does not launch or inspect the
game, and contains no network, DRM, payment or anti-cheat code. “CAS” in the product name refers
to the Create-A-Superstar feature, not to a file format the tool parses.

Edited model: 4 outfit slots (Ring/Entrance × Attire 1/2), each a layer holding up to 60 pieces;
each piece has a catalog category + part number, an enable flag, 3 scale floats, 4 colour channels
and 4 material indices.

> **Provenance note (2026-11-10, lead).** The wording above is deliberately ambiguous about who
> owns `.tcaw`, so pin it down: the container is the **editor's own pack format**, not a 2K format
> and not WGE's interchange form. Evidence: the codec class is `Tribute.CasEditor.Services\CawPackCodec`,
> the magic is `TCAW`, and the AES-GCM key is derived from constants inside Tribute's assembly. The
> *folder* form (`CAWSlot<N>.json` + `.attire.json` + `.meta.json`) is what `WGE_ExportCAWSlotToJson`
> writes. The acronym most likely expands to **"Tribute CAW"**, but that expansion is **inferred, not
> measured** — do not treat it as established. What is established: layout, crypto parameters, member
> table, and that the game never reads this file. Consequence for fixtures: a real `.tcaw` is
> produced by the CAS Editor when saving a pack, so the owner can generate one from any folder export.

## 2. TCAW container format (exact)

All integers little-endian. `CawPackCodec.cs → Write/Read/BuildInner/ParseInner`.

### 2.1 Outer header (plaintext, also the AEAD associated data)

| Offset | Type | Field | Notes |
|---|---|---|---|
| 0 | uint32 | magic | `0x57414354` → bytes `54 43 41 57` = ASCII **`TCAW`** |
| 4 | uint16 | version | must be **1** |
| 6 | uint16 | flags | must be **3** (v1) |
| 8 | int16 | slotId | outfit slot id |
| 10 | int32 | cawType | |
| 12 | uint32 | uniqueId | |
| 16 | uint8 | nameLen | displayName byte length, ≤ 255 |
| 17 | bytes | displayName | UTF-8, truncated to 255 bytes |
| … | bytes[12] | nonce | random, `RandomNumberGenerator.Fill` |
| … | uint32 | uncompressedLen | zlib output length; must be 1 … 268,435,456 |
| … | uint32 | compressedLen | ciphertext length |

Then `compressedLen` bytes of AES-GCM ciphertext, then a 16-byte GCM tag.

**Invariant:** `headerEnd + compressedLen + 16 == fileLength` exactly; otherwise read fails.

### 2.2 Crypto

* Algorithm: **AES-256-GCM** (`System.Security.Cryptography.AesGcm`, 16-byte tag).
* Key: **static, derived at runtime from two embedded 8-entry uint32 constant arrays** `MixA` and
  `MixB`. Key word *i* = `MixA[i] ^ MixB[i]`, serialised little-endian; 8 × 4 = 32 bytes.
  The derived key is a fixed format constant, not a per-file secret:
  `f4dddbfa422816ae7cb4c86ae39769a1999666ba99f3bcde4fc3a53408277c39`.
* Nonce: 12 random bytes stored in the header.
* AAD: every header byte up to and including the two size fields (i.e. magic … compressedLen),
  **including the nonce**.
* Empty pack rejected (`members.Count == 0` → `InvalidDataException`).
* Read failures (bad magic/version/flags, bad sizes, GCM failure, truncated file, zlib mismatch)
  all return `false`; the codec never throws to the caller.

### 2.3 Inner payload (after GCM decrypt, before zlib inflate)

| Offset | Type | Field | Notes |
|---|---|---|---|
| 0 | uint32 | magic | `0x544E4943` → bytes `43 49 4E 54` = ASCII **`CINT`** |
| 4 | uint16 | memberCount | |
| … | records | | sorted by member id ascending |

Record: `uint8 memberId` (must be 1…8), `uint32 length`, `length` bytes payload.
**Invariant:** the inner buffer must be consumed exactly (`Position == inner.Length`); a length
that runs past the end fails.

### 2.4 Member ids

| Id | Name | Meaning (this tool) |
|---:|---|---|
| 1 | `SlotJson` | slot JSON (exported slot data; not parsed by the editor) |
| 2 | `MetaJson` | meta JSON (`cawType`, `cawSlotId`) |
| 3 | `AttireJson` | **the attire document — the only member the editor reads/writes** |
| 4 | `BodyBin` | opaque payload, preserved verbatim |
| 5 | `AttireBin` | opaque payload, preserved verbatim |
| 6 | `PreviewBin` | opaque payload, preserved verbatim |
| 7 | `RenderBin` | opaque payload, preserved verbatim |
| 8 | `ExtraBin` | opaque payload, preserved verbatim |

Open requires member 3 (`AttireJson`) to exist and parse; save replaces only member 3 and keeps all
other members byte-identical.

### 2.5 Compression

`ZLibStream` with `CompressionLevel.SmallestSize` (zlib wrapper, not raw deflate, not gzip).
Decompression uses the declared `uncompressedLen` and fails unless the output fills exactly.

## 3. Attire JSON schema

`AttireDocument.cs`, `AttireSlot.cs`, `AttireLayer.cs`, `AttirePiece.cs`. Camel-case, indented.
All fields are always present unless nullable.

```
{ "schema": 1|2, "cawSlotId": int, "cawType": int,
  "attires": [ { "layers": [ { "pieces": [ Piece, ... ] }, ... ] }, ... ] }
```

`Piece`:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `pieceIndex` | int | 0 | slot in the layer, 0…59 |
| `id` | int | -1 | piece identity; `-1` = empty |
| `category` | int | -1 | index into `CasCategories.json` |
| `partsNo` | int | 0 | part number within the category |
| `enabled` | float | 0 | 1 = enabled |
| `scaleA` | float | 0.5 | |
| `scaleB` | float | 0.5 | |
| `scaleC` | float | 1.0 | |
| `colors` | string[4]? | null | 8-digit hex, **`#BBGGRRAA`** (see §4) |
| `materials` | int[4]? | null | 0…16 (see §5) |

`schema` = **2** if any piece has a non-empty `colors` or `materials` list, else **1**. Save
rewrites `cawSlotId`/`cawType` from the pack header into the document.

## 4. Colour representation

`RgbaColor.cs`. Packed uint32 is `B<<24 | G<<16 | R<<8 | A`. `Format` emits `X8`, so the JSON
string is `#BBGGRRAA` (alpha last). `TryParse` accepts `#RRGGBB`, `#RRGGBBAA`, `#BBGGRRAA` — it
just parses 6 or 8 hex digits; a 6-digit value gets `FF` appended as the low byte (alpha = 255).
Invalid values fall back to `0xFFFFFFFF`. The UI swaps R/B for display only (`SwapRB`).

## 5. Materials

`CasMaterials.cs`. Index 0…16, clamped (`<0 → 0`, `>16 → 16`):

`0 DEFAULT · 1 CLOTH · 2 MATTE · 3 VINYL · 4 SATIN · 5 METALLIC · 6 RUBBER · 7 VELOUR ·
8 PLASTIC · 9 PEARL · 10 LEATHER · 11 ORGANZA · 12 RAINBOW · 13 GLITTER · 14 CARBON FIBER ·
15 GLOW · 16 BLACK LIGHT`

## 6. Editor model and invariants

`PackService.cs`, `MainViewModel.cs`.

1. **Shape**: exactly 2 attires × 2 layers. `EnsureShape` pads missing attires/layers on open.
2. **Outfit slot**: `attireIndex*2 + layerIndex`, 0…3 → Ring Attire 1, Entrance Attire 1,
   Ring Attire 2, Entrance Attire 2.
3. **Capacity**: 60 piece indices per layer. `FirstEmptyIndex` scans 0…59; full layer reports
   “No empty slot (60/60)”.
4. **Occupancy**: a piece is occupied iff `id != -1 && partsNo != 0`. Equipped list is ordered by
   `pieceIndex`.
5. **Piece identity**: a new piece gets `id = max(existing ids)+1` (0 if none). `id` is preserved
   when copying between packs.
6. **Appearance**: `Materialize` pads `colors`/`materials` to exactly 4, truncates to 4, fills
   missing with `#FFFFFFFF` / `0`, and clamps material indices. Empty lists are normalised to
   `null` on open/save.
7. **Save**: normalise appearance → set schema → write `cawSlotId`/`cawType` → serialize. For
   `.tcaw`, replace member 3 and rewrite the container; for a folder export, write only
   `<base>.attire.json` (slot JSON and meta JSON are **not** rewritten).
8. **Open precedence**: `.tcaw` uses the header values when non-zero, else the document. Folder
   export uses `meta.json` (`cawType`, `cawSlotId`) when present, else the `CAWSlot<N>` filename
   number, else the document. Display name comes from `name:object` → `3007808898:object` →
   `Array:int8[]` in the slot JSON (ASCII, NUL-terminated), else the file name.

## 7. Operations exposed

| Operation | Behaviour |
|---|---|
| Open | `.tcaw` or folder (finds `CAWSlot*.json`, excludes `.meta.json`/`.attire.json`) |
| Save | as §6.7; `.tcaw` write is atomic (`.tmp` then overwrite) |
| Swap | replace the selected piece's `category`/`partsNo` at its `pieceIndex` |
| Add | place the chosen catalog part at the first empty index |
| Remove | delete the piece by `pieceIndex` |
| Copy from pack | copy the first piece with matching `category` from a second open pack into the selected slot, preserving id/colours/materials/scales |
| Edit appearance | 4 colour channels + 4 material indices for the selected piece |

Catalog UI: category list filtered to `partCount > 0 && diskFolder != null`, minus hidden
display names (`Body`, `Head`, `Teeth`, `Head Wrinkle`, `Head Blemishes`, `Body Vein`,
`Face Type`, `Fullbody Type`); default “add” category index 44 (`TOPS`); paging 80/page.
CommandLine `--tcaw-selftest [path]` runs a codec self-test and exits without opening the UI.

## 8. Failure modes

* Non-`.tcaw`, bad magic/version/flags, bad sizes, GCM failure, truncated file, zlib size
  mismatch, inner over-run or trailing bytes → open returns “could not open”.
* Missing `.attire.json` in a folder, or unparsable attire JSON → open fails.
* Save writes `.attire.json` only; a missing slot/meta JSON is not created.
* `displayName` longer than 255 bytes is truncated.
* Pack larger than 256 MiB uncompressed → write rejected.

## 9. What Aurora must own

1. **TCAW reader/writer** — header/AAD layout, static key derivation, AES-256-GCM, zlib, `CINT`
   member table, exact-length checks. This is the format-capability gap.
2. **Attire document model + JSON codec** — exact schema, shape/occupancy/appearance invariants.
3. **Editor operations** — 4 outfit slots, 60-piece layers, swap/add/remove, 4 colours + 4
   materials per piece, copy-between-packs, `.tcaw` ↔ folder-export round trip.
4. **Own catalog/preview pipeline** — derive category/part tables from game data or accept
   user-supplied tables. The author's 15,731-row index DB and 18,335 PNGs are **declined**.

**Declined (not analysed, not copied):** all 18,335 PNG previews; `app.ico`; embedded WPF
BAML (`app`, `mainwindow`, `darktheme`, `colourpicker`, `waitwindow`); the WPF UI itself; the
author's catalog JSON data; the `WGE_ExportCAWSlotToJson` exporter (not present here).

## 10. Unknowns / not verified

* **No real `.tcaw` sample exists in the input set.** The container layout is from code; the
  first real pack must be validated byte-for-byte against a known-good file.
* Whether `.tcaw` is consumed by the Tribute game-side loader or only by the WGE export/import
  round trip. Unverified — no game launch was performed or permitted.
* Members 4–8 (`BodyBin`, `AttireBin`, `PreviewBin`, `RenderBin`, `ExtraBin`) are opaque to this
  editor; their payload formats are unknown and are preserved verbatim on save.
* Mapping of `cawType` values and category indices to game tables is not established here.
* The 60-piece cap is editor-enforced; whether the export/game format allows more is unverified.
* `CasCategories.json` has an anomalous record at index 98 with `jtableName` `"16"`; unexplained.
* Colour string order is inferred from `RgbaColor` (`#BBGGRRAA`); confirm against a real pack.
