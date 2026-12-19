# SPEC — AnimationEditor 26 v2.2 (cleanroom behaviour and formats)

**Item:** `animationeditor-26-v2-2` (T3 native Qt application)
**Spec author:** W19, 2026-11-10 (America/New_York)
**Evidence:** `RECON.md`, `.local/addons-analysis/animationeditor-26-v2-2/export/` (Ghidra 12.2 decompilation of `AnimEditor.exe`, SHA-256 `060CBB9C…1654D0A`), PE/string/xref dumps, BXML parse scripts.
**Implementation agent:** must be a different agent (handoff §2.3). 3-Series only.

---

## 1. What the app is

A Windows x64 Qt5 desktop editor for WWE 2K26 **animation definitions** — the
`.adefs` databases that describe animation states, their events, triggers,
arguments and the motion-clip names they reference. It is **not** a motion/clip
editor: the strings `clips` and `.clips` do not occur in the image, and the app
never opens a `.clips` file. Motion is only referenced by name inside `.adefs`.

The app:

1. loads an `.adefs` file (drag/open, or a `.adefs` path on the command line);
2. loads a reusable **event/command schema library** from
   `<appdir>/event_project.bin` (RAT/BXML tree) to drive the event editor;
3. shows the definitions in a tree/table UI and lets the user edit states,
   nodes, events, triggers and arguments;
4. exports selected definitions/events as JSON (`DEF_FULL` / `DEF_EVENT`);
5. imports/injects JSON definitions/events into the current project;
6. saves the `.adefs` (RAT encode + zlib compress).

Real entry point: `main` @ `0x140051b20` (not the PE entry `0x140068c74`, which
is only the MSVC CRT startup). All application logic is statically linked into
`AnimEditor.exe`; the 16 DLLs are stock Qt 5.15.1.0 and carry no app logic.

## 2. Capability map

| App feature | Evidence | Aurora equivalent | Status |
|---|---|---|---|
| Open/validate `.adefs` | `0x1400016d0` | `adefs-file.js` decode, `adefs-payload.js` parse | **owned** |
| Save `.adefs` | `0x140001950` (RAT encode + zlib) | `adefs-file.js` write, `adefs-tool.js write-modern` | **owned** (verify byte compatibility) |
| Sequential `.adefs` payload parse/serialize | `0x140021f50`, `0x1400224f0`, `0x140022250` | `adefs-payload.js` | **owned** |
| Event/argument/state graph read-write | `0x14000dcd0`, `0x14000e830`, `0x14000f130`, `0x14000f4d0` | `adefs-payload.js` + `adefs-tool.js write-modern` | **owned** |
| `DEF_FULL` JSON **reader** | `0x14000e830`, `0x14000ecd0` | `adefs-json-export.js` | **owned** |
| `DEF_FULL` / `DEF_EVENT` JSON **writer** | `0x14000dcd0`, `0x14000f130` | — | **gap** (this slice) |
| Inject `DEF_FULL` / `DEF_EVENT` into an existing `.adefs` | `0x140055800`, `0x1400570c0` | — | **gap** (this slice) |
| Event/command schema library (`event_project.bin`) | `0x140005150` | text catalog `event-project-catalog.txt` | **gap** (binary reader; supporting format) |
| RAT/BXML generic node decode | `0x140027ad0` | — | **gap** (supporting format) |
| `cmds` / `stmr` (state mirror) nodes | `0x140022fc0`, `0x140037560` | — | **gap** (unsupported by the repo's profile) |
| Qt window, menus, dialogs, tree/table views, styles, icons | `0x1400597f0`, `QGoodWindow`, `DarkStyle` | — | **declined** (UI-only) |
| `event_templates.bin` | unreferenced | — | **unknown / unused** |

The repo already owns the `.clips` container and codec
(`animation/tools/clips-layout.js`, `clips-codec/*`), the motion-pack validator
(`addons/tribute-new-motions-mod-2k26-v1-2`) and the Clips Editor spec
(`addons/clips-editor-v3-45/SPEC.md`). This item must **not** re-derive those.

## 3. The slice: `DEF_FULL` / `DEF_EVENT` export and injection against `.adefs`

The capability Aurora does not own is the **AnimationEditor JSON interchange**:
writing `DEF_FULL` / `DEF_EVENT` documents and injecting them into an existing
`.adefs` without disturbing unrelated definitions. The repo can already read
`DEF_FULL` (`adefs-json-export.js`) and can write `.adefs` from its own JSON
model (`adefs-tool.js write-modern`), but it cannot produce or consume the
AnimationEditor documents, and its reader deliberately never reserializes
because JavaScript `Number` loses 64-bit identity precision.

### 3.1 `.adefs` container (owned — do not re-derive)

The version-6 wrapper and the sequential version-1 payload are already
implemented in `animation/tools/adefs-file.js` and `adefs-payload.js`. Payload
grammar (little-endian; tags are 4 ASCII bytes; KV keys are big-endian u32):

```
epyt <u32 version=1>
sgra <u32 argumentCount>  { u64 guid, u8 type, value }
feda <u32 definitionCount>
  tats <u32 stateCount>
    __vk <u32 fieldCount> { u32 key, typed value }
    cnys <u32 zero> <u64 global>
    _ttd <u32 dttCount> { __vk ... }
    rvot <u32 zero>
    edon <u32 nodeType> <u8 flag> { __vk ... }
    csed <u32 zero>
    tnve <u32 eventCount> { u64 guid, u32 value1, u8 flag, u32 value2, u64 value3,
                           girt <u32 triggerCount> { u64 hash, f32 value },
                           sgra <u32 argumentCount> { u16 argumentIndex } }
  _prg <u32 zero>
```

The AnimationEditor reads the same stream as a RAT stream (see §3.2). The repo's
parser is stricter and is the correct gate; reuse it.

### 3.2 RAT stream

The app's generic container (`0x140001c00` → `0x140021f50`) is:

```
u32 tag        ASCII tag, compared as a little-endian u32
u32 count      meaning depends on tag
payload
```

Top-level tags handled specially by the app: `sgra` (arguments), `feda`
(definitions), `cmds` (commands), `stmr` (state mirror). Every other tag is a
generic node whose payload is `count` BXML children. The `.adefs` payload tags
(`epyt`, `tats`, `__vk`, …) use the same tag vocabulary the repo already parses;
the repo's `adefs-payload.js` grammar is authoritative for those bytes.

The stream may be zlib-compressed. The app's compressor is `0x140023940`
(`[DEFCMP] Compressing RAT stream.`) and its error strings include
`Unsupported RAT stream version.` / `Unexpected magic signature value.` /
`Error inflating`. The exact header the compressor emits (magic + version)
must be resolved from `0x140023940` before writing compressed `.adefs`.

### 3.3 BXML tree (`event_project.bin`)

`event_project.bin` is a BXML tree, not a `.adefs` payload. Measured layout
(verified by parsing the real file; 29,830 nodes):

```
file:  u16 magic = 0x5842 ("BX")   u16 version = 1
node:  u16 prefix                  (opaque; skipped by the decoder)
       u8  type                    (1, 4 or 5; others throw "Invalid BXML node type")
       payload
```

Payloads:

| Type | Fields |
|---|---|
| 1 | `u8 nameLen`, `u16 childCount1`, `u8 childCount2`, name (`nameLen` bytes + NUL), `childCount1` children, `childCount2` children |
| 4 | `u8 childCount`, `u16 nameLen`, name (`nameLen` bytes + NUL), `childCount` children |
| 5 | `u8 nameLen`, name (`nameLen` bytes + NUL), 1 child |

The root is type 1 named `NotifyKeysCommands` with 770 children. Each child is a
`Command` or `WindowedEvent` record (`type 1`) whose `children1` holds
`Argument` records and whose `children2` holds the field descriptors (`Name`,
`Id`, `IsSyncing`, `TriggerInPrePhys`, `Category`, `Description`, `DefaultValue`,
`Type`, …). This is a schema library, not animation data.

The `u16 prefix` is not read by the decoder. For leaf nodes (type 4/5) it equals
`nameLen + 1`; for container nodes (type 1) it varies with the node content and
is probably a size or checksum. **Unknown** — a writer must resolve it from the
encoder before producing BXML.

### 3.4 JSON interchange

Two document kinds, both with `editor format` and `version`:

* `DEF_FULL` — a full definition export. Measured top level (matches the repo's
  `adefs-json-export.js` and its test fixture):
  ```json
  { "editor format": "DEF_FULL", "version": 1.0,
    "states": [ { "kv": { "3746237326": "<name>" },
                  "node": { "kv": { "3196319741": "<clip>", "2654933132": "<clip>", "...": … } },
                  "events": [ … ] } ],
    "groups": [] }
  ```
  The `kv` keys are the decimal u32 field ids from `adefs-payload.js`
  (`3746237326` name, `3196319741`/`2654933132` clip names, `2027243719` end
  frame, `3367119876`/`429398639`/`1285033423` floats, `170801908` bool).
  64-bit ids are JSON numbers; the repo's reader refuses to reserialize them
  because JS `Number` loses precision. A writer must emit them exactly.
* `DEF_EVENT` — an event export. The writer is `0x14000f130`; the loader is
  `0x14000f4d0`. The event field layout is the same grammar as the `.adefs`
  `tnve` node (guid, value1, flag, value2, value3, triggers, argument indices),
  but the exact JSON key names must be resolved from those two functions.

The exact `DEF_FULL`/`DEF_EVENT` field layout is **not fully resolved** in this
spec. A focused Ghidra pass on `0x14000e830` / `0x14000ecd0` (loaders) and
`0x14000dcd0` / `0x14000f130` (writers) will produce it. The repo's
`adefs-json-export.js` already fixes the `DEF_FULL` top level and the `kv` key
ids.

### 3.5 Invariants the app enforces (measured)

* `.adefs` load: the first 4 bytes must be `epyt` (raw payload) or `_rev`
  (wrapper); otherwise "Cannot open invalid .adefs file" / "Failed to load
  .adefs file". A wrapper is unwrapped by `0x140001f80` before parsing.
* `.adefs` save: the app always re-encodes and zlib-compresses; it does not do
  in-place byte edits. The repo's `adefs-payload.js` identity writer is
  byte-preserving and is the safer gate.
* `DEF_FULL` load: `editor format` must equal `DEF_FULL` and `version` must
  equal `1.0`; otherwise "Invalid definition format".
* `DEF_EVENT` load: `editor format` must equal `DEF_EVENT`.
* BXML: node type must be 1, 4 or 5; anything else throws
  "Invalid BXML node type". Names are NUL-terminated and length-prefixed.
* The app's `DEF_FULL` loader (`0x14000e830`) checks only the `editor format` and
  `version` markers before parsing; no clip-name, argument-index or duplicate-name
  validation was observed. Aurora's implementation should be stricter (reuse the
  repo's `adefs-payload.js` validation).

## 4. Declined (UI-only)

The following are presentation, not data capability, and are declined:

* The Qt main window, splitter layouts, tree/table views, menus, dialogs,
  message boxes and their exact text.
* The `QGoodWindow` frameless-window wrapper, `DarkStyle`, icons and the Qt
  resource system.
* The event-project browser UI (the tree of commands/arguments).
* The `event_templates.bin` file (unreferenced by this build; format unknown).
* The 3D/preview surface, if any (none was found; the app is a data editor).

Aurora's equivalent is a CLI/editor operation over the same formats.

## 5. Implementation plan (for a different agent)

All work is 3-Series only. Reuse `animation/tools/adefs-file.js`,
`adefs-payload.js`, `adefs-container.js` and `adefs-json-export.js`; do not
write a second `.adefs` container or payload parser.

1. **New `animation/tools/animationeditor-json.js`** — `writeDefFull(model)`,
   `writeDefEvent(event)`, `injectDefFull(adefsBuffer, json)`,
   `injectDefEvent(adefsBuffer, json)`. Build on `adefs-payload.js`
   `parsePayload`/`serializePayload` and `adefs-file.js` wrapper encode/decode;
   keep 64-bit ids as `BigInt`/decimal strings internally and emit them as JSON
   numbers only at the final stringify step.
2. **New `animation/tools/rat-bxml.js`** — reader for the BXML tree (magic,
   version, node types 1/4/5, opaque prefix) and, if the encoder is resolved, a
   writer. Reuse the tag vocabulary from `adefs-payload.js`.
3. **Tests** — `animationeditor-json.test.js`: round-trip a real `DEF_FULL`
   export → inject → re-export and assert unchanged definitions are byte-identical;
   assert 64-bit ids survive; `rat-bxml.test.js`: parse `event_project.bin`
   (env-gated) and assert node counts/names. Gate real fixtures behind
   `AURORA_ADDONS_INPUT` / `AURORA_2K26_EXTRACT` and skip cleanly when unset.
4. **Verify** — `node --test animation/tools/animationeditor-json.test.js
   animation/tools/rat-bxml.test.js`; `node addons/_tools/verify-cleanroom.mjs
   animationeditor-26-v2-2`; `rg` the new source for distinctive app literals
   (only behaviour labels may appear in docs, never in code).
5. **No game launch, no writes outside `addons/animationeditor-26-v2-2/` and
   `animation/tools/`.**

## 6. Unknowns and the evidence that would close them

| # | Unknown | Closing evidence |
|---|---|---|
| 1 | Exact `DEF_FULL` / `DEF_EVENT` JSON field layout (key names, nesting, event fields). | A focused Ghidra pass on `0x14000e830` / `0x14000ecd0` (loaders) and `0x14000dcd0` / `0x14000f130` (writers); one real `DEF_FULL` and one `DEF_EVENT` sample exported by the app (owner-run) and diffed against the repo's reader. |
| 2 | The opaque BXML `u16 prefix` (leaf = `nameLen+1`; container varies). | A Ghidra pass on the BXML writer, or a controlled owner run that exports/serialises a known tree. Not needed for reading. |
| 3 | The RAT compressor header (magic + version) and whether the app's zlib output is byte-compatible with `adefs-file.js`. | Disassemble `0x140023940`; round-trip an app-saved `.adefs` through `adefs-file.js` and `adefs-payload.js`. |
| 4 | The `cmds` and `stmr` (state mirror) node schemas. | Ghidra pass on `0x140022fc0` / `0x140037560` and a real `.adefs` containing them. |
| 5 | `event_templates.bin` format and whether any build uses it. | A string/path search in other builds of the app; the file is unreferenced here. |
| 6 | Whether the app's `.adefs` save is byte-identical to the repo's writer for the same payload. | A controlled owner run: save an unmodified `.adefs` with the app and compare hashes with the repo's `write-modern` output. |

## 7. Decision

**implement** — the capability slice Aurora must own is the AnimationEditor
`DEF_FULL` / `DEF_EVENT` JSON interchange (writer + injector) against `.adefs`,
plus the supporting RAT/BXML event-project reader. The `.adefs` container and
payload are already owned by `adefs-file.js` / `adefs-payload.js`; the `.clips`
container is owned by `clips-layout.js` / `clips-codec/*` and is out of scope.
No UI-only surface is in scope.
