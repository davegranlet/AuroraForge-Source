# Game-save editing model (evidence)

Date: 2026-11-03
Component: TRIBUTE 26 v1.7.0 game-save editor vs AuroraForge

## What TRIBUTE actually does

[OBSERVED] `TRIBUTE 26.exe` (MD5 bba7a9eeda3673355d2795d3c189552c) contains the
strings:

```
 threads for memory scan.
 threads for memory search.
```

[OBSERVED] Its save editor also uses:

```
Save Folder Location
Save Data Loaded Successfully!
CAW List Loaded!
```

[OBSERVED] `WGE_SaveData.dll` (1 813 504 B, MD5 `a03941939280c7b4c89b22868ce1b547`)
contains `contents_file_a.bin` / `contents_file_b.bin` handling and one hardcoded
32-byte AES-256-GCM key.

## What the save files actually are

[OBSERVED] The real save folder is Steam Cloud:

```
<Steam>\userdata\<account>\3717070\remote
```

`3717070` is confirmed as WWE 2K26 by `appmanifest_3717070.acf` and the Steam
library cache.

[EVIDENCE] The folder contains `contents_file_a.bin`, `contents_file_b.bin` and
31 chunk files named `%08x_%08x-%04x-%04x-..._%08x` — the exact pattern found in
`WWE2K26_x64.exe`:

```
contents_file_a.bin
contents_file_b.bin
%08x_%08x-%04x-%04x-%02x%02x-%02x%02x%02x%02x%02x%02x_%08x
Save Data Contents / Content Type / DataID / File Count / Free Storage / Used Storage
```

[OBSERVED] The chunks are **not** TCAW/TCAW-like: entropy 7.999, no `SOBS`,
`CINT` or `TCAW` marker anywhere in the file.

[REJECTED] The `WGE_SaveData.dll` AES-256-GCM key does **not** open the chunks.
Tested: 8 candidate keys × 3 GCM layouts (nonce/tag at start, at 16, at 32) ×
CBC/CTR variants → no authentication, no known magic.

[REJECTED] The chunks are not Oodle-compressed: `AuroraCakHelper` decompression
failed at offsets 0/8/16/24/32 with sizes 64 KiB…4 MiB and the file size.

[REJECTED] OpenSSL `EVP_BytesToKey(password, salt=first 8 bytes)` + AES-128/256-CBC
against 215 334 strings from TRIBUTE → no candidate produced structured output.

[INFERENCE] TRIBUTE therefore does not decrypt the save files. It edits the
running game's memory, which matches:

- `threads for memory scan/search` in its binary,
- "your game must be running" in the 2K24-era tool notes,
- the community Cheat Engine save-offset workflow for 2K23/2K26.

## AuroraForge implementation

`tools/SaveMemoryProbe` (C#, .NET 6, read-only):

```powershell
dotnet build -c Release tools\SaveMemoryProbe
tools\SaveMemoryProbe\bin\Release\net6.0\AuroraSaveMemoryProbe.exe --pid <pid> --text <needle>
```

- opens the target process with `PROCESS_VM_READ` only,
- walks committed readable regions with `VirtualQueryEx`/`ReadProcessMemory`,
- reports absolute address and module-relative RVA for every hit,
- `--text` scans both UTF-8 and UTF-16LE,
- `--selftest` proves the scanner against a private buffer.

[OBSERVED] Self-test: 2 expected hits, PASS.
[OBSERVED] Cross-process: a live `powershell.exe` holding
`AURORA_SCAN_CANARY_12345` returned 10 hits (5 UTF-8, 5 UTF-16LE), PASS.

## Integration plan

1. Owner opens the game with a known CAW (currently "Draven", CAW ID 3000).
2. Scan for that name to locate the CAW record.
3. Diff two states (rename the CAW in-game) to prove the record boundaries.
4. Add typed readers over the proven offsets; write support gated behind a
   backup + one owner-validated test.
