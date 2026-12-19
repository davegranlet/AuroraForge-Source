# SPEC — `showtabs-v1-3-1`

**Written by:** W2, 2026-11-09, from the two binaries.
**Method:** Ghidra 12.2 headless decompilation of the native `.dlp` (78 functions) with
`capstone` spot checks of every patch site; `ilspycmd` decompilation of the managed
assembly (30 types) plus its generated `.csproj`/`deps.json` for the framework facts.
**Cleanroom:** behaviour and offsets only. No method body, string table, resource or asset
from the reference is reproduced in `src/`. Report quotations are limited to short
diagnostic lines used as evidence.

All RVAs are RVA of **`WWE2K26_x64.exe`**, not of the plugin.

---

## 1. What the product is

Two cooperating programs that never talk to each other directly:

```
TRIBUTE Remastered (.NET 9 / WPF)            WWE 2K26 (native x64)
  ├─ Plugins\ShowTabs\ShowTabs.TributePlugin.dll
  │     user edits shows, picks wrestlers
  │     "Save to game" ──────────────┐
  └─ %LOCALAPPDATA%\ShowTabs\*       │
                                     ▼
        <game>\plugins\ShowTabs.dlp        <- native, loaded by the .dlp loader
        <game>\plugins\ShowTabs\tabs.ini   <- the only data channel
                                     │
                                     ▼
                       roster-select tabs patched in memory
```

There is **no IPC, no shared memory, no RPC and no .NET hosting**. The channel is
`tabs.ini` on disk, and the `.dlp` re-reads it every second.

## 2. What "show tabs" actually changes  *(question 1)*

The reference does **not** add menu items, unlock content, edit a save file or touch any
game asset. It changes five things in the running process, all in memory:

| # | What | Mechanism | Evidence (reference RVA) |
|---|---|---|---|
| 1 | The **roster-select tab list** — nine tab "places" | its own function is installed where the game called the roster *filter*, so the game's per-tab roster query is answered by Show Tabs | `FUN_180002560`, hook installed at `0x2330` |
| 2 | The **name/label of each tab** | its own function replaces the game's *tab info* routine; for a user tab it calls the original with tab 0 (the game's "All") and then overwrites the returned name pointer with its own string | `FUN_180002630` |
| 3 | The **"(MYSTERY …)" row at the top of each tab** | one 8-byte function pointer inside the game's string-table object is replaced so eight known text ids resolve to the tab's own caption | `FUN_180002720` at `0x1A14`…`0x1A77` region |
| 4 | The **LB/RB tab cycle** | two single bytes in the tab-cycle function are patched (`jg`→`jns`, `cmovge`→`cmovg`) so all nine places are reachable in both directions instead of the stock behaviour (which hides places 2 and 3 in most match types and skips one place per direction) | `0x1A8E0F5` / `0x1A8E845`, patch at `+2` and `+0xC` |
| 5 | Nothing else | — | no file writes into the game folder other than its own log and directory |

**Driven by:** `<game>\plugins\ShowTabs\tabs.ini`, a plain text file with up to nine
`[Tab]` blocks (§5). The reference watches it by file timestamp (`CompareFileTime`,
`GetFileAttributesExA`) on a one-second loop and re-parses on change, so a save while the
game runs takes effect within a second.

**Persistent or session-only:** **session-only.** The tab list lives in a heap block it
allocates; the only durable change is the two-byte cycle patch in the game's own code,
and that is restored when the DLL unloads (`DllMain` detach rewrites `0x79`→`0x7F` and
`0x4F`→`0x4D`, after checking the bytes are still its own). Removing the DLL returns the
game to stock. The product's own documentation agrees ("the tabs change no game files and
there's nothing to bake for them") but that is verified here from the code, not trusted.

## 3. Build gate (exact)

Keyed on the host executable's PE `TimeDateStamp`, read at
`image_base + [image_base+0x3C] + 8`:

| Stamp | Date (UTC) | Roster-filter fn | Tab-info fn | String-table global | Cycle patch |
|---|---|---|---|---|---|
| `0x6AB5B298` | 2026-09-24 | `0x01AEFD30` | `0x01CF0770` | `0x04A466D8` | `0x01A8E0F5` |
| `0x6AD18546` | 2026-10-16 | `0x01AF0440` | `0x01CF0C40` | `0x04A4D750` | `0x01A8E845` |

Any other stamp: it logs that the update is not supported and returns without touching
the process. The packaged prose calls the second build "2026-10-28"; the value measured
in the binary and in the managed `SupportedStamps` array is `0x6AD18546`
(= 1792116038 = 2026-10-16 02:00 UTC). The numeric value is authoritative; the prose label
appears to name the release, not the compile time.

The managed half recognises the same two stamps (`GameLink.SupportedStamps`), reads them
from `WWE2K26_x64.exe` on disk with the same header offsets (`e_lfanew` at 60, stamp at
`NT+8`, `SizeOfImage` at `NT+0x50`) and refuses to *offer* the in-game part on anything
else, but it does not enforce it — the `.dlp` does.

## 4. Code anchors and the exact patch

### 4.1 Prologue of the roster-filter holder — `+0x00`, 12 bytes

```
4C 8B DC 53 55 57 41 55 41 56 41 57
```
`mov r11,rsp; push rbx; push rbp; push rdi; push r13; push r14; push r15`

### 4.2 Prologue of the tab-info holder — `+0x00`, 12 bytes

```
48 89 5C 24 10 48 89 6C 24 18 56 57
```
`mov [rsp+0x10],rbx; mov [rsp+0x18],rbp; push rsi; push rdi`

The reference does not rely on these prologues alone: it first waits until both pages are
committed and executable (`VirtualQuery` state `MEM_COMMIT`, not guard/no-access), polling
every 2 s for up to 10 minutes, because these functions are only mapped once a roster
screen has been opened.

### 4.3 LB/RB tab-cycle window — `+0x00`, 14 bytes

Verified as two **overlapping** qwords (at offset 0 and offset 6):

```
85 DB 7F 04 8B DF EB 06 3B DF 41 0F 4D DD
```
```
85 DB        test ebx,ebx
7F 04        jg  +4             <- patched to 79 (jns)
8B DF        mov ebx,edi
EB 06        jmp +6
3B DF        cmp ebx,edi
41 0F 4D DD  cmovge ebx,r13d    <- 4D patched to 4F (cmovg)
```

**Patch:**

| Offset | Original | Patched |
|---|---|---|
| `+0x02` | `0x7F` (`jg rel8`) | `0x79` (`jns rel8`) |
| `+0x0C` | `0x4D` (`cmovge`) | `0x4F` (`cmovg`) |

Result: `85 DB 79 04 8B DF EB 06 3B DF 41 0F 4F DD`.

Reverse (used on unload): `0x79`→`0x7F`, `0x4F`→`0x4D`, each only if the byte is still the
patched value. If the 14-byte window does not match, the reference leaves the function
alone and logs that one position may only be reachable one way.

## 5. `tabs.ini` — the data channel

Written by the managed half to `<game>\plugins\ShowTabs\tabs.ini`, atomically
(`tabs.ini.part` then move), UTF-8 without BOM. Two comment lines, then up to nine blocks:

```
# Written by Show Tabs <timestamp>. ...
# One [Tab] per roster select tab, in LB/RB order (at most 9).

[Tab]
Stock=All

[Tab]
Name=AEW Dynamite
Wrestlers=1,2,3,4,5
```

Rules measured from the parser:

* Line oriented; leading spaces/tabs ignored, trailing whitespace stripped.
* `#` and `;` start a comment line.
* `[Tab]` (case-insensitive) starts a record. Any other `[section]` is ignored.
* Keys are case-insensitive: `Name`, `Stock`, `Wrestlers`.
* `Name` — on-screen name, truncated to 127 bytes.
* `Stock` — one of `All`, `Male`, `Female`, `CustomSuperstars`, `Downloaded`,
  `Cruiserweight`, `LightHeavyweight`, `Heavyweight`, `SuperHeavyweight`, `Champions`,
  `Managers` (case-insensitive). An unknown value is logged and leaves the slot as a user
  tab that shows nobody.
* `Wrestlers` — comma-separated roster ids, decimal or `0x` hex; ids `>= 0x1000` are
  ignored; duplicates count once.
* A record with no `Name` and no `Stock` is named `TAB <n>`.
* More than nine records: the extras are dropped with a log line.
* No `[Tab]` at all: the game's own tabs are shown and the hooks answer "no opinion".

The **order of the blocks is the LB/RB order**. The managed half builds the file from the
user's shows: the game's `All` tab first (if lit), then the user's shows, then the other
lit stock tabs, then truncates to nine.

## 6. In-memory tab record layout (exact)

One allocation, `0x1C6C` bytes: nine records of `0x328` plus a `uint32` count at
`0x1C68`.

| Offset in record | Type | Meaning |
|---:|---|---|
| `0x000` | `int32` | stock tab index `0..10` (`≥ 0`) or `-1` for a user tab |
| `0x004` | `char[0x80]` | name (the tab's on-screen label source) |
| `0x084` | `uint8[0x200]` | membership bitmask, bit `id & 7` of byte `id >> 3`, ids `< 0x1000` |
| `0x284` | `int32` | member count |
| `0x288` | `char[0xA0]` | `"(MYSTERY <NAME>)"`, name upper-cased (`a-z` → `A-Z` only) |

`9 × 0x328 = 0x1C68`, so the count is the last dword of the block.

## 7. How the hooks are installed (exact)

The reference does **not** patch code bytes to hook the tab functions. It scans the
module's sections for every **8-byte aligned qword that equals the address of the target
game function** and atomically replaces each with its own function, remembering the
original for restore (reference `FUN_180002330`, RVA `0x2330`):

```
for each section with Characteristics & 0xE0000000 == 0x40000000:   ; read/execute
    for each 8-aligned qword in [rva, rva + virtual_size):
        if qword == target_address:
            VirtualProtect(slot, 8, PAGE_READWRITE)
            *slot = replacement
            remember(slot, target_address)
```

Returns the number of slots written; a row of the log is emitted per slot with the slot's
RVA. This is why the tool needs no vtable or class layout knowledge: it rewrites *every*
pointer that names the function, wherever it lives.

The same helper installs the "(MYSTERY …)" string hook, which walks a three-level pointer
chain from `exe + <string-table global>` and replaces an 8-byte function pointer it finds.

## 8. Runtime callback semantics (measured)

All three callbacks are no-ops when no tabs are loaded, so the game behaves as stock.

**Roster filter** — `filter(a, b, tabIndex, wrestlerId)`:
1. If a thread-local "forced tab" is set, use `forced - 1`, else `tabIndex`.
2. Clamp to the tab count when the index is out of range.
3. If the selected tab is a stock tab, call the original with the tab's stock index
   (so the game's own filter still decides membership).
4. If it is a user tab and the id is not in its bitmask, return `0` (hidden).
5. Otherwise call the original.

**Tab info** — `info(a, b, tabIndex, out*)`:
1. For a user tab: set the thread-local "forced tab" to `tabIndex + 1`, call the original
   with index `0` (the game's `All` tab) to obtain a fully-formed descriptor, clear the
   override, then overwrite the descriptor's name pointer with the record's own name and
   store `tabIndex` in `out[0]`.
2. For a stock tab or an out-of-range index, call the original normally.

**Mystery-text hook** — `text(a, textId)`:
1. Map eight specific text ids to tab indices `0..8`.
2. If that tab is a user tab, return a pointer to its `"(MYSTERY …)"` field.
3. Otherwise fall through to the original with the game's own text id (two ids are
   special-cased to a fixed fallback id).

The thread-local override exists because step 1 of the filter is re-entered from inside
the tab-info call, where the game does not tell the filter which tab it is describing.

## 9. Configuration: our format, not theirs

The reference has **no configuration file of its own**; everything is edited in the
managed UI. Our plugin therefore has no inherited format to avoid. We read two files:

* `tabs.ini` — the **data contract** with the authoring UI, read in the documented format
  above (this is interoperability with a published file format, like reading a `.json`,
  and is the only way a user migrating from the original keeps their work).
* `<game>\DataCtrlLink.ShowTabs.ini` — **our** options file, in the loader's own flat
  `Key=Value` convention, deliberately containing only:

| Key | Values | Default | Meaning |
|---|---|---|---|
| `Mode` | `0` verify, `1` cycle | `0` | `0` = gate + parse + report only, no game writes; `1` additionally applies the two-byte tab-cycle patch |

Anything else is ignored and every value is range checked; an invalid `Mode` falls back to
`0` with a log line.

## 10. The .NET plugin-host contract  *(question 2 — reusable for every future .NET item)*

**Short answer:** the native `.dlp` does **not** load the managed assembly, and no .NET
runtime is hosted inside the game process. The two halves are independent programs joined
by a file. What looks like "a .NET plugin host" is **TRIBUTE Remastered's own plugin
system**, which consumes the managed half; the game side consumes only `tabs.ini`.

Proof that the `.dlp` hosts nothing: its complete import table (§RECON) contains no
`LoadLibrary*`, no `GetProcAddress`, no `coreclr`/`hostfxr`/`nethost`, and its export table
contains no plugin entry point. It also has no CLR directory.

### 10.1 The TRIBUTE plugin contract

**Install location.** `<TRIBUTE>\Plugins\<AnyName>\` — one folder per plugin. TRIBUTE
itself is identified by `TCore\Tribute.DevKit.dll` next to `Tribute.exe`.

**Manifest — `plugin.json`,** in the same folder:

| Field | Type | Example | Meaning |
|---|---|---|---|
| `id` | string | `"showtabs"` | stable identifier |
| `name` | string | `"Show Tabs"` | display name (the host also uses it as the tool title) |
| `version` | string | `"1.3.1"` | informational |
| `api` | integer | `1` | plugin API revision the plugin was built against |
| `assembly` | string | `"ShowTabs.TributePlugin.dll"` | file name, relative to the plugin folder |
| `entry` | string | `"ShowTabs.TributePlugin.ShowTabsPlugin"` | fully qualified type name to instantiate |

**Assembly.** A .NET 9 class library: `TargetFramework netcoreapp9.0`,
`UseWPF=True`, `PlatformTarget x64`, with a sibling `<Assembly>.deps.json` declaring
`runtimeTarget` `.NETCoreApp,Version=v9.0`. It references `Tribute.DevKit` **without a
path** — the host supplies that assembly at runtime, so a plugin must be compiled against
the same DevKit the installed TRIBUTE ships.

**Entry type.** `public sealed class X : Tribute.DevKit.ITributePlugin` with a public
parameterless constructor. The interface has exactly two members:

| Member | Signature | Called |
|---|---|---|
| `Load` | `void Load(ITributeHost host)` | once, after construction |
| `Unload` | `void Unload()` | on shutdown |

**Registration.** The plugin does not get a main window. It registers WPF tool windows
with the host:

```
host.AddTool("<title>", () => new MyWindow(host));   // Func<System.Windows.Window>
```

**Host surface observed in this plugin** (i.e. what an `ITributeHost` must provide):

| Member | Kind | Used for |
|---|---|---|
| `AddTool(string, Func<Window>)` | method | register the tool window |
| `Roster` | property (collection) | the editable wrestler roster |
| `CreateCharacter` | property | installing a Create-a-Character folder |
| `GameSave` | property | reading/writing game save data |
| `Hometown` | property | valid hometown list |
| `RootPath` | property | TRIBUTE install root |
| `ResolveString` / `AddString` | methods | string-table read/write |
| `BeginBatch` / `EndBatch` | methods | group edits |
| `LastError` | property | error text after a failed call |
| `Log` | method | write to the TRIBUTE log |

**How the plugin finds its own files:** `Path.GetDirectoryName(typeof(T).Assembly.Location)`
— the plugin folder is the assembly's folder. That is how `ShowTabs.dlp` is located next
to the DLL.

**How it reaches the game:** it does not. It (a) writes `%LOCALAPPDATA%\ShowTabs\shows.json`
for its own state, (b) writes `<game>\plugins\ShowTabs\tabs.ini`, and (c) copies
`ShowTabs.dlp` into `<game>\plugins\`. The game-side program then reads those files.

### 10.2 What this means for Aurora Forge

Aurora does not need (and should not build) a .NET host inside the game process. The
reusable pattern for every future `.NET` item is:

1. **Authoring** happens in a managed UI. If Aurora builds one, it is a normal .NET
   application/plugin talking to our own service, not a hosted assembly.
2. **Delivery** is a small native plugin with a file-based contract (or, better, our
   loader's own configuration), because the in-game part must patch the game in-process.
3. **Never load a third-party assembly** to obtain the capability: the capability is the
   behaviour, and the managed assembly is the author's UI. Our equivalent is our own code.

This is exactly how the `showtabs-v1-3-1` implementation is structured (§11).

## 11. What Aurora does instead

| Reference mechanism | Aurora implementation |
|---|---|
| Native `.dlp` with hardcoded per-build RVAs, gate on `TimeDateStamp` only | same two builds as data, plus 12-byte prologue checks and a 14-byte cycle-window check before any write |
| `strtoul`/`fgets` INI parser in C, silently ignores stray lines | same *file format* (compatibility), reimplemented parser with explicit id/stock validation and notes |
| Heap block of nine 0x328 records, hand-rolled bitmask | same layout, produced by `encode_tabs()` and asserted byte-for-byte offline |
| Aligned-qword pointer-slot scan for hooking | reimplemented as a pure function and unit-tested; the shipped build reports what it would hook and does not install the tab hooks yet |
| Two-byte code patch with 14-byte context | same, with apply/revert and idempotency tested |
| Poll thread re-reading `tabs.ini` every second | not implemented yet (meaningless until the hooks land) |
| No configuration file | our own `DataCtrlLink.ShowTabs.ini`, default `Mode=0` (no writes) |
| Fails open on unknown build? No — fails closed | fails closed, same, plus a named fault in the log |

## 12. Failure modes

| Condition | Reference | Ours |
|---|---|---|
| Unknown `TimeDateStamp` | log + stop, no writes | same, fault `unsupported-game-build` |
| Prologue or cycle window mismatch | cycle patch skipped; tab hooks may still install ("tabs may not work") | **whole item disabled** (stricter) |
| Pages not mapped yet | poll 10 min | report only (no hooks installed) |
| `tabs.ini` missing/empty | game's own tabs | same, logged |
| `>9` tabs / unknown `Stock` / bad id | log, drop or treat as "shows nobody" | same, surfaced as notes |
| Malformed options file | n/a | `Mode` falls back to `0` with a log line |
| Two game builds in one process | impossible | n/a |
