# SPEC — `tribute-jiggleforce-v1-2`

Written 2026-11-09 from static evidence (Ghidra 12.2 + `pefile` + `capstone`), before any
implementation. Evidence paths are in `RECON.md` §7. No code, string table or asset from the
reference binary is reproduced here; identifiers are quoted only where they are part of a
configuration ABI a user must type.

---

## Part A — The `.dlp` loader contract (reusable section)

This is the highest-value output of this item and applies to every later `.dlp`/`.plgn` item.

### A.1 What a `.dlp` is

A `.dlp` is **an ordinary Windows PE32+ DLL image with a non-standard file extension**. Measured
here: `MZ`/`PE\0\0`, machine `0x8664`, DLL characteristic set, MSVC CRT, **no CLR directory**, **no
export directory**, no delay imports, standard `.reloc`. Nothing is packed, encrypted or bundled;
the file size equals the image size. `.plgn` is the same thing under a second extension.

Consequences:

- any tool that can read a PE can inspect it (`secure_dcl::inspect_plugin_image` already does);
- `LoadLibrary`-style loading works with the extension unchanged;
- no unpacking, decryption or resource extraction step exists or is needed;
- a `.dlp` may legitimately export **nothing** (this one exports nothing) or a few API symbols
  (`mod_menu.dlp` exports six), so **the presence of exports is not part of the contract**.

### A.2 How the host invokes it

Established facts (each one is checkable in `RECON.md`):

1. Packaging: Tribute's own plug-in manager copies a loose `.dlp` to `<game>\plugins\` together
   with same-stem companion files (`.ini`, `.json`, a same-name folder). Game-side plug-ins have
   **no manifest**: `plugin.json` belongs to Tribute-app plug-ins under `<TRIBUTE>\Plugins\`, a
   different mechanism.
2. The image has **no exports**, so the host cannot resolve a named entry point. The only entry
   the image offers is the standard PE entry point (`0x9624`), i.e. `_DllMainCRTStartup` →
   `DllMain`.
3. `DllMain` is `FUN_180007d20`: on `DLL_PROCESS_ATTACH` it calls `DisableThreadLibraryCalls` and
   `CreateThread(worker)`; on `DLL_PROCESS_DETACH` it sets a stop flag and clears the active flag.
   The worker (`FUN_1800071c0`) does everything else: path resolution, INI read, signature scan,
   private code allocation, object scanning, hotkey loop.
4. The plug-in never calls back into the host and imports no host API. It locates the game module
   itself (`GetModuleHandleW(NULL)` + `GetModuleFileNameW`).

**Therefore the documented contract is: host loads the DLL from `<game>\plugins` (LoadLibrary
semantics); the plug-in behaves as a self-contained background thread started from `DllMain`. No
export, registration call, manifest or initialisation handshake is required or used.**

Caveat, stated as a limitation: the host loader binary was not executed or decompiled for this
item. The conclusion is drawn from the image's own structure (no exports, real `DllMain`, no host
imports), from the packaging rules in Tribute's manager, and from the fact that a plug-in with no
exports cannot be driven through `GetProcAddress`. Tribute may additionally do bookkeeping (for
example enumerating the directory) that is invisible to the plug-in.

### A.3 Supporting details a plug-in writer needs

- **Working directory / paths**: resolve everything from the plug-in's own module path; do not
  assume the process CWD.
- **Config file**: same stem, `.ini`, next to the image; read with `GetPrivateProfileStringW`
  (values are raw, so strip inline comments yourself — see Part B).
- **Logging**: this family optionally allocates a console (`CONOUT$`, `WriteConsoleW`,
  `WriteFile`) rather than writing log files; the shipped "no-log" build never creates a file.
- **`.fptable`**: a reserved, zero-filled `0x100`-byte RW section used by the author's framework
  as a lazy function-pointer cache. Not part of the loader contract, not required, not read by a
  host. Emit no such section in Aurora plug-ins unless a private need appears.
- **Unloading**: treat `DLL_PROCESS_DETACH` as a request to stop, and expect threads to be killed
  without further notice.

### A.4 Where Aurora differs

Aurora's own plug-in ABI (`loaders\Secure-DataCtrlLink-WWE2K26\src\shared\plugin_interface.hpp`)
is an exported `PluginInit(const PluginContext&)` that receives the game module, game directory, a
logger and the active game profile. It is a stricter, explicit contract: no self-location, no
private console, no undocumented threads. Aurora can therefore **consume** a `.dlp` as data
(inventory, signature mining, configuration) but must not adopt it as its own ABI. Anything we
ship is a normal Aurora plug-in implementing `PluginInit`.

---

## Part B — Configuration model

### B.1 Document shape

An INI with `[JiggleForce]`, optional `[Male]`, optional `[Female]`.
Reader rules (measured):

1. `GetPrivateProfileStringW(ini, section, key, buffer, 0x100, path)` — section and key are
   case-insensitive, value buffer is 256 UTF-16 characters.
2. The returned value is truncated at the first `;` or `#` and trimmed of surrounding whitespace.
   (The two-character set `{';','#'}` is stored in `.rdata` and applied with a `find_first_of`
   followed by an erase.)
3. Numeric conversion is strict: the entire remaining token must parse (`strtol`/`strtod` plus an
   end-pointer check). On failure the key is ignored — default for `[JiggleForce]`, inherited
   value for `[Male]`/`[Female]`.
4. `strtol`/`strtod` are called with base `0`, so `Mask=0x1FF` and `Mask=511` are equivalent.

### B.2 Fields

| Field | Storage | Default | Clamp | Notes |
|---|---|---|---|---|
| `Enabled` | u32 | 1 | — | 0 ⇒ do not install anything at all |
| `Mask` | u32 | `0x1FF` | `& 0x1FF` | bit ordering below |
| `Hotkey` | u32 VK + text | `F7` (`0x76`) | — | 0 = disabled |
| `Scale` | f32 | 1.0 | `0..5` | master |
| `GutScale`,`LatScale`,`PecScale`,`QuadScale` | f32 | 1.0 | `0..5` | per area |
| `GutCScale`…`QuadRScale` (9) | f32 | 1.0 | `0..5` | per bone, multiplied on top of the area |
| `MinBlend` | f32 | 0.0 | `0..1` | floor for the forced bone's blend |
| `RequireKnownBuild` | u32 | 0 | — | pin check |
| `LegacyRvas` | u32 | 0 | — | fallback to hard-coded addresses |
| `GenderDetect` | u32 | 1 | — | 0 ⇒ always the shared profile |

Nine bones, fixed order and identities:

| # | Label | Mask bit | Area | Simulated-parameter id | Default gain |
|---|---|---|---|---|---|
| 0 | Gut_C | 0x001 | Gut | 36 (`0x24`) | 9.0 |
| 1 | Gut_L | 0x002 | Gut | 37 (`0x25`) | 7.0 |
| 2 | Gut_R | 0x004 | Gut | 38 (`0x26`) | 7.0 |
| 3 | Lat_L | 0x008 | Lat | 49 (`0x31`) | 5.5 |
| 4 | Lat_R | 0x010 | Lat | 50 (`0x32`) | 5.5 |
| 5 | Pec_L | 0x020 | Pec | 60 (`0x3C`) | 5.5 |
| 6 | Pec_R | 0x040 | Pec | 61 (`0x3D`) | 5.5 |
| 7 | Quad_L | 0x080 | Quad | 62 (`0x3E`) | 10.0 |
| 8 | Quad_R | 0x100 | Quad | 63 (`0x3F`) | 10.0 |

Default gains are the table the reference build writes into a record that was never simulated
(`9, 7, 7, 5.5, 5.5, 5.5, 5.5, 10, 10`).

### B.3 Resolution

```
effective[bone] = clamp(master * area[areaOf(bone)] * perBone[bone], 0, 5)
```

- `[JiggleForce]`: missing key ⇒ 1.0 (or 0.0 for `MinBlend`).
- `[Male]`/`[Female]`: missing key ⇒ the resolved `[JiggleForce]` value, including `MinBlend`.
- The computed value multiplies the bone's **gain**, never its blend.

### B.4 Gender detection

Uses the model's **raw** stored values (before any fill-in or scaling), tolerance ±0.5:

| Result | Condition |
|---|---|
| Female | both pec blends `== 0` **and** Gut_C gain in `12.5 .. 13.5` |
| Male | both pec blends `> 0` **and** Pec_L gain in `5.0 .. 6.0` **and** Pec_R gain in `5.0 .. 6.0` **and** Gut_C gain in `8.5 .. 9.5` |
| Unknown | anything else ⇒ shared profile |

Constant pool, measured: `5.0, 6.0, 8.5, 9.5, 12.5, 13.5, 1000.0, 1.0`.

---

## Part C — Game-side data model (what it drives, and where it lives)

### C.1 The simulated-parameter record

An array of **28-byte (`0x1C`) records**, one per simulated parameter, indexed by the parameter id
above. The array pointer is reached through the character/model object; the accessor guard proves
the layout (`sim.record.getter`, Part D):

```
struct SimRecord {          // 28 bytes, stride 0x1C
    uint32_t active;        // +0x00  0 = bone off, 1 = participating
    float    blend;         // +0x04  how strongly the displayed bone follows the solver
    float    gain;          // +0x08  solver strength                 <- the tuned value
    float    damping;       // +0x0C  default 0.15 when never simulated
    float    stiffness;     // +0x10  default 0.04
    float    limit;         // +0x14  default 0.8
    float    reserved;      // +0x18  default 7.0
};
```

Only `active`, `blend` and `gain` are read or written by the reference logic; the last four are
filled with the constants above only when a bone has never been simulated.

Object fields referenced by the verified anchors (documentation only; Aurora does not hard-code
these unless a future patch module verifies them):

| Offset | Meaning |
|---|---|
| `+0x150` | pointer to the simulated-record array |
| `+0x164` | record count (u32) |
| `+0x168` | secondary record-array pointer used by the accessor |
| `+0x3E5` | byte flag: "simulated parameters are present" |
| vtable slot `0x61` | the per-frame solver step the plug-in intercepts |

### C.2 What it writes

For every model, for each of the nine bones whose bit is set in `Mask`:

1. Snapshot the model's records into a private buffer (the game's records are **never** written).
2. Force off the bones whose mask bit is clear (`active = 0`).
3. For a forced-on bone:
   - if `blend <= 0`, first fill the "never simulated" defaults (gain from the per-bone default
     table, then `0.15/0.04/0.8/7.0`), because such a bone otherwise stays inert;
   - `blend = max(blend, MinBlend)`, then `blend = min(blend, 1.0)` (NaN ⇒ 1.0);
   - `gain = clamp(effective[bone] * gain, 0, 1000)`;
   - `active = 1`.
4. Point the model at the private buffer for the duration of the original per-frame call, then
   restore the original pointer.

So the observable effect is: **gain scaled by the resolved multiplier, blend floored, and
previously inert bones switched on** — data only, no game code modified.

### C.3 Installation mechanism (documented, not reimplemented)

1. Signature scan (Part D) resolves the update function, the accessor, the writer, the model field
   offsets and the vtable constructor.
2. The plug-in allocates one private region (`VirtualAlloc`, `0x2D2000` bytes, RW) and copies
   `0x408`-byte code blocks of the game functions into it (up to 0x100 blocks), each block's
   leading pointer replaced by the plug-in's thunk, giving one call site per model.
3. Each model object's vtable pointer is redirected to a private vtable whose slot `0x61` is the
   thunk. Original code bytes are never patched.
4. A background loop (`Sleep(50)` cadence, thread priority `-1`) enumerates committed
   `MEM_PRIVATE`/`PAGE_READWRITE` regions with `VirtualQuery`, recognises models in them, keeps a
   table of slots (stride `0xE8`), and garbage-collects a slot after 15 consecutive scan ticks
   without a match.
5. Hotkey: `GetAsyncKeyState` is only consulted while the game window is foreground
   (`GetForegroundWindow` + `GetWindowThreadProcessId`); the toggle flips the active flag and also
   pauses the object scan.

---

## Part D — Anchors (verified) and failure modes

### D.1 Anchors

Our tool stores 14 anchors that describe the game code the feature depends on. Each was verified
by us against the installed executable
`C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe`
(1,027,510,048 B, 2026-10-28); offsets below are **file offsets in that image**:

| id | matches | first offset |
|---|---|---|
| `sim.update.entry` | 1 | `0x168DE49` |
| `sim.update.body` | 1 | `0x168DE4F` |
| `sim.record.getter` | 1 | `0x2594B70` |
| `sim.record.writer` | 1 | `0x7BCC4A` |
| `sim.record.write.gate` | 1 | `0x7BCC44` |
| `sim.record.clear` | 3 (non-unique by design) | `0xA875A2` |
| `sim.active.gate` | 1 | `0x25CD2C2` |
| `sim.probe.gut` | 1 | `0x25CD2D7` |
| `sim.offsets.gate` | 1 | `0xA87568` |
| `sim.path4.gate` | 1 | `0xF0A81B` |
| `vtable.copy.a` | 1 | `0xD8F08F` |
| `vtable.copy.b` | 1 | `0xDA091C` |
| `char.ctor.a` | 1 | `0x15C3CF9` |
| `char.ctor.b` | 1 | `0x15D1C10` |

Result on the installed build: **14/14 required anchors present**. At runtime the same patterns
are matched against the *mapped* module, where offsets are module offsets rather than file offsets;
the two differ because the executable's sections have different raw and virtual sizes.

Note on the build pin: the plug-in's pinned identity is TimeDateStamp `0x6AB5B298` and size
`986,790,176` bytes. The installed executable does **not** match (newer, larger), which is exactly
why the shipped configuration keeps `RequireKnownBuild=0` and relies on signatures. Our scan
confirms the signature path still resolves on the newer build.

### D.2 Failure modes

| Condition | Behaviour |
|---|---|
| INI missing | built-in default document is written, then defaults are used |
| `Enabled=0` | nothing installed; no scan, no vtable swap, hotkey inert |
| Signature scan fails | retried 6 times, 2 s apart, then the feature stays inert; the game is untouched |
| A code block fails verification before copying | aborts installation (`LAB_180007b8b`), leaves nothing patched |
| Vtable pointer changed by someone else mid-flight | the swap is re-checked under a lock; on mismatch the private path is skipped for that frame and a counter increments |
| Model has no record for a bone | that bone is left alone |
| Guard page / non-RW target | `VirtualQuery` rejects it before any read |
| Malformed config value | silently ignored (default or inherited value) |
| `RequireKnownBuild=1` on a different exe | refuse to run |

---

## Part E — What Aurora does instead

Decision: **implement** the configuration model and the anchor verification as first-class Aurora
capabilities, offline and testable. The delivery is deliberately split:

1. **Configuration compiler/validator** (`src/jiggle_config.*`) — our own parser for the tuning
   model: strict numeric parsing, comment stripping, comment-safe inheritance, clamps, hotkey
   resolution, unknown/obsolete-key reporting, deterministic JSON. This is the piece users touch,
   and it is where the reference build is weakest (it silently ignores bad values).
2. **Anchor verifier** (`src/jiggle_anchors.*`, `src/jiggle_pattern.*`) — the fail-closed pattern
   set, wildcard matcher and a report that says whether a given game image still supports the
   feature. This generalises the `qol_skip` "verify every anchor before touching anything" rule
   into a reusable module.
3. **Not implemented in this pass**: the per-frame record override and the private-vtable
   installation. That is runtime behaviour, would need an Aurora plug-in built against
   `plugin_interface.hpp`, and cannot be validated without the owner launching the game. It is
   documented above precisely enough to implement later; doing so must reuse the anchors and the
   resolved profile from (1) and (2) rather than duplicating either.
