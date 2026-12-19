# SPEC — `cakehook-3-0-2`

Written 2026-11-09 from static evidence (Ghidra 12.2, `pefile`, `capstone`), before implementation.
Evidence paths in `RECON.md` §6. No code or string table from the reference is reproduced; the
identifiers quoted are export names and ABI field values that a consumer must match exactly.

---

## Part A — Third-party plug-in framework contract (reusable)

This is the section later items (`datactrllink-v3-0`, `directorhub-2-0`, the remaining `.dlp`
plug-ins) should cite.

### A.1 Deployment shape

Three files cooperate, and any one of them can be missing:

| Role | Artefact | Mechanism |
|---|---|---|
| Host / rendezvous | `dinput8.dll` in the game directory (a proxy DLL) | exports a handful of C functions that store and return process-wide pointers |
| Core framework | `plugins\cakehook.dlp` | hooks the game, mounts mods, loads further `.dlp` plug-ins, consumes the API bundle |
| Consumer / publisher | `plugins\mod_menu.dlp` | owns the ImGui/DX12 UI, publishes its API into the host, reads the core's graphics API |

There is no manifest, no registry key, no named object, no shared memory and no window property.
**The whole inter-plug-in contract is a set of exported functions on one DLL plus plain pointers.**

### A.2 Rendezvous exports (host side, `dinput8.dll`)

| Export | Signature (observed) | Purpose |
|---|---|---|
| `getGlobalCKGuiLink` | `void* (void)` | returns the process-wide GUI host object (the ImGui context owner) |
| `setGlobalCKGuiLink` | `void (void*)` | stores that pointer; ignores null |
| `getGlobalModMenuApiV3` | `void* (void)` | optional, preferred: returns the API bundle directly |
| `publishGlobalCakeHookHostApiBundleV1` | `int (const void* bundle)` | optional: registers a whole bundle; **non-zero return means another instance already owns the process** |
| `setGlobalModMenuApiV3` | `void (void*)` | optional legacy: registers the menu API |
| `setGlobalCakeHookGraphicsApiV4` | `void (void*)` | optional legacy: registers the graphics API (must exist together with the previous one) |

Only the first two were found exported by any binary in the input set. Every consumer probes with
`GetProcAddress` and handles absence, so the contract is "best available subset", not "all or
nothing".

### A.3 Link object

`getGlobalCKGuiLink()` returns a pointer whose first bytes may be a versioned header:

| Offset | Size | Meaning |
|---|---|---|
| `0x00` | 8 | tag bytes `31 30 56 4B 4E 4C 4B 43` (reads as `CKLNKV01` when byte-reversed) |
| `0x08` | 4 | link version, must be `1` |
| `0x10` | 8 | pointer to the API bundle |
| `0x3B0` | 8 | legacy bundle slot, used when the tag does not match |

Consumers accept the tagged layout only after checking tag **and** version; otherwise they fall
back to the untagged `+0x3B0` slot, which is how older producers stay compatible.

### A.4 API bundle

The bundle is a host-owned registry table, not a plug-in-owned struct.

| Offset | Size | Meaning |
|---|---|---|
| `0x00` | 4 | version; consumers require `>= 4` (producers publish `0x40`) |
| `0x04` | 4 | owner flag (observed `1`) |
| `0x08` | 8 | menu API pointer (producer-filled) |
| `0x10` | 8 | graphics API pointer (producer-filled) |
| `0x40` | 8 | required non-null registry pointer |
| `0x48` | 8 | required non-null registry pointer |

### A.5 Resolution and publication order (measured in code)

Consumer (`cakehook`):

1. `GetModuleHandleW(L"dinput8.dll")`; if absent, the framework runs without an API consumer side.
2. `GetProcAddress(hm, "getGlobalModMenuApiV3")`; non-null result wins.
3. Otherwise `GetProcAddress(hm, "getGlobalCKGuiLink")`, call it, validate tag/version, read
   `+0x10` (or `+0x3B0`), then require bundle version `>= 4` and non-null `+0x40`/`+0x48`.
4. Separately, the GUI itself is attached through `getGlobalCKGuiLink` and used directly for
   drawing (style colours written into the returned object, callbacks registered on it).

Producer (`mod_menu`, inside its init thread):

1. `GetModuleHandleW(L"dinput8.dll")`; if absent, publish nothing and continue standalone.
2. `GetProcAddress(hm, "publishGlobalCakeHookHostApiBundleV1")`:
   - present ⇒ pass a struct `{u32 version 0x40, u32 owner 1, void* menuApi, void* graphicsApi, ...}`;
     a non-zero return means **another instance owns the process** and the producer aborts its
     init thread.
   - absent ⇒ require both `setGlobalModMenuApiV3` and `setGlobalCakeHookGraphicsApiV4`; if either is
     missing, publish nothing.
3. Also `GetProcAddress(..., "setGlobalCKGuiLink")` to register the GUI pointer where the host
   expects it.

### A.6 Consequence for Aurora

- Aurora must never publish or consume this link: the pointer is process-global, unversioned
  across hosts, and the "owner" convention is a single-instance lock. Adopting it would make our
  plug-ins dependent on someone else's DLL being present and on that DLL's struct layout.
- What Aurora needs is exactly what `src/framework_contract.*` provides: a **recogniser and
  validator**, so the mod manager can say "this `.dlp` requires the CakeHook rendezvous" and can
  refuse or isolate it, and so a future compatibility shim would have a tested ABI description.
  Aurora plug-ins continue to use `PluginInit(const PluginContext&)`, which passes the game module,
  game directory, logger and profile explicitly — no global pointer, no implicit owner.

### A.7 How this differs from the standalone `.dlp` measured in `tribute-jiggleforce-v1-2`

| Aspect | Standalone `.dlp` (JiggleForce) | This framework family |
|---|---|---|
| Container | plain PE32+ DLL, no exports | same, but `mod_menu` exports 6 functions |
| Entry | `DllMain` → worker thread | `DllMain` → init thread (`"init thread begin"` log) |
| Host discovery | none; it locates the game module itself | `GetModuleHandleW(L"dinput8.dll")` + `GetProcAddress` |
| Cross-module state | none | one global pointer, a tagged link and a registry bundle with an owner lock |
| Config | `.ini` beside the plug-in | `.json` under `plugins\`, plus per-feature logs |
| Loader | Tribute loader only | Tribute loader **or** `cakehook` itself, which enumerates `plugins\*.dlp` and loads them |
| Failure mode | inert if signatures do not match | inert if signatures do not match, plus "publish nothing" if no host, plus a hard abort if another owner exists |

The important delta is the last row of the second column: `cakehook` is itself a second loader for
`.dlp` plug-ins, so a plug-in in `plugins\` may be loaded by Tribute's loader *or* by cakehook, and
nothing in the file says which. Aurora must assume both and make plug-ins idempotent.

---

## Part B — Hook mechanism (question 3)

Module targets:

- the **game executable** (inline detours and vtable swaps on named subsystems: manager, camera,
  final render),
- **`kernel32.dll`** (IAT patch of `Sleep` for the frame limiter),
- `d3d12.dll`/`dxgi.dll` (in `mod_menu`, via the MinimalDX12Hook layer, for the present hook).

Techniques, all observed in strings and confirmed by the call structure:

| Technique | Evidence |
|---|---|
| Inline detour with prologue relay | `PolyHook refused relay/prologue`, `PolyHook unhook failed`, `PolyHook exception` |
| Vtable swap | `vtable hooked` / `vtable unhook failed: no hook present`, `PolyHook manager VTableSwap`, `PolyHook camera VTableSwap`, `PolyHook final render VTableSwap` |
| IAT patch | `[FPS] IAT hook on Sleep installed`, `[FPS] IAT hook FAILED`, `[FPS] GetProcAddress Sleep fail` |
| Export hook of D3D entry points | `Installing export hooks for '<dll>' ...`, `Failed to install hook for %s with status code %d` |

Address acquisition is **signature based, never a fixed RVA in the default path**:

- `resolved: mergeFn=0x%llX readyFlag=0x%llX registryGlobal=0x%llX` — three independent scans;
- `[FPS] Step anchor not found ... fallback site not found` — each hook has a primary and a
  fallback signature;
- `SEAM INERT: hooks installed but the exact call site has never matched (game build moved it)` —
  hooks are installed defensively and stay inert until their call site is observed;
- `CFG enabled; manual-map thunks unregistered`, `native vtable conflict`,
  `native vtable registry full`, `native vtable partial install` — control-flow-guard and vtable
  bookkeeping that a reimplementation must respect.

Safety properties worth copying into Aurora:

1. Every hook is verified before it is installed, and it degrades to "installed but inert" rather
   than crashing when the game build moves.
2. Vtable indices are bounds-checked against the class's virtual function count before use.
3. A conflict between two installers is detected and reported instead of being patched over.

---

## Part C — Capability, and what Aurora offers instead

`mod_menu.dlp` ships a real in-game UI: an ImGui 1.90.5 overlay with "CakeHook Menu" and
"CakeHook Log" windows, camera presets (`plugins\Camera Presets\*.json`), camera probing
(`CakeHookCameraProbeArmV2`, `...MatchCountV2`), a graphics-API accessor for third parties
(`GetCakeHookGraphicsApiV4`) and ReShade version reporting. `cakehook.dlp` ships the supporting
feature set: mod mounting (`cakehook_ascii_%016llX.cak`), a plug-in loader, FPS limiter, VRAM
bypass, dynamic-resolution and upscaler controls, and a load report.

Aurora does **not** clone the menu. What we own instead:

| Capability | Aurora equivalent |
|---|---|
| In-game overlay surface | existing `notice_overlay` loader plug-in (our own rendering path) |
| Plug-in discovery/hosting | loader `addon_registry` + `PluginInit` contract |
| "Which third-party plug-ins are present and what do they need" | the contract recogniser built here plus `dlp_inventory` |
| Safe hook installation | the offline hook-site pre-screen built here, generalising the fail-closed anchor rule |
| Menu content (camera presets, upscaler) | out of scope for this item; content, not contract |

---

## Part D — What this item implements

1. `src/framework_contract.*` — the ABI above as data + validators: link header (tag, version,
   bundle offset, legacy fallback), bundle gate, producer structure, publication route selection,
   publisher return-code interpretation, and the measured resolution order behind an injectable
   `ExportSource` so it is testable without Windows.
2. `src/hook_site.*` — an offline pre-screen for a candidate hook site: executable-section check,
   window bounds, function-boundary check against a supplied function table, decode of the stolen
   window with a fail-closed prologue subset, refusal when a relative branch targets the
   overwritten bytes, and a warning when a RIP-relative operand needs a fixup.
3. `src/main.cpp` — `contract`, `link <file>`, `hooks <image> <base> <site> <len>`.
4. `tests/test_contract.cpp` — 52 checks.

Not implemented: the hooks themselves, the DX12 present hook, the menu, mod mounting. Those are
runtime behaviour that needs a game launch and belongs to a future Aurora plug-in.

---

## Part E — Failure modes of the reference framework

| Condition | Behaviour |
|---|---|
| `dinput8.dll` absent | framework still runs; publishes and consumes nothing; menu stays standalone |
| host present but no publisher export | producer requires both legacy setters; if either is missing it publishes nothing |
| second instance publishing | publisher returns non-zero; the second producer aborts its init thread |
| link tag/version mismatch | consumer falls back to the untagged `+0x3B0` slot; if that is null it runs without an API |
| bundle version `< 4` or null registry pointers | consumer rejects the bundle |
| signature scan fails | hook reported missing; feature stays inert, game untouched |
| vtable index out of range | refused before any write |
| two installers claim a vtable | conflict reported, existing owner kept |
