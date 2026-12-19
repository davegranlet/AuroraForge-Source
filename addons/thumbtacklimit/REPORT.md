# REPORT — `thumbtacklimit`

**Decision: `implement`** (native plugin; behaviour and offsets reversed, implementation
written from `SPEC.md`).
**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Scope delivered:** build gate + five code anchors + pointer anchor + full configuration
semantics + capacity transform + the 27-float pour patch, all offline-tested.
**Scope explicitly not delivered:** the D3D11 wrapper retargeting that makes capacities
above 8192 physically safe (SPEC §9). See §6.

---

## 1. What was built

```
addons/thumbtacklimit/
  RECON.md                     files, hashes, PE facts, imports/exports, build signature
  SPEC.md                      behaviour, exact anchors, exact writes, config semantics
  REPORT.md                    this file
  PROVENANCE.md                what was read, what was learned, nothing copied
  src/
    tack_layout.hpp            evidence-derived constants: RVAs, anchor bytes, struct offsets
    tack_config.hpp/.cpp       strict configuration parser + documented clamps
    tack_engine.hpp/.cpp       pure verify / plan / apply engine (no Windows dependency)
    plugin.cpp                 Aurora loader plugin entry point (thin adapter)
  tests/
    test_engine.cpp            111 offline checks over a synthetic 78 MiB image
```

Design: **spec-first, then code.** `SPEC.md` was written from the disassembly before
`src/` existed. Every constant in `tack_layout.hpp` names the reference RVA it was
measured at, so a reviewer can re-derive it.

The patch table is data (`kAnchorSets`, `kLocators`, `kPointerAnchors`, `kPourSlots`), and the engine
is a pure function of a byte buffer, which is what makes byte-level parity testable
without launching the game.

## 2. Test commands and results

All commands were run from `addons/thumbtacklimit`. Build outputs go to
`.local/addons-analysis/thumbtacklimit/build/` and are **not** in the repo.

### 2.1 Offline engine tests

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
        src/tack_config.cpp src/tack_engine.cpp tests/test_engine.cpp ^
        -o C:\nt100-codebasemain\.local\addons-analysis\thumbtacklimit\build\test_engine.exe
& C:\nt100-codebasemain\.local\addons-analysis\thumbtacklimit\build\test_engine.exe
```

**Result: `111 checks, 0 failures`, exit code 0.** Artifact SHA-256
`9BEE592DEF86FFE82E556E6A433414FCD4FA54C753C4EA734CBD776FCE3380F8`.

What the checks cover:

| Area | Assertions |
|---|---|
| capacity transform | 8 cases of §8 including `8193 → 8192`, `196608 → 196608`, `uint32 max → 1048576` |
| config strictness | 11 malformed inputs must be rejected whole (`nan`, `inf`, `1e5`, `.5`, empty value, `2.0.1`, negative uint, out-of-range bool, duplicate key, unknown key, no `=`) |
| config clamps | `AreaScale` floor 0.1, `TacksMultiplier` floor 0.1, `PourSeconds` ceiling 30, sub-1 `TacksPerSecond` → 1 |
| capacity safety gate | above-stock refused without opt-in; accepted with `Limit.AllowAboveStockCapacity=1` |
| verify happy path | synthetic image with the documented timestamp, size, all five anchors and the vtable slot is accepted, every anchor reported in place |
| verify drift: timestamp | rejected as `build_mismatch` |
| verify drift: SizeOfImage | rejected as `build_mismatch` |
| verify drift: single byte | **each of the five anchors** corrupted at one byte is rejected as `anchor_missing` |
| verify drift: vtable slot | off-by-8 target rejected as `pointer_mismatch` |
| relocation | fixed-RVA mode refuses a moved anchor; opt-in scan accepts it, reports `relocated` and the new RVA; untouched anchors stay in place |
| ambiguity | two copies of an anchor is rejected as `anchor_ambiguous` |
| plan shape | 9 fields × 3 records, offsets `0x110/0x114/0x118/0x120/0x124/0x128/0xB0/0xB4/0xD4`, stride `0xE30`, 108 bytes |
| plan bytes | each field's IEEE-754 binary32 bits asserted (`60.0 → 0x42700000`, `0.1 → 0x3DCCCCCD`, …) |
| apply | exact byte sequences for record 0 and record 2, idempotent second pass (0 rewrites), undersized object refused |

### 2.2 Plugin compiles against the real loader headers

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -D_WIN64 -I src ^
        -I <repo>\loaders\Secure-DataCtrlLink-WWE2K26\src ^
        -I <...>\src\shared -I <...>\src\core ^
        -c src/plugin.cpp -o <evidence>\build\plugin.o
```
**Result: exit 0, no warnings.**

### 2.3 Plugin links and exports `PluginInit`

```
clang++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror -I src ^
        -I <loader src> -I <loader src>\shared -I <loader src>\core ^
        -shared -static -static-libgcc -static-libstdc++ ^
        <loader src>\shared\logging.cpp src\plugin.cpp src\tack_config.cpp src\tack_engine.cpp ^
        -luser32 -o <evidence>\build\AuroraForge.ThumbtackLimit.ftrib
```

**Result: exit 0.** Inspected with `pefile`: PE32+ (`magic 0x20B`), machine `0x8664`,
exports `['PluginInit', 'ThumbtackLimitStop']`. Artifact SHA-256
`E56BB2A8A6AA162EB095622E43E7DE55C5319454B5B624B45F35AD5D100E07A6` (diagnostic build
only — the release hash must be regenerated by the lead, see §7).

### 2.4 Clean-room check

`rg -F` across `addons/thumbtacklimit/src` and `tests` for distinctive reference
literals:

| Literal | Hits in our source | Explanation |
|---|---:|---|
| `WWE2K26_x64`, `alive list`, `wrapper %p`, `2026-10-07` | **0** | reference-only strings; never reproduced in our code |
| `DataCtrlLink.ThumbtackLimit.ini` | 1 | *our* filename; the reference's `ThumbtackLimit.ini` is mentioned only in a comment explaining why we do not use it |
| `MaxThumbtacks`, `KeepOldPours`, `SpreadHorizontal`, `BounceMin`, `SettleSpeed`, `AreaScale`, `TacksMultiplier`, `PourSeconds` | present | see PROVENANCE.md §4 — these are the *names of the tunable parameters*, kept for operational familiarity; they are configuration identifiers, not code, and our file format, parser, defaults for the limit, and clamping implementation are independent |

No function body, comment block, message string, icon or resource from the reference
appears in `src/` or `tests/`. The diagnostic strings quoted in `RECON.md`/`SPEC.md` are
evidence quotes in reports, not shipped code.

## 3. Config format decision

**We do not read `ThumbtackLimit.ini`.** Aurora reads
`<game_dir>\DataCtrlLink.ThumbtackLimit.ini`, in the loader's own convention:

* flat, sectionless `Key=Value`, dotted keys carry the section name;
* unsigned integers and plain decimals only — no exponent, hex, `nan`, `inf`, or
  locale-dependent `strtod`;
* unknown key, duplicate key, malformed line, out-of-range value or a >16 KiB file
  rejects the whole file and the addon falls back to stock behaviour;
* regular non-link file only (same policy as `runtime_config.cpp`).

Reasons: (a) one configuration convention across the product; (b) the reference's
`strtod` is a real defect — `nan`/`inf` parse successfully and reach float writes;
(c) a whole-file rejection is auditable in the loader log, whereas
`GetPrivateProfileIntA` silently returns the default for anything it dislikes;
(d) it is our format, so it cannot be confused with the original tool's file.

Documented divergence: the reference defaults `MaxThumbtacks` to `65536`; we default to
the stock `8192` and require `Limit.AllowAboveStockCapacity=1` to go higher (see §6).

## 4. Verified statically (no game required)

* PE facts, hashes, imports/exports, build signature (min/max repro debug entry,
  MinGW fingerprint) — `RECON.md`.
* The five anchor byte runs and the pointer anchor, cross-checked between Ghidra output
  and `capstone` disassembly of the exact compare instructions.
* The manager layout: `+0xA4` capacity, `+0xE0` flag, `+0xE4` mirror,
  `+0x393C = capacity × 0xD0`, `0xD0` per-instance stride, three pour records at stride
  `0xE30`, and the nine float offsets per record.
* All 18 configuration keys, their compiled-in defaults, and every post-parse clamp.
* The capacity transform `min(max(0x2000,N),0x100000) & 0x1FFFE0`.
* That the reference never rewrites a game instruction byte — it only writes floats in a
  heap object and swaps pointers in game data structures.
* The fact that our 27-float patch produces the documented bytes and is idempotent.

## 5. Needs an owner game launch (not verified)

Nothing about the following is claimed:

1. That the game's live manager object is in fact at RVA `0x4A47040` for the installed
   build. This was reversed from a reference binary that gates on
   `TimeDateStamp 0x6AB5B298`; the installed `WWE2K26_x64.exe` was **not** hashed or
   inspected by this worker (rules: no writes to the game directory, no game launch).
   If the installed exe has a different timestamp, our plugin will correctly disable
   itself and log `unsupported-game-build`.
2. That writing the nine floats produces the expected visual change.
3. That the capacity write at `+0xA4` is honoured by the running game.
4. Whether the poll thread finds the manager within its 10-minute budget (it depends on
   when the game creates the object relative to plugin load).

**Requested owner action (single, after the lead stages a build):** launch WWE 2K26,
start a match with thumbtacks, and report (a) the loader log line our plugin writes,
(b) whether tack count/pour spread visibly differ from stock. Do not test above 8192
until §6 is closed.

## 6. Remaining gaps

**G1 — GPU instance-buffer retargeting (blocking for capacity > 8192).**
SPEC §9. The reference swaps three (function pointer, data pointer) pairs in the game's
D3D11 wrapper objects through a compare-and-swap helper at its RVA `0x4280`, replacing
the instance buffers with larger ones it allocates, and re-validates every 100 ms
because the game recreates wrappers per match. We have the field-level detail
(`+0x19`, `+0x1C`, `size`, `stride`, `[+0x10]` data pointer) but not a complete,
confidence-rated model of the three wrapper vtables. Consequence: our capacity write is
gated behind an explicit opt-in and off by default.

**G2 — tack-generation parameters not consumed.** `AreaScale`, `EvenArea`,
`TacksMultiplier`, `TacksPerBag`, `TacksPerSecond`, `ThrowForce`, `SpreadArea`,
`AimOffset`, `PourSeconds` are parsed, clamped and exposed exactly as the reference does,
but nothing consumes them yet because the spawn routine is part of G1's hook set.

**G3 — no runtime test.** Per the rules, no game launch was performed and no file under
the game directory was read for validation.

**G4 — relocation scan is opt-in and untested against a real second build.** It exists so
a future build can be handled by pattern rather than by magic number, but the shipped
plugin passes `allow_scan = false`, matching the reference's strictness.

**Written question for the lead:** is a staged build of G1 wanted as a second pass on
this item, or should `thumbtacklimit` close as "limit/pour parity, GPU path open" so the
remaining work is scheduled with the other GPU-touching addons (NoticeOverlay already
links `-ld3d11 -ld3d12 -ldxgi`)? The wrapper knowledge is shared, so doing it once for
all of them is cheaper than doing it here first.

## 7. Integration note for the loader (shared files — proposed, not edited)

The loader discovers plugins as `<game_dir>\plugins\*.ftrib`, requires the filename to be
in `kApprovedAddons` **with a matching SHA-256**, then calls the `PluginInit` export
(`loaders/Secure-DataCtrlLink-WWE2K26/src/proxy.cpp` lines 115–160). Our `.ftrib` already
exports `PluginInit` with the `secure_dcl::PluginInitFn` signature.

Two shared-file edits are needed, both owned by the lead:

**(a) `src/core/addon_registry.hpp`** — bump the array size from 19 to 20 and add:

```cpp
inline constexpr std::array<ApprovedAddon, 20> kApprovedAddons{{
    // ... existing 19 entries unchanged ...
    {"Aurora Forge Thumbtack Limit", "AuroraForge.ThumbtackLimit.ftrib",
     "<sha256 of the canonical release build>"},
}};
```

The hash cannot be pre-filled: it depends on the lead's deterministic rebuild
(`build.ps1` already passes the reproducible-link flags). Fill it from the artifact the
lead actually ships.

**(b) `build.ps1`** — a new plugin target modelled on the QoL Skip block:

```powershell
# Thumbtack Limit Plugin
& $Compiler @Common @ReproLink '-shared' '-static' '-static-libgcc' '-static-libstdc++' `
    (Join-Path $SourceDir 'shared\logging.cpp') `
    (Join-Path $RepoRoot 'addons\thumbtacklimit\src\plugin.cpp') `
    (Join-Path $RepoRoot 'addons\thumbtacklimit\src\tack_config.cpp') `
    (Join-Path $RepoRoot 'addons\thumbtacklimit\src\tack_engine.cpp') `
    '-I' (Join-Path $RepoRoot 'addons\thumbtacklimit\src') `
    '-luser32' '-o' (Join-Path $PluginBuildDir 'AuroraForge.ThumbtackLimit.ftrib')
```

No loader source change is otherwise required: `PluginContext` already carries
`game_module`, `game_dir`, `log` and `profile`, and the plugin uses only the first three.

## 8. Files written

| Path | Purpose |
|---|---|
| `addons/thumbtacklimit/RECON.md` | recon |
| `addons/thumbtacklimit/SPEC.md` | spec |
| `addons/thumbtacklimit/REPORT.md` | this report |
| `addons/thumbtacklimit/PROVENANCE.md` | provenance |
| `addons/thumbtacklimit/src/tack_layout.hpp` | constants |
| `addons/thumbtacklimit/src/tack_config.hpp` | config API |
| `addons/thumbtacklimit/src/tack_config.cpp` | config parser |
| `addons/thumbtacklimit/src/tack_engine.hpp` | engine API |
| `addons/thumbtacklimit/src/tack_engine.cpp` | engine |
| `addons/thumbtacklimit/src/plugin.cpp` | loader plugin |
| `addons/thumbtacklimit/tests/test_engine.cpp` | offline tests |
| `.local/addons-analysis/thumbtacklimit/export/*` | Ghidra output (not committed) |
| `.local/addons-analysis/thumbtacklimit/build/*` | test binary and diagnostic `.ftrib` (not committed) |

No binary, asset or fixture from the input set exists anywhere under `addons/`.
No file outside `addons/thumbtacklimit/` and
`.local/addons-analysis/thumbtacklimit/` was modified.

## 9. Addendum 2026-11-10 — structural readiness for build `0x6AD18546`

Worker T3. §2.1 above records the previous (single-build) 111-check run; the run below supersedes it.

| Change | File |
|---|---|
| Build gate is now a list: `kSupportedBuilds` = reference `{0x6AB5B298, 0x4A47048}` + installed `{0x6AD18546, 0x3DC2E000}`, each with a label. `find_build` / `match_build` return the matched entry. | `src/tack_layout.hpp` |
| Code anchors are per build (`kAnchorSets`): same byte runs, reference RVAs `0x279D070/0x27B1270/0x27B2650/0x27B7680`, installed RVAs `0x279D4B0/0x27B1690/0x27B2A70/0x27B7AA0` (byte-verified). The locator is no longer one of the fixed anchors. | `src/tack_layout.hpp` |
| Locator is a shape check (`kLocators`): `4C 8B C1 48 8B 0D` + disp32 that resolves to an in-image slot. Reference entry `verified`; installed candidate `0x26E78C0` is marked `verified = false` and reported `[UNVERIFIED candidate]`. | `src/tack_layout.hpp`, `src/tack_engine.cpp` |
| Layered identity replaces the vtable-only gate: pointer non-null always; `[mgr+0xA4] == 0x2000`, `[mgr+0xE4] == 0x2000`, `[mgr+0x393C] == 0x2000*0xD0` only when `identity::kRequireLayoutInvariants` is true (currently false, pending T2); the vtable slot is consulted only for builds that have a verified entry. | `src/tack_engine.*`, `src/plugin.cpp` |
| Unknown builds are still rejected as `build_mismatch`; the matched build label and non-fatal notes (unverified locator, missing vtable anchor) are logged. | `src/tack_engine.cpp`, `src/plugin.cpp` |

Verification: **`234 checks, 0 failures`**, exit 0
(`clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src src/tack_config.cpp src/tack_engine.cpp tests/test_engine.cpp`).
`src/plugin.cpp` compiles against the real loader headers (`-c`, exit 0, no warnings).

Values still to be filled by T1/T2 (no code change needed beyond the marked constants):

1. installed build manager **global pointer RVA** — `manager::kGlobalPointerRva` is still the reference `0x4A47040`; the locator candidate implies `0x4A4E0B0`, which is unverified and deliberately unused;
2. installed build **vtable slot + target** — add a `kPointerAnchors` entry with `verified = true`;
3. confirmation of the `0xA4` / `0xE4` / `0x393C` field semantics — then set `identity::kRequireLayoutInvariants = true`, and flip `verified` on the installed `kLocators` entry once the candidate is confirmed.

Checks relaxed/updated rather than deleted: "one result per anchor" is now per build (4, plus 1 only where a verified vtable anchor exists); the single-byte corruption sweep runs over both builds' anchor sets; timestamp/size drift and vtable drift are applied to the build that owns them (the installed build has no vtable anchor yet); the synthetic image helper is per build, the installed image (~1 GiB) is built once and every mutating test restores the bytes it touched, with a final re-verify of both cached images.
