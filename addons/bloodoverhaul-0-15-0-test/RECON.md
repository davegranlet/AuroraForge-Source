# RECON — `bloodoverhaul-0-15-0-test`

**Worker:** W3 · **Date:** 2026-11-09 (America/New_York) · **Tier:** T1 (native `.asi` + content pack)
**Input (read-only):** `D:\Addons-Torip\decompile\BloodOverhaul_0.15.0_test\BloodOverhaul 0.15.0\`

## 1. Files and hashes (measured, 2026-11-09)

| File | Bytes | SHA-256 |
|---|---:|---|
| `Plugins\BloodOverhaul.asi` | 2,092,544 | `078DA45772B96391C0CEB789E2D0AD58B4BAC39F237AADAE0BEBB12BD08B808D` |
| `Plugins\BloodOverhaul.ini` | 7,912 | `1E5A3B2724E21B7E2B35B437ACC13ED016ACBE51A8F4EEB5DFBC5A0B29275DDB` |
| `Plugins\BloodOverhaul_gearstains.dds` | 22,369,768 | `9CBA2A3FCE1DEDDAB36E2DD78A755F086EA82240D7815ADE866792CFA8FF5099` |
| `mods\blood.cak` | 517,576 | `098B4C14392E7B001CA4AA9B5CA79E397CA808E49660E75FBFDD2507D146C969` |
| `README.txt` | 3,239 | `413661D653EEF7418FC964430BBD23E1DA6CABCBC6754B8A7C59A63DECEC22D9` |

No file was written, moved or renamed under the input tree. The texture (22 MB) and the
archive were never copied into the repository; the archive was **catalogued** with
`cak-foundry/electron/cak-reader.js` and **extracted read-only** into
`.local/addons-analysis/bloodoverhaul-0-15-0-test/blood-cak-extract/` for inspection.

## 2. Classification

`BloodOverhaul.asi` is a PE32+ x64 DLL (`machine 0x8664`, image base `0x180000000`, entry
`0x12E0`, TimeDateStamp 2026-10-27T19:11:43Z, 865 `.pdata` functions). It is **not** packed
and has no CLR directory.

* **Exports:** `dxhook_start` (RVA `0x7CB0`) — the single entry the CakeHook-family host calls,
  with `(plugin_dir, game_module_base, game_module_size)`.
* **Imports:** CRT + `KERNEL32`/`USER32` only (`GetPrivateProfileStringA`, `ReadProcessMemory`,
  `VirtualQuery`, `VirtualProtect`, `GetAsyncKeyState`, `Beep`, `LoadLibraryA`/`GetProcAddress`,
  `GetModuleHandleA`, `K32EnumProcessModules`, `WritePrivateProfileStringA`, …).
  **No `d3d12`/`dxgi` imports and no MinHook import**: D3D12 is resolved at runtime by name and
  the hooking is done by **vtable pointer swap**, not by trampolines.
* **Sections:** `.text` 0x5FD56, `.rdata` 0x19A9BC (contains ~1.5 MB of embedded DXBC/DXIL
  shader blobs plus the config tables), `.data` 0x1AF8E0 VS / 0x400 raw (mostly BSS),
  `.pdata`, `.tls`, `.reloc`.
* **Two modules in one image:** a *data* module (`DllMain` worker thread; INI parser; code-pattern
  searcher; heap field writer; snapshot/scan keys) and a *DX* module (`dxhook_start`; own D3D12
  device; vtable hooks; heap shader patching; gear-stain texture upload).

## 3. Runtime shape (from the code, not from the README)

```
DllMain(PROCESS_ATTACH)
  DisableThreadLibraryCalls, TLS
  worker thread:
    read INI (GetPrivateProfile*), resolve game base from PEB via GetModuleHandleW
    if PE TimeDateStamp == 0x6AB5B298  -> use baked-in known addresses
    else                               -> sleep 15 s, then code-pattern search (5 anchors, 19 signatures)
    every ApplyIntervalMs: capture + apply the 25 blood-simulation fields on the game's
                           EnvBlood manager object (ReadProcessMemory / VirtualQuery guarded)
    hotkeys via GetAsyncKeyState: reload INI / snapshot / shader dump

dxhook_start(plugin_dir, base, size)          [export]
  read [DX] Enabled, wait <=4 s for mod_menu.dlp
  LoadLibrary d3d12.dll + dxgi.dll, CreateDXGIFactory2, D3D12CreateDevice(fl 0xB000)
  swap 12 device vtable entries for our hooks (re-entrancy-guarded trampoline re-dispatch)
  also locate and hook the "real" device under ReShade/mod-menu wrappers
  hook command-queue/command-list creation and ExecuteCommandLists
  wrap ID3D12Device::GetDesc to advertise private shader-visible heap slots (HeapExtra)
  lazily on the first gear draw: load BloodOverhaul_gearstains.dds, create texture + SRV
  patch game shader copies in RW heap by (16-byte hash, size) with our own shader bytes
```

No code or read-only game memory is patched; all game writes are to **RW heap objects**
(`VirtualQuery` must report `State==MEM_COMMIT`, `Type==MEM_PRIVATE`, `Protect==PAGE_READWRITE`,
and the 4-byte target must lie inside that region).

## 4. What ships next to the `.asi`

`BloodOverhaul_shaders\<set>\*.dxbc` (optional, `[Normals] Set=`) and a writable
`BloodDump\` folder appear only when `[Debug] DevTools=1`. Keys/values are read from
`Plugins\BloodOverhaul.ini` next to the plugin; the DX module writes back into that same INI
when a key it knows is missing (see SPEC §7.3 — we deliberately do not reproduce that).

## 5. Content pack — `mods\blood.cak`

CAK v-key `4254435650` (`0xFDB0C4F2`), 4 payloads, all `protected`, three compressed:

| Payload | Stored | Expanded | Kind |
|---|---:|---:|---|
| `_textures.tdb` | 16 | 16 | texture DB v6 header, **0 entries** |
| `YukesShaders/model/yCh_gear.ysh` | 235,954 | 698,784 | shader container, 17 techniques, 25 DXBC blobs |
| `YukesShaders/model/yCh_head.ysh` | 153,773 | 399,688 | shader container, 17 techniques, 14 DXBC blobs |
| `YukesShaders/model/yCh_skin.ysh` | 127,322 | 366,072 | shader container, 17 techniques, 14 DXBC blobs |

The `.ysh` containers use the same technique names as the game's own character shaders
(`Normal`, `TexAlpha_Only`, `ThinGBuffer`, `ThinGBuffer_A2C`, `Caruncle`, `Normal_RomanCandle`, …)
and the same constant-buffer / texture binding names (`g_bloodParam`, `g_sweatParam1`,
`g_liquidLevel`, `g_texLiquidMap`, `g_bindlessIdx_*`, …). They are drop-in replacements for the
game's character shader containers, not a new format. `_textures.tdb` parses with our own
`animation/tools/aurora-formats/tdb.js` as version 6 with zero entries — it declares the
texture table and overrides nothing.

## 6. Dependencies and failure behaviour

* Requires a CakeHook-family loader ("`dinput8.dll` in the game folder") that loads `.asi` from
  `Plugins\` and `.cak` from `mods\`. It does not import anything from the host and does not
  rendezvous through the CakeHook exports.
* Explicitly tolerates ReShade (`dxgi.dll`) and other D3D12 wrappers by also hooking the
  device object found *under* the wrapper.
* Every anchor failure is reported in `BloodOverhaul.log` / `BloodOverhaul_dx.log` and disables
  only the feature that depends on it ("mat blood tweaks OFF", "face blood colour tweak OFF",
  "gear blood is off", "using the game's shader").
* No DRM, licence, purchase or anti-cheat check anywhere in the image; nothing in it is a
  payment bypass. The plugin is a cosmetic mod.

## 7. Capability check against Aurora

| Need | Already in the repo | Verdict |
|---|---|---|
| CAK catalog + extract + verify | `cak-foundry/electron/cak-reader.js`, `tools/AuroraCakHelper`, `animation/tools/extract-verify-cak.js` | **present**, used read-only |
| `_textures.tdb` read/write | `animation/tools/aurora-formats/tdb.js` | **present** (parsed the 16-byte header) |
| DDS validation | none for this specific constraint set | **missing** → implemented here as a header validator |
| `.ysh` container reader | none | **missing** → out of scope for this item (documented, not implemented) |
| INI schema model + floor apply plan | none | **missing** → implemented here |
| Code-pattern anchor matcher (RIP-relative, agree-on-one) | none | **missing** → implemented here |
| D3D12 vtable hook + shader-heap patch | none | **not implemented** (needs a live device); specified only |
