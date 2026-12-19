# REPORT — `showtabs-v1-3-1`

**Decision: `implement`** (scoped — see §6).
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Scope delivered:** the build gate for both supported game builds, the tab model
(parse → nine-record in-memory image), the pointer-slot discovery, and the LB/RB
tab-cycle patch, all offline-tested. Plus the reusable .NET plugin-host contract in
`SPEC.md` §10.
**Scope not delivered:** the three tab hooks (roster filter, tab info, mystery-text
labels) are analysed and specified but not installed. See §6.

---

## 1. What was built

```
addons/showtabs-v1-3-1/
  RECON.md                 files, hashes, PE facts, installer behaviour, runtime layout
  SPEC.md                  behaviour, exact anchors/bytes, tab format, .NET host contract
  REPORT.md                this file
  PROVENANCE.md            what was read, what was learned, nothing copied
  src/
    build_table.hpp        per-build RVAs, prologues, cycle window, tab record layout
    tabs_model.hpp/.cpp    tabs.ini parser, record encoder, membership/label queries
    patch_engine.hpp/.cpp  PE parse, gate, pointer-slot scan, cycle patch apply/revert
    plugin.cpp             Aurora loader plugin (thin adapter, Mode 0 / Mode 1)
  tests/
    test_core.cpp          79 offline checks
```

## 2. The two questions, answered

### 2.1 What does "show tabs" change?

Five in-memory things and nothing on disk: the nine roster-select **tab places** (via a
replacement roster-filter function), each tab's **name** (via a replacement tab-info
function), the **"(MYSTERY …)" row caption** (via one function pointer in the game's
string-table object), and the **LB/RB tab cycle** (two patched bytes so all nine places
are reachable both ways). It is driven by `<game>\plugins\ShowTabs\tabs.ini`, which it
re-reads on a one-second timestamp poll. It is **session-only**: the tab list is a heap
block, the two patched code bytes are restored on unload, and no game file, save or asset
is written. Full detail and RVAs: `SPEC.md` §2.

### 2.2 The .NET plugin-host contract (5 lines)

1. The native `.dlp` hosts **no** .NET: its whole import table has no
   `LoadLibrary`/`GetProcAddress`/`coreclr`/`hostfxr`/`nethost`, and it exports no plugin
   entry point.
2. The managed half is a **TRIBUTE Remastered** plugin: a folder under
   `<TRIBUTE>\Plugins\<Name>\` holding `plugin.json`,
   `{id,name,version,api,assembly,entry}`, the assembly and its `deps.json`.
3. TRIBUTE reads `plugin.json`, loads `assembly`, instantiates the type named by `entry`
   and calls `Tribute.DevKit.ITributePlugin.Load(ITributeHost)`; the plugin registers a
   WPF tool window with `host.AddTool(title, Func<Window>)`.
4. The assembly is `netcoreapp9.0`, WPF, x64, referencing `Tribute.DevKit` without a path
   — the host supplies it; the plugin finds its own files via
   `Assembly.Location`'s directory.
5. The two halves exchange **files only**: `tabs.ini` in, `shows.json` for authoring
   state, `ShowTabs.dlp` copied into `<game>\plugins`. No IPC, no shared memory, no RPC.

Full table of the host surface (`Roster`, `GameSave`, `CreateCharacter`, `Hometown`,
`RootPath`, `ResolveString`, `AddString`, `BeginBatch`, `EndBatch`, `LastError`, `Log`)
and the consequences for Aurora are in `SPEC.md` §10.

## 3. Test commands and results

All commands run from `addons/showtabs-v1-3-1`; outputs go to
`.local/addons-analysis/showtabs-v1-3-1/build/` and are **not** in the repo.

### 3.1 Offline core tests

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
        src/tabs_model.cpp src/patch_engine.cpp tests/test_core.cpp ^
        -o <evidence>\build\test_core.exe
& <evidence>\build\test_core.exe
```

**Result: `79 checks, 0 failures`, exit 0.** Artifact SHA-256
`BC44BF09BF3839A5EB8919933BEA0ADA87970628551AB49B89DEDA48221A458D`.

Coverage:

| Area | Assertions |
|---|---|
| label builder | upper-cases `a-z` only, keeps digits/punctuation, truncates to the 0xA0 field |
| tabs.ini parse | comments `#`/`;`, `[Tab]`/`[tab]`, case-insensitive keys, whitespace, three records in order |
| duplicates & ids | `1,2,3,3,0x10` → 4 members; id `0x1000` rejected |
| defaults & limits | unnamed tab → `TAB 1`; unknown `Stock=` noted and shows nobody; ten blocks → nine kept + one note; keys before the first `[Tab]` ignored |
| membership | stock tab always defers to the game; user tab filters non-members; out-of-range tab/id handled |
| effective tab | clamp past the end, forced index override |
| record encoding | 0x1C6C buffer, count at 0x1C68, stock index at +0, name at +4, bit `id 1`→byte 0 bit 1, bit `id 9`→byte 1 bit 1, count at +0x284, label at +0x288, stride 0x328, empty set → count 0 |
| gate accepts | **both** supported stamps, correct build row selected, sections parsed |
| gate rejects | unknown stamp, roster-filter prologue drift, tab-info prologue drift, already-patched cycle window |
| pointer slots | two aligned qwords found, unaligned copy ignored, original value recorded, cycle RVA from the build table |
| cycle patch | exact 14 patched bytes (`… 79 … 4f …`), idempotent re-apply, exact revert, idempotent revert, drifted window refused with a reason |

The synthetic image is a real PE32+ header (two sections, `SizeOfImage` present), so the
PE parsing path is exercised, not bypassed.

### 3.2 Plugin builds and links against the real loader headers

```
clang++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror -D_WIN64 -I src ^
        -I <loader src> -I <loader src>\shared -I <loader src>\core ^
        -shared -static -static-libgcc -static-libstdc++ ^
        <loader src>\shared\logging.cpp src\plugin.cpp src\tabs_model.cpp src\patch_engine.cpp ^
        -luser32 -o <evidence>\build\AuroraForge.ShowTabs.ftrib
```

**Result: exit 0.** `pefile`: PE32+ (`0x20B`), machine `0x8664`, exports
`['PluginInit', 'ShowTabsStop']`. SHA-256
`BF235D7B1F8D5D0CAAEE129435162329E011B0DD49F9D26EA030529CA9E32A8D`
(diagnostic build; the lead must regenerate the release hash).

### 3.3 Clean-room check

`rg -F` over `src/` and `tests/`:

| Literal | Hits | Explanation |
|---|---:|---|
| `ShowTabs.log`, `ShowTabs.dlp`, `Tribute.DevKit`, `ITributePlugin` | 0 | reference-only identifiers, none reproduced |
| `tabs.ini` | 2 | *our* file name — it is the interoperability contract with the authoring UI |
| `MYSTERY`, `Wrestlers`, `Stock`, `CustomSuperstars`, `LightHeavyweight` | present | the tab file's vocabulary and the game's own `"(MYSTERY %s)"` row format; these are the data contract, not expressive content (PROVENANCE §4) |

No method body, comment block, resource or asset from either reference binary appears in
`src/` or `tests/`.

## 4. Verified statically (no game required)

* Both binaries' PE facts, hashes, imports/exports, CLR presence, framework target, and
  the complete absence of .NET hosting in the `.dlp`.
* The per-build RVA table (two builds), the two 12-byte prologues and the 14-byte
  tab-cycle window, cross-checked against the disassembly of the comparisons.
* The tab record layout (`0x328` stride, nine records, `0x1C6C` block, every field offset).
* The tabs.ini grammar and every parser rule (silent handling of stray lines, the
  `0x1000` id ceiling, `TAB <n>` naming, the nine-tab cap).
* The hook installation method: 8-byte-aligned qword scan over read/execute sections,
  compare-and-replace, remember original.
* The three callbacks' semantics (filter predicate, tab-info name override with a
  thread-local forced tab, mystery-text id map).
* That the only durable game change is two bytes, restored on unload.
* Our gate, plan, encoder and cycle patch — byte-for-byte.

## 5. Needs an owner game launch (not verified)

None of the following is claimed:

1. That the installed `WWE2K26_x64.exe` carries one of the two supported stamps. If not,
   our plugin logs `unsupported-game-build` and writes nothing. The installed exe was not
   hashed or read by this worker (rules: no writes to the game directory).
2. That the pointer-slot scan finds slots at runtime (the offline test proves the algorithm
   against a synthetic image, not against the real module).
3. That the two-byte cycle patch has the visible effect 1.3.1 describes.
4. That the tab hooks (not installed) would work.

## 6. Remaining gaps

**G1 — tab hooks not installed (main gap).** The three replacement functions need the
game's exact calling conventions: the roster filter takes a 16-bit roster id and returns a
bool, the tab info writes through an out-parameter using a game-owned descriptor, and the
whole thing depends on a thread-local override so a nested game call can be told which tab
it is describing. Those are understood at the level of `SPEC.md` §8 but a wrong guess can
crash the roster screen. Implementing them requires capturing real call arguments in a
running game, which is outside an offline item. Our plugin reports what it *would* hook
(slot count and RVAs) so that capture has a starting point.

**G2 — live reload of `tabs.ini` not implemented.** Meaningless until G1 exists; the
parser is ready.

**G3 — no authoring UI.** The managed half is TRIBUTE-hosted. Aurora's equivalent belongs
in our own app, writing the same `tabs.ini` (our encoder is tested and ready). We do not
host or ship their assembly.

**G4 — `ShowTabsStop` is exported but the loader has no unload path.** The cycle patch is
therefore not reverted on a soft reload; it *is* reverted if the process unloads the DLL
or the game exits.

## 7. Integration note for the loader (shared files — proposed, not edited)

**(a) `src/core/addon_registry.hpp`** — bump the array from 19 to 20 and add:

```cpp
inline constexpr std::array<ApprovedAddon, 20> kApprovedAddons{{
    // ... existing 19 entries unchanged ...
    {"Aurora Forge Show Tabs", "AuroraForge.ShowTabs.ftrib",
     "<sha256 of the canonical release build>"},
}};
```

**(b) `build.ps1`** — a new target modelled on the QoL Skip block:

```powershell
# Show Tabs Plugin
& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'shared\logging.cpp') `
    (Join-Path $RepoRoot 'addons\showtabs-v1-3-1\src\plugin.cpp') `
    (Join-Path $RepoRoot 'addons\showtabs-v1-3-1\src\tabs_model.cpp') `
    (Join-Path $RepoRoot 'addons\showtabs-v1-3-1\src\patch_engine.cpp') `
    '-I' (Join-Path $RepoRoot 'addons\showtabs-v1-3-1\src') `
    '-luser32' '-o' (Join-Path $PluginBuildDir 'AuroraForge.ShowTabs.ftrib')
```

**(c) Ship-time layout** (mirrors what users of the original already expect, so migrating
users keep their tabs):

```
<game>\plugins\AuroraForge.ShowTabs.ftrib     <- our plugin
<game>\plugins\ShowTabs\tabs.ini              <- tab list (format in SPEC.md §5)
<game>\DataCtrlLink.ShowTabs.ini              <- our options (Mode=0 default)
```

**(d) Note on the loader contract:** the loader calls `PluginInit` and ignores return
values; our plugin therefore logs every refusal and returns `true` (never blocks other
addons).

## 8. Files written

| Path | Purpose |
|---|---|
| `addons/showtabs-v1-3-1/RECON.md` | recon |
| `addons/showtabs-v1-3-1/SPEC.md` | spec (incl. §10 .NET host contract) |
| `addons/showtabs-v1-3-1/REPORT.md` | this report |
| `addons/showtabs-v1-3-1/PROVENANCE.md` | provenance |
| `addons/showtabs-v1-3-1/src/build_table.hpp` | constants |
| `addons/showtabs-v1-3-1/src/tabs_model.hpp` / `.cpp` | tab model |
| `addons/showtabs-v1-3-1/src/patch_engine.hpp` / `.cpp` | gate and patches |
| `addons/showtabs-v1-3-1/src/plugin.cpp` | loader plugin |
| `addons/showtabs-v1-3-1/tests/test_core.cpp` | offline tests |
| `.local/addons-analysis/showtabs-v1-3-1/export/*` | Ghidra output (not committed) |
| `.local/addons-analysis/showtabs-v1-3-1/ilspy/*` | decompiled C#, evidence only (not committed) |
| `.local/addons-analysis/showtabs-v1-3-1/build/*` | test binary and diagnostic `.ftrib` (not committed) |

No binary or asset from the input set exists anywhere under `addons/`. Nothing outside
`addons/showtabs-v1-3-1/` and `.local/addons-analysis/showtabs-v1-3-1/` was modified.
