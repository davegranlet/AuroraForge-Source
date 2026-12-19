# RECON — `alt-attire-render-limit-unlocker-v2`

**Owner:** W5 (cleanroom programme, 2026-11-09)
**Input (read-only):** `D:\Addons-Torip\decompile\Alt Attire Render Limit Unlocker v2\Alt Attire Render Limit Unlocker v2\AltAttireRenderLimitUnlocker.dlp`
**Evidence:** `.local/addons-analysis/alt-attire-render-limit-unlocker-v2/` (never committed)

## 1. Input facts

| Fact | Value |
|---|---|
| File | `AltAttireRenderLimitUnlocker.dlp` |
| Size | 406,016 bytes |
| SHA-256 | `01E69947692E8A9AA2BB0E6289504E528556576717FCEFCB948E1E4207BB883A` |
| Modified (owner filesystem) | 2026-10-16 17:54:49 |
| Folder contents | exactly one file — no `.ini`, `.txt`, `.json`, readme or licence |
| Container | plain PE32+ image. `.dlp` is the loader's naming convention, not an archive |

The whole folder is one binary. There is no configuration surface: every value the plugin
applies is compiled in.

## 2. PE facts

| Field | Value |
|---|---|
| Machine | 0x8664 (x86-64) |
| Characteristics | 0x2022 — `EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE | DLL` |
| DllCharacteristics | 0x0160 — `HIGH_ENTROPY_VA | DYNAMIC_BASE | NX_COMPAT` |
| Subsystem | 3 (Windows CUI) |
| ImageBase / SizeOfImage | 0x180000000 / 0x67000 |
| Entry point RVA | 0xBF34 (`entry` → CRT startup → DllMain) |
| Linker | 14.44 (VS 2022 17.13 toolset) |
| TimeDateStamp | 0x6AD2971F = 2026-10-16 21:29:03 UTC |
| CheckSum | 0 (not emitted) |
| CLR directory | absent (native, not .NET) |
| Overlay bytes | 0 |

Sections:

| Name | VA | Virtual size | Raw size | Characteristics |
|---|---|---|---|---|
| `.text` | 0x1000 | 0xBB1E | 0xBC00 | code |
| `.rdata` | 0xD000 | 0x55CDC | 0x55E00 | read-only data |
| `.data` | 0x63000 | 0xA68 | 0x400 | read/write data |
| `.pdata` | 0x64000 | 0x8AC | 0xA00 | unwind info |
| `.rsrc` | 0x65000 | 0x1E0 | 0x200 | resources |
| `.reloc` | 0x66000 | 0x2C8 | 0x400 | base relocations |

### 2.1 No packed or embedded payload (explicitly ruled out)

| Check | Result |
|---|---|
| Overlay / appended data | 0 bytes |
| Second `MZ` image inside the file | none |
| `PK`/`RAR`/`7z`/LZMA signatures | none |
| `.rsrc` contents | one `RT_MANIFEST` (381 B). No `RCDATA`, no icon, no version block |
| `.text` entropy | 6.37 bits/byte — normal MSVC x64 code |
| `.rdata` entropy | 4.56 bits/byte, 42 % zero bytes — static tables, not compressed data |
| Largest data run | 0x19000–0x45000, structured 8–16-byte records (opcode/metadata tables), not compressed |

Conclusion: the plugin carries **no** payload, blob or packed stage. It is a normal compiled
DLL, everything it does is visible in `.text`.

## 3. Import directory

56 imports, no file, registry, network, process-enumeration or anti-debug API:

| DLL | Count | Notes |
|---|---|---|
| `KERNEL32.dll` | 28 | `VirtualProtect`, `VirtualQueryEx`, `ReadProcessMemory`, `WriteProcessMemory`, `CreateThread`, `GetModuleHandleW`, standard CRT/SRW helpers |
| `MSVCP140.dll` | 2 | `std::length_error`, `std::bad_function_call` |
| `VCRUNTIME140.dll` | 9 | `memcpy`, `memset`, `memmove`, `__CxxThrowException`, … |
| `VCRUNTIME140_1.dll` | 1 | `__CxxFrameHandler4` |
| `api-ms-win-crt-*` | 16 | heap, string, runtime, math (`ceilf`) |

No `CreateFileW`, `GetPrivateProfile*`, `Reg*`, `WinHttp*`, `WS2*`, `IsDebuggerPresent`,
`OutputDebugString*`, `LoadLibrary*` or `GetProcAddress` imports. The plugin therefore cannot
read a config file, phone home, or resolve anything dynamically — a strong hint that all
knowledge is compiled in.

## 4. Exports, TLS, resources, debug directories

- **Exports:** none. The image is loaded by name only; it is entered through `DllMain`.
- **TLS:** directory present, 12 bytes of TLS data, `AddressOfCallBacks` points at a zero
  pointer — **no TLS callbacks**. Nothing runs before `DllMain`.
- **Resources:** `RT_MANIFEST` id 2, lang 1033, 381 bytes: `requestedExecutionLevel
  level='asInvoker'`. No `VS_VERSION_INFO` (no version/company strings), no icon.
- **Debug directory:** one entry, type 13 (`IMAGE_DEBUG_TYPE_POGO`), 832 bytes, containing only
  the linker's section-name list (`.text$mn`, `CRT$XCU`, `.rdata$voltmd`, …). **No CodeView
  entry and no PDB path**, i.e. private symbols were stripped for distribution.

## 5. Entry / DllMain path

```
entry (RVA 0xBF34)
  └ __scrt_common_main_seh / dllmain_crt path
      └ FUN_18000be0c              CRT wrapper
          └ FUN_180001050          user DllMain
              DLL_PROCESS_ATTACH:
                  DisableThreadLibraryCalls(hinst)
                  CreateThread(FUN_180001010)   ← worker, immediately closed
              DLL_PROCESS_DETACH:
                  FUN_180003140(singleton)      ← destroy hook object
```

Worker `FUN_180001010`: up to **600 attempts, 100 ms apart** (60 s) calling
`FUN_180003180(singleton)` until it reports success. The game is therefore given a full minute
to finish loading before the plugin gives up.

`FUN_180003180` is the only game-facing step: it verifies the anchors
(`FUN_1800038d0`), then builds a hook object and installs it.

## 6. What the binary links

Identified from strings, vtable labels and code shape (evidence only, nothing reused):

| Component | Evidence |
|---|---|
| Byte-pattern scanner with IDA-style `?` wildcards | two pattern strings in `.rdata`; parser at `FUN_180002340`; matcher at `FUN_180003f80` |
| Generic vtable-swap hook | import-free class labelled `PLH::VTableSwapHook::vftable`; messages `vtable hooked` / `vtable unhooked` / `vtable hook failed: …` |
| Memory protector wrapper | `VirtualProtect` + protection-flag translation + restore (`FUN_180006110`/`FUN_18000afb0`) |
| x86-64 length/opcode decoder tables | ~200 KB structured `.rdata` between 0x19000 and 0x45000, plus register-name strings (`x87control`, `bndcfg`, `eflags`, …) |
| STL containers | `std::unordered_map` / `std::map` internals, `vector too long`, `bad allocation` |

The decoder tables are linked in but the plugin appears to use only the fixed-offset vtable
swap. The binary contains exactly **one** `VirtualProtect` call site, inside a memory-protector
wrapper, and its only caller rewrites an 8-byte pointer in a (read-only) vtable slot. No game
code bytes are written anywhere: the plugin performs a **data write**, not a code patch.

## 7. Classification

- Tier **T1** native plugin (`.dlp`), single purpose, no config, hard-coded anchors.
- Behaviour: locate two byte patterns in the game image, then redirect the caller's attire
  class id at one virtual dispatch. Full narrative in [SPEC.md](SPEC.md).
- No DRM, payment, entitlement or anti-cheat bypass: the addon only widens a code-level
  range check inside gameplay code. Nothing in the binary touches entitlements, licences or
  store state.
