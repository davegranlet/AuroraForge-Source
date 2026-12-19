# REPORT — `wwe-2k26-vram-bypass-1-08-by-banshee`

**Decision: `implement`** (native proxy plugin; behaviour reversed, implementation written
from `SPEC.md`).
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Scope delivered:** the DXGI target surface (two adapter methods + one adapter3 method),
the exact field offsets and values, the safe write path with size/commit guards, the
runtime code-scan model, and an offline test of all of it.
**Scope not delivered:** the code-scan NOP patch is implemented but **off by default**,
because its target does not exist in the on-disk image and its semantics cannot be
established statically (§6).

---

## 1. What was built

```
addons/wwe-2k26-vram-bypass-1-08-by-banshee/
  RECON.md                  files, hashes, PE facts, exports/imports, capability check
  SPEC.md                   ABI, vtable slots, field offsets, scan, safety, corrections
  REPORT.md                 this file
  PROVENANCE.md             what was read, what was learned, nothing copied
  src/
    vram_layout.hpp         DXGI field/vtable constants and the scan marker
    vram_engine.hpp/.cpp    pure plan / write / slot / scan logic
    plugin.cpp              Aurora loader plugin (vendored MinHook, fail-closed)
  tests/
    test_core.cpp           52 offline checks
```

Also in the evidence folder (not committed): `dxgi_probe.cpp`, `dxgi_vtable_probe.cpp`
(two independent DXGI probes we compiled and ran to pin the ABI), `find_pattern.py`
(marker search of the installed game image), `resolve.py` (IAT resolution), and a copy of
the two input binaries so a future Ghidra run is not blocked by the path.

## 2. Answering the brief: confirmed vs corrected

The 2026-11-02 document is cited as prior evidence, and re-verified. **Four corrections**
(SPEC §9 has the full table with RVAs):

1. **Three hooks, not two.** `+0x40` (`IDXGIAdapter::GetDesc`), `+0x50`
   (`IDXGIAdapter1::GetDesc1`), and `+0x78` on the QI'd `IDXGIAdapter3`. The document
   mentioned only the first two and omitted the hook body at RVA `0x1040`.
2. **The third hook is on the wrong slot.** `+0x78` is `SetVideoMemoryReservation`
   (slot 15); `QueryVideoMemoryInfo` is `+0x70` (slot 14). Verified on this machine by
   calling both slots with the documented signature: slot 14 returns `S_OK` and fills
   `Budget`, slot 15 returns `E_INVALIDARG` and leaves the struct untouched. So the
   reference never actually overrides the DXGI budget query; and if the game calls
   `SetVideoMemoryReservation` with a non-zero reservation, the hook writes 8 GiB to
   *the reservation value used as an address*.
3. **There is no Steam hook.** `SteamAPI_ReleaseCurrentThreadMemory` (and five siblings) are
   **export forwarders** to `steam_api64.*` — strings in `.edata`, not code. The DLL imports
   no Steam function and has no `GetProcAddress`, so no Steam code path can exist.
4. **The scan is content-driven, not region-driven.** The `MEM_COMMIT` / `Protect & 0x64`
   test is only the coarse pass; the real target is a 10-byte marker
   `48 B9 00 00 00 80 01 00 00 00`, then every 6-byte `0F 82` in `[+0x0A, +0x6E)` is NOPed.

Confirmed as stated: the 8 GiB value (`0x200000000`), the `+0x110`/`+0x120` field writes,
the `+0` write, the null/HRESULT gating, MinHook usage (and it is a **load-time import**, so
the DLL cannot load without `MinHook.x64.dll`), and the `VirtualProtect`-guarded 6-byte NOP.

## 3. Test commands and results

### 3.1 Offline core tests

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
        src/vram_engine.cpp tests/test_core.cpp ^
        -o <evidence>\build\test_core.exe
& <evidence>\build\test_core.exe
```

**Result: `52 checks, 0 failures`, exit 0.** Artifact SHA-256
`36DEED66252426356FDEE6C8F052510EC267916590AB255CF37CC5AD837DBF53`.

Coverage:

| Area | Assertions |
|---|---|
| plan | 8 GiB kept; two `GetDesc` fields at `0x110`/`0x120`; one `GetDesc1` field at `0x110`; minimum writable size `0x128` |
| clamps | `0` and tiny → 1 GiB; `uint64 max` → 1 TiB; normal value untouched |
| descriptor writes | exact 64-bit bytes at `0x110`/`0x120`; bytes before `0x110`, `0x118` and `0x120`-on-desc1 untouched; second pass writes nothing |
| short buffer | a `0x110`-byte buffer is refused with a reason and **zero** writes; a `0x118` buffer is refused for the two-field batch (no half-write) but accepted for the one-field `GetDesc1` batch |
| vtable check | entry inside the module accepted; outside, null entry and null table rejected; slot→offset mapping (`8→0x40`, `10→0x50`, `14→0x70`, `15→0x78`) |
| scan | marker found at both planted offsets; both `0F 82` runs inside the window NOPed (6 bytes each); a `0F 82` outside the window survives; idempotent second pass reports "already patched"; window clipped at buffer end; absent marker yields no hits |

### 3.2 ABI probes (independent evidence, run on this machine)

```
clang++ -std=c++20 -O2 dxgi_probe.cpp        -o build\dxgi_probe.exe        -ldxgi
clang++ -std=c++20 -O2 dxgi_vtable_probe.cpp -o build\dxgi_vtable_probe.exe -ldxgi -lpsapi
& build\dxgi_probe.exe ; & build\dxgi_vtable_probe.exe
```

Results:
`CreateDXGIFactory1(IID_IDXGIFactory4) = S_OK` (so the reference's factory choice works);
adapter 0 `DedicatedVideoMemory = 6,255,804,416`, `SharedSystemMemory = 8,519,882,752`,
`QueryVideoMemoryInfo(LOCAL).Budget = 5,450,498,048`; slot 14 = `QueryVideoMemoryInfo`
(`S_OK`, struct filled), slot 15 = not it (`E_INVALIDARG`, struct untouched).

### 3.3 Plugin builds and links

```
clang  -std=c17 ... -c third_party\minhook\src\{buffer,hook,trampoline,hde\hde64}.c   (4 objects)
clang++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror -D_WIN64 -I src ^
        -I <loader src> -I <loader src>\shared -I <loader src>\core ^
        -I <loader>\third_party\minhook\include ^
        -shared -static -static-libgcc -static-libstdc++ ^
        <loader src>\shared\logging.cpp src\plugin.cpp src\vram_engine.cpp ^
        <4 minhook objects> -luser32 -ldxgi -o <evidence>\build\AuroraForge.VramBypass.ftrib
```

**Result: exit 0.** `pefile`: PE32+ (`0x20B`), machine `0x8664`, exports
`['PluginInit', 'VramBypassStop']`, no `dxgi.dll` import (resolved with `GetProcAddress`, so
load order does not matter). SHA-256
`1015CD4B0747624E079885130222C092AE07DDF3D111378DF46CFEBDD96759C9`
(diagnostic build; the release hash must be regenerated by the lead). A later
comment-only edit was rebuilt to
`AC7C6219778CEB90BBED3F933D4ED822C6EF81FE097971004DEAE187300EABF4`; the lead's
canonical build hash is the one that belongs in the registry.

### 3.4 Clean-room check

`rg -F` over `src/`/`tests/` for reference-only literals (`VRAMBypass`, `alexm`,
`MinHook.x64.dll`, `SteamAPI_`, `steam_api64`, `dinput8`, `Banshee`): **0 hits**.
The only shared tokens are DXGI ABI identifiers (`GetDesc`, `QueryVideoMemoryInfo`,
`DedicatedVideoMemory`, …), which are Microsoft API names, not reference content.

## 4. Verified statically

* Both binaries' hashes, PE facts, imports, exports (including forwarder detection) and the
  PDB path recorded in the debug directory (evidence of the author's build, not our source).
* The complete function inventory of the feature code (six functions, cross-checked against
  `.pdata`), and the fact that there is nothing else in the DLL besides CRT.
* The three hook sites, their detours, and the exact write in each.
* The three field offsets and the 8 GiB value.
* The scan marker bytes, its window, the JB opcode and the idempotency test.
* That the marker does not exist in the installed game image (0 hits in 1,027,510,048 bytes).
* The DXGI ABI itself (vtable indices, struct offsets) — by probe, on this machine.
* Our own logic: plan, clamps, exact bytes, refusal paths, slot checks, scan behaviour.

## 5. Needs an owner game launch (not verified)

1. That the game actually calls `IDXGIAdapter::GetDesc`/`GetDesc1` (almost certainly, but
   only a launch proves it) and that raising the reported VRAM changes the game's chosen
   texture/streaming settings.
2. That hooking `QueryVideoMemoryInfo` is accepted by whatever the game does with the result
   (if the game never calls it, the hook is simply inert).
3. Whether the code-scan path does anything at all in the live process.

Nothing about visual quality, stability or frame time is claimed.

## 6. Remaining gaps

**G1 — code scan unverified.** The marker is absent from the on-disk image, so the target
code only exists after unpacking. We implemented the exact scan and NOP rule and test it on a
synthetic buffer, but we cannot state what it disables. It is off by default
(`EnableJumpScan=0`); with it on, the plugin logs marker and patch counts so one launch can
establish the behaviour.

**G2 — no runtime test.** Per the rules, no game launch and no hook installation outside a
test process.

**G3 — MinHook sharing.** Our plugin calls `MH_Initialize`/`MH_EnableHook(MH_ALL_HOOKS)`.
If another Aurora plugin in the same process also uses MinHook, `MH_ERROR_ALREADY_INITIALIZED`
is treated as success, but `MH_ALL_HOOKS` enables every hook in the process, including ones
another plugin is still setting up. Two mitigations are possible (own the enable per-hook
handle, or centralise MinHook in the loader). Recorded for the lead; not changed here.

## 7. Proposed `wwe2k26.json` capability entry (not applied)

The current schema (`aurora-forge/runtime-signatures/v1`) expresses only `rvaBytes` anchors
inside the game image. **This capability has no game-image anchors at all** — the hooked
functions live in the OS's `dxgi.dll` — so the manifest needs either a new anchor kind or a
different status. Proposal:

```json
{
  "id": "vram-budget-override",
  "title": "VRAM budget override (DXGI)",
  "area": "dxgi",
  "status": "resolved",
  "evidence": "addons/wwe-2k26-vram-bypass-1-08-by-banshee/SPEC.md §3-§5; ABI verified by in-process probes on 2026-11-09",
  "anchors": [
    {
      "kind": "comIid",
      "label": "adapter interface queried for the budget API",
      "module": "dxgi.dll",
      "iid": "{645967A4-1392-4310-A798-8053CE3E93FD}",
      "interface": "IDXGIAdapter3"
    },
    {
      "kind": "comIid",
      "label": "factory interface requested from CreateDXGIFactory1",
      "module": "dxgi.dll",
      "iid": "{1BC6EA02-EF36-464F-BF0C-21CA39E5168A}",
      "interface": "IDXGIFactory4"
    },
    {
      "kind": "comSlot",
      "label": "GetDesc",
      "module": "dxgi.dll",
      "interface": "IDXGIAdapter",
      "slotIndex": 8,
      "byteOffset": "0x40",
      "writes": ["DedicatedVideoMemory@0x110"]
    },
    {
      "kind": "comSlot",
      "label": "GetDesc1",
      "module": "dxgi.dll",
      "interface": "IDXGIAdapter1",
      "slotIndex": 10,
      "byteOffset": "0x50",
      "writes": ["DedicatedVideoMemory@0x110"]
    },
    {
      "kind": "comSlot",
      "label": "QueryVideoMemoryInfo",
      "module": "dxgi.dll",
      "interface": "IDXGIAdapter3",
      "slotIndex": 14,
      "byteOffset": "0x70",
      "writes": ["Budget@0x00"]
    },
    {
      "kind": "runtimeScan",
      "label": "reference bound-check marker",
      "marker": "48B90000008001000000",
      "windowStart": "0x0A",
      "windowEnd": "0x6E",
      "action": "nop6(0F82)",
      "presentOnDisk": false,
      "note": "absent from the installed image; only exists after the packer unpacks. Not used by our default configuration."
    }
  ]
}
```

**Why each anchor is unique:**

* The two IIDs are 128-bit COM UUIDs — unique by construction, and each occurs exactly once
  in the reference plugin's `.rdata` (verified at `0x31A0` and `0x31B0`).
* The three slot indices are fixed by the Windows SDK header order for those interfaces;
  within an interface a slot index is unique by definition. Slot 14 vs 15 is the discriminator
  that the 2026-11-02 analysis got wrong, so it must carry evidence.
* The two struct offsets (`0x110`, `0x120`) are unique field positions inside
  `DXGI_ADAPTER_DESC` (`sizeof` 0x138), and `0x00` is unique inside
  `DXGI_QUERY_VIDEO_MEMORY_INFO` (`sizeof` 0x20).
* The runtime marker is **not** unique-by-location in a file and cannot be a static anchor;
  the manifest entry records it with `presentOnDisk: false` and the scanner re-checks at
  runtime. If the lead prefers, drop this anchor entirely — our implementation does not
  depend on it.

**If the schema must stay unchanged:** record the capability as

```json
{ "id": "vram-budget-override", "title": "VRAM budget override (DXGI)", "area": "dxgi",
  "status": "external-abi", "evidence": "…SPEC.md §3-§5", "anchors": [] }
```

and note in `notes` that anchors live in the OS DXGI module, not the game image.

## 8. Integration note for the loader (shared files — proposed, not edited)

**(a) `src/core/addon_registry.hpp`** — bump 19 → 20 and add:

```cpp
    {"Aurora Forge VRAM Bypass", "AuroraForge.VramBypass.ftrib",
     "<sha256 of the canonical release build>"},
```

**(b) `build.ps1`** — the target needs the vendored MinHook objects (already built by the
script) plus `-ldxgi`:

```powershell
& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'shared\logging.cpp') `
    (Join-Path $RepoRoot 'addons\wwe-2k26-vram-bypass-1-08-by-banshee\src\plugin.cpp') `
    (Join-Path $RepoRoot 'addons\wwe-2k26-vram-bypass-1-08-by-banshee\src\vram_engine.cpp') `
    '-I' (Join-Path $RepoRoot 'addons\wwe-2k26-vram-bypass-1-08-by-banshee\src') `
    @MinHookObjects '-ldxgi' '-luser32' `
    '-o' (Join-Path $PluginBuildDir 'AuroraForge.VramBypass.ftrib')
```

**(c) No `MinHook.x64.dll` is shipped.** The reference needs that external DLL; ours links
the loader's vendored MinHook statically, which also removes a load-order dependency.

## 9. Files written

| Path | Purpose |
|---|---|
| `addons/wwe-2k26-vram-bypass-1-08-by-banshee/RECON.md` | recon |
| `addons/wwe-2k26-vram-bypass-1-08-by-banshee/SPEC.md` | spec + corrections |
| `addons/wwe-2k26-vram-bypass-1-08-by-banshee/REPORT.md` | this report |
| `addons/wwe-2k26-vram-bypass-1-08-by-banshee/PROVENANCE.md` | provenance |
| `.../src/vram_layout.hpp`, `vram_engine.hpp`, `vram_engine.cpp`, `plugin.cpp` | implementation |
| `.../tests/test_core.cpp` | offline tests |
| `.local/addons-analysis/.../export`, `/build`, probe and scan scripts | evidence (not committed) |

No binary from the input set exists anywhere under `addons/`. Nothing outside
`addons/wwe-2k26-vram-bypass-1-08-by-banshee/` and
`.local/addons-analysis/wwe-2k26-vram-bypass-1-08-by-banshee/` was modified.
