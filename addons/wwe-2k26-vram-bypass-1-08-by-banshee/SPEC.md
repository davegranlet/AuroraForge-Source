# SPEC — `wwe-2k26-vram-bypass-1-08-by-banshee`

**Written by:** W2, 2026-11-09, from `dinput8.dll` (hash `99AF3190…57DFD3`).
**Method:** full `capstone` disassembly of the six feature functions, import/export/data
inspection with `pefile`, and two independent DXGI probes compiled and run on this machine
to pin the interface ABI (`evidence/dxgi_probe.cpp`, `evidence/dxgi_vtable_probe.cpp`).
**Prior evidence:** `umbrella-app\docs\not-tribute\EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md`
§2 (2026-11-02) — cited as prior analysis; §9 below lists what it got right and what it
missed. Those items were re-verified here, not re-derived from scratch.
**Cleanroom:** behaviour, offsets and ABI only. No code, string, resource or asset from the
reference is reproduced in `src/`.

All RVAs in the "reference plugin" column are RVAs **inside `dinput8.dll`**. All vtable
indices are **DXGI ABI**, not game-image offsets.

---

## 1. Purpose

The game sizes its texture/streaming budget from what DXGI reports as available video
memory. On a card with less VRAM than the game's "high" preset assumes, the game picks
lower settings or streams textures aggressively. This plugin makes DXGI report **8 GiB**
in three places, so the game's own heuristic picks its highest budget.

It does not unlock hardware, create VRAM, bypass a driver limit, a licence, a purchase or
an anti-cheat. It only changes numbers the game reads back.

## 2. Mechanism (summary)

```
DllMain(PROCESS_ATTACH)
  DisableThreadLibraryCalls
  CreateThread(worker)                              [reference RVA 0x1360]
worker:
  Sleep(5000)
  MH_Initialize()
  CreateDXGIFactory1(IID_IDXGIFactory4, &factory)    [0x1130]
  factory->EnumAdapters1(0, &adapter)               [vtable slot 12 / +0x60]
  MH_CreateHook(adapter->vtbl[8],  HookGetDesc)      [0x40]
  MH_CreateHook(adapter->vtbl[10], HookGetDesc1)     [0x50]
  adapter->QueryInterface(IID_IDXGIAdapter3, &a3)    [0x1130]
  MH_CreateHook(a3->vtbl[15], HookBudget)            [0x78]
  MH_EnableHook(MH_ALL_HOOKS)
  loop forever every 8 s: scan committed memory for a marker and NOP bound checks
  (reference: never unhooks, never restores, no detach handling for the hooks)
```

The hooks are installed on dxgi.dll's own function bodies (MinHook trampolines), not on a
per-instance vtable copy, so every `IDXGIAdapter*` in the process — including the game's —
is affected.

## 3. The three hooks: interface, index, signature, effect

| # | Interface | Slot | Byte off | Signature | Effect |
|---|---|---:|---:|---|---|
| 1 | `IDXGIAdapter` (any version) | 8 | `+0x40` | `HRESULT GetDesc(DXGI_ADAPTER_DESC*)` | `pDesc->DedicatedVideoMemory = budget; pDesc->SharedSystemMemory = budget` |
| 2 | `IDXGIAdapter1` (any version) | 10 | `+0x50` | `HRESULT GetDesc1(DXGI_ADAPTER_DESC1*)` | `pDesc1->DedicatedVideoMemory = budget` |
| 3 | `IDXGIAdapter3` | **15** | `+0x78` | `HRESULT SetVideoMemoryReservation(UINT node, DXGI_MEMORY_SEGMENT_GROUP group, UINT64 reservation)` | reference: writes `budget` **to the address held in the reservation argument**; ours: replaces hook 3 with the correct one (slot 14, §5) |

Slot numbering is the DXGI ABI: `IDXGIObject` contributes 0–6, `IDXGIAdapter` adds
`EnumOutputs` (7), `GetDesc` (8), `CheckInterfaceSupport` (9), `IDXGIAdapter1` adds `GetDesc1`
(10), `IDXGIAdapter2` adds `GetDesc2` (11), `IDXGIAdapter3` adds
`RegisterVideoMemoryBudgetChangeNotificationEvent` (12),
`UnregisterVideoMemoryBudgetChangeNotificationEvent` (13), `QueryVideoMemoryInfo` (14),
`SetVideoMemoryReservation` (15).

**Proof of the last row (this machine, dxgi.dll from Windows):** reading the live
`IDXGIAdapter3` vtable and calling slot 14 and slot 15 with the `QueryVideoMemoryInfo`
signature:

```
slot14(this,0,DXGI_MEMORY_SEGMENT_GROUP_LOCAL,&info) = 0x00000000  Budget=5450498048
slot15(this,0,DXGI_MEMORY_SEGMENT_GROUP_LOCAL,&info) = 0x80070057  Budget unchanged
```

Slot 14 fills the struct (it *is* `QueryVideoMemoryInfo`); slot 15 rejects the call
(`E_INVALIDARG`, the value 0x80070057) and leaves the struct untouched. **The reference
hooks the wrong slot** — see §9.

## 4. Field offsets and values

### 4.1 `DXGI_ADAPTER_DESC` / `DESC1` (identical prefix)

| Offset | Field | Reference writes |
|---:|---|---|
| `0x000` | `WCHAR Description[128]` | — |
| `0x100` | `UINT VendorId` | — |
| `0x104` | `UINT DeviceId` | — |
| `0x108` | `UINT SubSysId` | — |
| `0x10C` | `UINT Revision` | — |
| **`0x110`** | **`SIZE_T DedicatedVideoMemory`** | **`0x200000000` (8 GiB)** |
| `0x118` | `SIZE_T DedicatedSystemMemory` | — (left alone) |
| **`0x120`** | **`SIZE_T SharedSystemMemory`** | **`0x200000000`** (only via hook 1) |
| `0x128` | `LUID AdapterLuid` | — |
| `0x130` | `UINT Flags` | — |

`sizeof(DXGI_ADAPTER_DESC)` = `0x138`; `sizeof(DXGI_ADAPTER_DESC1)` = `0x148`. The smallest
buffer that can receive every write is `0x128` bytes.

Measured baseline on this machine (adapter 0), for scale:
`DedicatedVideoMemory = 6,255,804,416`, `SharedSystemMemory = 8,519,882,752` — so the patch
raises the dedicated figure and *lowers* the shared figure; both become 8 GiB.

### 4.2 The budget value

`0x200000000` = 8,589,934,592 = 8 GiB, emitted as `mov rcx, 0x200000000; mov [reg], rcx`
(a 64-bit store, so `SIZE_T`-correct on x64).

### 4.3 What the reference does *inside* each hook

1. Call the original with the caller's arguments unchanged.
2. If the HRESULT is negative, do nothing.
3. If the out-pointer is null, do nothing.
4. (Hook 3 additionally requires the third argument — the memory segment group — to be `0`,
   i.e. `DXGI_MEMORY_SEGMENT_GROUP_LOCAL`.)
5. Write the value.

There is no field-size check, no readability check and no `sizeof` knowledge anywhere in
the reference: it assumes the caller passed a full descriptor. See §6.

## 5. Aurora's version: the same idea, done safely

| | Reference | Ours |
|---|---|---|
| Descriptor hooks | `GetDesc`, `GetDesc1` | same two |
| Budget query | wrong slot (15) | **`QueryVideoMemoryInfo` slot 14**, writes `pInfo->Budget` (offset `0x00`) |
| Optional second budget field | n/a | `pInfo->AvailableForReservation` (offset `0x10`), off by default |
| Segment filter | `group == 0` | same |
| Descriptor writes | unconditional | only when the whole `0x128`-byte range is committed, readable and inside one region |
| Hook install failures | ignored | any failure → remove every hook, do nothing |
| Slot identity | none | each slot must hold a pointer inside `dxgi.dll` before hooking |
| Budget override | 8 GiB hardcoded | `BudgetBytes` from our options file, clamped to 1 GiB … 1 TiB |
| Restoration | none | `VramBypassStop` unhooks and uninitialises MinHook |
| MinHook | external `MinHook.x64.dll` | the loader's vendored static MinHook |

`DXGI_QUERY_VIDEO_MEMORY_INFO` layout, for reference:

| Offset | Field |
|---:|---|
| `0x00` | `UINT64 Budget` |
| `0x08` | `UINT64 CurrentUsage` |
| `0x10` | `UINT64 AvailableForReservation` |
| `0x18` | `UINT64 CurrentReservation` |

Only `Budget` (and optionally `AvailableForReservation`) is written; `CurrentUsage` and
`CurrentReservation` are left truthful so the game's own accounting still works.

## 6. What stops us writing past the real allocation  *(question a)*

Three independent guards, in order:

1. **We only write inside a callback for the exact method we hooked.** The buffer is the
   caller's own out-parameter for `GetDesc`/`GetDesc1`/`QueryVideoMemoryInfo`, so its size is
   fixed by the DXGI ABI (`0x138`, `0x148`, `0x20`), not by the game.
2. **All-or-nothing size check.** `apply_fields()` validates *every* offset in the batch
   against the size we pass (`0x128` for descriptors, `0x20` for the budget struct) before
   writing anything. A short buffer produces `-1`, a reason string, and zero writes. There is
   no path that writes `+0x110` and then discovers `+0x120` is out of range.
3. **Readability/commit check before the batch.** `readable(ptr, len)` requires the whole
   range to be `MEM_COMMIT`, not `PAGE_NOACCESS`/`PAGE_GUARD`, and to sit inside a single
   `VirtualQuery` region. A bogus or partially-mapped out-pointer is skipped, not faulted.

The known residual risk is a caller that passes a *deliberately* smaller buffer than the
documented struct (a caller bug); guard 2 cannot detect that from the pointer alone, because
the ABI does not carry a size. We mitigate the consequence: the two descriptor hooks write
only 8-byte `SIZE_T` fields at fixed offsets, and we never write outside
`[0x110, 0x128)`.

## 7. The runtime code scan

| Element | Value |
|---|---|
| Starts at | `GetModuleHandleW(NULL)` — the game exe's base |
| Upper bound | base + `0x200000000` (8 GiB) |
| Region filter | `State == MEM_COMMIT (0x1000)` **and** `Protect & 0x64 != 0` (RW, ER or ERW) |
| Marker | 10 bytes: `48 B9 00 00 00 80 01 00 00 00` (= `mov rcx, 0x0000000180000000`) |
| Window | `[marker + 0x0A, marker + 0x6E)` |
| Action | every 6-byte `0F 82 disp32` (JB rel32) in the window → `90 90 90 90 90 90` |
| Already-patched test | first byte `== 0x90` → skip |
| Timing | `Sleep(5000)` once, then one pass every `Sleep(8000)` |

**Marker provenance:** the 10 bytes are stored literally in the plugin's `.rdata` at RVA
`0x31C0` and compared as a qword at `+0` plus a word at `+8`.

**The marker is not in the game's on-disk image** (verified: 0 occurrences in
1,027,510,048 bytes). The installed exe is packed (`.data2`, `.xpdata`, `CPADinfo`, `.arch`,
`.code` — no ordinary `.text`), so this code only exists after the packer unpacks it into
committed memory. That is exactly why the scan repeats every 8 s instead of running once.

**Semantics of the NOPs: not established.** `0F 82` is `JB rel32`, a "jump if below"
comparison, and the window is a fixed 0x64 bytes after the marker, so the effect is
"disable every below-compare branch in a 100-byte code run". Whether that is a VRAM budget
check, a capacity check or something unrelated cannot be determined without the unpacked
bytes. Our implementation therefore leaves this path **off by default**
(`EnableJumpScan=1` opts in) and, when enabled, logs how many markers and bound checks it
found.

## 8. If the Steam stub is absent  *(question b)*

The reference plugin never touches Steam:

* its only Steam-related content is **export forwarders** (`SteamAPI_Init`,
  `SteamAPI_ReleaseCurrentThreadMemory`, …) that point at `steam_api64.*`. They are strings
  in `.edata`, not code;
* the DLL imports no Steam function and has no `GetProcAddress` import, so it cannot resolve
  one at runtime;
* its worker thread only touches `dxgi.dll` and `VirtualQuery`.

Consequently a dedicated-server / offline launch, a missing `steam_api64.dll`, or a Steam
client that has not initialised changes nothing: the hooks are DXGI-only and install
regardless. Our implementation inherits that property by construction — it has no Steam
dependency at all — and additionally survives `dxgi.dll` being absent (logs and disables) and
`EnumAdapters1(0)` failing (logs and disables).

> The 2026-11-02 document states that the plugin "resolves and hooks
> `SteamAPI_ReleaseCurrentThreadMemory`… which is what actually stops the game from returning
> VRAM to Steam". That is **not supported by the binary** (§9, item 3).

## 9. Corrections to the 2026-11-02 analysis

| # | 2026-11-02 statement | Status | Evidence |
|---|---|---|---|
| 1 | Two hooks, at vtable `+0x40` and `+0x50` | **Incomplete** — there are three hooks: `+0x40` and `+0x50` on the adapter, plus `+0x78` on the QI'd `IDXGIAdapter3` | `0x11BF`, `0x11DF`, `0x121E` are three `MH_CreateHook` calls |
| 2 | Hook bodies at local RVA `0x1000`, `0x1080`, `0x10C0` | **Incomplete** — there is a fourth body at `0x1040` (the `+0x50`/`GetDesc1` hook) which writes only `+0x110` | `.pdata` function table; `0x1000` writes `+0x110`/`+0x120`, `0x1040` writes `+0x110` |
| 3 | "The DLL also resolves and hooks `SteamAPI_ReleaseCurrentThreadMemory`…" | **Wrong** — no Steam code exists; those are export forwarders, and the DLL has no `GetProcAddress` import | export table (forwarder strings), import table |
| 4 | "budget fields at `+0x110`, `+0x120` and `+0`" | **Names now known** — `DedicatedVideoMemory`, `SharedSystemMemory`, and (intended) `DXGI_QUERY_VIDEO_MEMORY_INFO.Budget` | DXGI ABI + probes |
| 5 | The third hook writes `*(uint64*)(fourth_arg)` on an `IDXGIAdapter3` method | **Correct in shape, wrong in slot** — `+0x78` is `SetVideoMemoryReservation`, whose 4th argument is a `UINT64` value, not a pointer. `QueryVideoMemoryInfo` is `+0x70` (slot 14) | live vtable probe: slot 14 = `S_OK` + filled struct, slot 15 = `E_INVALIDARG`, struct untouched |
| 6 | "The target is found by scanning committed memory for a record where `dword[+0x20] == 0x1000` and `byte[+0x24] & 0x64`" | **Region filter only** — the actual target is a 10-byte content marker; the region filter is just the coarse pass | `0x12AB`/`0x12B2` load the marker, `0x12D1`/`0x12D6` compare it |
| 7 | "built with MinHook (`MinHook.x64.dll`, `MH_CreateHook`, `MH_EnableHook`)" | **Correct, and stronger** — it is a load-time import, so the DLL cannot load without `MinHook.x64.dll` | import table |
| 8 | "`0x200000000` is … 8 GiB. Both hooks raise a memory budget field." | **Correct** | `movabs` constants at `0x101B`, `0x105B`, `0x10A6` |

Net effect for Aurora: the *capability* (make DXGI report more VRAM) is real and worth
implementing; the reference's **budget-query** path is mis-targeted and its **Steam** path
does not exist. Our implementation is therefore not a like-for-like copy: it hooks the
correct slot and has no Steam component.

## 10. Failure modes

| Condition | Reference | Ours |
|---|---|---|
| `dxgi.dll` missing / no `CreateDXGIFactory1` | `CreateDXGIFactory1` resolves to null → jump through null (crash) | log + disable |
| `CreateDXGIFactory1` fails | returns silently | log + disable |
| `EnumAdapters1(0)` fails | proceeds with a null adapter → vtable deref of null | log + disable |
| `IDXGIAdapter3` unavailable | QI fails, `xchg`-style skip, only 2 hooks | log + keep the two descriptor hooks |
| One `MH_CreateHook` fails | ignored; `MH_EnableHook` runs anyway | remove all hooks + disable |
| `MH_EnableHook` fails | ignored | remove all hooks + disable |
| `MinHook.x64.dll` absent | DLL does not load | n/a (vendored, static) |
| Out-pointer null / unreadable | null-checked only | null + commit + range check |
| Caller passed a short descriptor | writes anyway (memory corruption) | refuse the whole batch |
| Config value nonsense | none (hardcoded) | clamp to 1 GiB … 1 TiB + log |
| Scan finds nothing | silent, retries in 8 s | logged count, retries (opt-in) |

## 11. Configuration

`<game>\DataCtrlLink.Vram.ini`, flat `Key=Value`, our loader's convention:

| Key | Values | Default | Meaning |
|---|---|---|---|
| `BudgetBytes` | decimal `uint64` | `8589934592` (8 GiB) | value reported for VRAM; clamped 1 GiB … 1 TiB |
| `EnableBudgetQuery` | `0`/`1` | `1` | install the `QueryVideoMemoryInfo` hook |
| `EnableJumpScan` | `0`/`1` | `0` | run the marker/NOP scanner (unverified semantics) |
