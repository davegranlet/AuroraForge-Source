# CAPACITY-ALLOCATION-MAP — who allocates the thumbtack buffers on `0x6AD18546`

**Worker:** S3 (offline, read-only, cleanroom). **Date:** 2026-11-11 (America/New_York).
**Question:** why does raising the tack capacity above 8192 crash world load, and is a coherent
increase possible?

**Verdict: `possible-with-N-changes`, N = 21 immediate sites + 2 runtime preconditions.**
The buffers are ordinary dynamically created D3D11 resources whose size and element count are
supplied by the *caller* as literals. Nothing in the engine is architecturally tied to 8192 — but
the 8192 is re-stated as a **literal in 21 places** across four functions plus the constructor,
including one serialised header and one initialisation constant (`0x257FFF`), and both the GPU
resource and a CPU-side mirror are sized from whichever literal is used at that site. Any subset
patch leaves the set internally inconsistent, which is the observed world-load crash.

---

## 0. Image and method

| Property | Value |
|---|---|
| File | `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` |
| Size / SHA-256 | 1,027,510,048 B / `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5` |
| TimeDateStamp / ImageBase | `0x6AD18546` / `0x140000000` |
| Code location | `.data2` (`RVA 0x1000`…), **no `.text`** — a `.text` scan returns nothing (T2 §1) |

All RVAs are file RVAs; VA = `0x140000000 + RVA`. Method: exception-table (`.pdata`) bounded
function enumeration, so no instruction below is a misaligned decode. Helper written for this task:
`.local/addons-analysis/thumbtacklimit/S3/scan-caps.py` (same PE32+ / 12-byte `RUNTIME_FUNCTION`
parse as the existing `animation/tools/scan_pe_field_offset_accesses.py`, retargeted at immediates).
Single functions dumped with the existing `func-dump.py` / `disasm.py` (capstone), always starting on
an instruction boundary. No game launch, no writes to game files, no plugin source touched, no git.

Evidence: `.local/addons-analysis/thumbtacklimit/S3/`
`wrapper-create-27B1690.txt`, `fn-141567320-allocator.txt`,
`fn-18C3490-instance+element-create.txt`, `fn-18C0870-size-variant.txt`,
`fn-18C54F0-third-site.txt`, `scan-caps-18A0000-18D8000.json`.

---

## 1. Answer to Q1 — who allocates `0x1C20000` and `0x258000`

**Neither is D3D11-API-visible nor static/module memory. Both are fields of the *same* buffer, and
that buffer is allocated by the game's own wrapper-create `0x27B1690`, which does two independent
allocations from one descriptor.**

`0x258000` is not a second buffer: it is the **element count** that is bound to the buffer whose
**byte size** is `0x1C20000`. `0x258000 × 0xC = 0x1C20000`, and the descriptor is built as
`{size = 0x1C20000, stride = 0xC}` in the same five instructions
(`0x18C0B84` size, `0x18C0B99` stride, `0x18C0C0D`/`0x18C0C36` count). The PARITY note that they are
"two buffers sized independently" is refuted.

### 1.1 The allocator side (`0x27B1690`, wrapper-create)

| RVA | Instruction | Meaning |
|---|---|---|
| `0x27B16C3` | `movzx ecx,[rcx+0x19]` | wrapper type byte; `1 → flags 0xAC3`, `2 → 0x400` (`0x27B16D3`/`0x27B16DA`) |
| `0x27B16EF` | `movzx eax,[rbp+0x12]` → `[rbx+0x1A]` | "keep a CPU mirror" flag, taken from descriptor `+0x12` |
| `0x27B1705` | `mov rcx,[rbx]` / `edx=[rbx+0x24]` / `r8d=0x40` / `call 0x1567320` | **CPU allocation of exactly `descriptor.size` (=`[rbx+0x24]`) bytes, alignment 0x40**, result → `[rbx+8]` |
| `0x27B1786`–`0x27B17BB` | `rax=[rcx]` … `call [rax+0xD8]` | **GPU resource creation through the render-device vtable slot `+0xD8`**, device object from global `0x283D8D8`; descriptor built on stack at `[rsp+0x40]` with `ByteWidth=[rsp+0x50]=[rbx+0x24]`; created object → `[rbx+0x10]` |
| `0x27B180C`–`0x27B182F` | `r8d=[rbx+0x24]; rcx=[rbx+8]; … cmp rax,r8; jb` jump table | **`memmove(dst=[rbx+8], src=descriptor+0x20, n=[rbx+0x24])`** — the CPU mirror is filled with *the same* size |
| `0x27B20B0` etc. | tail paths | size-0 / no-source / type-2 cases skip the copy |

So one descriptor field (`+0x24`) drives **GPU byte size, CPU allocation size and copy length
together**. `0x1567320` is a thin engine-heap shim: it reads TLS (`gs:[0x58]`), and tail-calls the
heap context's vtable slot `+0x90` with `(size, align=0x40, tag)`
(`0x1567399`–`0x15673A8`). It is a dynamic allocator, **not** a `.bss` array.

Independent proof it is a GPU resource, not module memory: the created object carries a
`[rax+0x40]`/`[rax+0x48]` vtable (map/unmap style calls at `0x27B17E8`, `0x18C56AC`), and the
whole set is later released through `[rax+0xA0]` (`0x18C3C98`).

### 1.2 The caller side — the ten buffers and their sizes

`0x18C3490` (`0x18C3490`–`0x18C3C62`) is the one-shot **create-all** path. Every entry below is
`lea rcx,[rbx+off]` (the wrapper object) + a stack descriptor `{name, ctx, flags, size, stride, src}`
+ `call 0x27B1690` + bind `0x27B2A70` + update `0x27B7AA0`.

| Wrapper | Size literal | Stride | Bind/update count | Derived from | Site |
|---|---:|---:|---:|---|---|
| `mgr+0x3918` | `0x1A0000` | `0xD0` | `0x2000` | **cap × 0xD0** | `0x18C34F1`, count `0x18C3589`/`0x18C35C8` |
| `mgr+0x39A8` | `0x8000` | 4 | `0x2000` | **cap × 4** | `0x18C35E2` (count reused) |
| `mgr+0x3A38` | `0x8000` | 4 | `0x2000` | **cap × 4** | same literal |
| `mgr+0x3A68` | `0x8000` | 4 | `0x2000` | **cap × 4** | same literal |
| `mgr+0x3708` | 4 | 4 | 1 | const, **init value `0x257FFF`** | `0x18C39C6` |
| `mgr+0x3798` | `0xE10` | `0xC` | `0x12C` | 300×12 — **fixed, not capacity** | `0x18C3AA1` |
| `mgr+0x3828` | `0x1C20000` | `0xC` | `0x258000` | **cap × 300 × 12** | `0x18C3B6D`, counts `0x18C3BF2`/`0x18C3C1B` |
| `mgr+0x3B58` | `0x20` | `0x20` | 1 | const | `0x18C37B8` |
| `mgr+0x3BE8` | `0xC` | `0xC` | 1 | const | `0x18C3886` |
| `mgr+0x3C38` | `0x14` | `0x14` | 1 | const | `0x18C38F2` |

`0x18C3490` ends by calling `0x18C31F0` and `0x18C1700` (`0x18C3C31`, `0x18C3C39`).

Two further **re-create** paths exist and re-state the same numbers:
* `0x18C0870` → `mgr+0x38B8` (`0xE10`) and `mgr+0x38E8` (`0x1C20000`, at `0x18C0920`), then
  re-binds them into a render pass via `call [rax+0x30]` (`0x18C09A3`, `0x18C09B6`).
* `0x18C09F0` → `mgr+0x3798` (`0xE10`), `mgr+0x3828` (`0x1C20000` at `0x18C0B84`),
  `mgr+0x37C8` (`0x12C`), `mgr+0x3858` (`0x258000` at `0x18C0C0D`), `mgr+0x3898` (`0x258000` at
  `0x18C0C36`).

`0x18C54F0` is a **save/copy path**: it writes a header `[r13]=0x12C`, `[r13+4]=0x258000`
(`0x18C5631`, `0x18C5639`) and then `memmove`'s `0xE10` and `0x1C20000` bytes out of the released
buffers (`0x18C5646`, `0x18C5663`). It reaches the manager through the global (`0x18C56D8` →
`0x4A4E0B0`), which is the reader T1 recorded at that RVA.

> **The re-create path is a crash site in its own right.** In `0x18C09F0` the descriptor source
> pointer is `[mgr+0x36D8]+8` and `[mgr+0x36D8]+0xE18` (`0x18C0A16`–`0x18C0A31`, stored at
> `0x18C0AA8` / `0x18C0BA4`). That single block is laid out `[u32 count][pad]` + `0xE10` + `0x1C20000`,
> i.e. sized for 8192. Enlarging the descriptor size makes `0x27B1690` `memmove` more bytes than the
> source block holds — an out-of-bounds read at world load, before any tack exists.

---

## 2. Answer to Q2 — other 8192 assumptions

Exception-table bounded scan of the whole thumbtack cluster (`0x18A0000`–`0x18D8000`, **476
functions**) for `0x2000 / 0x4000 / 0x1A0000 / 0x1C20000 / 0x258000 / 0xE10 / 0x12C / 0xD0`:
48 hits, all accounted for below. There is **no `cmp`/`test` against 8192 anywhere in the cluster**,
no 8192-bound loop, and no `imul …,0xD0` in the cluster at all — indexing is done by the GPU and by
descriptor counts, so there is no CPU-side per-tack walk to fix.

**Capacity-derived literals (must change with capacity):**

| RVA | Instruction | Owner |
|---|---|---|
| `0x18BE149` | `mov dword [rdi+0xE4], 0x2000` | ctor, mirror rec 0 |
| `0x18BE237` | `mov dword [rdi+0xF14], 0x2000` | ctor, mirror rec 1 |
| `0x18BE325` | `mov dword [rdi+0x1D44], 0x2000` | ctor, mirror rec 2 |
| `0x18BE1DF` | `mov dword [rdi+0x244], 0x258000` | ctor, rec 0 total elements |
| `0x18BE2CD` | `mov dword [rdi+0x1074], 0x258000` | ctor, rec 1 |
| `0x18BE3BB` | `mov dword [rdi+0x1EA4], 0x258000` | ctor, rec 2 |
| `0x18C1341` | `mov dword [rbx+0x84], 0x2000` | **per-build re-stamp of `mgr+0xA4`** — a one-shot mirror write is clobbered here every frame rebuild |
| `0x18C34F1` | `mov dword [rbp-0x11], 0x1A0000` | create, instance bytes |
| `0x18C3589` | `mov dword [rbp+0x23], 0x2000` | create, bind count (serves **4** binds: instance + the three `0x8000` lists) |
| `0x18C35C8` | `mov dword [rbp+0xF], 0x2000` | create, instance update count |
| `0x18C35E2` | `mov dword [rbp-0x11], 0x8000` | create, list bytes (×3 wrappers) |
| `0x18C39C6` | `mov dword [rbp+0x2F], 0x257FFF` | create, counter buffer **init data = cap×300−1** |
| `0x18C3B6D` | `mov dword [rbp-0x11], 0x1C20000` | create, element bytes |
| `0x18C3BF2` | `mov dword [rbp+0x23], 0x258000` | create, element bind count |
| `0x18C3C1B` | `mov dword [rbp+0xF], 0x258000` | create, element update count |
| `0x18C0920` | `mov dword [rbp-0x18], 0x1C20000` | re-create A |
| `0x18C0B84` | `mov dword [rbp-0x48], 0x1C20000` | re-create B |
| `0x18C0C0D` / `0x18C0C36` | `= 0x258000` | re-create B bind / update |
| `0x18C5639` | `mov dword [r13+4], 0x258000` | save/copy header |
| `0x18C5663` | `mov r8d, 0x1C20000` | save/copy length |

**Not capacity-derived (must NOT change):** `0x12C`/`0xE10` (= `300` elements × `12` B per instance)
at `0x18BE0DF`, `0x18BE1D5`, `0x18BE2C3`, `0x18BE3B1`, `0x18C0A9A`, `0x18C0B27`, `0x18C0B6A`,
`0x18C3AA1`, `0x18C3B2A`, `0x18C3B53`, `0x18C5631`, `0x18C5646`. Scaling these would break the
per-instance vertex layout, not the capacity.

**Excluded (not thumbtacks):** `cmp eax,0x4000` at `0x18B1A6D`, `0x18B211C`, `0x18B255D` is a generic
ring-buffer wrap test — `lock xadd [rdx+0x5C]` then `cmp eax,0x4000; ja` then
`imul ecx,[rdx+0x58]; add rsi,[rdx+0x50]` (`0x18B1A5E`–`0x18B1A7E`). Different object, different
fields, no manager reference. Also excluded: `sub rsp,0xD0` frames (`0x18A2E03`, `0x18A6405`,
`0x18D3C3D`, `0x18D6EB5`) which are just stack frames.

---

## 3. Answer to Q3 — the coherent change set

Order matters: **the count literal is the lever, and the sizes must be written in the same step as
the count**, because `0x27B1690` allocates from the *descriptor byte size* while bind/update pass an
*element count*; a mismatch is not detected — it is used.

1. **First:** `0x18C3589` (`bind count`) and `0x18C34F1` (`instance bytes`) together. The single
   `0x2000` at `0x18C3589` is reused by four binds, so touching the instance count without touching
   the three `0x8000` list sizes desynchronises four buffers at once. Change `0x1A0000`,
   `0x8000`, `0x2000`(both) as one group.
2. **Same step:** element buffer group — `0x1C20000` (`0x18C3B6D`), `0x258000` (`0x18C3BF2`,
   `0x18C3C1B`), counter init `0x257FFF` (`0x18C39C6`).
3. **Same step:** all three re-create/copy paths (`0x18C0870`, `0x18C09F0`, `0x18C54F0`) or they will
   rebuild/serialise the set at 8192 geometry on the next rebuild.
4. **Same step:** the record mirrors `0xE4`/`0xF14`/`0x1D44`, the record `0x258000` triples, and the
   `0xA4`-block re-stamp site `0x18C1341` (otherwise `mgr+0xA4` returns to 8192 every rebuild).
5. **Precondition, not an immediate:** the source block behind `[mgr+0x36D8]` must be at least
   `0xE18 + cap×3600` bytes, or the re-create `memmove` over-reads (§1.2). No code allocates it at a
   capacity-dependent size in the create path — it is a fixed block, so this is the hard part.
6. Capacity must stay **32-aligned** (the reference's own transform is `& 0x1FFFE0`) and
   `cap × 300 × 12` must stay inside the descriptor's 32-bit size field.

**Net: 21 immediate sites + the mirror/lifetime rule + the `0x36D8` block size.**

---

## 4. Answer to Q4 — is a safe subset possible (e.g. 12288)?

* **Not inherently all-or-nothing.** Every size is arithmetic on a count literal; `12288` is 32-aligned
  and yields instance bytes `12288 × 0xD0 = 0x240000`, element count `12288 × 300 = 0x384000` and
  element bytes `12288 × 300 × 12 = 0x2A30000` — all representable in the 32-bit descriptor fields.
* **But 12288 is not safer than 16384.** The failure mode is not proportional to the value; it is
  proportional to *how many of the 21 sites disagree*. A 12288 test that patches the same 12 sites the
  previous attempt patched will crash for the same reason.
* **The blocker is item 5, not the number.** Because `[mgr+0x36D8]` is a fixed block and the re-create
  path copies `descriptor.size` bytes out of it, any capacity above 8192 needs that block to be
  re-sized (or the re-create copy suppressed) *before* the first re-create, i.e. a whole additional
  mechanism the 2-Series plugin does not have.
* Therefore: **possible-with-N-changes, but not by immediate patching alone.** A minimal honest test is
  a single discriminating one: patch only the create path (`0x18C3490` group) to 12288 with the
  re-create paths left at 8192 and confirm the set survives one buffer rebuild — that isolates whether
  the re-create `memmove` or the literal set is the crash cause. Do not attempt 16384 first.

---

## 5. When capacity actually binds

Owner constraint (2026-11-11): the game allows **three pours per match**, a plain pour carries **450**
tacks, and our count override multiplies per pour. World total = `3 × 450 × m`.

| Multiplier | Tacks | vs 8192 ceiling |
|---:|---:|---|
| 1× | 1,350 | 16 % |
| 3× | 4,050 | 49 % |
| 6× | 8,100 | 99 % |
| **6.07×** | **8,192** | **binding point** |
| 7× | 9,450 | 15 % over |

**Capacity work is not needed at or below `m ≈ 6.07`.** Nothing degrades before the ceiling: the
instance array is simply a fixed `8192 × 0xD0` CPU mirror plus its GPU twin (§1.2), and the three
per-pour records each carry their own `0x2000` mirror — there is no per-pour budget check in the
cluster that could trim a pour early (the reference's `count + perPour + 500 < capacity` /
`KeepOldPours` logic lives in *its* hook, `FUN_1800031F0`, and has no counterpart here).

**At exactly 8,192 the honest statement is: the buffer fills, and no CPU-side trim or recycle exists
to meet it.** What is *not* provable offline: whether the compute shader clamps the append index to the
`0x2000` value uploaded in the pour record (`0x18C1341`), which would make the result "excess pours
dropped" rather than "OOB write". Two facts bound the answer:

* the shaders are not in this image (D3D11 resources are created here, shader semantics are not), and
* no `cmp`/`test`/loop against `0x2000` exists anywhere in the 476-function cluster, so the CPU cannot
  be doing the trimming.

So below 8,192 capacity is irrelevant and no crash is possible from the capacity path; the ceiling is a
hard wall at 8,192, and the 6.07× multiplier is the only practical limit that matters for this feature.
Raising capacity is only worth doing if the per-pour multiplier must exceed ~6.

---

## 6. Table of record (address → what it is → evidence)

| Address | What it is | Evidence |
|---|---|---|
| `0x27B1690` | wrapper-create: CPU alloc + GPU create + copy, all from `[desc+0x24]` | `S3/wrapper-create-27B1690.txt` |
| `0x27B1705` | `call 0x1567320` — CPU alloc of `size`, align 0x40 | ib. |
| `0x27B17BB` | `call [rax+0xD8]` — render-device vtable, resource create → `[wrapper+0x10]` | ib. |
| `0x27B182F` | `memmove` of `size` bytes from `desc+0x20` into `[wrapper+8]` | ib. |
| `0x1567320` | engine heap shim → heap vtable `+0x90` (dynamic, not `.bss`) | `S3/fn-141567320-allocator.txt` |
| `0x18C3490` | create-all: the 10 buffers | `S3/fn-18C3490-instance+element-create.txt` |
| `0x18C34F1` / `0x18C3589` / `0x18C35C8` | instance bytes `0x1A0000`, bind/update count `0x2000` | ib. |
| `0x18C35E2` | three list buffers `0x8000` = cap×4 | ib. |
| `0x18C39C6` | counter init data `0x257FFF` = cap×300−1 | ib. |
| `0x18C3B6D` / `0x18C3BF2` / `0x18C3C1B` | element bytes `0x1C20000`, bind/update `0x258000` | ib. |
| `0x18C0870` | re-create A (`0xE10`, `0x1C20000`) | `S3/fn-18C0870-size-variant.txt` |
| `0x18C09F0` | re-create B; descriptor source = `[mgr+0x36D8]+8` / `+0xE18` | `T5/fn-18C09F0.txt` |
| `0x18C54F0` | save/copy header `0x12C`/`0x258000` + `memmove` `0xE10`/`0x1C20000` | `S3/fn-18C54F0-third-site.txt` |
| `0x18C1341` | `mgr+0xA4 = 0x2000` re-stamped every rebuild | `T5/fn-18C11F0.txt` |
| `0x18BE149`/`0x18BE237`/`0x18BE325` | ctor capacity mirrors ×3 | `T5/ctor-full.txt` |
| `0x4A4E0B0` | manager singleton (reached again from `0x18C56D8`) | T1 §1, `S3/fn-18C54F0…` |
| `0x1A6D`-class `cmp eax,0x4000` | **unrelated** generic ring wrap | `0x18B1A5E`–`0x18B1AA7` |

**Unresolved / not claimed:** individual buffer *names* per wrapper offset (the class name block
lists `FIB/RIB/…/Alive List A/…` but the offset→name binding is not proven here); whether the shader
clamps the append index at `0xA4`; the size of the allocation behind `[mgr+0x36D8]` (offset layout
`+8` / `+0xE18` is proven, the allocator call site is not).

**Next step (owner):** none required for this analysis. Actionable recommendation: keep
`Limit.MaxThumbtacks` at 8192 and treat `~6×` per-pour multiplier as the feature limit; if more is
wanted, the discriminating test in §4 must be run before any capacity patch is re-enabled.
