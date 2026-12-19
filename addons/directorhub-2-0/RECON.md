# RECON — `directorhub-2-0`

Owner: W5. Written 2026-11-09. Decision: **implement** (catalog format + build-delta),
**specify** the runtime hook path.

Input (read-only): `D:\Addons-Torip\decompile\DirectorHub-2.0` — 9 files, 2 trees.
Evidence: `.local/addons-analysis/directorhub-2-0/` (never committed).

## 1. Inventory and hashes

| File | Bytes | SHA-256 | Class |
|---|---:|---|---|
| `Cakehook Users\Plugins\DirectorHub.dlp` | 2,241,536 | `A8DA96CCFFB1433A25562EA535DFE9C071AD22D5235ECDD57E2F765F5A9C2286` | PE32+ x64 DLL, no exports |
| `Cakehook Users\Plugins\DirectorHub.ini` | 2,325 | `A4AA3E4657AF7B10D3010339BDA3F912DF000050725BE05EFE047D26984789D4` | user config |
| `Cakehook Users\Plugins\DirectorHub.cutscenes.csv` | 1,461,564 | `6FF0E8C1D231999169B6690C4A50EE6B3F154C6C22B99FBFE28796D478FC8DF3` | data (not code) |
| `Simple Cakehook Users\scripts\DirectorHub.asi` | 2,247,168 | `24B0F182B54A82553484C35E3430E01BD64FF2B970F99F79501BFF38946395A1` | PE32+ x64 DLL, no exports |
| `Simple Cakehook Users\scripts\DirectorHub.ini` | 2,325 | `A4AA3E46…789D4` | byte-identical to the Plugins copy |
| `Simple Cakehook Users\scripts\DirectorHub.cutscenes.csv` | 1,461,564 | `6FF0E8C1…C8DF3` | byte-identical to the Plugins copy |
| `Simple Cakehook Users\dinput8.dll` | 1,178,624 | `6203C5A0BA1F8C5C77C7C12C33BE178A5057063EF1DA265EB0A546495C6E6A4E` | PE32+ proxy, 844 exports |
| `README.txt` | 4,920 | `F37D5234…59267` | author documentation |
| `THIRD_PARTY_NOTICES.txt` | 11,177 | `6D7AAEC5…15646` | licences |

Both trees carry the same two payload files; only the host contract differs
(`.dlp` in `Plugins\`, `.asi` in `scripts\`).

## 2. PE classification (pefile 2024.8.26 + our `src/build-delta.js`)

| | `.dlp` | `.asi` | `dinput8.dll` |
|---|---|---|---|
| Machine / subsystem | `0x8664` / GUI | same | same |
| Timestamp | `0x6AEB0F83` | `0x6AEB0F94` (17 s later) | `0x696A0625` (≈ 97 days earlier) |
| Entry (RVA / section) | `0xB1B50` / `.text` | `0xB2D40` / `.text` | `0x4E0EC` / `.text` |
| Sections | `.text .rdata .data .pdata .fptable .rsrc .reloc` | identical names | identical names |
| CLR directory | absent | absent | absent |
| Base relocations | 1,640 | 1,640 | 1,374 |
| Exports | 0 | 0 | **844 named** |
| Import DLLs | 16 (incl. `DINPUT8.dll`) | 16, same set | 5 |

`.fptable` is present in all three (a 0x100-byte zero-filled scratch section). It is
**not** part of any host contract — `addons/README.md` already records that images
without it load fine.

## 3. The three artefacts

Measured with `src/build-delta.js` (raw output:
`.local/addons-analysis/directorhub-2-0/delta-dlp-vs-asi.txt`):

```
same section layout  true     same import DLLs  true
string jaccard       0.9933   same build family  true
.text   924160 -> 928768 (+4608)     .rdata 344064 -> 345088 (+1024)
.data /.pdata /.fptable /.rsrc /.reloc   delta 0, .fptable byte-identical
```

The `.asi` adds exactly one subsystem: a standalone frame-timing/FPS owner. Its unique
strings are all about that (`Standalone … 60 FPS request`, `Standalone cutscene timing`,
`high-rate pacing validation`, `External timing interception detected: standalone FPS
control relinquished for this session`, `native mode request set to 60`, `ready; active
scenes only`). The `.dlp` has exactly one string the `.asi` lacks:
`Theatre/Highlight Reel native timing requests:` — i.e. the hosted build *asks* the host
for a frame rate instead of installing one.

So: **`.dlp` and `.asi` are one program built twice**; the `.asi` is the standalone build
for the Ultimate-ASI-Loader proxy, the `.dlp` is the CakeHook-hosted build. Neither is a
CakeHook *rendezvous client* (no `getGlobalCKGuiLink` / `getGlobalModMenuApiV3` imports or
exports) — both only import `DINPUT8.DLL!DirectInput8Create`.

## 4. The bundled `dinput8.dll` (what it adds)

- 844 named exports, including `IsUltimateASILoader` and `DirectInput8Create`. The rest of
  the export table is the usual proxy super-set: urlcache/`AppCache*`, `WinHttp*`, `XInput*`,
  `Bink*`, `wave*`/`mci*`, `Ver*`, `Internet*`.
- Imports: `KERNEL32.dll` (155, incl. `LoadLibraryW`), `USER32` (12), `SHELL32` (3),
  `dbghelp` (6), `ole32` (2).
- **No** `getGlobalCKGuiLink`, `setGlobalCKGuiLink`, `getGlobalModMenuApiV3`,
  `publishGlobalCakeHookHostApiBundleV1`, `setGlobalCakeHookGraphicsApiV4`.

It is an **ASI loader**, not the CakeHook host. Contrast with `datactrllink-v3-0`'s proxy
(77,312 B, four exports: `DirectInput8Create`, `InitHook`, `getGlobalCKGuiLink`,
`setGlobalCKGuiLink`): that one exists to open the CakeHook rendezvous; this one exists to
load `scripts\*.asi` before the game starts. Different purpose, different export table,
different size class.

## 5. Configuration surface

`DirectorHub.ini` (2,325 B) is a plain INI with 6 sections — `[Regular Entrance Hotkeys]`,
`[Create An Entrance Hotkeys]`, `[Match Hotkeys]`, `[Preset Hotkey]`, `[Screenshots]`,
`[Cutscene Hotkeys]`, plus `[General] EnableWrites=1`. Values are key names
(`F7`, `Space`, `Alt`, `TAB`, `NotMapped`). Not shipped: `.presets.ini`,
`.playlists.ini`, `.log`, `.crash.log`, `.cutscenes.log` — all created at runtime beside
the plug-in (README §Install, §Troubleshooting).

## 6. Analysis evidence paths

| What | Path |
|---|---|
| PE facts for all three binaries | `.local/addons-analysis/directorhub-2-0/pe_recon.json` |
| String sets (ascii + UTF-16), diff | `dlp_ascii.txt`, `asi_ascii.txt`, `str_diff.txt`, `dlp_text.txt` |
| Ghidra project export (2,459 functions) | `export/decompiled.c`, `functions.txt`, `strings.txt` |
| String → function anchors | `anchors_dlp.json`, `anchor_scan3.py` |
| Catalog statistics and cross-check | `csv_report.json`, `crosscheck.js`, `catalog-validate.txt` |
| Build delta raw output | `delta-dlp-vs-asi.txt` |

Ghidra: `run-headless.ps1 -Slug directorhub-2-0 -InputFile <dlp> -ProjectSuffix dlp`
(2,459 functions exported; analysis 267 s). No Ghidra project was made for the `.asi` or
the proxy: the delta above answers their question without it.
