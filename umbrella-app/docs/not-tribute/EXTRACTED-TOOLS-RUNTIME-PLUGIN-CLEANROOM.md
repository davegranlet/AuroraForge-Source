# Runtime plug-in cleanroom analysis

Date: 2026-11-02 (America/New_York)

Read-only static analysis of three reference runtime plug-ins. Nothing was executed. The goal is to
establish what each one does well enough to write an Aurora-owned equivalent, not to copy it.

Target build: `WWE2K26_x64.exe`, SHA-256
`7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`.

---

## 1. DISCOVERY Quality of Life Skip — DONE

Already shipped and runtime-verified. See `EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md`.

The reference tool's own bytes revealed its patch table:

| Target | Expected bytes | Replacement | Effect |
| --- | --- | --- | --- |
| news gate | `40 53 48` | `31 C0 C3` | `xor eax,eax; ret` — returns false |
| attention gate | `40 53 48` | `B0 01 C3` | `mov al,1; ret` — returns true |

Its intro finder scans for `4C 8D 05` (a RIP-relative `lea`), resolves the target, compares it with
the `WWE18_OPEN_0` literal, and takes `lea_position - 0x1C` as the function start. That is exactly
the arithmetic Aurora used to find `FUN_0x1A5EEA0`.

Its news/attention finder scans for the 12-byte signature
`40 53 48 83 EC 20 48 89 CB B1 01 E8` and takes `signature_position + 0xD0` as the function start.
That signature occurs **exactly once** in the installed image at RVA `0xEA92550`, giving a candidate
function at RVA **`0xEA92620`**.

So the news and attention gates are now locatable. Aurora's next step is to verify those function
boundaries by disassembly and record anchors, which is mechanical work rather than discovery.

---

## 2. WWE 2K26 VRAM Bypass 1.08 (Banshee) — mechanism established

`dinput8.dll`, 11,776 bytes, native x64, built with MinHook (`MinHook.x64.dll`, `MH_CreateHook`,
`MH_EnableHook`).

### Hook A (local RVA `0x1000`)

```
call [original]
if (result >= 0 && second_arg != null):
    *(uint64*)(second_arg + 0x110) = 0x200000000
    *(uint64*)(second_arg + 0x120) = 0x200000000
```

### Hook B (local RVA `0x1080`)

```
call [original]
if (result >= 0 && fourth_arg != null && third_arg == 0):
    *(uint64*)(fourth_arg) = 0x200000000
```

`0x200000000` is 8,589,934,592 — **8 GiB**. Both hooks raise a memory budget field. The two hooked
functions are taken from a COM interface at vtable offsets `+0x40` and `+0x50`.

### Additional patch (local RVA `0x10C0`)

A 6-byte NOP sled (`90 90 90 90 90 90`) written with `VirtualProtect`. The target is found by scanning
committed memory for a record where `dword[+0x20] == 0x1000` (`MEM_COMMIT`) and `byte[+0x24] & 0x64`,
which is a `VirtualQuery`-style region filter.

### Steam hook

The DLL also resolves and hooks `SteamAPI_ReleaseCurrentThreadMemory` from `steam_api64.dll`, which is
what actually stops the game from returning VRAM to Steam.

> **Corrected 2026-11-09** (`addons/wwe-2k26-vram-bypass-1-08-by-banshee/SPEC.md` §9): there is **no
> Steam hook**. Every `SteamAPI_*` name in that DLL is a `.edata` forwarder to `steam_api64.*`, and the
> image imports no `GetProcAddress`, so it cannot resolve the export at runtime. See the correction
> block below for the two other errors in this section.

### Corrections (2026-11-09, from the cleanroom re-analysis)

Re-analysis of the same binary, with ABI probes run against live `dxgi.dll`, establishes three
corrections to the text above:

1. **Three hooks, not two.** `IDXGIAdapter::GetDesc` (slot 8 / `+0x40`, body `0x1000`) writes `+0x110`
   **and** `+0x120`; `IDXGIAdapter1::GetDesc1` (slot 10 / `+0x50`, body `0x1040`) writes `+0x110`
   only — this third body was missed; and `IDXGIAdapter3` (IID `{645967A4-…}`, queried at `0x31A0`)
   slot **15** / `+0x78`, body `0x1080`, writes 8 GiB through its 4th argument.
2. **The third hook is mis-targeted by the original author.** Slot `+0x78` is
   `SetVideoMemoryReservation`, not `QueryVideoMemoryInfo` (slot 14 / `+0x70`). A probe shows slot 14
   returns `S_OK` and fills `Budget` while slot 15 returns `E_INVALIDARG` with the struct untouched.
   The reference therefore never overrides the budget query, and a non-zero reservation would be used
   as a write address.
3. **The NOP scan is not a `VirtualQuery`-style region scan.** The region filter is only a coarse
   pass; the real target is a 10-byte marker `48 B9 00 00 00 80 01 00 00 00` (`mov rcx,0x180000000`,
   stored at `0x31C0`), after which every 6-byte `0F 82` (`jb rel32`) inside `[+0x0A,+0x6E)` is
   overwritten with six `90` bytes, re-applied every 8 s. That marker has **0 hits** in the installed
   packed image — it exists only after the game unpacks itself.

Also: `MinHook.x64.dll` is a **load-time import**, not an optional companion.


### Aurora equivalent

Feasible. It becomes an Aurora `.ftrib` plugin that:
1. resolves the same Steam export and hooks it to a no-op;
2. resolves the two vtable slots by signature rather than by hardcoded offsets;
3. overwrites the same budget fields with a configurable value (default 8 GiB);
4. records each hook in the signature manifest and fails closed if any signature misses.

Not yet implemented. The two vtable slots need runtime discovery or a signature anchor before the
plugin can be written safely.

---

## 3. 60 FPS Entrance 2K26 — mechanism established

`60FPS_ENT.exe`, 15,360 bytes, native x64 console program. Its own strings describe it exactly:

```
WWE 2K26  60 FPS patcher (absolute addresses: ...
[Game detected] Applying 60 FPS patch to absolute addresses...
Patching every ~1 second while game is running
[Game closed] Waiting for WWE2K26_x64.exe ...
Run as Administrator!
```

It waits for `WWE2K26_x64.exe`, then writes to **two hardcoded absolute addresses**, re-applying about
once per second:

| Absolute VA | Game RVA | Section |
| --- | --- | --- |
| `0x1446B8C24` | `0x46B8C24` | `.rodata` |
| `0x1446B8C40` | `0x46B8C40` | `.rodata` |

Both fields sit 0x1C apart inside what looks like a repeated timing/limit record. The current bytes at
`0x46B8C24` are `01 00 00 00 00 00 00 00 ...` and at `0x46B8C40` are `80 34 D5 43 01 00 00 00 ...`
(`0x43D53480` = 426.41 as float).

The patcher also compares timer values against `0x989680` (10,000,000) and `0x16E3600` (24,000,000)
and multiplies by 100 in one branch, so at least one of the writes scales a microsecond timeout.

### Aurora equivalent

Feasible and simple: a `.ftrib` plugin that writes the same two fields with values derived from the
target frame rate, verified against the same anchors. The exact replacement values still need to be
read out of the patcher's write buffer (its `WriteProcessMemory` source bytes) so Aurora writes a
computed value rather than a copied constant.

---

## 4. What this establishes

- The reference tools' patch technique is uniformly "verify a short byte signature, then overwrite a
  few bytes", which is exactly the fail-closed model Aurora's loader already uses.
- Two of the three (QOL skip, 60 FPS) are data writes at known addresses and are straightforward to
  reimplement.
- VRAM Bypass is a hook plus a budget overwrite; it needs one more discovery step (the two vtable
  slots) before it can be written safely.
- No third-party binary, asset, or key is needed for any Aurora equivalent.
