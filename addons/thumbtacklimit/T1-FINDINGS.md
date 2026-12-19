# T1 findings — tack-manager global + vtable, build `0x6AD18546`

Worker T1, 2026-11-10 16:12 America/New_York. Read-only analysis of the installed
`WWE2K26_x64.exe` (1,027,510,048 B, `ImageBase 0x140000000`, `TimeDateStamp 0x6AD18546`).
No game launch, no writes to game files, no plugin source changes.

Tools used: `animation/tools/find-pe-byte-signature.js`,
`animation/tools/verify-pe-signature-rvas.js`, `.local/addons-analysis/thumbtacklimit/disasm.py`
(capstone), plus two thin read-only helpers written for this task that **reuse**
`animation/tools/analyze-wwe-pe-xrefs.js` (`parsePe`/`rvaToOffset`) — no new PE parser:
`.local/addons-analysis/thumbtacklimit/T1/qwords.mjs`, `T1/xref.mjs`.

Evidence directory: `.local/addons-analysis/thumbtacklimit/T1/`
(`verify.json` = 10/10 byte checks pass, `ctor-18bdb60.txt`, `dtor-18be780.txt`,
`factory-1782d35.txt`, `locator-26e78c0.txt`, `teardown-1783f60.txt`,
`update-1030690.txt`, `vtable-region-4052600.txt`, `xrefs-4a4e0b0.json`,
`sibling-ctor-18c5220.txt`).

---

## 1. Manager global — RVA `0x4A4E0B0` (`VA 0x144A4E0B0`)

### The instruction that references it (writer)

`0x1782DA3` (in `.data2` code): `mov qword ptr [rip + 0x32CB306], rax`

```
rip of next instruction = 0x1782DAA
0x1782DAA + 0x32CB306 = 0x4A4E0B0        <- the slot
```

Bytes verified: `48 89 05 06 B3 2C 03` (`verify.json` → `factory-global-store@1782da3` pass).

`rax` is the manager object built two instructions earlier by the class constructor,
i.e. this is the **singleton factory**, not a random store:

```
0x1782D76  mov  r8d, 0x4070          ; allocation size = 0x4070 bytes (old build: 0x3940)
0x1782D86  call 0x14251E160          ; engine allocator (allocator, tag, size, align=0x10)
0x1782D99  call 0x1418BDB60          ; <- tack-manager ctor (rcx = new object)
0x1782DA3  mov  [rip+0x32CB306], rax ; <- global slot 0x4A4E0B0
```

`0x18BDB60` is the manager ctor: `lea rax,[rip+0x2794B67]` + `mov [rcx],rax` (vptr),
then `memset(this+0x20,0,0xE30)`, `mov dword [this+0xE4],0x2000`,
`mov dword [this+0xFC],8`, the pour-record floats at `+0x110/+0x114/+0x118` (15.0f
triple from `.xpdata` `0x42887E0`), `+0x11C = 5.0f`, and the *same* block repeated at
`+0xF40` and `+0x1D70` — stride **0xE30**, exactly the old layout.

### Independent readers of the same slot (corroboration)

| Site | Instruction | Arithmetic | Meaning |
|---|---|---|---|
| `0x26E78C3` | `mov rcx,[rip+0x23667E6]` | `0x26E78CA+0x23667E6 = 0x4A4E0B0` | the **`0x26E78C0` instance-array locator** already re-anchored in `REANCHOR-2026-11-10.md` (its `0x023667E6` displacement is this slot) |
| `0x18C56D8` | `mov rbx,[rip+0x31889D1]` | `0x18C56DF+0x31889D1 = 0x4A4E0B0` | manager method; then `lea rcx,[rbx+0x38B8]`, `cmp [rcx+0x36E8],0` etc. |
| `0x6AA1B1` | `mov rcx,[rip+0x43A3EF8]` | `0x6AA1B8+0x43A3EF8 = 0x4A4E0B0` | reads `manager+0x36E8` |
| `0x1783F79` | `mov rcx,[rip+0x32CA130]` | `0x1783F80+0x32CA130 = 0x4A4E0B0` | teardown: `test rcx,rcx` / `mov rax,[rcx]` / `mov edx,1` / `call qword [rax]` (deleting dtor), then zeroes the slot |

32 further rip-relative references resolve to the same slot (37 total in
`xrefs-4a4e0b0.json`: the factory writer above plus 36 readers).

The slot sits `0x4330B0` bytes into `.rodata` (`vsize 0x7EA000`, `rawSize 0x1BF600`),
i.e. in the **zero-filled (BSS) tail**, so it is `0` at load and only ever holds a
pointer — the "0 until the game creates it" property the plugin's gate relies on.

**Delta from old build:** `0x4A47040 → 0x4A4E0B0` = **+0x7070**, not +0x420. Confirms the
non-uniform-shift finding.

---

## 2. Vtable — RVA `0x40526F8` (`.xpdata`)

Constructor `0x18BDB60`:

```
0x18BDB8A  lea rax,[rip+0x2794B67]   ; 0x18BDB91 + 0x2794B67 = 0x40526F8
0x18BDB91  mov qword ptr [rcx],rax   ; this->vptr = base+0x40526F8
```

Destructor `0x18BE7D0` re-installs the same vptr (`0x18BE7DD lea rax,[rip+0x2793F14]`
→ `0x18BE7E4+0x2793F14 = 0x40526F8`), which is the standard MSVC "dtor sets its own
class vtable" pattern.

Slot contents (`vtable-region-4052600.txt`):

| Slot | Value | What it is |
|---|---|---|
| `+0x00` | `0x1418BE780` (RVA `0x18BE780`) | scalar deleting destructor |

### The table has exactly ONE slot — this is a finding, not an omission

Three independent confirmations:

1. `+0x08` is not a pointer: the file bytes at `0x4052700` are ASCII `46 69 6E 64 20 46 72 61`
   = `"Find Fra…"` (start of the class's debug-name block `"Find File Name"`, `"Emit"`,
   `"Begin Frame"`, `"Update …"`, `"Thumbtack IB"`).
2. Only one vptr store exists in the whole ctor (grep of `ctor-18bdb60.txt`: one
   `mov qword ptr [rcx],rax`).
3. The only vcall the engine performs on this object is slot 0 — `0x1783F8D`
   `call qword ptr [rax]` with `edx=1` (deleting-dtor flag). No `call [rax+disp]` on the
   manager exists in the family; all manager behaviour is reached by direct calls.

`0x18BE780` disassembled (`dtor-18be780.txt`): `mov ebx,edx` / `call 0x1418BE7D0` (real
dtor) / `test bl,1` → `je` / `call 0x1427ECAC0` (allocator lookup) / `call qword [rcx+0xA0]`
(free) — i.e. `this, flags` scalar deleting destructor. Exactly the entry a plugin would
compare `[mgr]` against.

So the old build's "manager vtable slot 0 = `base+0x18BE0B0`" fingerprint maps to
`base+0x40526F8` whose slot 0 is `base+0x18BE780` (+0x6D0 for this code region, vs
+0x6A30 for the vtable RVA — again non-uniform).

### Neighbouring table (region identity check)

Immediately before, `0x40526B0` is the vtable of the **sibling 0xD0-byte class** (the
per-thumbtack instance class, `0xD0` = old per-tack stride). Its ctor `0x18C5220` stores
`0x40526B0` (`0x18C5262 lea rax,[rip+0x278D447]`, `0x18C5269 mov [rcx],rax`). First three
entries:

| Slot | Value | Head |
|---|---|---|
| `+0x00` | `0x1418C53F0` | standard `mov [rsp+8],rbx; …push` prologue |
| `+0x08` | `0x1418C54F0` | standard prologue |
| `+0x10` | `0x1404BD8B0` | `ret 0` (empty default virtual) |

This shows the block is a genuine vtable cluster for the thumbtack subsystem and that
vtables in this image are short tables followed by ASCII debug names.

---

## 3. Confidence and falsifiers

| Claim | Confidence | Falsified if |
|---|---|---|
| Global slot = `0x4A4E0B0` | **High** | a different writer also stores a `0x4070`-ctor object and the `0x26E78C0` locator/teardown sites turn out to be coincidental disassembly (they are byte-verified) ; or the slot is not zero-filled/mapped RW at runtime (it is the BSS tail) |
| Object = the old "tack manager" class | **High** | the class turns out to lack the `+0x110`/`0xE30` pour records in the live object — but ctor defaults show 3 records at `+0x110,+0xF40,+0x1D70`, `+0xE4=0x2000` capacity mirror, `+0xB0/+0xB4` spread floats |
| Vtable = `0x40526F8` | **High** | the live `[mgr]` is not `base+0x40526F8`; or a second vptr store exists in a path we did not disassemble (only one store exists in this ctor and the dtor stores the same value) |
| Vtable has only 1 slot | **Medium-High** | a manager vcall with non-zero displacement is found through this global; or the runtime object's `[vptr+8]` is a code pointer (file says ASCII) |

## 4. Consequences for the plugin (owner: another worker)

- Re-anchor: global `0x4A47040 → 0x4A4E0B0`; vtable `0x404BCC8 → 0x40526F8`;
  vtable slot 0 value `0x18BE0B0 → 0x18BE780`.
- Do **not** require more than one vtable entry, and do not assume object size `0x3940`
  (now `0x4070`).
- `+0xE4` (capacity mirror, default `0x2000`), `+0x110` pour record 0 and stride `0xE30`
  are unchanged. Per-record capacity mirrors also live at `+0xF14` and `+0x1D44`.
- **`+0x393C` is no longer `capacity*0xD0`.** In this build it is only zero-initialised
  by the ctor and only ever *read* (`0x1030690` uses it as an index into a qword array;
  `0x282F3A7` copies it). No `capacity*0xD0` store to it exists; the `0xD0` stride is now
  applied at access time (`0x199904C imul rax,rax,0xD0`). The old
  `+0x393C == capacity*0xD0` gate must be dropped or replaced — keeping it would make the
  plugin fail closed (safe, but inert). Falsifier: a memcpy/indirect writer we did not
  reach.
- `+0xA4` (old "applied capacity") is not written by the ctor here and was not proven in
  this pass — leave it unverified rather than copying the old value.

## 5. Next step (owner)

None needed from the owner: this is offline evidence only. The plugin owner should apply
the three re-anchors above and re-run the survey before asking for any in-game test.
