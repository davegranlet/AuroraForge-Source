# RECON — `tribute-remastered-v2-0-0`

**Item:** `tribute-remastered-v2-0-0` (tier T3, `decompile-native-app`)
**Worker:** W21
**Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE REMASTERED v2.0.0\` — 101 files, 99,500,976 B (94.9 MB), 18 PE images, 7 .NET assemblies.
**Output:** `addons/tribute-remastered-v2-0-0/`
**Evidence:** `.local/addons-analysis/tribute-remastered-v2-0-0/`

Read-only throughout. Nothing under `D:\Addons-Torip` was written, moved, renamed or
deleted. The app was never executed. No game was launched.

---

## 1. Shape of the input

```
TRIBUTE REMASTERED v2.0.0/
  TRIBUTE REMASTERED/                 <- the install root
    Tribute.exe                       <- native launcher (143,360 B)
    TCore/                            <- the application
      Tribute.exe                     <- native .NET apphost (160,768 B)
      Tribute.dll                     <- managed entry point / WPF hub (1,353,728 B)
      Tribute.DevKit.dll              <- plugin API + host interfaces (105,984 B)
      Tribute.Roster.dll              <- roster/attire/arena/... editors (1,503,744 B)
      Tribute.MatchEditor.dll         <- match creator (353,792 B)
      Tribute.Ui.dll                  <- shared WPF controls/theme (32,768 B)
      Tribute.UniqueAnimManager.dll   <- unique-animation manager (159,232 B)
      Tribute.UniverseProfileEditor.dll <- universe profile editor (634,368 B)
      TributeCore.dll                 <- native core, exports TR_* (3,911,680 B)
      UniqueAnimCore.dll              <- native unique-anim core, exports uanim_* (576,512 B)
      WGE_SaveData.dll                <- native game-save editor, exports WGE_* (1,813,504 B)
      discord_partner_sdk.dll, libssl-3-x64.dll, libcrypto-3-x64.dll, oo2core_9_win64.dll
      Tribute.deps.json, Tribute.runtimeconfig.json, entVicConfig.dat
    BakeMe/                           <- the data overlay (source tree)
    BACKUP_DATA/VANILLA/              <- pristine copies of 7 editable files
    CManager/, Movesets/, Props Profiles/, Arena Profiles/, Arena Props/,
    Character Profiles/, EntVic Profiles/, Render Previews/, BakeMe_Characters/
    Adefs ID Renamer/                 <- helper exe + oo2core_9_win64.dll
```

The install root is the directory that contains the **launcher** `Tribute.exe`.
`TCore\Tribute.exe` is a standard .NET apphost; the managed entry point is
`TCore\Tribute.dll`. `RosterService.MapCoreToRoot` resolves the root by walking up
from a process directory named `TCore` and requiring `Tribute.exe` beside it.

## 2. Binary inventory (all 18 PE images, hashed before use)

| Path under install root | Bytes | Kind | SHA-256 |
|---|---:|---|---|
| `Tribute.exe` | 143,360 | native launcher | `359792d406912493c51ffe27c622f66b39e3055edccc33179922c96366d5a50e` |
| `TCore/Tribute.exe` | 160,768 | native apphost | `ed7c5a297c3cc0c5c4a7d5c1df934aaf34a1bcb2db3127bcee1eb46998798049` |
| `TCore/Tribute.dll` | 1,353,728 | .NET 9 | `c4ea7b1e2fa2c3c9ec3ad72588bfedd756ee85b0000e93a8debb5d77c14f81f4` |
| `TCore/Tribute.DevKit.dll` | 105,984 | .NET 9 | `1fb47f48750ce5b140d6b13fe1428df17fb8983f7456855dcfcc807a69688ccb` |
| `TCore/Tribute.Roster.dll` | 1,503,744 | .NET 9 | `07f537ac30e59b969d872217659820eb8076920b00592c6e479915155cfa0241` |
| `TCore/Tribute.MatchEditor.dll` | 353,792 | .NET 9 | `feccb6b636b5d5a847cb086afcb291ddbb34477d7f4a575aa285c3b7b326d8eb` |
| `TCore/Tribute.Ui.dll` | 32,768 | .NET 9 | `1f6e4f3db2af0ce41ccc0854d902a365b7013e90734f554daed33c65c1f503da` |
| `TCore/Tribute.UniqueAnimManager.dll` | 159,232 | .NET 9 | `5eea22d2cd7c30d5f6ecd5198aea1cf7d4342810089434e9dfca1a9423e3200c` |
| `TCore/Tribute.UniverseProfileEditor.dll` | 634,368 | .NET 9 | `e40292a5d105b572aff369f446d5312ea79a4ac9e3f52fc9859f128bb6c22eea` |
| `TCore/TributeCore.dll` | 3,911,680 | native x64 | `ca15cb36e11ed7e47e368154f844de08b80b8e442b22db9715df84ea2e835086` |
| `TCore/UniqueAnimCore.dll` | 576,512 | native x64 | `89998dba7eb4248295ed685fa6ab46a8f3cd0ca7254764d1251e8cfa826fe5b6` |
| `TCore/WGE_SaveData.dll` | 1,813,504 | native x64 | `a19833407502c509a266841a37882ac7f100b72147a76dbf4a7a08e380e3adab` |
| `TCore/discord_partner_sdk.dll` | 9,370,040 | native x64 | `106e035bb23f78c3f96b8f68acccac9ac902137135c29af0fc7c4c14ac417d2a` |
| `TCore/libcrypto-3-x64.dll` | 7,311,360 | native x64 | `2c00c1bac843c0e5803d48c539e2e7e411c8bc3db77ea0210cc945358fe5c90b` |
| `TCore/libssl-3-x64.dll` | 1,317,376 | native x64 | `7c9c796f9590bb8e8a5c881ef697df33864847e80f8cf641028be9bbfbae0332` |
| `TCore/oo2core_9_win64.dll` | 606,208 | native x64 | `019cafd2a2a955e4b12b34492162a9261053bef09c6cf3209a85b25a9952c613` |
| `Adefs ID Renamer/AdefsIDRenamer.exe` | 801,792 | native x64 | `119404fb62407d39e7d4e13db3015245e779faab4b8f40cd5fdbaa9201c7176a` |
| `Adefs ID Renamer/oo2core_9_win64.dll` | 606,208 | native x64 | `019cafd2a2a955e4b12b34492162a9261053bef09c6cf3209a85b25a9952c613` |

Full per-file hashes (all 101 files, including every `.jsfb`, `.sdb`, `.adefs`,
`.clips`, `.dat`, `.json`, `.propsprofile`): `.local/addons-analysis/tribute-remastered-v2-0-0/input-hashes.txt`
and `inventory.json`.

### 2.1 PE facts

| Binary | Timestamp (UTC) | Subsystem | Notes |
|---|---|---|---|
| `Tribute.exe` (launcher) | 2026-10-13 14:50:31 | Windows GUI | manifest identity `TRIBUTE.Tribute.Launcher`; checks `TCore\Tribute.exe`, launches it |
| `TCore/Tribute.exe` | 2026-06-15 13:37:04 | Windows GUI | .NET apphost; references `Tribute.dll` |
| `Tribute.dll` | 2063-09-04 (linker) | Windows GUI | `Tribute.App`, `Tribute.App.Plugins` |
| `TributeCore.dll` | 2026-10-20 15:41:38 | Windows GUI | exports the `TR_*` C API; imports ssl/crypto/discord/ws2_32/crypt32/ipsec |
| `UniqueAnimCore.dll` | 2026-10-20 15:41:32 | Windows GUI | exports `uanim_*` |
| `WGE_SaveData.dll` | 2026-09-19 18:25:29 | Windows GUI | exports `WGE_*` |
| `AdefsIDRenamer.exe` | 2026-09-23 18:36:50 | Windows GUI | invokes `oo2core_9_win64.dll` |

.NET assemblies target `net9.0` (`Microsoft.NETCore.App` 9.0.0 +
`Microsoft.WindowsDesktop.App` 9.0.0) per `Tribute.runtimeconfig.json`; the
`Tribute` project version is `2.0.0` and the sub-projects are `1.0.0` per
`Tribute.deps.json`. The 7 managed assemblies are: `Tribute.dll`,
`Tribute.DevKit.dll`, `Tribute.Roster.dll`, `Tribute.MatchEditor.dll`,
`Tribute.Ui.dll`, `Tribute.UniqueAnimManager.dll`,
`Tribute.UniverseProfileEditor.dll`.

`TributeCore.dll` is the real engine: the managed `Tribute.Roster.dll` is a thin
wrapper that P/Invokes `TR_*` functions. The host's `EndBatch(true)` reaches the
native core, which calls a registered bake callback.

## 3. Dependencies and configuration

* `TributeCore.dll` imports `discord_partner_sdk.dll`, `libssl-3-x64.dll`,
  `libcrypto-3-x64.dll`, `WS2_32.dll`, `CRYPT32.dll`, `IPHLPAPI.DLL` — the core has
  network, TLS, certificate and Discord functionality. Licensing is Discord-based
  (`ActivationDialog` → `LicenseService.Activate()` → `TR_License_Activate`).
  **This is a paid product; no DRM/activation bypass is in scope.**
* `Tribute.exe` (launcher) imports only `KERNEL32`, `USER32`, `SHELL32`.
* `AdefsIDRenamer.exe` is a standalone helper; the core launches it as
  `AdefsIDRenamer.exe --rename …`.
* Config file: `Config.ini` at the install root (created at runtime; not present in
  the shipped tree). Schema measured from `TributeSettings`:
  `[SDB] Language=`, `[PATHS] GamePath=, SavePath=, CakeviewPath=`,
  `[CUSTOM] CustomBannerImagePath=`, `[LABELS] LabelColor=`, `[COLORS] <key>=<hex>`.
  A pre-existing `%APPDATA%\TRIBUTE 26 Remastered\Config.ini` is copied to the root
  on first run; `cakeview.path` is read from the same AppData folder.
* `TCore/entVicConfig.dat` is a 148-byte binary with magic `RM2F` and version `3`
  (first 8 bytes: `52 4d 32 46 03 00 00 00`). TRIBUTE 26 v1.7.4 uses magic `T26F`
  version `2`. Not decoded; recorded as an unknown.

## 4. Method and tools

| Need | Tool | Version |
|---|---|---|
| PE classification / imports / exports / CLR | `python` + `pefile` | 2024.8.26 |
| .NET decompilation | `ilspycmd` | 7.2.1.6856 (dotnet 6.0.421) |
| Strings (ASCII + UTF-16LE) | own `strings.py` | — |
| Hashing | Node `crypto` SHA-256 / Python `hashlib` | Node v24.18.0 |
| Cross-product comparison | own `compare-lines.py` | — |

Decompiler output is evidence only and lives in
`.local/addons-analysis/tribute-remastered-v2-0-0/export/`. No decompiled code,
string table, resource, icon or asset was copied into `addons/`.

## 5. Evidence index

| File | Content |
|---|---|
| `input-hashes.txt` | SHA-256 + size for all 101 input files |
| `inventory.json` | per-file size/hash + PE facts (machine, timestamp, CLR, imports, exports, sections) |
| `binary-table.md` | the 18-PE table used in §2 |
| `export/devkit/` | decompiled `Tribute.DevKit.dll` (all types) |
| `export/tribute/` | decompiled `Tribute.dll` (hub, plugins, settings) |
| `export/roster/` | decompiled `RosterService`, `TributeSettings`, `CakeviewHost`, `LicenseService`, `RenderPreview`, `DefaultsTransfer`, `MusicNames`, `LockerConfig` |
| `export/strings-TributeCore.txt` | strings from the native core |
| `export/strings-root-TributeExe.txt`, `strings-TCore-TributeExe.txt` | launcher / apphost strings |
| `export/strings-TRIBUTE26-exe.txt` | strings from TRIBUTE 26 v1.7.4 (comparison only) |
| `compare-lines.txt` | measured BakeMe / BACKUP_DATA / shared-dir diff between the two product lines |
