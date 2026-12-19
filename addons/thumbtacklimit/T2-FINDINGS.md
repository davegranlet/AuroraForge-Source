# T2 — tack-manager field offsets on build `0x6AD18546`

**Worker:** T2 (offline, read-only, cleanroom). **Date:** 2026-11-10 (America/New_York).
**Verdict in one line:** the pour-record geometry (`0x110`, stride `0xE30`, 9 floats) **and**
the instance-array fields `+0x393C` (byte size `cap*0xD0`) / `+0x3940` (stride `0xD0`) are
**unchanged**; `+0xE4` still holds `0x2000` but is a **per-record** field with three copies;
`+0xA4` is **not reproduced** — nothing in the manager writes or reads it on this build, so
the reference's `[mgr+0xA4]` anchor must come out of the gate.

## 1. Image under test

| Property | Value |
|---|---|
| File | `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` |
| Size | 1,027,510,048 B |
| SHA-256 | `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5` |
| TimeDateStamp | `0x6AD18546` |
| ImageBase / SizeOfImage | `0x140000000` / `0x3DC2E000` |

Section map matters: **this build has no `.text`**. All code lives in `.data2`
(`VA 0x1000`, vsize `0x37E4000`, raw `0x37E3800` at `0x600`). `.xpdata` (`VA 0x37E5000`)
holds the exception directory (**181,358** ranges) plus data. A `.text`-only scan reports
nothing — not evidence of absence.

## 2. Method (existing tools only)

* `animation/tools/find-pe-byte-signature.js` — exact byte search (disp32 / imm32 needles).
* `animation/tools/scan_pe_address_references.js` — RIP-relative / rel32 operand candidates.
* `animation/tools/scan_pe_field_offset_accesses.py` — exception-table-bounded scan for a
  given object displacement (this is what recovered the constructor's exact bounds).
* `animation/tools/verify-pe-signature-rvas.js` — RVA→bytes verifier (used to confirm the
  two wrapper anchors the descriptor path calls).
* `.local/addons-analysis/thumbtacklimit/disasm.py` — capstone windows (aligned by starting
  the window at a known instruction boundary; misaligned windows were discarded).

## 3. Verdict table

| Reference field | Verdict | Proof |
|---|---|---|
| `+0xA4` applied capacity (`0x2000`) | **NOT CONFIRMED — do not use** | manager ctor `0x18BDB60`–`0x18BE77E` contains **no** `[+0xA4]` access at all; `+0xA0` is a flag word |
| `+0xE4` capacity mirror (`0x2000`) | **CONFIRMED offset/value**, but **per-record** (3 copies: `0xE4`, `0xF14`, `0x1D44`) | `mov dword [rdi+0xE4], 0x2000` @ `0x18BE149`; `@0x18BE237` (`0xF14`); `@0x18BE325` (`0x1D44`) |
| `+0x393C` instance-array byte size | **CONFIRMED — byte size**, `0x2000*0xD0 = 0x1A0000` | imm `0x1A0000` @ `0x18C34F1`, stored to `[rdi+0x24]` @ `0x18C354C` with `rdi = mgr+0x3918` (`lea rdi,[rcx+0x3918]` @ `0x18C34D4`) → absolute `mgr+0x393C` |
| `+0x3940` (new: stride) | **CONFIRMED `0xD0`** | imm `0xD0` @ `0x18C3503`, stored to `[rdi+0x28]` @ `0x18C3552` → `mgr+0x3940` |
| `+0x110` pour record, stride `0xE30`, 9 floats | **CONFIRMED unchanged** | see §5 |
| per-instance stride `0xD0` | **CONFIRMED** | `0x18C3503`, `0x18C357E` (bind descriptor), `0x18C3503`→`0x18C354C` size/stride pair |

Recovered class facts (useful regardless): manager ctor = **`0x1418BDB60`–`0x1418BE77E`**
(confirmed by the exception-table scan, not guessed); manager singleton global moved
`0x4A47040` → **`0x4A4E0B0`** (`mov rcx,[rip+0x23667E6]` @ `0x26E78C6`, the already-verified
10-byte anchor at `0x26E78C0`; `0x26E78CA + 0x23667E6 = 0x4A4E0B0`).

## 4. `+0x393C`: count of qwords, or byte size? — **byte size**

The lead's site is real but belongs to a **different object**:

```
0x141030690  mov  r9d, dword [rdx+0x393c]      ; used as an ELEMENT INDEX
0x141030697  mov  dword [rdx+0x3934], eax
0x1410306a5  cmp  qword [r10+r9*8], rax        ; r10 = [r8+0x48]: array of qwords
0x1410306ab  cmp  dword [rdx+0x3940], 1        ; flag == 1
```

* The lead's "unique `mov edx,0x3940` at `0x10306AC`" is **refuted**: the bytes `40 39 00 00`
  at `0x10306AD` are the *disp32* of `cmp dword [rdx+0x3940], 1`. There is no such `mov`.
* On the tack manager `+0x3940` holds the **stride `0xD0`** (`0x18C3552`), not `1`; and
  `+0x393C` holds **`0x1A0000`**. Using `0x1A0000` as a qword index is impossible, so the
  `0x1030550` function cannot be the tack manager. It is a look-alike descriptor in another
  class (same displacement cluster, different meaning).

Therefore `capacity * 0xD0` **is still the right invariant** for `+0x393C`, and the field is
the *byte size* of the instance array, not a count. Stock: `0x2000 * 0xD0 = 0x1A0000`
unchanged arithmetic.

Caveat (important for the gate): `+0x393C`/`+0x3940` are **zeroed by the constructor**
(`mov qword [rdi+0x393c], rbp` @ `0x18BDD54`, `mov dword [rdi+0x3944], ebp` @ `0x18BDD5B`) and
only become `0x1A0000` / `0xD0` when the D3D11 buffer descriptor is created later. A check at
object-creation time will see `0`, not the stock value. Validate **at/after buffer creation**.

## 5. Pour records: still `0x110`, stride `0xE30` — unchanged

Constructor evidence (all disp-based stores, absolute offsets identical to the reference):

* Block stride, three calls to the runtime memset helper:
  `lea rcx,[rdi+0x20]` … `mov r8d,0xE30` (`0x18BE110`/`0x18BE10A`),
  `lea rcx,[rdi+0xE50]` (`0x18BE1FB`), `lea rcx,[rdi+0x1C80]` (`0x18BE2E9`).
* Spread block (`B+0x00/+0x04/+0x08`): `0x18BE6AF` (`[rdi+0x110]`), `0x18BE6BC` (`0x114`),
  `0x18BE6C9` (`0x118`); record 1 `0x18BE6D1`/`D9`/`E1` (`0xF40`,`0xF44`,`0xF48`); record 2
  `0x18BE6E9`/`F1`/`F9` (`0x1D70`,`0x1D74`,`0x1D78`).
* Velocity block (`B+0x10/+0x14/+0x18`): `0x18BE701`/`709`/`711` (`0x120`,`0x124`,`0x128`);
  record 1 `0x18BE723`/`2B`/`33` (`0xF50..`); record 2 `0x18BE73B`/`43`/`4B` (`0x1D80..`).
* `B-0x60`, `B-0x5C`, `B-0x3C`: `0x18BE167` (`0xB0`), `0x18BE171` (`0xB4`), `0x18BE1A3`
  (`0xD4`); record 1 `0x18BE255`/`25F`/`291` (`0xEE0`,`0xEE4`,`0xF04`); record 2
  `0x18BE343`/`34D`/`37F` (`0x1D10`,`0x1D14`,`0x1D34`).

All nine reference floats per record are present at the reference offsets, in all three
records at `0xE30`. **No offset or stride change.**

Note: the *stock values* differ from the plugin's documented INI defaults — this build's
constructor writes `0.25` (`0xB0`), `0.45` (`0xB4`), `5.0` (`0xD4`). Do not hard-code the
reference's recorded "original bytes"; keep the read-compare-write behaviour.

## 6. `+0xA4` — what actually happened to it

* The full constructor body `0x18BDB60`–`0x18BE77E` was disassembled and swept: **no**
  reference to `+0xA4`, no `mov [rdi+0xA4], 0x2000`. The adjacent `+0xA0` is a 32-bit flag
  word (`0x18BE119`–`0x18BE1CB`: bit0 from `[this+0x10]`, bit1 from `[this+0x11]`, then
  `and [rdi+0xA0], 0x0FFFFFFF`).
* The capacity the game itself uses is a **literal** in the buffer path, not a field:
  `mov dword [rbp-0x11], 0x1A0000` / `mov dword [rbp-0xD], 0xD0` (`0x18C34F1`, `0x18C3503`)
  followed by `call 0x279D4B0` (wrapper-validator, REANCHOR anchor) and
  `call 0x27B1690` (wrapper-create), then `mov dword [rbp+0x23], 0x2000` /
  `mov dword [rbp+0x27], 0xD0` + `call 0x27B2A70` (wrapper-bind) at `0x18C3577`–`0x18C3597`.
* Consequence: writing `+0xA4` cannot propagate to `+0xE4`/`+0x393C` on this build — nothing
  reads it. The reference's `[mgr+0xE4] == [mgr+0xA4]` self-check is dead.

## 7. Recommended runtime invariants (safe before writing)

```c
mgr != NULL
*(uint32*)(mgr + 0x0E4) == 0x2000          // record-0 capacity         [ctor 0x18BE149]
*(uint32*)(mgr + 0x0F14) == 0x2000         // record-1 capacity         [ctor 0x18BE23B]
*(uint32*)(mgr + 0x1D44) == 0x2000         // record-2 capacity         [ctor 0x18BE325]
*(uint32*)(mgr + 0x393C) == 0x2000 * 0xD0  // == 0x001A0000 byte size   [0x18C354C]
*(uint32*)(mgr + 0x3940) == 0xD0           // per-instance stride       [0x18C3552]
```

* **Drop `[mgr+0xA4] == 0x2000`** — unverified and probably zero on this build.
* Apply `0x393C`/`0x3940` **only after** the buffer descriptor exists; they read `0` on a
  freshly constructed manager (`0x18BDD54` zeroes `0x393C..0x3943`).
* `0xE4` is *per-record*, so a capacity change must touch **all three** copies
  (`0xE4`, `0xF14`, `0x1D44`), not just the first — the reference only touched `0xE4`.
* Keep the pour write itself geometry-only (`0x110 + i*0xE30`, offsets
  `0x0,0x4,0x8,0x10,0x14,0x18,-0x60,-0x5C,-0x3C`); all still valid.
* The manager *vtable* value (`exe+0x18BE0B0` in the reference) is **not** re-derived here;
  do not reuse it. On this build `0x18BE0B0` resolves into executable bytes, and the class
  ctor is `0x18BDB60`.

## 8. Not established / open

* The manager instance pointer `[0x4A4E0B0]` is inferred from the anchor function's operand
  (`0x26E78C6`); no store of the ctor's `this` into that global was located. It is the same
  role the reference read from `0x4A47040`, but the *store site* is unproven.
* `+0xA4`: no reader/writer found at all — not proven to be dead, only unproven.
* Exact stock pour-float values (the ctor loads them from a `.rodata`-side constant vector via
  `vmovdqu xmm2,[rip+…]` at `0x18BE6A7`; the referenced RVA lands in `.xpdata`, so the
  section mapping for that one lane was not pursued — irrelevant to the offsets).
* `0x18BDB60`..`0x18BE77E` covers the ctor body I swept; `0x18BE71F`..`0x18BE77E` is the
  epilogue and was read, not grepped.

## 9. Evidence index (`.local/addons-analysis/thumbtacklimit/T2/`, not committed)

| File | Content |
|---|---|
| `field-scan-e4-110-244.json` | exception-table scan that returned the ctor bounds `0x18BDB60`–`0x18BE77E` with the `0xE4`/`0x244`/`0x110` writes |
| `field-scan-a4-e4-110.json` | same scan for `0xA4`+`0xE4`+`0x110` — **no** tack-manager function appears (only unrelated objects) |
| `field-scan-393c-cluster.json` | displacement scan for `0x3930/0x3934/0x393C/0x3940` — the only hit is the unrelated object of §4 |
| `field-scan-a4-e4-393c.json` | the only function holding all three disps is `0x282F341` (roster-settings marshaller, stride `0x1B68`) — rejected |
| `ctor-entry-18BDB60.txt` | ctor prologue `0x18BDB60` → `0x18BDD54` (zeroing of `0x393C`) |
| `ctor-18BDEA7.txt` | `0x18BDEA7` → `0x18BE0C7` |
| `ctor-18BE0BB-part1.txt`, `ctor-18BE0BB-part2.txt` | pour-block and descriptor initialisation |
| `ctor-18BDD10-a.txt` | `0x38F8..0x3B7C` zero-init (no low-offset work) |
| `mgr-update-18BF080.txt` | manager update method head (no `0xA4`/`0xE4`/`0x393C`/`0x110`) |

Reproduce the key single checks with:

```
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18BE1F3 300   # ctor, E4=0x2000
python .local\addons-analysis\thumbtacklimit\disasm.py "<exe>" 0x18BF2D8 600   # descriptor create
python animation/tools/find-pe-byte-signature.js 00802500 "<exe>" 20          # 0x258000 literals
python animation/tools/find-pe-byte-signature.js 00001a00 "<exe>" 20          # 0x1A0000 literal
```

## Next step (owner)

None. Offline analysis only; no game launch, no staging, no plugin source touched.
