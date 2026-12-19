# SPEC — `thumbtacklimit`

**Written by:** W2, 2026-11-09, from the reference binary alone.
**Method:** Ghidra 12.2 headless (`export/decompiled.c`, 55 functions) cross-checked
against `capstone` disassembly of every site that matters, because the decompiler loses
exact displacement values. Every RVA and byte below is quoted from machine code, with
the reference's own RVA for that check in brackets so it can be re-verified.
**Cleanroom:** this document describes behaviour and offsets. No code, strings or assets
from the reference were copied into `src/`.

All RVAs in this document are RVA of **`WWE2K26_x64.exe`** (the game), not of the plugin.

---

## 1. Purpose

WWE 2K26 caps the number of thumbtacks that can exist on screen at once at **8192**
(`0x2000`). The cap is enforced twice: a count field in a CPU-side "tack manager"
object, and the size of the D3D11 instance buffers that mirror each tack. The reference
raises the cap, retargets those buffers, and optionally re-tunes how a "pour" spreads
tacks. Its INI also states that it makes pours "spread out like a real splat".

## 2. Startup sequence (measured)

`DllMain(DLL_PROCESS_ATTACH)` → `DisableThreadLibraryCalls` → `FUN_180001030` (RVA
`0x1030`), which:

1. `GetModuleFileNameA(plugin)` → directory → `"%s\ThumbtackLimit.ini"` (opening statements of
   `FUN_180001030`).
2. Reads 18 keys with `GetPrivateProfileIntA` / `GetPrivateProfileStringA` + `strtod`
   (statements 2–30 of `FUN_180001030`).
3. `GetModuleHandleA(0)` and `GetModuleFileNameA(0)`; the path must contain the literal
   `WWE2K26_x64.exe` [RVA `0x177B`], else it returns without touching anything.
4. Build gate (§3). Any failure returns without touching anything.
5. Enumerates PE sections with `Characteristics & IMAGE_SCN_CNT_CODE` (up to 8) into a
   `{start,end}` range table [RVA `0x1810`–`0x1856`]. Every later pointer it is about to
   write is range-checked against that table, i.e. "is this address inside the game's
   own code?".
6. Signature anchors (§4).
7. Resolves the tack manager (§5), builds hook tables, starts one poll thread
   (`CreateThread`, `Sleep(100)`) which applies data patches and pointer swaps.

The DLL never rewrites a single instruction byte of the game's `.text`. That is the most
important finding of this recon: **it is a data/pointer patcher, not an inline patcher.**
Aurora's version must not "find and replace bytes" in game code, because the reference
does not.

## 3. Build gate (exact)

Read at the in-memory `IMAGE_NT_HEADERS` of the host image
(`e_lfanew = [base+0x3C]`):

| Check | Offset | Expected | Reference RVA |
|---|---|---|---|
| `FileHeader.TimeDateStamp` | `NT + 0x08` | `0x6AB5B298` | `0x17A0` |
| `OptionalHeader.SizeOfImage` | `NT + 0x50` | `>= 0x0004A47048` | `0x17C6` |
| `OptionalHeader.SizeOfHeaders`/section table walk | `NT + 0x14`, `NT + 0x18` | standard | `0x17EF` |

`0x6AB5B298` is a Unix timestamp; the reference labels it `2026-10-07 update` in its own
`.rdata` (RVA `0x131E8`). We gate on the number, not the label.

`SizeOfImage >= 0x4A47048` is a *lower bound*, not equality; a bigger future image still
passes this check and must then pass §4.

## 4. Code anchors (exact bytes)

Five runs, each compared as a whole with SIMD equality and **no tolerance**. One wrong
byte disables the plugin. Bytes are presented as the required in-memory contents.

### A1 — `0x0279D070`, 24 bytes [reference RVA `0x18FF`–`0x192F`]

```
40 53 48 83 EC 50 80 79 19 01 48 8B D9 75 16 48
8B 49 10 48 85 C9 74 2A
```
`push rbx; sub rsp,0x50; cmp byte [rcx+0x19],1; mov rbx,rcx; jne +0x16;
mov ecx,[rcx+0x10]; test rcx,rcx; je +0x2A`
This is the game's D3D11 **buffer-wrapper validator**. The reference also *calls* it,
so its `+0x19`/`+0x1C` field meanings leak into the reference's diagnostics
(`%s wrapper %p: +0x19=%u +0x1C=%u, expected 0 / 1`).

> Note on the bytes: the reference implements this as `movdqu` (16 bytes at `+0x00`)
> plus `movq` (8 bytes at `+0x10`) compared against two `.rdata` constants at RVA
> `0x13060` and `0x13050`. Concatenating them gives exactly the 24 bytes above. The
> `movq` zero-fills the upper half of the XMM register, which is why the second
> constant is padded with eight `00` bytes.

### A2 — `0x027B1270`, 21 bytes [reference RVA `0x1958`–`0x1986`]

```
48 89 5C 24 18 48 89 6C 24 20 56 57 41 56 48 81
EC B0 00 00 00
```
`mov [rsp+0x18],rbx; mov [rsp+0x20],rbp; push rsi; push rdi; push r14;
sub rsp,0xB0` — **wrapper-create** prologue.

The reference verifies this twice with two overlapping 16-byte compares
(`0x27B1270` against `.rdata 0x13080`, `0x27B1275` against `.rdata 0x13070`). The two
constants are mutually consistent and the union is the 21 bytes above.

### A3 — `0x027B2650`, 18 bytes [reference RVA `0x198C`–`0x19CB`]

```
40 55 53 56 41 57 48 8D 6C 24 C1 48 81 EC 88 00
00 00
```
`push rbp; push rbx; push rsi; push r15; lea rbp,[rsp-0x3F]; sub rsp,0x88` —
**wrapper-bind** prologue. Verified as `qword` + `qword` + `word` zero-compare at
`0x27B2650`, `0x27B2658`, `0x27B2660`.

### A4 — `0x027B7680`, 12 bytes [reference RVA `0x19D1`–`0x19F2`]

```
48 89 5C 24 20 55 56 57 48 83 EC 70
```
`mov [rsp+0x20],rbx; push rbp; push rsi; push rdi; sub rsp,0x70` —
**wrapper-update** prologue. Verified as `qword` XOR + `dword` XOR.

### A5 — `0x026E7460`, 10 bytes [reference RVA `0x19F8`–`0x1A1E`]

```
4C 8B C1 48 8B 0D D6 FB 35 02
```
`mov r8,rcx; mov rcx,[rip+0x0235FBD6]` — **instance-array locator**. Verified as
`dword` XOR, `word` XOR and a `dword` compare against the instruction's own `rel32`.
The `rel32` is build-specific, which is why this anchor is a strong build fingerprint.

## 5. Pointer anchor (exact)

| Slot RVA | Must hold | Meaning | Reference RVA |
|---|---|---|---|
| `0x0404BCC8` | `image_base + 0x018BE0B0` | tack-manager vtable slot 0 | `0x1A20`–`0x1A3D` |

The reference accepts either `image_base + 0x18BE0B0` or the same value computed from
the relocated module base, i.e. it tolerates ASLR. Anything else produces
`manager vptr %p is not exe+0x%lX` (in `FUN_180003BD0`, RVA `0x3BD0`; message string at
`.rdata 0x13318`) and disables the write path.

## 6. Manager object layout (exact)

The manager is a heap object reached through one global pointer:

| Address | Type | Meaning | Reference RVA |
|---|---|---|---|
| `exe + 0x4A47040` | `void*` | pointer to the tack manager; `0` until the game creates it | `0x24B4` |
| `mgr + 0x0000` | `void*` | vptr; must equal `base + 0x404BCC8` | `0x3ACD` |
| `mgr + 0x00A4` | `uint32` | applied tack capacity | `0x2985` |
| `mgr + 0x00E0` | `uint32` | "validated" flag written by the reference | `0x3AFB` |
| `mgr + 0x00E4` | `uint32` | capacity mirror, must equal `+0xA4` | `0x3AAE` |
| `mgr + 0x393C` | `uint32` | instance-array byte size, must equal `capacity * 0xD0` | `0x3ABA` |
| `mgr + 0x0110` | 3 × `float` | pour record 0 spread block | `0x4631` |
| stride between pour records | `0x0E30` | 3 records processed | `0x49E7` |

`0xD0` (208 bytes) is the per-thumbtack instance stride; `capacity * 0xD0` must fit the
game's own instance array or the reference declines to change the capacity.

## 7. The `[Pour]` field writes (exact original → replacement)

For each of the three pour records (`i = 0,1,2`, base
`B = mgr + 0x110 + i*0xE30`) the reference performs a **read-compare-write** per field:

| Target | Width | Field | Config key |
|---|---:|---|---|
| `B + 0x00` | 12 B | `[spreadH, spreadV, spreadH]` | `Pour.SpreadHorizontal` / `.SpreadVertical` |
| `B + 0x10` | 12 B | `[velH, velV, velH]` | `Pour.VelocitySpreadHorizontal` / `.VelocitySpreadVertical` |
| `B − 0x60` | 8 B | `[bounceMin, bounceMax]` | `Pour.BounceMin` / `.BounceMax` |
| `B − 0x3C` | 4 B | `settleSpeed` | `Pour.SettleSpeed` |

Absolute offsets for record 0 are `0xB0, 0xB4, 0xD4, 0x110, 0x114, 0x118, 0x120, 0x124,
0x128` (9 floats per record, 27 floats total).

**The "original bytes" are not fixed.** The reference reads the current float and only
writes when it differs, so the operation is idempotent and safe to re-run (measured at
`0x467C`–`0x479C`: read, `ucomiss`, branch to write or skip). Our implementation keeps
that property; the offline test asserts the second pass rewrites nothing.

Replacement values are the configured floats converted to IEEE-754 binary32. With the
documented defaults the bytes for record 0 are exactly:

```
0x110: 00 00 70 42   ; 60.0
0x114: 00 00 80 40   ; 4.0
0x118: 00 00 70 42   ; 60.0
0x120: 00 00 B4 42   ; 90.0
0x124: 00 00 20 41   ; 10.0
0x128: 00 00 B4 42   ; 90.0
0x0B0: CD CC CC 3D   ; 0.1
0x0B4: CD CC 4C 3E   ; 0.2
0x0D4: 00 00 70 41   ; 15.0
```

## 8. Capacity semantics (exact)

Formal transform, measured at reference RVA `0x172D`–`0x174E`:

```
capacity = max(0x2000, MaxThumbtacks)
capacity = min(0x100000, capacity)
capacity = capacity & 0x1FFFE0          ; 32-aligned
```

Worked examples: `0 → 0x2000`; `8193 → 0x2000`; `196608 → 196608`; `0x100001 →
0x100000`; `0xFFFFFFFF → 0x100000`.

The transformed value is **not** applied immediately. It becomes the live capacity only
after the game's own wrapper validator accepts the instance buffers
(`FUN_180002480`, RVA `0x2480`); on rejection the live capacity stays `0x2000`. When the
capacity is applied, the reference:

* writes `mgr + 0xA4 = capacity` [RVA `0x2985`, inside `FUN_180002900`];
* requires/expects `mgr + 0xE4 == capacity` and `mgr + 0x393C == capacity * 0xD0`
  before its own accessor reports success [RVA `0x3AAE`–`0x3ACA`];
* forwards `capacity >> 5` to the game's instance allocator instead of the stock
  `0x2000 >> 5 = 0x100` (`FUN_180002860`, RVA `0x2860`).

`KeepOldPours` selects the overflow policy where the tack budget is consulted:
`count + perPour + 500 < capacity` decides whether to keep existing tacks or recycle the
oldest pour (`FUN_1800031F0`, RVA `0x31F0`; five sites). With the value `0` the oldest
pour is released to make room.

## 9. GPU buffer handling (why the limit alone is not enough)

The reference calls the game's own wrapper validator (`A1`), wrapper-create (`A2`),
wrapper-bind (`A3`) and wrapper-update (`A4`) as helpers, and swaps three
(function-pointer, data) pairs in the game's wrapper objects for its own replacements
(reference RVAs `0x1B9C`–`0x1C53`, `0x230C`–`0x2470`). Its own replacements:

* identify the buffer by its descriptor (`size`, `stride`, `+0x19`, `+0x1C`) — the
  diagnostics `%s wrapper %p: size %u stride %u, expected %u / %u` and
  `%s wrapper %p: [+0x10] is NULL` [RVA `0x13339`, `0x1339D`] — and
* compare-and-swap the object's data pointer to a larger backing store the plugin
  allocated (reference RVA `0x42xx`/`0x4Cxx` via `compare_exchange`-style helper at
  RVA `0x4280`).

`GetTickCount`/`Sleep(100)` poll loop keeps re-validating because the game recreates
these wrappers per match. This part is documented here for completeness; it is **not**
implemented by us yet (REPORT.md §6).

## 10. Configuration semantics

All 18 keys, their compiled-in defaults (measured from `.rdata` at RVA `0x13000`,
floats listed in declaration order) and the post-parse clamps:

| Section/Key | Type | Default | Post-parse rule |
|---|---|---:|---|
| `Pour.Enabled` | int 0/1 | `1` | — |
| `Pour.SpreadHorizontal` | float | `60.0` | raw |
| `Pour.SpreadVertical` | float | `4.0` | raw |
| `Pour.VelocitySpreadHorizontal` | float | `90.0` | raw |
| `Pour.VelocitySpreadVertical` | float | `10.0` | raw |
| `Pour.BounceMin` | float | `0.1` | raw |
| `Pour.BounceMax` | float | `0.2` | raw |
| `Pour.SettleSpeed` | float | `15.0` | raw |
| `Pour.AreaScale` | float | `2.0` | `<0.1 → 0.1` |
| `Pour.EvenArea` | int 0/1 | `1` | — |
| `Pour.TacksMultiplier` | float | `1.0` | `<0.1 → 0.1` |
| `Pour.TacksPerBag` | int | `0` | `0 = stock`; clamp `0…0x100000` |
| `Pour.TacksPerSecond` | float | `9000.0` | `<0 → -1 (unset)`; `0…<1 → 1`; `>1e6 → 1e6` |
| `Pour.ThrowForce` | float | `160.0` | `<0 → -1 (leave game value)` |
| `Pour.SpreadArea` | float | `450.0` | `<0 → -1` |
| `Pour.AimOffset` | float | `0.0` | `<0 → -1` |
| `Pour.PourSeconds` | float | `3.8` | clamp `0…30` |
| `ThumbtackLimit.MaxThumbtacks` | uint | `65536` | §8 transform |
| `ThumbtackLimit.KeepOldPours` | int 0/1 | `1` | — |

`Enabled == 0` disables the whole pour patch. `EvenArea` and `AreaScale` together decide
whether the "modified pour" path is active (reference RVA `0x186D`–`0x1898`).

## 11. Failure modes

| Condition | Reference behaviour | Requirement for us |
|---|---|---|
| Host executable is not `WWE2K26_x64.exe` | return, no writes | same |
| `TimeDateStamp` / `SizeOfImage` mismatch | return, no writes | same, and log the observed values |
| Any of A1–A5 missing | return, no writes | same; never patch a subset |
| Anchor matches at a *different* RVA | reference does not support this (fixed RVAs only) | optional unique-relocation scan, off by default, refuse on ambiguity |
| Vtable slot `0x404BCC8` holds something else | return, no writes | same |
| Manager pointer still `0` | polls for up to the life of the thread | bounded poll, then give up and log |
| Instance array too small for `capacity*0xD0` | capacity stays `0x2000` | same, but we *refuse above 8192* until §9 exists |
| Malformed INI | `strtod` yields `0`/`NaN` on garbage; values silently become `0`/`NaN` | reject the file and use stock values |
| Two game builds coexist in one process | not possible for this target | n/a |

**`strtod` is a genuine defect in the reference:** `nan` and `inf` parse successfully and
flow into float compares and writes. Our parser rejects them (§12).

## 12. Config format decision (ours, not theirs)

Justification is in REPORT.md §3; the decision is: **do not read `ThumbtackLimit.ini`**.
Aurora reads `DataCtrlLink.ThumbtackLimit.ini` from the game directory in the loader's
own convention — flat, sectionless, dotted keys, strictly validated, file rejected
whole on any unknown/duplicate/malformed key, `strtod` never used, `nan`/`inf`/exponent/
hex unrepresentable, 16 KiB cap, regular non-link file only.

## 13. What Aurora does instead

| Reference mechanism | Aurora implementation |
|---|---|
| Fixed-RVA SIMD byte compares, no relocation | same table as data (`tack_layout.hpp`), plus an opt-in unique-relocation scan exercised by the offline test |
| `GetPrivateProfileIntA` + `strtod`, silently accepts garbage | strict dotted-key parser with documented clamps and whole-file rejection |
| Capacity computed in place, applied after a poll | `make_plan()` is a pure function; the plugin applies it after the same kind of validation |
| Writes 27 floats per pour with read-compare-write | identical, and asserted byte-for-byte by the offline test |
| Hooks D3D11 wrappers by swapping pointers | **not implemented** — planned follow-up, blocked on the same wrapper knowledge |
| One process-global stop flag, no unload path | `ThumbtackLimitStop()` export for symmetry; the loader is not expected to call it |

Aurora deliberately **fails closed on capacity**: values above the stock 8192 are
refused unless the operator sets `Limit.AllowAboveStockCapacity=1`, because the GPU
buffer redirect in §9 is not implemented. That is stricter than the reference, whose
stock default is already `65536`.

## 14. Buffer retargeting mechanism (from the reference's own logic)

Recovered 2026-11-11 from the reference decompilation
(`.local/addons-analysis/thumbtacklimit/export/decompiled.c`, lines ~1990-2060). This is how the
original raises the *world* capacity, as opposed to per-pour tuning.

- The reference keeps a descriptor template and a table `DAT_1800133f0` of four entries, each
  `{u32 offset, u32 stride}`, walked in a four-iteration loop.
- For each entry it builds a wrapper descriptor: copies template bytes at `+0x18`, `+0x19`,
  `+0x1b`, `+0x1c`, `+0x1d`, sets `+0x24 = stride * count`, then calls the game's
  buffer-create through `DAT_180019168` (the function anchored at `0x27B1690`).
- `count` is read from `*(uint *)(param_1 + 1)` - the caller-supplied element count, not a
  constant inside the builder. **That is the lever**: buffers are sized `stride * count` at
  creation, so a larger count yields larger buffers.
- It then validates every descriptor (`+0x24` equals `stride * count`, first two qwords
  non-null) and tears the set down if any check fails - its own fail-closed behaviour.

Wrapper layout confirmed: `+0x10` data pointer, `+0x19` type byte, `+0x1b/+0x1c/+0x1d` flags,
`+0x24` element count.

**Consequence for our implementation:** raise the capacity the builder is called with
(`+0xE4`/`+0xF14`/`+0x1D44` and the `0x18C1341` stamp) and the four descriptor sizes follow
automatically. We do not hand-patch `0x1A0000`/`0x1C20000`/`0x258000`; that would be a
different and riskier mechanism than the original's.

Still required: a hook on the create/bind path to re-issue the four descriptors with the larger
count, and keeping `+0x393C` (`capacity * 0xD0`) in step.