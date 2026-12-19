# T5 — do the pour records contain count/rate fields we can write?

**Worker:** T5 (offline, read-only, cleanroom). **Date:** 2026-11-10 (America/New_York).
**Question:** does the tack manager's pour record contain a count/rate field that changes
*how many* tacks appear, and can the plugin safely write it?

**Answer in one line:** **No count and no rate field exists in the pour record.** The only
count-like integers in a record are (a) the two capacity mirrors (`0xE4`, re-stamped at
runtime into `0xA4` with a *hard-coded literal*) and (b) the array-geometry pair
`300 / 0x258000`, which is *elements-per-instance / total elements*, not a spawn count.
The reference's `Pour.TacksPerBag` / `TacksPerSecond` / `TacksMultiplier` are **not** a
write to this object at all — they are computed inside the reference's own hook and land
in a *different* object (`[X+0x1060]`, `X = *(param_1+0x10)`), and **no function in the
whole image touches a `+0x1060` displacement** (§6). So there is nothing to write for
counts/rates: **no evidence**.

Image: `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe`,
1,027,510,048 B, SHA-256 `7F9C2461…2F63FDD5`, `ImageBase 0x140000000`,
`TimeDateStamp 0x6AD18546`. No game launch, no writes to game files, no plugin source
edited, no git.

---

## 1. Method

| Tool | Use |
|---|---|
| `.local/addons-analysis/thumbtacklimit/disasm.py` (capstone) | full-body disassembly of the ctor and three consumers |
| `animation/tools/scan_pe_field_offset_accesses.py` | exception-table-bounded field scans (`0x240/0x244/0x24C`+copies, `0xE30`, `0x1060/0x1068/0x1070`) |
| `animation/tools/find-pe-byte-signature.js` | immediate `0x258000` / `0x1A0000` literal search |
| `python struct` read of the referenced `.xpdata` constant vector | stock float values |

Evidence directory: `.local/addons-analysis/thumbtacklimit/T5/`
(`ctor-full-u8.txt` = whole ctor `0x18BDB60–0x18BE77E`, `fn-18C11F0.txt`,
`fn-18C09F0.txt`, `fn-18C3490.txt`, `fn-18C1700.txt`,
`field-scan-240-cluster.json/.log`, `field-scan-e30.json/.log`, `field-scan-1060.json`).

**Frame of reference (this is what T1/T2 missed):** the *record block base* is
`B0 = mgr + 0x20 + i*0xE30`, **not** the record base `B = mgr + 0x110 + i*0xE30`.
`B = B0 + 0xF0`. Any field written through `B0` appears as a "block-relative" displacement
(`+0x84`, `+0xC4`, …) and is invisible to a scan for the absolute `+0xA4`/`+0xE4`. All
three blocks are `memset(B0, 0, 0xE30)` first (`0x18BE10A`, `0x18BE1F5`, `0x18BE2E3`,
helper `0x143622080`), so **every field not listed below is stock 0**.

---

## 2. Authoritative ctor field list, per `0xE30` record block

`B0 = mgr+0x20` (record 0), `mgr+0xE50` (record 1), `mgr+0x1C80` (record 2).
`B = B0+0xF0` = the `0x110`-anchored record the reference uses.

| B0+ | mgr+ (rec0) | mgr+ (rec1) | mgr+ (rec2) | W | Type | Immediate written | Rec0 store RVA | Note |
|---|---|---|---|---|---|---|---|---|
| `0x80` | `0xA0` | `0xED0` | `0x1D00` | 4 | u32 flags | `bit0 = (mgr[0x10]!=0)`, `bit1 = (mgr[0x11]!=0)`, then `&= 0x0FFFFFFF` | `0x18BE119…143` | derived from `mgr+0x10/+0x11` (ctor sets `word [mgr+0x10]=0x0101`) |
| `0x90` | `0xB0` | `0xEE0` | `0x1D10` | 4 | float | `0.25` (`3E800000`) bounce min | `0x18BE167` | |
| `0x94` | `0xB4` | `0xEE4` | `0x1D14` | 4 | float | `0.45` (`3EE66666`) bounce max | `0x18BE171` | |
| `0xA0` | `0xC0` | `0xEF0` | `0x1D20` | 4 | float | `1.0` (`3F800000`) | `0x18BE17B` | unlabelled |
| `0xA4` | `0xC4` | `0xEF4` | `0x1D24` | 4 | float | `1.0` | `0x18BE185` | unlabelled |
| `0xA8` | `0xC8` | `0xEF8` | `0x1D28` | 4 | float | `4.0` (`40800000`) | `0x18BE18F` | unlabelled |
| `0xAC` | `0xCC` | `0xEFC` | `0x1D2C` | 4 | float | `8.0` (`41000000`) | `0x18BE199` | unlabelled |
| `0xB0` | `0xD0` | `0xF00` | `0x1D30` | 4 | float | `1500.0` (`43960000`) | `0x18BE153` | unlabelled; **not** `ThrowForce`/`SpreadArea` (160/450) |
| `0xB4` | `0xD4` | `0xF04` | `0x1D34` | 4 | float | `5.0` (`40A00000`) settle | `0x18BE1A3` | `Pour.SettleSpeed` target; stock ≠ ref's 15.0 |
| `0xB8` | `0xD8` | `0xF08` | `0x1D38` | 4 | float | `0.9` (`3F666666`) | `0x18BE1AD` | unlabelled |
| `0xC0` | `0xE0` | `0xF10` | `0x1D40` | 4 | float | `-1.0` (`BF800000`) | `0x18BE15D` | sentinel |
| **`0xC4`** | **`0xE4`** | **`0xF14`** | **`0x1D44`** | 4 | **u32** | **`0x2000`** | `0x18BE149` | capacity mirror (ctor only) |
| `0xDC` | `0xFC` | `0xF2C` | `0x1D5C` | 4 | **u32** | **`8`** | `0x18BE1B7` | small count-like int, unlabelled |
| `0xF0` | `0x110` | `0xF40` | `0x1D70` | 4 | float | `15.0` (xmm2 lane0) spread H | `0x18BE6AF` | `Pour.SpreadHorizontal` |
| `0xF4` | `0x114` | `0xF44` | `0x1D74` | 4 | float | `15.0` (lane1) spread V | `0x18BE6BC` | `Pour.SpreadVertical` |
| `0xF8` | `0x118` | `0xF48` | `0x1D78` | 4 | float | `15.0` (lane2) spread H | `0x18BE6C9` | |
| `0xFC` | `0x11C` | `0xF4C` | `0x1D7C` | 4 | float | `5.0` (`40A00000`) | `0x18BE1C1` | unlabelled |
| `0x100` | `0x120` | `0xF50` | `0x1D80` | 4 | float | `15.0` (same xmm2, lane0) vel H | `0x18BE701` | `Pour.VelocitySpreadHorizontal` |
| `0x104` | `0x124` | `0xF54` | `0x1D84` | 4 | float | `15.0` (lane1) vel V | `0x18BE70E` | `Pour.VelocitySpreadVertical` |
| `0x108` | `0x128` | `0xF58` | `0x1D88` | 4 | float | `15.0` (lane2) vel H | `0x18BE71B` | |
| **`0x220`** | **`0x240`** | **`0x1070`** | **`0x1EA0`** | 4 | **u32** | **`300`** (`0x12C`) | `0x18BE1D5` | geometry: elements (12 B) per instance |
| **`0x224`** | **`0x244`** | **`0x1074`** | **`0x1EA4`** | 4 | **u32** | **`0x258000`** = 8192×300 | `0x18BE1DF` | geometry: total element count |
| `0x22C` | `0x24C` | `0x107C` | `0x1EAC` | 4 | u32 | `1` | `0x18BE1E9` | enum/flag |

Out-of-block ctor stores that matter to the gate (recorded for completeness):
`mgr+0x10` = `0x0101` (word, `0x18BE0F3`), `mgr+0x12` = 0, `mgr+0x18` = 0,
`mgr+0x4064` = 0 (atomic `xchg`, `0x18BE102`), `mgr+0x4060` = 0 (`0x18BE53D`),
`mgr+0x36D4` = `0x01010000`, `mgr+0x3E30` = `-1`, `mgr+0x36F8` = `-1.0`,
`mgr+0x3DF0/0x3E04/0x3E18` = `1.0`, `mgr+0x3E2C` = `1.0`, `mgr+0x3DE0…` = 0.

**Stock float constants come from `.xpdata 0x42887E0` = `(15.0, 15.0, 15.0, 0.0)`** — one
vector is used for *both* the spread and the velocity block, so all six are `15.0`.

**Only three int fields per record are non-trivial:** `0xE4 = 0x2000`, `0xFC = 8`,
and the `0x240/0x244/0x24C = 300 / 0x258000 / 1` triple. Nothing in the record is a
per-pour count, a per-second rate, or a "tacks per bag".

---

## 3. The record block is rebuilt at runtime — `0xA4` really exists

`0x18BF080` (manager update) does, at `0x18BF131`:

```
mov  r8d, [rdi+0x4060]      ; "emitter state" int
lea  rdx, [rdi+0x20]        ; <- B0 of record 0
mov  rcx, rdi
call 0x18C11F0              ; build/refresh the emitter descriptor in-place
```

`0x18C11F0` (`fn-18C11F0.txt`) then writes **into the record block itself**
(`rbx = mgr+0x20`):

| B0+ | mgr+ | value | store |
|---|---|---|---|
| `0x80` | `0xA0` | flags re-derived from `mgr+0x10/+0x11` | `0x18C13CB`, `0x18C13E0` |
| **`0x84`** | **`0xA4`** | **`0x2000` — hard-coded literal** | `0x18C1341` |
| `0x88` | `0xA8` | `[global+0x7C0]` | `0x18C13AD` |
| `0x8C` | `0xAC` | float selected by a `0x1E`/`0x3C` state compare | `0x18C138A` |
| `0xF0/F4/F8` | `0x110…` | `[mgr+0x3DE0] * k` (spread × scale) | `0x18C13FA…1426` |
| `0x100…` | `0x120…` | `[mgr+0x3DF0]`/`[mgr+0x3E10]` (velocity) | `0x18C1436…1471` |
| `0x1EC` | `0x20C` | the `r8d` argument (`[mgr+0x4060]`) | `0x18C15BF` |
| `0x228` | `0x248` | `8` | `0x18C16B9` |
| `0x230` | `0x250` | `memcpy 0xC00` from `mgr+0x2AB0` | `0x18C16CE` |

Consequences:

1. **`mgr+0xA4` (applied capacity) is real on this build** and is written **with the
   literal `0x2000`, not by reading `mgr+0xE4`.** T2's conclusion "`+0xA4` has no writer"
   and "writing `0xA4` cannot propagate" are both **corrected**: the store exists
   (`0x18C1341`) but is **block-relative**, so it was invisible to an absolute-`0xA4`
   scan. It still does *not* propagate to the buffers (§4), and it is **re-stamped to
   `0x2000` on every descriptor build**, so a one-shot write is clobbered.
2. The record's spread/velocity floats are **recomputed from `mgr+0x3DE0`/`0x3DF0`/`0x3E10`**
   at build time. Writing the record floats survives until the next rebuild only.
3. `0x18C11F0` is called with `B0` as an argument, so records 1 and 2 have their own
   `0xA4`-equivalents at `mgr+0xED4` and `mgr+0x1D04` — consistent with `0xA4 + i*0xE30`.

---

## 4. `300 / 0x258000` are array geometry, not tacks

Resolved from the buffer-descriptor builder `0x18C09F0` (`fn-18C09F0.txt`), which is
called from the same update path (`0x18BF150`):

```
0x18C0A9A  mov [rbp-0x48], 0xE10       ; size  = 3600 bytes
0x18C0AA1  mov [rbp-0x44], 0xC         ; stride = 12 bytes
0x18C0B27  mov [rbp-0x14], 0x12C       ; count = 300
0x18C0B6A  mov [rbp-0x28], 0x12C       ; count = 300 (update)
...
0x18C0B84  mov [rbp-0x48], 0x1C20000   ; size  = 29,491,200 = 8192 * 3600
0x18C0C0D  mov [rbp-0x14], 0x258000    ; count = 2,457,600 = 29,491,200 / 12
0x18C0C36  mov [rbp-0x28], 0x258000
```

Arithmetic chain: `capacity 8192 × 300 elements × 12 B = 29,491,200 B` and
`2,457,600 = 8192 × 300`. So:

* `0x240 = 300` = **12-byte elements per tack instance** (a per-instance vertex/element
  count), *not* tacks per pour.
* `0x244 = 0x258000` = **total element count** = `capacity × 300`.
* Both are `capacity`-derived and are duplicated as **literals** here, exactly like
  `0x1A0000`/`0xD0` in `0x18C3490` (T2 §4). They are stale-by-design if capacity moves.

Independent check: `immediate 0x258000` (`00 80 25 00`) occurs at only 9 code sites —
the three ctor stores (`0x18BE1E5/2D3/3C1`) and the six literals at `0x18C0C10/0x18C0C39`,
`0x18C3BF5/0x18C3C1E`, `0x18C563D`. Nothing reads these record fields as a spawn count.

---

## 5. Integer-field candidates, ranked

| Candidate | Offset (rec0 / rec1 / rec2) | Value | Likely meaning | Evidence | Verdict |
|---|---|---|---|---|---|
| capacity mirror | `0xE4` / `0xF14` / `0x1D44` | `0x2000` | max live tacks for this emitter | ctor `0x18BE149/237/325`; paired with the `0x2000` literal re-stamp at `0xA4` | **capacity**, not a rate |
| applied capacity | `0xA4` / `0xED4` / `0x1D04` | `0x2000` (runtime) | validated capacity | `0x18C1341` | **capacity**; rewritten every build |
| elements/instance | `0x240` / `0x1070` / `0x1EA0` | `300` | 12-B elements per tack | `0x18C0B27`/`0x18C0B6A`, `0xE10 = 300*12` | geometry, **not** a count |
| total elements | `0x244` / `0x1074` / `0x1EA4` | `0x258000` | `capacity × 300` | `0x1C20000 = 8192*3600` | geometry, **not** a count |
| small int | `0xFC` / `0xF2C` / `0x1D5C` | `8` | slots / max sub-emitters / variant index | ctor only; also `[B0+0x228] = 8` at build | **plausible count, unproven** |
| enum | `0x24C` / `0x107C` / `0x1EAC` | `1` | mode/enable | ctor only | not a count |
| build-time int | `0x20C` / `0x103C` / `0x1E6C` | `[mgr+0x4060]` (0 at stock) | emitter-state index | `0x18C15BF` | not a count |
| **rate** | — | — | — | no float in the record is a per-second rate; `1500.0`, `5.0`, `0.9`, `4.0`, `8.0`, `1.0` are all *not* written by the reference and none matches `9000` | **none found** |

---

## 6. Cross-check against the reference's INI semantics — **no evidence for a field write**

From the reference's own decompilation (`.local/addons-analysis/thumbtacklimit/export/decompiled.c`):

| INI key | What the reference actually does | A pour-record field? |
|---|---|---|
| `Pour.TacksPerBag` (int, 0=stock) | parsed to `DAT_180019070`; at spawn time `dVar6 = TacksPerBag / PourSeconds`, then `*piVar1 = clamp(...)` (`decompiled.c:1189–1210`) | **No.** The store target is `piVar1 = (int*)(lVar5 + 0x1060)` where `lVar5 = *(param_1+0x10)` — a **different object**, and the write happens inside the reference's own replacement of the game's spawn function (`FUN_1800029a0`, installed at `decompiled.c:706`). |
| `Pour.TacksPerSecond` (float, 9000) | parsed to `int DAT_180019000`; used as `iVar22 = max(stock count, TacksPerSecond)` then written to the same `+0x1060` (`decompiled.c:1176–1211`) | **No.** Plugin-side arithmetic on a transient value. |
| `Pour.TacksMultiplier` (float, 1.0) | `dVar6 = dVar6 * TacksMultiplier` (`decompiled.c:1185`) | **No.** Pure multiplication; never written to the game object. |

Decisive negative: a whole-image, exception-table-bounded scan for displacement
**`0x1060`** returns 14 candidate functions, **none** in the tack cluster
(`0x18B…0x18C…`); the nearest is `0x14075dc00`. A scan for the triple
`0x240/0x1070/0x1EA0` returns exactly **one** function: the ctor `0x18BDB60–0x18BE77E`.
So:

* the manager's pour record has **no** count/rate field the reference ever touched;
* the reference's count/rate knobs are **hook-local math**, not data patches;
* T5's mandate ("a field we can safely write to change how many tacks appear") is
  **answered negatively** for that class of field.

The reference's spawn-count object (`+0x1060` count, `+0x1068` throw force,
`+0x106C` spread area, `+0x1070` aim offset, `+0x1074/78/7C`, `+0x1080/0x1088`) is
**not identified in this build** — different object, different offsets, not located here.

---

## 7. Safe write set (what the evidence actually supports)

| Offset (rec0/rec1/rec2) | W | Type | Stock | Safe range | Failure mode if set too high |
|---|---|---|---|---|---|
| `0x110/0x114/0x118` + `i*0xE30` | 4 each | float | `15.0,15.0,15.0` | any finite `>= 0` (read-compare-write, idempotent) | visual only; no array index, no crash |
| `0x120/0x124/0x128` + `i*0xE30` | 4 each | float | `15.0,15.0,15.0` | finite, `>= 0` | velocity spread overflow → tacks leave the world volume; no OOB |
| `0xB0/0xB4` (+`i*0xE30`) | 4 each | float | `0.25 / 0.45` | `0 … 1`, min ≤ max | bounce jitter/NaN physics; no OOB |
| `0xD4` (+`i*0xE30`) | 4 | float | `5.0` | `> 0` | settle never completes (tacks stay live → capacity pressure), not a crash |
| `0xE4`/`0xF14`/`0x1D44` | 4 | u32 | `0x2000` | **`0x2000` only** until the buffer redirect (SPEC §9) exists | **hard cap: the instance array is a fixed `8192 × 0xD0` = `0x1A0000` B buffer created with literals at `0x18C3490`, and the geometry buffer is a fixed `29,491,200` B (`8192×300×12`). Any value `> 0x2000` without redirecting those two buffers ⇒ out-of-bounds index into a fixed array ⇒ GPU/CPU OOB read/write, hang or crash. Also `power-of-32` alignment matters (`& 0x1FFFE0`).** |
| `0xA4`/`0xED4`/`0x1D04` | 4 | u32 | `0x2000` (rewritten each build) | do **not** write: it is re-stamped from a literal | writing it changes nothing durable; a *larger* value would still not resize the fixed buffers |
| `0x240/0x244` (+copies) | 4 each | u32 | `300 / 0x258000` | **do not write** — must stay `capacity × 300`/`×12` consistent | OOB in the element buffer |
| `0xFC/0xF2C/0x1D5C` | 4 | u32 | `8` | unknown | unknown |
| `0x240/0x244` readers | — | — | — | — | **no reader identified** (only ctor writes the absolute-triple form) |

**Net:** the only count the plugin may safely influence is the **capacity**, and only
**downward** (`0 < capacity <= 0x2000`, 32-aligned) with no buffer work, or upward only
after the D3D11 buffer redirect exists. There is **no safe count/rate write** for
*how many tacks a pour emits*.

---

## 8. Not proven (explicit)

1. **No reader found** for the record capacity mirrors `0xE4/0xF14/0x1D44`, for `0xA4`
   (block `+0x84`), for `0xFC = 8`, or for `300/0x258000`. Absence of a lexical
   *displacement* hit is not proof they are dead (they may be read through `B0` with the
   same displacement, or via the descriptor copy at `B0+0x230`).
2. **Semantics of the unlabelled floats** `1500.0`, `0.9`, `1.0`, `1.0`, `4.0`, `8.0`,
   `5.0 (@0x11C)`, `-1.0`: not established; none is written by the reference.
3. **What the three records select** (weapon type / surface / emitter slot) is inferred
   from the three parallel blocks and `mgr+0x4040[0..7] == 2` state array, not proven.
4. **The reference's `[lVar5+0x1060]` count object is unidentified** in this build. It is
   *not* the `0x4070` manager (no `+0x1060` displacement anywhere in the tack cluster, and
   `mgr+0x230` — the manager-relative analogue — is memset to 0, which would make the
   game never pour).
5. **`0x18C11F0`'s callers other than record 0** were not enumerated (the `0xED4`/`0x1D04`
   `0xA4`-equivalents are inferred from the `+i*0xE30` structure, not observed).
6. **`0x258000`'s six other immediate sites** (`0x18C3BF5`, `0x18C3C1E`, `0x18C563D`) were
   not disassembled; they are assumed to be further buffer-create literals.
7. **`0xE30`-stride consumers** do not appear as a displacement in any function, so the
   record consumer path is reached only with hard-coded bases (`+0x110`, `+0xF40`,
   `+0x1D70`) or via `B0`; the full consumer chain is not mapped.

---

## 9. Reproduce

```
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18BE170 1568   # whole ctor
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18C1480 656    # 0x18C11F0 descriptor build
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18C0B70 400    # 0x18C09F0 300 / 0x258000 literals
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18C3890 1024   # 0x18C3490 0x1A0000 / 0xD0 literals
python animation\tools\scan_pe_field_offset_accesses.py "<exe>" --offset 0x240 0x244 0x24c 0x1070 0x1074 0x107c 0x1ea0 0x1ea4 0x1eac --json <out> --include-candidates
python animation\tools\scan_pe_field_offset_accesses.py "<exe>" --offset 0x1060 0x1068 0x1070 --json <out> --include-candidates
node animation/tools/find-pe-byte-signature.js 00802500 "<exe>" 40
```

## Next step (owner)

None. Offline evidence only; no game launch, no staging, no plugin source touched.
