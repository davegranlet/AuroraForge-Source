# RECON - `datactrllink-v3-0` (DataCtrlLink v3.0)

Measured 2026-11-09 (America/New_York). Input read-only; nothing under
`D:\Addons-Torip\decompile` was written.

This item is a **comparison and contract** item: Aurora already ships a proxy +
plugin host (`loaders/Secure-DataCtrlLink-WWE2K26`), so the deliverable is what
their loader does, what ours does, and what (if anything) is missing.

## 1. Files received

| File | Bytes | SHA-256 |
|---|---|---|
| `dinput8.dll` | 77,312 | `A1104F95B52AD6A82CC32E6767AB93B7FC82F4FA0DAE1F808AF8E1718EB5FCFB` |
| `plugins\WEngine.DataCtrl.Link.dlp` | 5,691,904 | `690C68E6BB92DB1B27D90A25D5883AB9223F2C6E915640925B669B6F4B1F3620` |

The folder ships exactly one plugin beside the proxy; there is no INI, no
manifest and no readme.

## 2. `dinput8.dll` - PE facts

| Property | Value |
|---|---|
| Machine / subsystem | `0x8664` AMD64, PE32+, GUI DLL |
| ImageBase / SizeOfImage | `0x180000000` / `0x17000` |
| Entry point | RVA `0xA15C` (CRT `_DllMainCRTStartup`) |
| Linker / TimeDateStamp | 14.44 / `0x69BBE0B0` (2026-03-19 UTC) |
| Sections | `.text` `0xA4C7`, `.rdata` `0x6A7C`, `.data` `0xB58`, `.pdata`, `.rsrc`, `.reloc` |
| Exports | `DirectInput8Create` `0x6C90`, `InitHook` `0x6CD0`, `getGlobalCKGuiLink` `0x6CC0`, `setGlobalCKGuiLink` `0x6CB0` |
| TLS callbacks | none |
| Debug dir | present, one `RSDS` entry whose PDB path embeds the author's build directory |
| CLR | absent |
| Imports | `ntdll` (`RtlVirtualUnwind`, `RtlLookupFunctionEntry`, `RtlCaptureContext`, `NtQueryInformationProcess`), `KERNEL32`, `MSVCP140`, `VCRUNTIME140(_1)`, UCRT |

Notable imports, in the order they matter: `GetSystemDirectoryA`, `LoadLibraryA`,
`GetProcAddress`, `OpenProcess` + `GetCurrentProcessId` + `NtQueryInformationProcess`,
`VirtualAlloc/VirtualProtect/VirtualFree`, `IsBadReadPtr`, `_beginthreadex`,
`FindFirstFileW`/`FindNextFileW`, `CreateFileW`, iostream/locale support.

The `Rtl*Unwind` trio plus `VirtualAlloc` is the signature of an exception-unwind
walker, not of the loading logic; it is present because the proxy maps a module
from memory.

## 3. `dinput8.dll` - behaviour (statically verified)

1. **Proxy.** `DirectInput8Create` (0x6C90) is a two-instruction forwarder:
   `jmp qword ptr [0x180013B28]`, or `mov eax,1; ret` (S_FALSE) while that
   pointer is still null. There is **no lazy load on call**.
2. **Init.** `InitHook` (0x6CD0):
   `GetSystemDirectoryA` -> `strcat_s("\dinput8.dll")` -> `LoadLibraryA` of the
   system copy -> `GetProcAddress("DirectInput8Create")` -> store in
   `0x180013B28`; then `GetCurrentProcessId` + `OpenProcess` +
   `NtQueryInformationProcess` and `_beginthreadex` of a worker.
3. **Worker** (0x6E20 -> 0x3D80): builds `<cwd>\plugins\cakehook.dlp`, reads it,
   and loads it **from memory** (manual map with its own PE loader - the strings
   are internal to it and are not reproduced here), logging success or failure;
   then enumerates `<cwd>\plugins\` and `LoadLibraryA`s every other file whose
   extension is `.dlp` or `.asi`.
4. **Plugin-facing channel.** `setGlobalCKGuiLink` / `getGlobalCKGuiLink` are a
   one-pointer store/load (`0x180013B38`). That, plus `InitHook`, is the entire
   loader ABI the plugins get.
5. **Timing.** `InitHook` is reached from a static initialiser during
   `DLL_PROCESS_ATTACH` (call site 0x6C79), i.e. the same phase as our
   `CreateThread` in `DllMain`, before the game's first frame.

`VirtualProtect` + `RtlVirtualUnwind` are used by the in-memory loader, not by a
hook engine: this proxy never patches game code.

## 4. `plugins\WEngine.DataCtrl.Link.dlp` - PE facts

| Property | Value |
|---|---|
| Machine / subsystem | `0x8664` AMD64, PE32+, GUI DLL |
| ImageBase / SizeOfImage | `0x180000000` / `0x572000` |
| Entry point | RVA `0xB00E4` (CRT `_DllMainCRTStartup`) |
| Linker / TimeDateStamp | 14.44 / `0x6A919A91` (2026-08-28 UTC) |
| Sections | `.text` `0xB4347`, `.rdata` `0xAB0FC`, `.data` `0x1930`, `.pdata`, `.rsrc` `0x403540`, `.reloc` |
| Exports | **none** |
| TLS callbacks | one (RVA `0xB6870`), CRT static-init |
| CLR | absent |
| Imports | KERNEL32, MSVCP140, VCRUNTIME140, UCRT |

The 4.2 MB `.rsrc` holds **one RCDATA entry** (`#10 / #101`): 4,207,385 bytes,
entropy 7.9969, starting `28 B5 2F FD` - a **Zstandard frame**. Decompressed it
is 30,197,918 bytes starting with the ASCII tag `RES1`.

No exports, `DllMain`-only, `.rsrc`-driven: the same `.dlp` shape already
documented in `addons/README.md` ("every `.dlp` inspected so far is a plain
Windows PE32+ image ... the extension is a naming convention").

## 5. What the payload is

The `RES1` container holds 18 named records: 15 asset databases and 3 sound banks.

```
adb2/2K20/Lines PS/directory_listing.adb2      adb2/2K20/Lines PSES/...
adb2/2K22/Lines PS/directory_listing.adb2      ... 2K22, 2K23, 2K24, 2K25
adb2/2K2x/Lines PSMS/directory_listing.adb2    (PS, PSES, PSMS = three voice sets)
soundbank/lines_ps.pck
soundbank/lines_pses.pck
soundbank/lines_psms.pck
```

`adb2` = the author's asset-database v2 (a directory listing per game year), and
the `.pck` files are sound banks (`HIRC` sections). So the archive is the
commentary/announcer voice-line data of the five previous games, 2K20-2K25,
packed for replay inside 2K26.

## 6. What the 5.7 MB plugin does, at the contract level

Read from its own `.rdata` diagnostics and imports only (no decompilation of
their logic, and their hook table is deliberately not reproduced):

* **A vendored hook engine.** Strings match SafetyHook's hook-scheme names and
  failure modes (`INPLACE_SHORT`, `RECOMMENDED`, "code cave", "VirtualAlloc2
  failed to find a region near function", "None of the allowed hooking schemes
  have succeeded"), plus AsmJit/AsmTK instruction translation. It is a generic
  detour library, embedded, not written for this plugin.
* **A Wwise audio integration.** `CAkStreamMgr`, `CAkObject`, `CAkSection`,
  `Wwise_Id`, `music.pck`, `game_mode.pck`, `streaming_install.pck`,
  `getbuffer_ptr not supported in file mode`, `Invalid seek direction` - it
  presents its own file/stream layer to Wwise and parses CAk sections itself.
* **A content service.** The RES1 archive above, plus `Play_VOICEOVER_` and
  `Play_MUS_ID_` event-name prefixes: it adds banks and triggers events by name.
* **Announcer selection.** Speaker-name tables (three-man, two-man and solo
  commentary teams for the years covered) used to pick which voice set applies.
* **Support libraries.** `nlohmann::json`, `{fmt}`, `std::filesystem`, and Steam
  (`steam_api64.dll`, `SteamAPI_InitSafe`, `SteamApps008`, `SteamUser023`,
  `SteamFriends017`) - used for user identity/profile, not for any entitlement
  check we can see.

So the answer to "hook engine, data-link service, or both" is **both**, with the
hook engine vendored: the plugin's own contribution is the audio/data link.

Nothing in either binary exists to bypass payment, DRM or anti-cheat. The Steam
usage is a normal API initialisation; the in-memory module mapping hides the
loader's own module from the process, which is anti-detection, not a bypass of a
paid feature. There is no licence check to defeat: the content is the author's
own.

## 7. Evidence (not committed)

`.local/addons-analysis/datactrllink-v3-0/`

* `pe-facts` for both binaries (see `RECON` values above, captured during recon).
* `proxy-dis.txt`, `proxy-annot.txt`, `proxy-rdata-strings.txt` - capstone
  disassembly of `dinput8.dll`, RIP-relative annotations, `.rdata` strings.
* `dlp-rdata-strings.txt` - 1,975 strings from the plugin's `.rdata`.
* `resources.py`, `blob.py`, `archive.py` - resource extraction and archive
  census; `rcdata-101.bin` (compressed) and `rcdata-101.dec` (30 MB,
  decompressed) are working copies under `.local` only.
* Zstandard decompression used Python `zstandard`, installed into
  `.local/installed-tools/py/zstandard`, never into the input folder.
