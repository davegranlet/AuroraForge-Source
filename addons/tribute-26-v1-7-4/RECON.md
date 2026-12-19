# RECON — `tribute-26-v1-7-4` (TRIBUTE 26 v1.7.4 host application)

**Item:** `tribute-26-v1-7-4` — tier **T3 (native application)**, SPECIFICATION ONLY.
**Worker:** W20
**Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE 26 v1.7.4\` — 93 files, 98,251,735 B.
**Output:** `addons/tribute-26-v1-7-4/`
**Evidence:** `.local/addons-analysis/tribute-26-v1-7-4/export/`

---

## 1. Headline finding (corrects the programme premise)

The task premise says this is "the TRIBUTE host application — the one whose plugin
contract we have been inferring". **It is not.** TRIBUTE 26 v1.7.4 is a
**mixed-mode C++/CLI WinForms data editor** (namespace `TRIBUTE26`, title
"TRIBUTE 26 v1.7.4"). It contains **no `.dlp` loader, no .NET plugin host, no
`Tribute.DevKit`, no `plugin.json` handling and no `Plugins\` folder.**

Measured, decisive:

| Check | Result |
|---|---|
| ASCII/UTF-16 `plugin`, `Plugin`, `DevKit`, `.dlp`, `Plugins`, `DataCtrlLink` in the 35 MB exe | **0 occurrences** |
| Metadata `#Strings` heap (121,037 identifiers) `Plugin` / `DevKit` | **0 occurrences** |
| `plugin.json` / `Assembly.Load` / `LoadFrom` / `AddTool` / `Activator` | **0 managed type/member names** |
| Import table | no `coreclr`/`hostfxr`/`nethost`; no plugin API |
| Export table | empty |
| `Plugins\` directory in the input tree | absent |

The plugin contract in `addons/README.md` (`.dlp`), `showtabs-v1-3-1/SPEC.md` §10
(`Tribute.DevKit` / `ITributePlugin` / `plugin.json`) and `tributepluginmanager/SPEC.md`
(`Plugins\<name>\plugin.json`) belongs to **a different product: TRIBUTE Remastered
v2.0.0**, plus the **game-side `.dlp` loader** (DataCtrlLink / CakeHook). Neither is
this binary. See `SPEC.md` §2 for the exact corrections.

## 2. Input inventory (93 files, 98,251,735 B)

| Class | Files | Notes |
|---|---|---|
| JSFB | 73 | 71 under `BakeMe\`, 2 under `BACKUP_DATA\VANILLA\`; 2 empty under `CManager\` |
| Native DLL | 9 | `WGE_SaveData.dll`, `lib-fonts-x64.dll`, `DDSTextureLoader.dll`, `libxl.dll`, `discord_partner_sdk.dll`, `libssl-3-x64.dll`, `libcrypto-3-x64.dll`, `oo2core_9_win64.dll`, + the app's own delay-import set |
| Native EXE | 3 | `TRIBUTE 26.exe`, `AdefsIDRenamer.exe`, `Tribute.UniverseProfileEditor.exe` |
| .NET assembly | 1 | `Tribute.UniverseProfileEditor.dll` (net9.0, WPF) |
| Config/data | 2 `.propsprofile`, 2 `.dat`, 2 `.json`, 1 `.txt`, 1 `.sdb` | `entVicConfig.dat` (116 B), `ENG.sdb` (7.26 MB), `SaveData.txt`/`Logs.dat` (0 B) |

Directory layout: `TRIBUTE 26\{BakeMe, BakeMe_Characters, BACKUP_DATA\VANILLA,
Adefs ID Renamer, TRIBUTE Universe Editor, CManager, Movesets, Props Profiles,
Arena Profiles, Arena Props, Character Profiles, EntVic Profiles, Movesets}`.

## 3. Binary classification (measured, not assumed)

| Binary | Machine | CLR | Stamp | Subsystem | Role |
|---|---|---|---|---|---|
| `TRIBUTE 26.exe` | x64 | **Yes** | `0x6ac66bb8` | GUI | mixed-mode C++/CLI exe; 8 sections |
| `WGE_SaveData.dll` | x64 | No | `0x6aaed399` | GUI | save-data API (CAW/moveset/ent-vic/universe) |
| `lib-fonts-x64.dll` | x64 | No | `0x6ab57111` | GUI | **misnamed**: Discord + HTTP + OpenSSL + SDB updater |
| `DDSTextureLoader.dll` | x64 | No | `0x6a109fcc` | GUI | `LoadTextureFromDDS` |
| `libxl.dll` | x64 | No | `0x6740e5a2` | GUI | Excel import/export |
| `discord_partner_sdk.dll` | x64 | No | `0x692088a3` | GUI | Discord Partner SDK |
| `libssl` / `libcrypto` | x64 | No | `0x68e6ca45` / `0x68e6cb12` | CUI | TLS/crypto for the helper |
| `AdefsIDRenamer.exe` | x64 | No | `0x6ab41c42` | GUI | standalone headless ADEF renamer |
| `oo2core_9_win64.dll` | x64 | No | `0x61665516` | GUI | compression helper for the renamer |
| `Tribute.UniverseProfileEditor.exe` | x64 | No | `0x6a300000` | GUI | native apphost for the .NET editor |
| `Tribute.UniverseProfileEditor.dll` | x86(0x14c) | **Yes** | — | GUI | net9.0 WPF tool; no external deps |

### 3.1 `TRIBUTE 26.exe` PE facts (the host)

```
ImageBase        0x140000000
EntryPointRVA    0x695233
CLR header       RVA 0x772a58, cb=48, runtime 2.5, MetaData RVA 0xa6c8f8, size 0x1570ce8
Sections         .text 0x1000/0x69983c  .nep 0x69b000/0xc6ad0  .rdata 0x762000/0x194dd14
                 .data 0x20b0000/0xf5ed0  .pdata .intblob .rsrc .reloc
Imports          KERNEL32, USER32, MSVCP140, VCRUNTIME140(_1), GDI32, SHELL32, ole32,
                 WS2_32, IPHLPAPI, api-ms-win-crt-*, mscoree (_CorExeMain)
Delay imports    lib-fonts-x64.dll, libxl.dll, libcrypto-3-x64.dll, WGE_SaveData.dll
Exports          none
```

**Section roles (measured by content, not name):**

| Section | Content | Evidence |
|---|---|---|
| `.text` | **managed CIL** method bodies | first bytes `03 30 02 00 1d 00 00 00` disassemble as IL, not x86 |
| `.nep` | **native x64** thunks/code | first bytes `eb 08 0f 0b ff 25 …` (`jmp`/`ud2`/`jmp [rip+…]`) |
| `.rdata` | ASCII string literals + CLR metadata root/streams | `BSJB` at file offset `0xa6b2f8`; `#~`, `#Strings`, `#US`, `#GUID`, `#Blob` |
| `.data` | IAT thunk targets, static `std::string` state | delay-import jump targets land here |

Metadata streams (offsets from metadata root):

```
#~        off 0x6c      size 0x334560
#Strings  off 0xd9f8c4  size 0xff95b0   (121,037 null-separated identifiers)
#US       off 0x1d98e74 size 0x2e6d8
#GUID     off 0x1dc754c size 0x10
#Blob     off 0x1dc755c size 0x214a84
```

## 4. SHA-256 of the binaries relied on (hash-before-use)

```
e51add1ee26dc28b45f6f765c0db06f3744054e59164556ac95b011556753674  35121152  TRIBUTE 26.exe
a19833407502c509a266841a37882ac7f100b72147a76dbf4a7a08e380e3adab   1813504  WGE_SaveData.dll
892d543ec6d43c45c069bb4b2951b26551ea70d8b4eb115eb4c1c842d6682ff1    435200  lib-fonts-x64.dll
a1a98ae131ff24a597b6b43ee0737c256d721ed88b5203992773b712b7b51d0f     77312  DDSTextureLoader.dll
835026fa27938afe72ac8291ffb9b7d7aba2514d9c0c83be6793dd21f20d8c05       116  entVicConfig.dat
526a15de569bd007b043911643e18340f2586cdef075d22abf6319b95f38a932   9301592  libxl.dll
106e035bb23f78c3f96b8f68acccac9ac902137135c29af0fc7c4c14ac417d2a   9370040  discord_partner_sdk.dll
7c9c796f9590bb8e8a5c881ef697df33864847e80f8cf641028be9bbfbae0332   1317376  libssl-3-x64.dll
2c00c1bac843c0e5803d48c539e2e7e411c8bc3db77ea0210cc945358fe5c90b   7311360  libcrypto-3-x64.dll
119404fb62407d39e7d4e13db3015245e779faab4b8f40cd5fdbaa9201c7176a    801792  AdefsIDRenamer.exe
019cafd2a2a955e4b12b34492162a9261053bef09c6cf3209a85b25a9952c613    606208  oo2core_9_win64.dll
d6d109211e654ade28e59a1670c9c6c278cf08d58f625d362fc5ed9e6e65f063    628736  Tribute.UniverseProfileEditor.dll
c1b75de67438f540208a2b473b19a9397a5aaad63db375f5d4dd3372650fb008    160768  Tribute.UniverseProfileEditor.exe
```

## 5. Dependencies actually used

* **Delay-loaded helper DLLs** (Windows loader, not a plugin system):
  `WGE_SaveData.dll` (save-data API), `lib-fonts-x64.dll` (Discord/SDB/HTTP/crypto),
  `libxl.dll` (Excel), `libcrypto-3-x64.dll` (crypto).
* **Sibling DLLs** loaded by name: `DDSTextureLoader.dll`, `libssl-3-x64.dll`,
  `discord_partner_sdk.dll`.
* **Companion executables in subfolders**: `Adefs ID Renamer\AdefsIDRenamer.exe`
  (string present in the exe; headless rename entry point `RenameAdefsHeadless`),
  `TRIBUTE Universe Editor\Tribute.UniverseProfileEditor.exe` (standalone; the
  host does not reference it by name).
* **External tool invoked by contract**: CakeView (`PATHS.CakeviewPath`), via
  `TellCakeviewToBake(bool, string, string)`.
* **Game process**: `WWE2K26_x64.exe` (OpenProcess/WriteProcessMemory for profile
  injection; see `SPEC.md` §6).

## 6. Method / tooling used

| Need | Tool | Result |
|---|---|---|
| PE/CLR facts | `pefile` 2024.8.26 | sections, imports, delay imports, CLR header, metadata streams |
| Metadata identifier dump | custom parser (this item) | 121,037 `#Strings` entries; 4,864 UTF-16 `#US` runs |
| String extraction | custom regex dump | `strings-ascii.txt` (198,421 runs), `strings-utf16.txt` (4,864) |
| Managed decompilation | `ilspycmd` 7.2.1.6856 | class list + selected type decompiles (`MainForm`, `ConfigSettings`, `InitConfig`, `SDBUpdate`, `Locker`, `Discord_Activate`, `zGameSaveEditorHub`, `EntranceAnimInstaller`) |
| Native spot checks | `capstone` 5.0.7 | `.text`=CIL, `.nep`=x64; RIP-relative scan for BakeMe literals |
| Helper DLL facts | `pefile` + string dump | WGE export list, lib-fonts exports/imports/PDB path |
| Hashes | PowerShell `Get-FileHash` SHA-256 | §4 |

No third-party tool was installed. No app was executed. No game was launched.
No file under `D:\Addons-Torip` was written, moved, renamed or deleted.

## 7. Evidence files

```
.local/addons-analysis/tribute-26-v1-7-4/export/
  TRIBUTE 26.list.txt                     261 managed type names
  strings-ascii.txt                       17.4 MB ASCII runs
  strings-utf16.txt                       115 KB UTF-16 runs
  metadata-strings.txt                    121,037 #Strings identifiers
  metadata-us.bin                         raw #US heap
  strings-WGE_SaveData.txt                9,543 ASCII runs
  strings-lib-fonts-x64.txt               1,979 ASCII runs
  cfg/TRIBUTE26.MainForm.decompiled.cs    90,957 B
  cfg/TRIBUTE26.ConfigSettings.decompiled.cs 152,195 B
  cfg/TRIBUTE26.InitConfig.decompiled.cs  2,511 B
  cfg/TRIBUTE26.SDBUpdate.decompiled.cs   20,787 B
  cfg/TRIBUTE26.Locker.decompiled.cs      96,935 B
  cfg/TRIBUTE26.Discord_Activate.decompiled.cs 7,514 B
  cfg/TRIBUTE26.zGameSaveEditorHub.decompiled.cs 13,629 B
  cfg/TRIBUTE26.EntranceAnimInstaller.decompiled.cs 1,715 B
  upe/Tribute.UniverseProfileEditor.list.txt  75 type names
```
