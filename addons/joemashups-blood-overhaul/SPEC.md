# SPEC — `joemashups-blood-overhaul` (delta only)

Written 2026-11-09 from static evidence. Scope is **the difference** from
`bloodoverhaul-0-15-0-test`; the capability, hook set, field map and shader pipeline are
that item's `SPEC.md` and are not re-derived here. Evidence:
`.local/addons-analysis/joemashups-blood-overhaul/`.

Subject: `BloodOverhaul.asi` 0.15.0 (2,092,544 B) → `JoeMashupsBlood.asi` 0.15.1
(2,093,056 B, `548EE419…3EEE04`).

---

## Part A — Binary delta

### A.1 Shape `observed`

| | 0.15.0 | 0.15.1 |
|---|---:|---:|
| File | 2,092,544 | 2,093,056 (+512) |
| `.text` | 392,704 | 393,216 (+512) |
| `.rdata` | 1,681,920 | 1,681,920 |
| `.data` / `.pdata` / `.reloc` | 1,024 / 10,752 / 4,608 | same |
| `.tls` | 512 | 512 (byte-identical) |
| Sections | 6, same names/order | same |
| Entry RVA | `0x12E0` | `0x12E0` |
| Export | `dxhook_start` `0x7CB0` | `dxhook_start` `0x7EF0` |
| Import DLLs | 13 | 13, same set |
| `.pdata` functions | 865 | 865 |

`.rdata`, `.data`, `.pdata` and `.reloc` are the same size but not the same bytes: the
512-byte insertion shifts every later address, so stored RVAs and RIP-relative
displacements are rewritten throughout. That is a relayout, not a content change —
confirmed by the `.pdata` analysis below, which is invariant under the shift.

### A.2 Changed code units `observed`

Function extents from `.pdata`; **size** is shift-invariant, so a size change is a real
code change. Eight of 865 functions changed:

| # | 0.15.0 RVA | size | 0.15.1 RVA | size | Δ | attribution |
|---:|---|---:|---|---:|---:|---|
| 3 | `0x1400` | 254 | `0x1400` | 501 | **+247** | single-instance guard (A.3) |
| 5 | `0x15A0` | 8,590 | `0x16A0` | 8,638 | +48 | INI reader: stem-derived paths |
| 9 | `0x45B0` | 267 | `0x46E0` | 279 | +12 | stem-derived log names |
| 10 | `0x46C0` | 2,595 | `0x4800` | 2,619 | +24 | stem-derived log names |
| 11 | `0x50F0` | 2,057 | `0x5240` | 2,073 | +16 | stem-derived log names |
| 16 | `0x67C0` | 2,501 | `0x6920` | 2,725 | +224 | DX-side init / report (module 0.12) |
| 26 | `0x7CB0` | 5,808 | `0x7EF0` | 5,856 | +48 | `dxhook_start` (module 0.12) |
| 32 | `0xA030` | 6,625 | `0xA2A0` | 6,637 | +12 | shader/heap path plumbing |

Cumulative shift reaches 624 bytes by the end of `.text`; the remaining 112 bytes of the
512-byte section growth are alignment padding.

**No function was added and none was removed.** The release is a patch to existing units.

### A.3 The single-instance guard `observed`

0.15.1 imports exactly three functions 0.15.0 does not, and removes none:

`CreateMutexA`, `GetCurrentProcessId`, `_stricmp`

Cross-referencing the import address table from `.text` puts every one of those first-use
sites inside function `0x1400` — the unit that grew by 247 bytes (`0x150C`
`GetCurrentProcessId`, `0x1535` `CreateMutexA`, `0x1540` `GetLastError`, `0x1573`
`_stricmp`). The shape is a standard named-mutex election: build a per-process name, create
the mutex, treat "already exists" from `GetLastError` as "another copy is live", and stop.
The `_stricmp` use matches the accompanying messages, which name the legacy module
explicitly and tell the user which file to delete.

Its user-visible strings (0.15.1 only):

```
Another copy of JoeMashups Blood Overhaul is already running - this copy (%s.asi) stays off. Keep only one.
The old BloodOverhaul.asi is also in the Plugins folder - this copy stays off. Delete BloodOverhaul.asi.
```

### A.4 Stem-parameterised file names `observed`

0.15.0 hardcodes its file names (`BloodOverhaul` appears 16× in the image). 0.15.1 carries
format patterns instead — `%s.ini` (2), `%s.log` (1), `%s_dx.log` (3),
`%s_gearstains.dds` (1), `%s_shaders` (2), `%s.asi` (1) — and only five literal
`BloodOverhaul` occurrences, all of them in the legacy-name warnings. `JoeMashupsBlood`
appears 4× and `JoeMashups` 8× (banners, author credit).

Consequence: **the release can be installed under either file name**, and every derived
path (INI, log, DX log, texture, shader folder, dump folder) follows the module stem. That
is why the artefact could be renamed from `BloodOverhaul.*` to `JoeMashupsBlood.*` without
any other file changing.

### A.5 Version identity `observed`

| | 0.15.0 | 0.15.1 |
|---|---|---|
| Main banner | `BloodOverhaul 0.15.0 (update-proof game addresses…)` | `JoeMashups Blood Overhaul 0.15.1 by JoeMashups (%s) loaded, exe base %p` |
| DX banner | `==== BloodOverhaul DX module 0.11 ====` | `==== JoeMashups Blood Overhaul - DX module 0.12 ====` |
| String sets | 5 prose strings unique to 0.15.1, 3 unique to 0.15.0, Jaccard 0.975 | |

### A.6 What did **not** change `observed`

| Invariant | 0.15.0 | 0.15.1 |
|---|---|---|
| Known-build VAs of the five anchor groups (`0x04A4DB90`, `0x0426D310`, `0x04D0A6C0`, `0x04D0A6D4`, `0x04A38590`) | 1 occurrence each | 1 occurrence each |
| Build TimeDateStamp constant `0x6AB5B298` | 3 occurrences | 3 occurrences |
| Blood field window markers (`0x15C`, `0x38` decal stride, `0x528` bleed table) | present | present, same multiplicities |
| Export set | `dxhook_start` only | `dxhook_start` only |
| Import DLL set | 13 DLLs | 13 DLLs |

So the hook set, the anchor/signature table, the 25-field blood writer and the shader-heap
patch are **unchanged**. The sibling's recorded finding still holds verbatim: the installed
game build is `0x6AD18546`, which is not the baked known build, so the pattern path is the
one that actually runs — and that path is byte-for-byte the same in both releases.

---

## Part B — Config delta (`JoeMashupsBlood.ini`)

| | 0.15.0 | 0.15.1 |
|---|---:|---:|
| Bytes | 7,912 | 8,089 (**+177**) |
| Lines | 211 | 211 |
| Comment lines | 73 | 73 |
| Sections | 15 | 15, same names |
| Keys | **99** | **99**, identical set |
| Changed values | — | **0** |
| Encoding | UTF-8, no BOM, LF-only | same |

**The whole 177-byte difference is comment text.** Key-by-key diff: 0 added, 0 removed,
0 changed. Line diff: 6 hunks, all `;` lines:

1. Header rewritten: product renamed (`JoeMashups Blood Overhaul … by JoeMashups`), and the
   "never touches code or read-only memory" claim reworded to describe the actual
   behaviour (heap data + its own shaders swapped by pointer, self-recovery after a game
   update, per-feature fail-off), with `JoeMashupsBlood.log` named.
2. Numpad help: Numpad 7 now documented as reloading only `[Floor]`/`[Face]` ("everything
   else reloads by itself"); Numpad 8 writes to `JoeMashupsBlood.log`; the
   **Numpad 9 = shader scan** line is removed here (it moved under `[Debug] DevTools=1`).
3. Two log-name references updated.
4. `[Normals]` comment: shader folder renamed `JoeMashupsBlood_shaders`; the "OFF" rationale
   now says the relief comes from the plugin's own baked head/body shaders rather than
   naming `BloodOverhaul_cak`.
5. `[Scan]` comment: the shader scan is now described as a developer feature behind
   `[Debug] DevTools=1`, writing `JoeMashupsBlood_Dump\shaders`.
6. `[Stains]` comment: texture renamed `JoeMashupsBlood_gearstains.dds`.
7. `[Debug]` comment: capture/finder/dump file names renamed.

Behavioural reading of the comments (not of defaults): `[Normals] Enabled=0` and
`[Debug] DevTools=0` are unchanged, so the *shipped* configuration is identical; the
comments only align with the stem-derived names and with the scan-during-DevTools gating
that 0.15.0 already implemented.

---

## Part C — Asset delta

| Asset | 0.15.0 | 0.15.1 | Verdict |
|---|---|---|---|
| Gear-stain texture (22,369,768 B) | `9CBA2A3F…FF5099` | `9CBA2A3F…FF5099` | **byte-identical** |
| Content pack CAK (517,576 B) | `098B4C14…46C969` | `098B4C14…46C969` | **byte-identical** |

Both files were already specified by the sibling item (CAK: four payloads, three `.ysh`
shader containers plus an empty `_textures.tdb`; DDS: the stage-1/2/3 stain atlas). Since
the bytes are identical, nothing further is required: 0.15.1 ships the same content pack.

---

## Part D — Verdict and consequences

**Same product, patch release.** 0.15.1 = 0.15.0 + single-instance guard + module-stem
naming + DX module banner 0.11 → 0.12. No change to the hook set, anchors, field map,
shader pipeline, INI surface or assets.

Therefore: **integrate-existing**. The sibling item's `SPEC.md`, `anchors/blood-2k26.json`
and `src/blood_{config,plan,anchor}.*` stand unchanged and cover this artefact.

Two things this item adds that the sibling did not record:

1. **Deployment rule.** A game folder must contain **one** blood-overhaul build. 0.15.1
   enforces this itself (mutex + legacy-name check), but the behaviour is "one copy silently
   stays off", which reads as a broken install. Aurora's mod manager should detect and
   report the duplicate instead of relying on the plugin's own guard.
2. **Stem-derived file names.** Any planner must resolve `<stem>.ini`, `<stem>_dx.log`,
   `<stem>_gearstains.dds` and `<stem>_shaders` from the installed `.asi` name rather than
   assuming `BloodOverhaul*`. `blood_config` is unaffected (it is schema-driven and takes a
   path), but a future installer/packager is not.

### Failure modes

| Condition | Behaviour |
|---|---|
| Two builds installed (e.g. `BloodOverhaul.asi` + `JoeMashupsBlood.asi`) | second one initialises, sees the mutex/legacy module, logs and stays off; the game is untouched by it |
| Renamed `.asi` (any stem) | works; INI/log/texture/shaders follow the new stem — but an existing `<old stem>.ini` is then ignored (defaults load) |
| Mismatched game build | unchanged from 0.15.0: stays inert, per-feature fail-off, pattern search after a 15 s wait |
| `[Normals] Enabled=1` with no `%s_shaders` folder | unchanged: falls back to the game's shaders and says so in the log |
