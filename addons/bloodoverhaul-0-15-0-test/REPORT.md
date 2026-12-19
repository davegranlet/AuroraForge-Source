# REPORT — `bloodoverhaul-0-15-0-test`

**Decision: `implement` (offline slice) + `specified, not implemented` (live hook path).**
**Worker:** W3 · **Date:** 2026-11-09 (America/New_York)
**Scope delivered:** the whole config/rules surface (103 schema keys + the 25 dynamic
field-key pairs), the 25-field apply plan with the reference's plausibility gate, the
bleed-chance and gear-stain rules, the DDS atlas gate, and a generic code-pattern anchor
matcher with agree-on-one / in-image / fail-closed semantics — all offline-tested.
**Scope not delivered:** the D3D12 hook set, private descriptor-heap growth, shader
substitution and `.ysh` handling. Each needs a running device or a separate format item; see §6.

---

## 1. What the plugin is, in one paragraph

2,092,544-byte `.asi` with one export (`dxhook_start`) and no `d3d12`/`dxgi`/MinHook imports.
A `DllMain` worker resolves five **game-image anchors** (by baked RVA when
`PE.TimeDateStamp == 0x6AB5B298`, otherwise by 19 code signatures), then every 500 ms writes
**25 blood-simulation floats** into the game's `EnvBlood` manager at `+0x15C..+0x200` after
checking that at least 18 of the 25 still look like the game's values. A second module creates
its **own D3D12 device**, swaps **12 device vtable entries**, wraps `GetDesc` to enlarge the
shader-visible heap, and substitutes character shader bytecode copies in RW heap (matching
16-byte shader hash + size). `mods\blood.cak` supplies replacement `yCh_{gear,head,skin}.ysh`
containers; `BloodOverhaul_gearstains.dds` is loaded **by filename** from the plugin folder and
uploaded as the gear splatter atlas.

## 2. What was built

```
addons/bloodoverhaul-0-15-0-test/
  RECON.md                     files, hashes, PE facts, CAK catalog, capability table
  SPEC.md                      behaviour, anchors, 25 fields, 103-key schema, atlas chain
  REPORT.md                    this file
  PROVENANCE.md                sources read, what was learned, nothing copied
  anchors/blood-2k26.json      5 groups / 19 signatures (game-image facts; see §7)
  src/
    blood_config.hpp/.cpp      INI schema + parser + clamps + DDS atlas gate
    blood_plan.hpp/.cpp        25-field plan, plausibility gate, bleed chance, gear rules
    blood_anchor.hpp/.cpp      pattern compile, scan, RIP-relative resolve, agree-on-one
  tests/test_core.cpp          150 checks, no external files
```

Deliberate design choices that differ from the reference, all in the safer direction:

| Area | Reference | Ours |
|---|---|---|
| INI values | `atof`/`GetPrivateProfileInt`, no range checks | explicit per-key range + flag semantics, clamped values reported |
| Unknown keys | silently ignored | reported (`unknown_keys`) |
| Duplicate keys | first wins (Win32 behaviour) | same, asserted by test |
| Missing DX keys | **rewritten into the user's INI** | never write to the user's file |
| Anchor result | agree-or-reject, in-image check | same, plus the list of *every* target seen so a disagreement is diagnosable |
| Write path | `VirtualQuery` + read-back per field | plan is a value object; no writes here |
| Atlas | accepts a DDS without reporting why it failed | `DdsCheck` carries a stable reason string |

## 3. Test command and result

```
clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
        src/blood_config.cpp src/blood_plan.cpp src/blood_anchor.cpp tests/test_core.cpp ^
        -o .local\addons-analysis\bloodoverhaul-0-15-0-test\build\test_core.exe
& .local\addons-analysis\bloodoverhaul-0-15-0-test\build\test_core.exe ^
        'D:\Addons-Torip\decompile\BloodOverhaul_0.15.0_test\BloodOverhaul 0.15.0\Plugins\BloodOverhaul.ini'
```

**Result: `150 checks, 0 failures`, exit 0.** Build artifact SHA-256
`616630C485E672C9A5E662C5652C94516A362B6F4C6176268E45BDD9CCD998CA`.
Against the shipped INI: `97 values, 2 strings, 0 unknown, 0 clamped, 0 bad, 6 missing` — the
schema covers the entire documented configuration surface; the six absent keys are
`Face/DecalMult_2C|30|34` (read by the plugin, absent from the shipped file) and
`DX/Enabled`, `DX/HeapExtra`, `Debug/PatternCheck` (defaults apply).

Coverage:

| Area | Assertions |
|---|---|
| INI | section/comment/CRLF handling, empty = default, first-duplicate-wins, unknown reported, bad numbers rejected (unlike `atof`), flags normalised, clamps |
| dynamic keys | `Set_<id>`/`Mult_<id>` accepted only for the 25 real ids, `Set_9FF` reported as unknown |
| DDS gate | valid 64²/7-mip atlas, bad magic, non-DX10, wrong DXGI format, wrong dimension, 15 mips, <4 px, >8192 px, >96 MiB, truncated file, null buffer |
| floor plan | 25/25 plausible → 25 writes; `SpreadTime`/`FlowSpeed`/`PoolSize`/`EdgeRed` special cases; `Mult_*` composition; `Set_*` precedence; `MaxSplatterRadius` cap; unchanged value → no store; all-zero baseline refused; 17/25 refused, 18/25 accepted; unread field skipped |
| bleed chance | scaling, rounding, cap, sub-1 → 0 |
| gear rules | `StartAt` gate, `WaitForMatBlood` gate, `MinAmount`, faint→full curve, `OnlyBloodiest` hard gate and soft band, bloodiest == 0 case |
| anchors | compile/validate, wildcard handling, two patterns agreeing, disagreeing group rejected with both targets, out-of-image rejected, duplicate site rejected, absent signature, range clamping, empty buffer |

## 4. Verified statically (evidence in `.local/addons-analysis/bloodoverhaul-0-15-0-test/`)

* Both binaries hashed; PE facts, imports, the single export, 865 `.pdata` functions, section
  layout (including the ~1.5 MB of embedded DXBC/DXIL).
* The `.rdata` descriptor tables: 25-entry floor field table (`id`, name pointer), 75-entry DX
  config table (`section`, `key`, slot, default), 19-entry signature table
  (`group`, `disp32 offset`, pattern pointer), and the 25×2 plausibility constants
  (`vanilla`, `tolerance = 1 %`).
* The config loaders (`GetPrivateProfile*` sites), including the 75-key table walk that writes
  missing defaults back into the INI.
* The floor writer: capture, gate at 18/25, per-field multipliers, `Set_` override, RW-private-heap
  check, write-if-changed.
* The DDS loader: path construction, size/magic/format/dimension/mip checks, upload path.
* The CAK: 4 payloads catalogued, extracted read-only, `_textures.tdb` parsed with the repo's
  `tdb.js` (v6, 0 entries), `.ysh` technique-name list compared with the game's.
* **The installed game image** (1,027,510,048 B): `TimeDateStamp 0x6AD18546` (≠ the baked
  `0x6AB5B298`); all 19 signatures match exactly once and resolve as tabulated in SPEC §3.4.

## 5. Findings that change the picture

1. **The baked "known build" table is stale.** On the installed exe every anchor moved
   (`+0x6630`, `+0x6440`, `+0x6780`, `+0x6780`, `-0x83C180`), so the plugin is running on its
   pattern fallback, not on its fast path. Any Aurora capability that stores only RVAs would be
   broken today; storing the signature set is the durable option.
2. **Two decal groups disagree on this build.** A second decal-table/count pair exists
   `0x842800` below the primary one, and one signature in each decal group resolves to it. Under
   the reference's own strict rule both decal anchors are discarded → the face-blood colour tweak
   should be off on this build. Our matcher reproduces this and reports both targets.
3. **`[Gear] Enabled` is not gear blood.** It gates only the experimental heap material-table
   scan; gear blood is `[GearBlood] Enabled`.
4. **`Set_%X`/`Mult_%X` is a closed set of 25 ids**, not an open address-editing surface.
5. **`[Face] DecalMult_2C/30/34` are read but undocumented** in the shipped INI; they multiply the
   decal definition colours at `+0x2C/+0x30/+0x34`, exactly where their names come from.
6. **The atlas has no hash or material binding** — it is a filename-adjacent load with a strict
   DDS constraint set, so a user-supplied atlas is a supported path and no author asset is needed.
7. **The CAK is shader-only.** `_textures.tdb` is empty, so the archive overrides three character
   shader containers and nothing else; the `.asi` is the parameter/behaviour side. Neither is
   useful alone for the full feature.

## 6. Gaps (explicit, not hidden)

* **G1 — live hook path not implemented.** The 12 device vtable slots, `GetDesc` wrap, heap
  growth, command-list hooks, shader substitution and the lazy texture upload are specified
  (SPEC §3.1, §8) but need a running D3D12 device. No game launch is permitted, and a synthetic
  device would not prove anything about the game's pipeline.
* **G2 — `[Floor] NoFade` data-side effect unresolved.** The `0x1B4` branch computes the same
  value on both paths; the visible NoFade effect is shader-side. Not guessed.
* **G3 — gear-stain curve is documented-shape, not shader-parity.** `FaintStart`/`FullAt`/
  `StartAt`/`OnlyBloodiest` are implemented as the INI describes them; no claim of pixel equality.
* **G4 — `.ysh` reader/writer not built.** Out of scope for a 2-hour item; the payloads were
  identified and measured only.
* **G5 — device slot→method mapping** not established (stub table located, indices not paired).
* **G6 — no runtime evidence.** No claim about visual result, stability or frame cost.

## 7. Lead decision required

`anchors/blood-2k26.json` contains the 19 signatures. They are **facts about the game image**
(verified: each matches the installed `WWE2K26_x64.exe` exactly once), not the reference's code,
but they were recovered *from* the reference's signature table. Two options:

* keep them as the shipped signature set (they are the only reason the matcher is useful today), or
* regenerate them independently from the game image (`AURORA_2K26_EXTRACT` / the install) and
  replace the file — the matcher and tests are unchanged either way.

Either way the cleanroom statement in `PROVENANCE.md` holds: no code, string resource, asset or
icon from the reference is present; the JSON holds hex bytes that describe the game.

## 8. Integration note for the 3-Series (proposed, not applied)

1. `src/blood_*` compiles standalone (C++20, no dependencies). Drop it under the 3-Series
   format/tooling layer as `blood/` and expose two operations:
   * **Validate blood config** — parse an INI, list unknown/clamped/bad/missing keys, run
     `plan_floor` against a captured baseline and show the resulting 25 values and the gate
     verdict. This is the useful user-facing capability today (no game launch needed to explain
     "why did my setting do nothing").
   * **Check gear atlas** — `validate_gearstain_dds` on a user file, reporting the exact
     constraint that failed, plus width/height/mips/format.
2. `blood_anchor` is generic enough to serve every future "update-proof address" plugin: give it
   a signature JSON and a memory range, get per-group resolution plus the disagreement list.
   Consider promoting it to `aurora-formats`/`runtime-signatures` rather than keeping it private
   to this item.
3. Do **not** absorb this into a 2-Series patch — the owner decision of 2026-11-09 makes
   2.2.7 the final 2-Series feature release.

## 9. Files written

| Path | Purpose |
|---|---|
| `addons/bloodoverhaul-0-15-0-test/RECON.md` | recon |
| `addons/bloodoverhaul-0-15-0-test/SPEC.md` | behaviour/format spec |
| `addons/bloodoverhaul-0-15-0-test/REPORT.md` | this report |
| `addons/bloodoverhaul-0-15-0-test/PROVENANCE.md` | provenance |
| `addons/bloodoverhaul-0-15-0-test/anchors/blood-2k26.json` | signature set |
| `.../src/blood_config.hpp`, `blood_config.cpp` | schema, parser, DDS gate |
| `.../src/blood_plan.hpp`, `blood_plan.cpp` | floor plan, bleed chance, gear rules |
| `.../src/blood_anchor.hpp`, `blood_anchor.cpp` | anchor matcher |
| `.../tests/test_core.cpp` | 150 offline checks |

Evidence (not committed): `.local/addons-analysis/bloodoverhaul-0-15-0-test/`
(`export/` Ghidra output, `blood-cak-extract/`, `verify_anchors.py`, `build/test_core.exe`,
plus the small probe scripts). No file from the input set exists anywhere under `addons/`.
