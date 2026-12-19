# PROVENANCE — `bloodoverhaul-0-15-0-test`

**Worker:** W3 · **Date:** 2026-11-09 (America/New_York)

## 1. Inputs read (read-only, hashed before use)

| File | Bytes | SHA-256 | How it was used |
|---|---:|---|---|
| `Plugins\BloodOverhaul.asi` | 2,092,544 | `078DA45772B96391C0CEB789E2D0AD58B4BAC39F237AADAE0BEBB12BD08B808D` | `pefile` facts, Capstone reference-site disassembly, Ghidra 12.2 headless decompilation (900 functions), static dump of its `.rdata` descriptor tables |
| `Plugins\BloodOverhaul.ini` | 7,912 | `1E5A3B2724E21B7E2B35B437ACC13ED016ACBE51A8F4EEB5DFBC5A0B29275DDB` | read as configuration evidence; parsed by our test binary (read-only) |
| `Plugins\BloodOverhaul_gearstains.dds` | 22,369,768 | `9CBA2A3FCE1DEDDAB36E2DD78A755F086EA82240D7815ADE866792CFA8FF5099` | **never opened or copied**; only the *binding and constraints* were read from the plugin's loader |
| `mods\blood.cak` | 517,576 | `098B4C14392E7B001CA4AA9B5CA79E397CA808E49660E75FBFDD2507D146C969` | catalogued with `cak-foundry/electron/cak-reader.js`, extracted read-only into the evidence folder, payload headers inspected |
| `README.txt` | 3,239 | `413661D653EEF7418FC964430BBD23E1DA6CABCBC6754B8A7C59A63DECEC22D9` | author's feature description, used to cross-check the code |

Nothing under `D:\Addons-Torip\decompile` was written, moved, renamed or deleted. No binary or
asset from the input set is present anywhere under `addons/`.

The installed game image `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` was **read**
(no write) to check the anchor signatures and the build stamp. It is the owner's game install,
not an input from the addon set.

## 2. What was learned (and where it went)

* **Behaviour** — two modules in one image (data worker + D3D12 observer), five game-image
  anchors, 25 simulation fields at `+0x15C..+0x200`, an 18-of-25 plausibility gate, RW-private-heap
  guarded writes, bleed-chance percentage tables, decal colour array with `0x38`-byte entries,
  12 device vtable hooks, `GetDesc` wrap for private shader-visible heap slots, hash+size matched
  shader substitution. → `SPEC.md` §2–§6.
* **Configuration** — the full key surface with types, defaults and the split between the
  table-driven 75-key DX schema and the hand-written core reads; the keys that are read but have
  no effect; the closed set of 25 `Set_`/`Mult_` ids. → `SPEC.md` §7, modelled in
  `src/blood_config.cpp`.
* **Asset chain** — filename-adjacent DDS load with a strict constraint set, empty `_textures.tdb`,
  three `.ysh` shader containers in the CAK. → `SPEC.md` §8–§9, `validate_gearstain_dds`.
* **Anchors** — 5 groups / 19 signatures, RIP-relative resolution, agree-or-reject, in-image
  requirement; and the measured fact that the baked RVA table no longer matches the installed
  build. → `SPEC.md` §3, `src/blood_anchor.cpp`, `anchors/blood-2k26.json`.

## 3. What was written

Original C++20 by us: `src/blood_config.*`, `src/blood_plan.*`, `src/blood_anchor.*`,
`tests/test_core.cpp`. Every table in them (schema defaults, ranges, the 25 offsets, the vanilla
values and tolerances, the anchor signatures) is **data measured from the binary or the game
image**, transcribed into our own structure; no function body, comment block, identifier or
string resource was copied.

Section and key names (`[GearBlood] Strength`, `Set_1AC`, …) are the mod's published
user-facing configuration surface. Any tool that reads this INI must use those names; they are
interface identifiers, not creative content.

## 4. Anchor signatures — explicit note

`anchors/blood-2k26.json` holds 19 hex byte signatures. Each was verified to match the installed
`WWE2K26_x64.exe` exactly once and to resolve to a game-image address (SPEC §3.4), so they
describe **game code/data**, not the reference plugin. They were nevertheless recovered from the
reference's signature table, and `REPORT.md` §7 asks the lead to decide whether to keep them or
regenerate them from the game image. Either choice leaves the implementation and tests unchanged.

## 5. What was deliberately not copied or reproduced

* No `.asi`, `.cak`, `.dds`, `.ini` copy anywhere in the repo (binaries stay excluded by rule).
* No decompiled function body, no pseudo-C, no symbol names from the reference in `src/`.
* No log strings, warning strings, shader blobs or embedded DXBC/DXIL.
* No icon, translation or README text.
* The reference's habit of **writing missing defaults back into the user's INI** was not
  reproduced; our model never writes to the file it reads.

Evidence that no reference literal leaked into our code: a search of `src/` and `tests/` for the
reference's distinctive implementation strings (`BloodDump`, `gearstains`, `mod_menu.dlp`,
`yCh_`, `BloodOverhaul_shaders`, `DX module`) returns **no hits**. What the search does still
find, and why it is not "copied content":

* **INI section/key names** (`PatternCheck`, `Set_…`, `[GearBlood] Strength`, …) — the mod's
  published configuration interface. A tool that reads this file must use those names.
* **Four anchor labels** (`EnvBlood manager`, `EnvBlood vtable`, `decal table`, `decal count`,
  `game data`) — descriptive names for the five game globals, used in our diagnostics and tests.
  `EnvBlood` is the game's own system name, not an invented string.
* **`DX module`** in one header comment — a description of which half of the image a key belongs
  to.

The reference's default `[Scan] Keywords` list (a verbatim string in its `.rdata`) is **not**
reproduced: our schema declares the key with an empty default and documents the reference's list
in `SPEC.md` §7.1 instead.

## 6. Authorship / scope statement

The reference is a free community cosmetic mod. Nothing in it bypasses payment, DRM, entitlement
or anti-cheat: it writes simulation values into the game's own heap objects and substitutes
shader code. Interoperability research was therefore in scope, and the deliverable is our own
model of the behaviour and formats — not a re-host, wrapper or recompilation of their binary.

## 7. Evidence folder

`.local/addons-analysis/bloodoverhaul-0-15-0-test/` (not committed): `export/` (Ghidra
`decompiled.c`, `functions.txt`, `strings.txt`), `blood-cak-extract/` (the four CAK payloads,
extracted read-only for inspection), `verify_anchors.py` + output, `build/test_core.exe`, and the
small one-off probe scripts used to dump the tables (`pefacts.py`, `deltable.py`, `pattable.py`,
`fieldtable.py`, `floats.py`, `vt.py`, `caklist.js`, `cakx.js`).
