# RECON — `tribute-cas-editor-v1-0`

**Item:** `TRIBUTE Cas Editor v1.0` (T2, .NET tool — **specification only**, see SPEC/PROVENANCE)
**Worker:** W18 · **Date:** 2026-11-10 (America/New_York)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Cas Editor v1.0\TRIBUTE Cas Editor\`
**Evidence (not committed):** `.local/addons-analysis/tribute-cas-editor-v1-0/ilspy/` (ilspycmd 7.2.1.6856)

---

## 1. Tree classification (measured, not enumerated)

| Class | Location | Count | Bytes |
|---|---|---:|---:|
| .NET assembly | `Tribute.CasEditor.dll` | 1 | 106,496 |
| Apphost EXE | `Tribute.CasEditor.exe` | 1 | 160,768 |
| Runtime config | `Tribute.CasEditor.runtimeconfig.json`, `Tribute.CasEditor.deps.json` | 2 | 959 |
| Catalog data (author's index DB) | `Catalog\CasCategories.json`, `Catalog\CasParts.json` | 2 | 3,108,973 |
| Preview PNGs (author's UI assets) | `Catalog\thumbs\<category>\*.png` | 18,335 | 1,089,137,923 |
| **Total** | | **18,341** | **1,092,515,119** |

Extensions: `.png` 18,335 · `.json` 4 · `.dll` 1 · `.exe` 1. No other file types.
Thumbnail folders: 46 under `Catalog\thumbs\`; PNG sizes 19,202–138,591 B (avg ~59.4 KB); all start
with the PNG signature. `CasCategories.json` holds 99 category records (55 with a `diskFolder`);
`CasParts.json` holds 15,731 part records (15,727 with a primary thumb, 3,102 with a secondary
thumb). The `partCount` field of every category exactly matches the number of `CasParts.json`
rows for that category (0 mismatches).

**Real data assets vs UI resources**

* Real data: the two catalog JSON files. They are the author's part-index database (category →
  `jtableName`, display name, disk folder, thumbnail path). Not code, but not ours.
* UI resources: all 18,335 PNGs, `app.ico`, and the embedded WPF BAML (`app`, `mainwindow`,
  `darktheme`, `colourpicker`, `waitwindow`). **Declined — not analysed, not copied.**
* Binaries: the EXE is a plain `MZ` apphost; the DLL is the single managed assembly.
  `deps.json` lists no external packages (self-contained managed app, no third-party deps).
* `runtimeconfig.json`: `net9.0`, `Microsoft.NETCore.App` + `Microsoft.WindowsDesktop.App`
  (WPF), x64. The decompiled `.csproj` says `netcoreapp9.0`, `UseWPF`, `PlatformTarget x64`.
* **No `.tcaw` sample exists anywhere in the input set.** The container layout below is derived
  from the assembly, not from a real pack file.

## 2. Hashes (taken before use)

| File | SHA-256 |
|---|---|
| `Tribute.CasEditor.exe` (160,768 B) | `5AAB681F2FE8C8387F17C3EDAE670B8E8618516B0A1D56F4AD88F46DA3517353` |
| `Tribute.CasEditor.dll` (106,496 B) | `AE805FAB8F3FC1CFD86C19B61739EFF0BD08834AFC8DAE38AF051A3FB376E8E7` |
| `Tribute.CasEditor.deps.json` (443 B) | `BB97DB45A893C562A01566B3EFD0513EB4699D1A9075805BFEB790FEA7EE2B40` |
| `Tribute.CasEditor.runtimeconfig.json` (516 B) | `05917B409D59AF31BC8D3021BC06302A0C21C7D05B449603D6CC9F0301A2B66C` |
| `Catalog\CasCategories.json` (20,410 B) | `92E0386FCF7B6689EA171E0E6FE38A86A1E01BA64A1B57A385D511ED0DC01D06` |
| `Catalog\CasParts.json` (3,088,563 B) | `F663278CB16DB1FC298CC62067096B7CD5F05257446797F52F05A1EF3B9DC92F` |

## 3. Assembly shape (decompiled)

24 `.cs` files, 4 namespaces, 106 KB. No obfuscation, no packing, no native code, no networking,
no process/game-path access, no DRM or payment logic. `AssemblyInfo.cs` description:
“Edits attire in a .tcaw pack exported by WGE_ExportCAWSlotToJson (no game object files).”

| Namespace / file | Role |
|---|---|
| `Tribute.CasEditor.Services\CawPackCodec.cs` | **TCAW container codec** — crypto, zlib, member table |
| `…\CawPack.cs`, `CawPackHeader.cs`, `CawPackMember.cs` | container header + member enum |
| `…\PackService.cs` | open/save `.tcaw` and folder export; piece operations |
| `…\AttireDocument.cs`, `AttireSlot.cs`, `AttireLayer.cs`, `AttirePiece.cs` | attire JSON model |
| `…\AttireAppearance.cs` | colour/material materialisation, schema detection |
| `…\CasMaterials.cs`, `CasMaterial.cs` | 17-entry material table (0–16) |
| `…\CasCategory.cs`, `CasPart.cs`, `CatalogService.cs` | catalog JSON model + thumbnail loader |
| `…\RgbaColor.cs` | colour parse/format/channel order |
| `Tribute.CasEditor\ViewModels\*` | UI logic (MVVM) — behaviour only, UI declined |
| `Tribute.CasEditor\MainWindow.cs`, `App.cs`, `Views\*` | WPF shell — **declined** |

## 4. First observation

Despite the product name “CAS Editor”, the tool never touches the game’s raw CAS/CAW object
files. It edits **attire** inside a community export container (`.tcaw`) and the folder JSON
export produced by `WGE_ExportCAWSlotToJson`. The game-side consumer of `.tcaw` is not in this
folder. See SPEC §1.
