# REPORT — `joemashups-blood-overhaul`

Decision: **integrate-existing** (pointer to `bloodoverhaul-0-15-0-test`), delta specified.
Owner W5, 2026-11-09. Tier T1. No new implementation code: the delta proves none is needed.

## 1. Verdict in one paragraph

`JoeMashupsBlood.asi` 0.15.1 is the same product as `BloodOverhaul.asi` 0.15.0, rebuilt the
next day (2026-10-27 → 2026-10-28) as a **patch release**: +512 bytes of `.text` containing a
single-instance guard and stem-derived file names, a DX-module banner bump 0.11 → 0.12, and
a rebrand to the author's name. The hook set, the 19 anchor signatures, the known-build
constant, the 25-field blood writer, the shader-heap patch, the INI surface and both content
files are unchanged. Nothing in the sibling spec needs revising.

## 2. The three deltas

### 2.1 Binary — `+512 B`, 8 of 865 functions touched

| | 0.15.0 | 0.15.1 |
|---|---:|---:|
| File | 2,092,544 | 2,093,056 |
| `.text` | 392,704 | 393,216 |
| every other section | — | same size, `.tls` byte-identical |
| `.pdata` functions | 865 | 865 (none added, none removed) |
| Exports | `dxhook_start` `0x7CB0` | `dxhook_start` `0x7EF0` |

Function-size deltas (shift-invariant): `+247` at `0x1400`, `+48` at `0x15A0`, `+12` at
`0x45B0`, `+24` at `0x46C0`, `+16` at `0x50F0`, `+224` at `0x67C0`, `+48` at `dxhook_start`,
`+12` at `0xA030`. Three imports added and none removed — `CreateMutexA`,
`GetCurrentProcessId`, `_stricmp` — and every first-use site of all three is inside the
`+247` unit. That unit is the guard; the rest is name plumbing.

Unchanged and verified by presence counts in both images: the five known-build anchor VAs
(1 occurrence each), the build TimeDateStamp `0x6AB5B298` (3 each), the decal stride `0x38`,
the blood field window start `0x15C`, the bleed-table offset `0x528`.

**Functional reading:** the guard elects one copy per process and names the legacy module;
the stem change makes the release installable under any file name. Neither alters what the
plugin does to the game.

### 2.2 Config — `+177 B`, comments only

7,912 → 8,089 bytes; 211 lines both; 15 sections both; **99 keys both, zero added, zero
removed, zero value changes**. The six changed line groups are all `;` comment text:
the rebranded header, the Numpad help (Numpad 9 shader-scan line removed, folded into
`[Debug] DevTools=1`), two log-name references, and the `[Normals]`/`[Scan]`/`[Stains]`/
`[Debug]` comments updated to the `JoeMashupsBlood_*` names. Defaults are untouched:
`[Normals] Enabled=0`, `[Debug] DevTools=0`.

### 2.3 Assets — identical

| Asset | SHA-256 | 0.15.0 vs 0.15.1 |
|---|---|---|
| `*_gearstains.dds` (22,369,768 B) | `9CBA2A3F…FF5099` | identical |
| `*Blood.cak` (517,576 B) | `098B4C14…46C969` | identical |

No further work: the sibling item's CAK payload table and DDS validator apply verbatim.

## 3. Why no implementation

The brief for this item is a delta question. Measured answer: the only behavioural
difference is a mutual-exclusion guard whose effect is "the second copy does nothing". That
is not a capability to reimplement — it is a **deployment rule** for Aurora's mod manager,
recorded in `SPEC.md` Part D. Reusing `blood_config` / `blood_plan` is safe because
`blood_config` is schema-driven (section/key pairs, caller-supplied path) and never assumes
a file name; the stem naming is a packager concern only.

No module was duplicated, no `src/` tree was created, and no sibling file was modified or
copied.

## 4. Tests

Command (from `addons/joemashups-blood-overhaul`, inputs via `AURORA_ADDONS_INPUT`):

```
node --test "tests/*.test.js"
```

Result: **8 pass, 0 fail** (Node 24.18.0), with `AURORA_ADDONS_INPUT=D:\Addons-Torip\decompile`.
The suite encodes the delta itself, so it fails if either input is replaced by a different
build:

1. `iniKeys` helper (comments, sections, spacing) — pure.
2. `.text` differs by exactly +512 B; every other section same size; `.tls` byte-identical.
3. Imports: exactly `CreateMutexA`, `GetCurrentProcessId`, `_stricmp` added, none removed;
   same 13-DLL import set.
4. Both images have exactly 865 `.pdata` functions.
5. All five known-build anchor VAs present in both; `0x6AB5B298` exactly 3× in both.
6. Stem patterns (`%s.ini`, `%s.log`, `%s_dx.log`, `%s_gearstains.dds`, `%s_shaders`) exist
   only in 0.15.1; version strings `0.15.0`/`0.15.1` and `DX module 0.11`/`0.12` as expected.
7. INI: 7,912 / 8,089 bytes, 99 identical keys, zero value changes, comments grew.
8. CAK and DDS hashes equal across releases and equal to the recorded constants.

The PE reader is required read-only from `addons/directorhub-2-0/src/build-delta.js`
(same worker, previous item) rather than duplicated; a path move breaks the suite loudly,
which is intended.

With `AURORA_ADDONS_INPUT` unset the seven external-file tests skip cleanly and the one pure
test still runs.

## 5. Verification

- `addons/_tools/verify-cleanroom.mjs addons/joemashups-blood-overhaul` — clean.
- No `.dll/.dlp/.asi/.exe/.cak/.dds/.zip/.rar` anywhere in this folder; no INI text copied.
- No writes to the input tree, the game, `mods`, `sound`, the CAK slot, `WORK-QUEUE.json`,
  `addons/README.md`, `addons/_tools/**`, `docs/private/**`, `animation/tools/**`, or any
  other addon folder. Sibling files were read only.

## 6. Gaps

- The DX-module `0.11 → 0.12` change is only partly attributed: `dxhook_start` (+48),
  `0x67C0` (+224) and `0xA030` (+12) changed, but without decompiling both DX units the
  split between banner/report plumbing and real code is inferred from size and neighbouring
  strings, not proven line by line. Nothing in the artefacts' visible behaviour depends on
  it, and the shader/CAK content is identical.
- The mutex name itself was not recovered (no `Global\` literal; the name is built at
  runtime). The election logic is established by the call order and the two messages, not by
  reading the name.
- No runtime verification of any kind, by design: this item is a static delta.

## 7. Lead hand-off

1. Mark `joemashups-blood-overhaul` **done / integrate-existing** with a pointer to
   `bloodoverhaul-0-15-0-test` (spec, anchors, source) and to this `SPEC.md` Part D for the
   two new facts.
2. If the mod manager ever gains a duplicate-package check, `SPEC.md` Part D.1 is the rule:
   one blood-overhaul build per game folder, and same-stem requirement for `<stem>.ini` and
   `<stem>_gearstains.dds`.
3. Keep the sibling anchors file as-is; the delta confirms it applies to both builds.

**Next step (owner):** none needed for this item.
