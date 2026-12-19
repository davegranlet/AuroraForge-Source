# T4 — where the game spawns thumbtacks during a pour (build `0x6AD18546`)

Image `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe`, sha256
`7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`, imageBase `0x140000000`.
All RVAs below are file-independent RVAs (VA = `0x140000000 + RVA`). Code lives in `.data2`
(`0x1000–0x37E4000`) and `.00cfg` (`0x52A9000+`), not in a `.text` section.

Evidence dumps: `.local/addons-analysis/thumbtacklimit/T4/`.

---

## 0. Identity confirmation (new, high confidence)

The manager vtable `0x40526F8` is immediately followed, at RVA `0x40527A0`, by a contiguous
string block:

```
Thumbtack FIB / RIB / FIRB / RIRB / AD / Counter A / API / APD / Readback B /
Thumbtack Instance Data / Counter B / Readback A / Alive List B / Index Data /
Dead List / Alive List A / FIIB / ThumbtackSerializer /
Thumbtack Indirect Dispatch Args / Thumbtack Indirect Draw Args
```

So the class behind global `0x4A4E0B0` is the **thumbtack system**, and its simulation is
**GPU-driven**: indirect dispatch + indirect draw, alive/dead lists, A/B counters and
readbacks. `ThumbtackSerializer` is the registered persistent-object name for the same
class. Any claim that the CPU walks a per-pour spawn loop must be weighed against this.

---

## 1. Where the pour-record floats are consumed at runtime

**They are uploaded as a GPU constant buffer every frame; no CPU scalar reader was found.**

| Site (RVA) | Instruction | Meaning |
|---|---|---|
| `0x18BF2B5`, `0x18BF423`, `0x18BF5D8`, `0x18BF701`, `0x18BFB78` | `call 0x14175FDF0` after `lea r8,[rdi+0x20]` / `mov edx,0xE30` | upload record-0 block (0xE30 B) to a render proxy |
| `0x14175FDF0` | ring-buffer constant upload: `r8d = (size+0xFF)&~0xFF`, `cmp r8d,0x2000000`, `lock xadd [rcx+0x40]`, then vcall `[rax+0x18]` to copy | "set constants" stub (32 MB ring) |

Function RVAs:

* `0x18BF080` — per-frame manager update (`0x18BF0FC–0x18BFDE6`). This is the **tuning
  consumer path**: it writes the current pour origin into **all three** records
  (`+0x10C`, `+0x1CC` of each, i.e. `+0x12C/+0x1EC`, `+0xF5C/+0x101C`, `+0x1D8C/+0x1E4C`
  at `0x18BF23B–0x18BF28F`) and then uploads the `0xE30` record block to four proxies.
* `0x18C09F0` — creates the thumbtack GPU buffers (sizes below).
* `0x18CD9B0` → `0x18CDB80` — binds the named buffers and dispatches the 7 compute passes
  (`0x18CDB80` is a jump-table dispatcher; each case `call 0x18CE810(shaderHash, count)`).
* `0x18C3490` — creates the CPU-side instance buffer descriptor at `mgr+0x3918`:
  `mov dword [rbp-0x11],0x1A0000` (`0x18C34F1`) and `mov dword [rbp-0xD],0xD0`
  (`0x18C3503`), stored to `[mgr+0x393C]`/`[mgr+0x3940]` at `0x18C3549/0x18C354F`.

CPU writers of record floats at runtime: only the ctor (`0x18BDB60`) and the origin copy in
`0x18BF080`. Everything else is the shader reading the constant buffer.

Consequence: **patching spread/velocity/bounce/settle on the CPU side is not a spawn-count
lever**, and there is no CPU instruction that "reads the pour floats" in the sense of
`movss`/`vmovss` from `[record+0xF0]` on the spawn path.

## 2. What determines the number of tacks per pour

**An animation-event parameter, not a manager field: `TacksPerSecond`.**

* The `SpawnThumbtacks` event param schema is built by `0x1709BA0`, which hashes eight
  names with **FNV-1a 64** (`0xCBF29CE484222325`, prime `0x100000001B3`) and emits
  `{u64 hash, u32 id}` pairs into an `0x90`-byte object.
* Its only caller, `0x16FFB90`, allocates the schema and registers it; the event itself is
  registered at `0x16DC594` with `rdx = "SpawnThumbtacksStart"` (RVA `0x40404C8`),
  `r9 = "TacksPerSecond"` (RVA `0x40404B8`) and factory `0x16F1660`. The `…End` /
  `…StartCS` / `…EndCS` variants follow at `0x16DC5AA`, `0x16DC5A0`+… (`0x40404E0`,
  `0x40404F8`, `0x4040510`).
* Param ids in that schema (verified by reading the eight 16-byte-spaced strings the
  hasher hashes): `0 SpawnAreaOffset`, `1 SpawnAreaSize`, `2 SpawnEmitForce`,
  `3 SpawnOffsetZ`, `4 SpawnOffsetY`, `5 SpawnOffsetX`, `6 SpawnBone`, **`7 TacksPerSecond`**.

So the count per pour is `TacksPerSecond × (start→end window)`, i.e. **rate-based and
data-authored**, which is why no record field carries it (T5 §6 reached the same negative
result from the reference plugin: it also computes the count in its own hook).

**Hard ceiling (the only count-like limit in code):** instance capacity `0x2000` = **8192**:

```
0x18BE149  mov dword ptr [rdi+0xE4], 0x2000     ; rec0 capacity   (+0xF14/+0x1D44 for rec1/2)
0x18C34F1  mov dword ptr [rbp-0x11], 0x1A0000   ; instance array bytes = 8192 * 0xD0
0x18C3503  mov dword ptr [rbp-0xD],  0xD0       ; instance stride
```

`0x1A0000 / 0xD0 = 8192` exactly. The GPU geometry buffers agree: `0xE10 = 300×12`,
`0x1C20000 = 8192×3600`, `0x258000 = 8192×300` (`0x18C0A9A…0x18C0C36`), i.e. 8192 instances
× 300 12-byte elements each.

> **Not resolved:** the exact CPU instruction that converts `TacksPerSecond` into a
> per-frame spawn count. It is not in the manager class (`0x18BDB60–0x18C7xxx`); the
> candidate object from the reference plugin (`*(arg+0x10) + 0x1060`) was not located in
> this build (T5 §6). Next probe: find the notify handler for the `SpawnThumbtacksStart`
> event id and dump the consumer of param index 7 (offset `0x1C` of the float param block).

## 3. Is there a count field a writer could safely change?

| Offset (rec0/1/2) | Type | Stock | Kind | How consumed |
|---|---|---|---|---|
| `0xE4` / `0xF14` / `0x1D44` | u32 | `0x2000` | **instance capacity** | ctor `0x18BE149/237/325`; re-stamped into `+0xA4` at build (`0x18C1341`, T5 §5); sizes the `0x1A0000` instance array and the `0x1C20000`/`0x258000` geometry buffers |
| `0x240` | u32 | `300` | elements **per instance** | buffer descriptors `0x18C0B27/0x18C0B6A`; `0xE10 = 300*12` → geometry, **not** a tack count |
| `0x244` | u32 | `0x258000` | total elements | `0x1C20000 = 8192*3600` → geometry |
| `0xFC` | u32 | `8` | slot/variant index | ctor only; `[builder+0x228] = 8` |
| `0xB0` | f32 | `300.0` | **unknown** | no reader found; see falsifier below |
| `mgr+0x3E38` | u32 | 0 | high-water max of `mgr+0x3700` | written `0x18BF1CC–0x18BF1E6` and `0x18C0A2A–0x18C0A5A`; sizing input, never a live count |

There is **no per-second accumulator and no per-pour count field** in the record. The only
integer that literally limits how many tacks can exist is the capacity at `+0xE4`.

## 4. What is safe to write

* **Absolute ceiling: 8192 live tacks.** `+0xE4/+0xF14/+0x1D44` must stay `≤ 0x2000`.
  Raising it does **not** grow any buffer: the instance array is a fixed `0x1A0000` bytes
  (`8192 × 0xD0`) created with a literal at `0x18C3490`, and the geometry buffers are fixed
  at `0x1C20000` / `0x258000`. Any capacity `> 0x2000` makes the `imul …,0xD0` index math
  write `(cap − 8192) × 0xD0` bytes past the end of a fixed CPU array and past the end of
  the GPU buffers → OOB write, GPU fault, hang or crash.
* Capacity `0`/negative → capacity-derived arithmetic (`div`/`cmova` in `0x18C1xxx`,
  `0x18C0xxx`) and the 8192-instance index math degenerate; treat `0x2000` as
  "do not touch" until the buffer sizes at `0x18C3490`/`0x18C09F0` are also redirected.
* **The practical knob is `TacksPerSecond`** (animation-event data / its runtime float
  copy), because the count is rate-derived and the sim is GPU-indirect. Safe range is
  bounded only by the 8192 alive ceiling: raising the rate far above stock just saturates
  the dead list; over-driving it also raises the `mgr+0x3E38` high-water mark that sized
  the alive-list buffers at init.
* `+0xB0 = 300.0f` is the only unexplained float that could be a runtime rate mirror.
  **Do not write it without a runtime check.** Falsifier: set it to `30.0` and pour — if
  the tack count is unchanged, it is not the rate (it may be a mesh/geometry constant:
  `300` also equals elements-per-instance).

## 5. Confidence and falsifiers

| Claim | Confidence | Falsified if |
|---|---|---|
| Class at `0x4A4E0B0` is the thumbtack system (GPU sim) | **High** | `0x40527A0` name block belongs to a different class than the vtable at `0x40526F8`, or the live object never binds `Thumbtack *` buffers |
| Record block is uploaded as a GPU constant buffer each frame | **High** | `0x14175FDF0` turns out to copy somewhere other than a mapped/GPU constants ring |
| Count is `TacksPerSecond` (event param id 7), not a record field | **Medium-High** | a CPU consumer of a record field is found that feeds the spawn count (none found; T5 also negative) |
| Instance hard cap = 8192 (`0x2000`, `0x1A0000/0xD0`) | **High** | a second instance buffer with a larger capacity is found |
| `+0xB0 = 300.0f` may be the rate mirror | **Low-Medium** | it is read only by geometry code, or the pour rate does not change when it is written |
| T1's `+0x393C = 0x1A0000` "instance bytes" | **Corrected** | that site (`0x1030690`) is the animation-notify dedupe object (`[r8+0x18]`), not the manager; the 0x1A0000 in the *manager* descriptor comes from `0x18C34F1` |

## 6. Explicit unknowns

1. The CPU instruction/loop that turns `TacksPerSecond` into a per-frame spawn count
   (the notify handler for `SpawnThumbtacksStart`). Not found.
2. Whether `TacksPerSecond` has a runtime float mirror inside the manager (candidate
   `+0xB0`).
3. Which of the 3 records is "active" per pour state; `0x18BF080` copies the origin into
   all three but only uploads the record-0 block.
4. Whether the alive-list capacity is 8192 or lower at runtime (`mgr+0x3E38` high-water).

## 7. Reproduce

```
python .local\addons-analysis\thumbtacklimit\disasm.py "C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe" 0x18BF2B5 40
python animation\tools\inspect-pe-function.py "<exe>" 0x14175FDF0 out.json
python animation\tools\inspect-pe-function.py "<exe>" 0x141709BA0 out.json   # FNV-1a64 param schema
python animation\tools\inspect-pe-function.py "<exe>" 0x1418C09F0 out.json   # GPU buffer sizes
python animation\tools\find-pe-byte-signature.js "00001A00" "<exe>" 40
```
