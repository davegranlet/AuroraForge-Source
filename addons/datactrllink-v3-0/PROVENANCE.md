# PROVENANCE - `datactrllink-v3-0`

Worker W3, 2026-11-09 (America/New_York).

## Inputs read (read-only, hashed first)

| Path | SHA-256 | What it is |
|---|---|---|
| `D:\Addons-Torip\decompile\DataCtrlLink_v3.0\DataCtrlLink_v3.0\dinput8.dll` | `A1104F95B52AD6A82CC32E6767AB93B7FC82F4FA0DAE1F808AF8E1718EB5FCFB` | proxy loader |
| `...\plugins\WEngine.DataCtrl.Link.dlp` | `690C68E6BB92DB1B27D90A25D5883AB9223F2C6E915640925B669B6F4B1F3620` | the shipped data-link plugin |

Both hashes were re-checked at the end of the session and are unchanged. Nothing
under `D:\Addons-Torip\decompile` was written, moved, renamed or deleted.

## How the binaries were examined

1. `pefile` 2024.8.26 - headers, sections, imports, exports, TLS, resources, CLR.
2. `capstone` 5.0.7 - targeted disassembly of the proxy's exports, `InitHook`,
   the injection worker and the plugin-enumeration loop, plus a RIP-relative
   annotator that resolves referenced strings and globals.
3. Our own `.rdata` string extractor and a resource walker, then a
   **Zstandard** decompression of the plugin's single RCDATA entry using
   `zstandard` (Python), installed into
   `.local/installed-tools/py/zstandard` - never into the input folder.
4. An archive census script (`archive.py`) that lists the `RES1` records.

No Ghidra project was created for either binary: 77 KB of proxy and a 738 KB
plugin that is mostly a vendored hook/audio stack did not justify a full
decompilation inside the time-box, and the deliverable is a contract, not their
code. The strings, the imports and the targeted disassembly were sufficient to
state every claim in `SPEC.md`.

## Cleanroom statement

**No code, strings, resources, icons or assets from the input set were copied
into this repository.**

* `src/` is our own design: a policy resolver (`host_contract.*`) and a CLI. It
  has nothing in common with their loader except the problem it solves.
* Their diagnostic strings appear in `RECON.md`/`SPEC.md` only as short quoted
  evidence (a few words each, e.g. hook-scheme names used to identify a vendored
  library). No string table was transplanted into code.
* Their hook table, their asset-database implementation and their in-memory module
  mapper were not reproduced, and the spec says so explicitly.
* No `.dll`, `.dlp`, `.asi`, `.exe`, `.zip`, `.rar`, `.cak`, `.jsfb`, `.sdb`,
  `.mcd` or `.dds` was placed in the repo. The decompressed 30 MB archive and the
  compressed RCDATA copy live under `.local/addons-analysis/` only.
* No game file was read, written or launched; no git operation was performed.

## What was learned, and where it went

| Finding | Where |
|---|---|
| The proxy forwards only `DirectInput8Create` and adds three helpers | `RECON.md` §3, `SPEC.md` A.1 |
| `InitHook` loads the **system** `dinput8.dll` and installs the pointer; the export has no lazy fallback | `SPEC.md` A.2 |
| Plugin discovery is `plugins\*.dlp|.asi` in directory order, with `cakehook.dlp` mapped from memory first, and no validation at all | `RECON.md` §3, `SPEC.md` A.3 |
| Their loader has no config, no ordering contract, no hash check and no failure report | `SPEC.md` A.3, capability table |
| The `.dlp` is a DllMain-only PE whose 4.2 MB RCDATA is a zstd frame expanding to a 30.2 MB `RES1` archive of 15 `adb2` line databases and 3 sound banks | `RECON.md` §4-5 |
| The plugin is a content-injection plugin with a vendored SafetyHook-based detour engine and a Wwise CAk stream layer | `RECON.md` §6 |
| Aurora's proxy already exceeds theirs on export coverage, build identification and validation; what it lacks is breadth, ordering, dependency handling and reporting | `REPORT.md` §2 |

## Respect for authorship

The plugin's value is its own content (previous-game voice lines) and its own
implementation. We did not extract, republish or reimplement that content, and
we did not reproduce its hook table. The deliverable is a compatibility contract
plus our own loader policy code.

Nothing in either binary exists solely to bypass payment, DRM or anti-cheat. The
Steam API use is ordinary SDK initialisation; the in-memory module mapping hides
the loader's module from the process and is documented, not adopted.
