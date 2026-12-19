# RECON — AnimationEditor_26_V2.2 (T3 native application)

**Item:** `animationeditor-26-v2-2`
**Tier:** T3 (native application) — specification only; a different agent implements.
**Spec author:** W19, 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\AnimationEditor_26_V2.2\`
**Evidence:** `.local/addons-analysis/animationeditor-26-v2-2/` (PE dump, string dump,
xref map, Ghidra 12.2 decompilation `export/decompiled.c`, BXML parse scripts).

---

## 1. Inventory and hashes

19 files: 1 EXE, 16 DLL, 2 `.bin` data files. All 17 binaries are native x64 PE
(no CLR). Every DLL is a stock Qt 5.15.1.0 build from The Qt Company; the
application's own code is statically linked into `AnimEditor.exe`.

| Relative path | Bytes | SHA-256 |
|---|---:|---|
| `AnimationEditor\AnimEditor.exe` | 1,788,416 | `060CBB9CD47D14BAA83DA2A27FC1F08EE3AB7062BE3C554F91003EF1C1654D0A` |
| `AnimationEditor\event_project.bin` | 465,797 | `8B9DE03AA0BCFE720BF691FC2761864FAA7D321789DC670570271C2DD82F6B71` |
| `AnimationEditor\event_templates.bin` | 43,106,540 | `3AFCD9610AA4540D8A3D8945B3F32D079D6458AC5452AAFA517DE3CB0B866ACD` |
| `AnimationEditor\Qt5Core.dll` | 6,031,480 | `60B21A618C7F4EE015B8060DD8A64E9FB39C5167FF369EBA8AEAAA29290C3485` |
| `AnimationEditor\Qt5Gui.dll` | 7,035,512 | `0323C7FBD9A579F339B597B3E5F5B6E02814AE594F7FBC0CDD1786A5A32551AC` |
| `AnimationEditor\Qt5Svg.dll` | 331,384 | `FB0BD60A7D0178C62CFD14D53B40AD47E8F68DB68B95C625723CADC1CD3A1A3E` |
| `AnimationEditor\Qt5Widgets.dll` | 5,518,456 | `54F56144D8E1199F548A2462519C1C2E42FB49FAF15FBA19C032284E82F1C883` |
| `AnimationEditor\Qt5WinExtras.dll` | 1,937,920 | `FA0217F9D2E9C31404DD1A310B9EBFA56594A0AF78F2B55806F0972EB3358215` |
| `AnimationEditor\imageformats\qgif.dll` | 38,008 | `009B2CEC1672DA7A20548BC710705EEDBCB29CE234CF42BE420D24015F5422CE` |
| `AnimationEditor\imageformats\qicns.dll` | 44,664 | `907BC2A346F9F3552CAFCF9F903837F465A711705658F144951ACAF42692EE09` |
| `AnimationEditor\imageformats\qico.dll` | 36,984 | `95EC18BED437F343BA7AE4CB32184EA9D81C3221080152A7DFAF8A1221D3939D` |
| `AnimationEditor\imageformats\qjpeg.dll` | 418,936 | `2199ECBEE4E17461CD48C64B4276EB9054D186EE450C087DF339A54CEAC527A5` |
| `AnimationEditor\imageformats\qsvg.dll` | 30,840 | `1E6E7D254338A72B8579ADF3D8DDF4D78C172E3DAC940C6CC6021564C64EE8AC` |
| `AnimationEditor\imageformats\qtga.dll` | 30,328 | `79ED622F3E54D7AD653CC66D2043189ED97428D3DC8EBD7A9632AF313EF377C5` |
| `AnimationEditor\imageformats\qtiff.dll` | 387,704 | `AA04A6A175D998D383F795EB7C5559E843792E67C9B9D70AD4E262FDBC36D0E3` |
| `AnimationEditor\imageformats\qwbmp.dll` | 28,792 | `F69E1B6C032EBD8B68189A9E35AD7352F345382A63591CABF45DADAB1F659E0A` |
| `AnimationEditor\imageformats\qwebp.dll` | 509,560 | `75E4048E0FE2A2576FD22067A2EB64B7B09F038B906482BE7C39888AABC5641F` |
| `AnimationEditor\platforms\qwindows.dll` | 1,504,888 | `BF1A1E1FC37FAF7A2F541674B66F0AF5B3B70D753444C37CEC9259FBF84F36EA` |
| `AnimationEditor\styles\qwindowsvistastyle.dll` | 143,480 | `59B68A7D0C233FED2F7211718B39FD17BB9EF04E18994316612176E5A46EE2F1` |

No config/INI, no `.qm` translations, no license file, no readme. The two `.bin`
files are the only data files and are loaded from the application directory.

## 2. `AnimEditor.exe` PE facts

| Field | Value |
|---|---|
| Machine / subsystem | `0x8664` (x64) / `2` (GUI) |
| Image base | `0x140000000` |
| PE entry point | `0x140068c74` (MSVC CRT `entry`) |
| Real entry (`main`) | `0x140051b20` |
| Sections | `.text` `0x1000`/`0x6d7cb`, `.rdata` `0x6f000`/`0x10922c`, `.data` `0x179000`/`0x5230`, `.pdata` `0x17f000`/`0x50c4`, `.rsrc` `0x185000`/`0x326a8`, `.reloc` `0x1b8000`/`0x1388` |
| Imports | `USER32`, `GDI32`, `Qt5Widgets` (747), `Qt5WinExtras` (4), `Qt5Gui` (152), `Qt5Core` (240), `MSVCP140` (60), `MSVCP140_ATOMIC_WAIT` (3), `WS2_32` (1), `KERNEL32` (36), `VCRUNTIME140` (13), `VCRUNTIME140_1` (1), CRT `api-ms-win-*`, `SHELL32` (1) |
| Exports | none |
| Resources | icon group (9 icons + group), version (`ProductName=AnimationEditor`, `FileVersion=0.0.0.0`), manifest |
| Debug | debug directory present, but no PDB was found (PDB info missing) |
| TLS | 5 callbacks |
| Overlay | none |

The `.rdata` string table contains the app's own class names in MSVC RTTI
(`RATFile`, `RATBinary`, `CAnimProj`, `CAnimDef`, `CGroupNode`, `CStateNode`,
`CStateMirror`, `CEventNode`, `CSyncNode`, `CTransNode`, `CDescNode`,
`CSelectorNode`, `CMemberNode`, `CDataNode`, `CBargNode`, `CKeyValueNode`,
`CRatJson`, `CEditorMainForm`, `DefTreeModel`, `GUITreeModel`, `DefModelItem`) and
the JSON library `nlohmann::json` 3.11.2. No `.clips` string exists anywhere in
the image.

## 3. Module map — where the logic lives

| Module | Role |
|---|---|
| `AnimEditor.exe` | **All application logic.** Format readers/writers (`.adefs`, RAT/BXML, JSON), the event-project loader, the UI form and models are statically linked here. |
| `Qt5Core/Gui/Widgets/Svg/WinExtras.dll` | Stock Qt 5.15.1.0 UI/event-loop plumbing only. |
| `imageformats\*.dll` | Stock Qt image format plugins (GIF/ICNS/ICO/JPEG/SVG/TGA/TIFF/WBMP/WebP). |
| `platforms\qwindows.dll` | Stock Qt Windows platform plugin. |
| `styles\qwindowsvistastyle.dll` | Stock Qt Vista style plugin. |

There is **no custom DLL**. The animation-editing logic is not separable from the
UI in a different module; it is in the exe. This matters for the cleanroom: the
spec must target the behaviour, not a plugin boundary.

## 4. Real entry point

The PE entry `0x140068c74` is the MSVC CRT startup (`__security_init_cookie`
then `FUN_140068b00` = `__scrt_common_main_seh`). The application's real entry is
`main` @ **`0x140051b20`**:

1. constructs `QApplication`;
2. constructs the `MainWindow` (`FUN_140051cf0`), which builds `CEditorMainForm`
   (`FUN_1400531b0` → `FUN_1400597f0`);
3. scans `QCoreApplication::arguments()` for an argument ending in `.adefs` and
   opens it (`FUN_140052530`);
4. runs `QApplication::exec()`.

## 5. Key function map (Ghidra 12.2, app classes in parentheses)

| Address | Size | Role |
|---|---:|---|
| `0x140051b20` | 458 | `main` — Qt bootstrap, CLI `.adefs` open |
| `0x140051cf0` | 628 | `MainWindow` construction |
| `0x1400531b0` | 114 | `CEditorMainForm` constructor |
| `0x1400597f0` | large | `CEditorMainForm` UI setup, menu/slot wiring |
| `0x1400016d0` | 682 | `.adefs` load/validate (checks first tag `epyt` / `_rev`) |
| `0x140001c00` | 882 | RAT stream loader (8-byte header then node walk) |
| `0x140021f50` | 754 | RAT node dispatcher (`feda`/`sgra`/`cmds`/`stmr`/generic) |
| `0x140005150` | 1137 | `event_project.bin` loader (`CAnimProj`, root tag `evnt`) |
| `0x140027310` | 161 | BXML child vector reserve |
| `0x1400273c0` | 418 | BXML child vector reader |
| `0x140027ad0` | 857 | BXML node decoder (types 1/4/5) |
| `0x1400224f0` | 462 | `adef` node handler (`CAnimDef`) |
| `0x140022250` | 665 | `args` node handler |
| `0x140022fc0` | 143 | `cmds` node handler |
| `0x140037560` | 794 | `stmr` (state mirror) handler |
| `0x140001950` | 561 | `.adefs` save: RAT encode + zlib compress |
| `0x140023940` | 555 | RAT stream compress (`[DEFCMP]`) |
| `0x140023873`–`0x1400238f7` | — | RAT magic/version/inflate error stubs |
| `0x14000dcd0` | 978 | `CRatJson` save definitions (`/output`, `definition_*.json`) |
| `0x14000e830` | 1116 | `DEF_FULL` JSON loader |
| `0x14000ecd0` | 1103 | `DEF_FULL` JSON loader (second entry) |
| `0x14000f130` | 926 | `DEF_EVENT` JSON writer |
| `0x14000f4d0` | 1116 | `DEF_EVENT` JSON loader |
| `0x1400552b0`–`0x140059230` | — | UI actions: open/save `.adefs`, inject/export definition/event |

## 6. Data files

### `event_project.bin` (465,797 B)

A RAT/BXML tree. Header: `u16` magic `0x5842` ("BX"), `u16` version `1`. Root node
is a type-1 container named `NotifyKeysCommands` with 770 children. It is a
**schema library**: `Command` / `WindowedEvent` / `Argument` records with fields
`Name`, `Id`, `IsSyncing`, `TriggerInPrePhys`, `Category`, `Description`,
`DefaultValue`, `Type`, etc. The app loads it from `<appdir>/event_project.bin`
and uses it to drive the event/argument editor. Full parse: 29,830 nodes
(2,768 type-1, 13,534 type-4, 13,528 type-5). See `SPEC.md` §3.3.

### `event_templates.bin` (43,106,540 B)

High-entropy binary (first bytes `45 3c 54 3e 55 02 00 00`, no zlib/deflate
stream). The string `templates` does **not** occur anywhere in `AnimEditor.exe`,
and no path to this file exists in the image. It is **not referenced by this
build** and its format is unknown. Treat as an unused/legacy input; do not build
a spec on it.

## 7. Evidence index

| Evidence | Path |
|---|---|
| PE/string/xref dumps | `.local/addons-analysis/animationeditor-26-v2-2/strings.json`, `xrefs.json`, `dump_strings.py`, `xref.py`, `disasm_fn.py` |
| Ghidra decompilation | `.local/addons-analysis/animationeditor-26-v2-2/export/decompiled.c`, `functions.txt`, `strings.txt`, `sections.txt` |
| BXML parse | `.local/addons-analysis/animationeditor-26-v2-2/parse_bxml.py`, `parse_bxml2.py` |
| Run record | `.local/addons-analysis/animationeditor-26-v2-2/run.txt` (input hash, project) |
