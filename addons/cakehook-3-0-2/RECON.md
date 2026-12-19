# RECON — `cakehook-3-0-2`

Date: 2026-11-09 (America/New_York). Tier **T1** (native plug-in / hook framework). Owner W4.
Input read-only; nothing under `D:\Addons-Torip` was written.

## 1. Files

The package folder contains exactly two files.

| File | Size | SHA-256 |
|---|---|---|
| `Plugins\cakehook.dlp` | 2,270,720 B | `87AA55640888048A09C0D6845D986BD9D3891761002168C6CBC5F666BEEAD26C` |
| `Plugins\mod_menu.dlp` | 2,766,848 B | `50B504423F7C61C13A29D9799790186A29C1856819761BB8E5157CC30D36E73C` |

Path: `D:\Addons-Torip\decompile\Cakehook 3.0.2\Plugins\` (hashes computed 2026-11-09).

No installer, no loader DLL, no manifest and no documentation ship with this package. The two
`.dlp` files are the whole item; the loader they depend on lives elsewhere (see §5).

## 2. PE facts

| Property | `cakehook.dlp` | `mod_menu.dlp` |
|---|---|---|
| Format | PE32+ DLL | PE32+ DLL |
| Machine | `0x8664` | `0x8664` |
| TimeDateStamp | `0xAFC2A84D` | `0xB0F64146` |
| Entry point | RVA `0xEE5A8` | RVA `0xBDBE8` |
| ImageBase / SizeOfImage | `0x180000000` / `0x265000` | `0x180000000` / `0x2E5000` |
| DllCharacteristics | `0x160` | `0x160` |
| CLR | absent | absent |
| **Exports** | **none** | **6** (see below) |
| Delay imports | none | `D3DCOMPILER_47.dll` → `D3DCompile`, `D3DReflect` |
| Resources | manifest only | `RT_RCDATA` ×1 + manifest |
| Debug | CodeView + VC feature + POGO + repro | same |
| Compiler | MSVC / UCRT, Rich header, CFG-capable | same |

Exports of `mod_menu.dlp` (ordinal, RVA):

| Ord | RVA | Name |
|---|---|---|
| 1 | `0x5EF0` | `CakeHookCameraProbeArmV2` |
| 2 | `0x5F10` | `CakeHookCameraProbeMatchCountV2` |
| 3 | `0x1F620` | `GetCakeHookGraphicsApiV4` |
| 4 | `0x5ED0` | `GetGlobal_CKGui` |
| 5 | `0x5EE0` | `GetModMenuApi` |
| 6 | `0x292D90` | `ReShadeVersion` |

Sections:

- `cakehook.dlp`: `.text` 1.24 MB, `.rdata` 0.90 MB, `.data`, `.pdata`, `_RDATA`, `.fptable`
  (`0x100`/`0x200`, zero-filled — same geometry as every other MSVC plug-in in the set),
  `.rsrc`, `.reloc`.
- `mod_menu.dlp`: `.text` 0.97 MB, `.rdata` 1.72 MB (embedded fonts/shader blobs), `.data`,
  `.pdata`, `.fptable` (`0x100`/`0x200`), `_RDATA`, `.rsrc`, `.reloc`.

`.fptable` behaves exactly as documented for `tribute-jiggleforce-v1-2`: reserved, zero-filled,
no relocations into it, not part of any loader contract.

## 3. Third-party libraries visible in imports and strings

| Library | Where | Evidence |
|---|---|---|
| Dear ImGui 1.90.5 | both | version string, full widget/back-end string set |
| MinimalDX12Hook 1.0.0 | `mod_menu` | version string, `install_dx12_and_dxgi_hooks`, DXGI/D3D12 hook logs |
| nlohmann/json 3.11.2 | `cakehook` | demangled type names, `cakehook_settings.json` |
| PolyHook-style detours | `cakehook` | `PolyHook refused relay/prologue`, `PolyHook unhook failed`, `PolyHook exception`, `VTableSwap` variants |
| ReShade interop | `mod_menu` | `ReShadeVersion` export |

Both binaries import `SETUPAPI` and `HID.DLL` (gamepad enumeration), `USER32` clipboard/async key
APIs, and the full CRT/UCRT surface. `cakehook` additionally imports thread control
(`OpenThread`, `SuspendThread`, `ResumeThread`, `Get/SetThreadContext`, `CreateToolhelp32Snapshot`)
and cross-process memory primitives (`ReadProcessMemory`, `WriteProcessMemory`, `VirtualProtectEx`,
`VirtualQueryEx`) which it uses against its own process.

Neither binary contains networking, licence, payment or anti-cheat logic.

## 4. Configuration and log files (strings; paths relative to the game root)

| Path | Owner |
|---|---|
| `plugins\cakehook_settings.json` | cakehook settings |
| `plugins\cakehook_load_report.txt` | cakehook mod-load report |
| `plugins/cakehook-runtime_log.txt` | cakehook runtime log |
| `plugins\vram_bypass.log` | cakehook VRAM bypass |
| `imgui.ini`, `imgui_log.txt` | menu window layout / log |
| `plugins\Camera Presets\*.json` | camera preset store |
| `cakehook_ascii_%016llX.cak` | generated ASCII alias for a mod archive |

## 5. The loader these files depend on

`cakehook` and `mod_menu` are loaded like any other `.dlp` (Tribute loader → `<game>\plugins`),
but they additionally require a **proxy DLL named `dinput8.dll`** in the game directory that
exports the rendezvous functions. Measured across the whole input set, exactly one binary provides
them: `D:\Addons-Torip\decompile\DataCtrlLink_v3.0\DataCtrlLink_v3.0\dinput8.dll` (77,312 B),
which exports `DirectInput8Create`, `InitHook`, `getGlobalCKGuiLink`, `setGlobalCKGuiLink`.
No file in the set exports `getGlobalModMenuApiV3`, `publishGlobalCakeHookHostApiBundleV1`,
`setGlobalModMenuApiV3` or `setGlobalCakeHookGraphicsApiV4` — those are optional and are probed with
`GetProcAddress` (absence is handled). That `dinput8.dll` is another queue item; it is referenced
here only as evidence for the contract and was not modified.

## 6. Evidence layout (not committed)

```
.local/addons-analysis/cakehook-3-0-2/
  recon_pe.py  strings_scan.py  strings_grep.py  dis_rng.py
  probe_dinput8.py  find_contract_providers.py
  export/            Ghidra export of mod_menu.dlp (2546 functions)
  export-cakehook/   Ghidra export of cakehook.dlp (3523 functions)
  build/{test_contract.exe, contract-tool.exe}
  contract-report.txt  hooks-entry-cakehook.txt
```
