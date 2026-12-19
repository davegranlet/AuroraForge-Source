# SPEC — alternate attire class-id range

Written by Aurora Forge from static evidence, 2026-11-09. No code from the reference addon was
read into this document; the byte sequences below are facts about *WWE 2K26*, not assets of the
reference tool.

## 1. Behaviour in one paragraph

The game stores, per attire record, an index into a character's attire list. At render time the
index is converted into a one-byte **attire class id**: `class = index + 0x14`, and any index
above **9** is rejected and replaced by class id `0x14` (the primary attire). Because the class
id is what the renderer consumes, stock builds can address exactly **ten alternate attires**
(class ids `0x14..0x1D`). The reference addon overrides that ten-entry window at runtime. The
limit is the immediate byte `0x09` in two comparisons inside a single function; the plugin
raises it to `0x32` (50), giving 51 alternate attires (class ids `0x14..0x46`).

## 2. The value

| Property | Value |
|---|---|
| Semantic name | exclusive upper bound on the attire index that may map to an alternate-attire class id |
| Stock value | `9` (`0x09`) |
| Replacement (reference addon) | index `< 0x33` accepted, i.e. effective limit `0x32` (50) |
| Replacement (Aurora) | `0x32` (50) by default, parameter `limit` in `1..=0xEB` |
| Encoding | one immediate byte (`imm8`) inside a compare instruction; no displacement, no relocation |
| Behaviour when raised | index `0..limit` becomes class id `0x14..(0x14 + limit)`; higher indices still fall back to `0x14` |
| Per slot or global | global code constant. It bounds a per-record conversion, but there is one instruction pair for the whole game — not a per-character or per-slot table field |

The class id itself is a **single byte field/register value** (`r12b` in the game code,
`[record+2]` in the attire record read at the function entry). `0x14` (20) is the base of the
alternate-attire range, so the maximum representable index is `0xFF - 0x14 = 0xEB`.

## 3. Where it lives

Both comparisons are inside **one function**, `RVA 0x18F7460`, of
`WWE2K26_x64.exe` (SHA-256 `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`).

### Site A — render path (RVA `0x18F795B`)

```
0x18F795B  41 8D 44 24 EC      lea     eax, [r12 - 0x14]
0x18F7960  41 0F B6 CC         movzx   ecx, r12b
0x18F7964  3C 09               cmp     al, 9          <-- limit
0x18F7966  41 0F 47 C8         cmova   ecx, r8d       ; out of range -> fallback index
0x18F796A  0F B6 D1            movzx   edx, cl
0x18F796D  83 EA 14            sub     edx, 0x14      ; class id -> list index
0x18F7970  44 0F B7 C6         movzx   r8d, si
0x18F7974  48 8D 4D 17         lea     rcx, [rbp + 0x17]
0x18F7978  E8 13 27 E8 FF      call    0x14177A090    ; dispatch wrapper
```

`al = class - 0x14`; if that is above 9 the code discards the class id and uses `r8d`
(the default index, `0x14`-derived, i.e. attire 0). Otherwise `edx = class - 0x14`, the real
list index, and the wrapper is called with `(rcx=&out, edx=index, r8w=record id)`.

### Site B — index to class-id mapping (RVA `0x18F75CD`)

```
0x18F75CA  8B 4D F7            mov     ecx, dword ptr [rbp - 9]   ; attire id from the record
0x18F75CD  E8 6E 2B E8 FF      call    0x14177A140                ; id -> list index
0x18F75D2  44 0F B7 E0         movzx   r12d, ax
0x18F75D6  66 83 F8 09         cmp     ax, 9                      <-- limit
0x18F75DA  77 13               ja      0x1418F75EF
0x18F75DC  41 80 C4 14         add     r12b, 0x14                 ; index -> class id
...
0x18F75EF  41 B4 14            mov     r12b, 0x14                 ; out of range -> class 0x14
```

If the index is `<= 9` the record becomes class id `index + 0x14`; otherwise it silently becomes
the primary attire, class id `0x14`. This is the write side of the same window that site A
reads.

### Exact bytes to change

| Site | Anchor pattern starts at (file / RVA) | Byte offset in pattern | File offset | RVA | Stock | Replacement |
|---|---|---|---|---|---|---|
| A | `0x18F6F5B` / `0x18F795B` | 10 | `0x18F6F65` | `0x18F7965` | `0x09` | `0x32` |
| B | `0x18F6BCD` / `0x18F75CD` | 12 | `0x18F6BD9` | `0x18F75D9` | `0x09` | `0x32` |

The instruction encodings are unchanged (both instructions take an `imm8`, and `0x32` fits), so
the patch is two single-byte rewrites with no code movement and no relocation.

## 4. How the reference addon locates it at runtime

It does **not** use fixed RVAs. It scans the mapped game module in memory for two textual byte
patterns with `?` wildcards (the same shape IDA/Cheat Engine uses), and only proceeds if each
pattern matches exactly once:

```
A: 41 8D 44 24 EC 41 0F B6 CC 3C 09 41 0F 47 C8 0F B6 D1 83 EA 14 44 0F B7 C6 48 8D 4D ? E8
B: E8 ? ? ? ? 44 0F B7 E0 66 83 F8 09 77 ? 41 80 C4 14
```

Verified independently on the installed build: each pattern matches **once**, at the offsets in
the table above. Pattern A's wildcard is the `lea rcx,[rbp+disp8]` displacement; pattern B's
five wildcards are the `call rel32` and the `ja` displacement.

Aurora's table is identical except that the compared byte itself (`?...` where the reference
pattern carries `09`) is also a wildcard, and `0x09` is checked separately as the expected stock
value. That keeps the anchor able to recognise an already-patched image (`0x32` present →
`already-applied`) instead of reporting a missing anchor on the second initialisation.

### What the reference addon changes

The reference addon does **not** rewrite the compared byte. It installs a vtable swap on slot
`0xA0` (slot index 20) of the object used by the dispatch wrapper at `0x177A090`, and its
replacement function:

1. walks the stack until it finds the frame whose return address is `0x18F797D` (right after
   the call at site A) and the frame below it with return address `0x177A11E` (right after the
   wrapper's virtual call);
2. reads the attire id from the site-B frame, re-runs the game's own id-to-index function
   (`0x177A140`) to recover the *unclamped* index, and accepts it if it is `< 0x33`;
3. rewrites the caller's `r12b` to `index + 0x14` and re-enters the wrapper with the corrected
   index;
4. guards re-entry with a thread-local flag.

That is a **data write** (a vtable pointer, protected with `VirtualProtect`) plus a register
rewrite in a live stack frame. No game instruction byte is modified anywhere in the binary.

## 5. Why Aurora implements it as the two immediate patches

With the clamp raised at both sites, the stock code path does exactly what the reference addon
reconstructs by hand:

- site B produces `class = index + 0x14` for every index in `0..limit`;
- site A then computes `edx = class - 0x14 = index` and dispatches once.

No register rewriting, no stack walking, no vtable swap, no inline code, nothing resident at
runtime. The observable result per record is the same, and the reference addon itself accepts
class ids up to `0x14 + 0x32 = 0x46`, so downstream code is already expected to meet extended
class ids.

The trade-off is stated plainly rather than hidden: the reference addon substitutes the index
only in the dispatch it intercepts, while the immediate patch changes the mapping for every
caller of this one function. Site A's propagation check and site B's mapping check are the only
consumers found, and both are in this function, so the two are equivalent for the code paths
that exist in this build. If a future build adds a third consumer that hard-codes `0x1D`
(29) as the last alternate-attire class, the immediate patch would feed it class ids above 29
while the reference addon's per-call substitution would too — this is a property of extending
the range, not of the mechanism. It is listed as a runtime verification item.

## 6. Failure modes

| Situation | Reference addon | Aurora |
|---|---|---|
| Game build drift moves code | pattern not found → nothing installed, process continues | `anchor-missing` → nothing written, reason logged, plugin no-ops |
| Pattern matches twice (e.g. injected code) | ambiguous (their matcher returns the first hit, so it would patch the wrong place) | `anchor-ambiguous` → nothing written |
| Anchor matches but the compared byte is neither `0x09` nor our limit | register hook proceeds, value unverified | `unexpected-bytes` → nothing written |
| Plugin initialised twice / second call after patch | hook already present error path | `already-applied` → idempotent no-op |
| Page protection change fails mid-apply | hook reports failure | logs the image offset that failed; at most one of two bytes is written, restart the game |
| Game updates the `.text` layout but symbols are equal | works, offsets are derived from the scan | identical behaviour (offset derived from the scan, never hard-coded) |
| Limit above `0xEB` | not expressible | rejected (`limit-out-of-range`) |

Build drift is safe by construction: the RVAs are never used as patch addresses. The RVA table
in section 3 is evidence for *this* build; the running code always derives the address from the
pattern scan.

## 7. What Aurora ships instead

- `src/attire_limit.{hpp,cpp}` — platform-free anchor table (pattern text + patch offset +
  expected byte), matcher with `?` wildcards, and a two-phase planner. The planner verifies
  every anchor and every stock byte before it queues a single write, so a partial write can
  only happen if a `VirtualProtect` fails at runtime, never from a mismatch.
- `src/plugin_entry.cpp` — Aurora loader entry point (`PluginInit`), following the same
  fail-closed anchor-verification pattern as the existing QoL Skip plugin. It logs each site and
  the resulting class-id range.
- `tests/test_attire_limit.cpp` — offline tests over artificial buffers: found / not found /
  ambiguous / unexpected byte / idempotent / parameterised limit / wildcard tolerance, asserting
  that exactly the two intended bytes change.
- `tests/probe_installed_exe.cpp` — optional, read-only probe that re-runs the anchor table over
  the installed `WWE2K26_x64.exe` and asserts the recorded offsets and the stock `0x09` byte.

The limit is a constructor parameter of the planner (`kDefaultLimit = 0x32`). No configuration
file is read; the value is an Aurora constant and a code-level decision, exactly like the other
loader plugins.

## 8. Evidence index

| Evidence | Path |
|---|---|
| Ghidra 12.2 headless export (175 functions) | `.local/addons-analysis/alt-attire-render-limit-unlocker-v2/export/` |
| PE facts, resources, strings | `.local/addons-analysis/alt-attire-render-limit-unlocker-v2/recon.py`, `strings-rdata.txt` |
| Pattern scan of the installed exe | `.local/addons-analysis/alt-attire-render-limit-unlocker-v2/scan_raw.py`, `scan3.py`, `scan5.py` |
| Anchor probe reusing production code | `tests/probe_installed_exe.cpp` (PASS on 2026-11-09) |
| Unit tests | `tests/test_attire_limit.cpp` (53 checks, 0 failures) |
