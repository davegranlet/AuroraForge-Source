# SPEC - DataCtrlLink v3.0 contract

Written 2026-11-09 from static evidence only. This is a **contract spec**, not a
clone: it states what their loader guarantees to a plugin, where it is weak, and
what Aurora's equivalent contract is. Their hook table and their plugin internals
are deliberately out of scope.

---

## 1. Slice A - the proxy (`dinput8.dll`)

### A.1 Export surface

| Export | RVA | Contract |
|---|---|---|
| `DirectInput8Create` | `0x6C90` | forwards to the system DLL's export through a stored pointer; returns `S_FALSE` (1) while the pointer is null |
| `InitHook` | `0x6CD0` | installs the forward pointer and starts the plugin loader; intended to be called once |
| `setGlobalCKGuiLink` | `0x6CB0` | stores a pointer (`0x180013B38`) if non-null |
| `getGlobalCKGuiLink` | `0x6CC0` | returns the stored pointer (null until set) |

Only `DirectInput8Create` from the real `dinput8` is proxied. The other COM
exports a DirectInput DLL normally carries are **not** exported, so any title or
component that calls them gets a missing-export failure rather than a forward.

### A.2 Forward path

```
InitHook:
  GetSystemDirectoryA(buf)
  strcat_s(buf, "\dinput8.dll")        // system copy, not the game copy
  h = LoadLibraryA(buf)
  g_real = GetProcAddress(h, "DirectInput8Create")
  OpenProcess(GetCurrentProcessId(), ...) + NtQueryInformationProcess(...)
  _beginthreadex(worker)
```

There is no lazy fallback in `DirectInput8Create`: if `InitHook` never ran, the
export fails. Init runs from a static initialiser during `DLL_PROCESS_ATTACH`,
so in practice it has run before the game asks for DirectInput.

### A.3 Plugin load path

```
worker:
  path = <cwd> + "\plugins\cakehook.dlp"
  read file -> map from memory (own PE loader, module not registered normally)
  for each entry in directory_iterator(<cwd> + "\plugins"):
      if extension is .dlp or .asi and name != cakehook.dlp:
          LoadLibraryA(entry)
```

Properties a plugin may rely on, and the ones it may not:

| Guarantee | Status |
|---|---|
| `DllMain(DLL_PROCESS_ATTACH)` is called | yes (`LoadLibraryA`) |
| Load order | **directory enumeration order** - not defined, not stable |
| Only one instance per file | yes (module refcount) |
| A validation / allow-list step | **none** |
| A hash / signature check | **none** |
| A failure report to the user | a debug log line only |
| `cakehook.dlp` loaded first | yes, by name, and by a different mechanism |
| Plugin unload | no (`FreeLibrary` is not called on plugins) |
| Config / enable-disable | none in the loader; users rename or delete files |

The load-from-memory path also hides that module from the normal loader list.
That is anti-detection, not a licence or DRM bypass; we do not reproduce it.

---

## 2. Slice B - the plugin contract (`.dlp` / `.asi`)

Their loader accepts `.dlp` and `.asi` with no other requirement, so the effective
contract for a plugin is: **be a PE DLL with a working `DllMain`**. There are no
exports to implement, no version handshake, and no way to declare a dependency.

That matches what `addons/README.md` already records for this whole addon family
("every `.dlp` inspected so far ... is a plain Windows PE32+ image ... the
extension is a naming convention used by the Tribute loader, not a packed
container"), and it matches every `.dlp` analysed in this programme so far
(referee stubs, manager brawl, jiggle force, render-limit unlocker, show tabs):
DllMain-driven, no exports.

The two exported helpers the plugin *may* use (`InitHook`,
`get/setGlobalCKGuiLink`) are resolved from the proxy by name at runtime; a
plugin that does not use them still loads.

---

## 3. Slice C - what the shipped plugin is

Contract-level summary (evidence: `RECON.md` §5-6):

* 4.2 MB zstd-compressed RCDATA -> 30.2 MB `RES1` archive with 15 `adb2` "Lines"
  databases (2K20-2K25 x PS/PSES/PSMS) and 3 `soundbank/lines_*.pck` banks.
* Embedded generic detour library (SafetyHook scheme names) + AsmJit/AsmTK.
* Wwise integration: `CAkStreamMgr`/`CAkObject`/`CAkSection`/`Wwise_Id`, the
  game's own `music.pck`, `game_mode.pck`, `streaming_install.pck`, a replacement
  stream/file layer, and `Play_VOICEOVER_` / `Play_MUS_ID_` event names.
* Announcer/commentary voice-set selection tables.
* `nlohmann::json`, `{fmt}`, Steam API for user identity.

So the plugin is **a content-injection plugin with its own vendored hook engine**,
not a general plugin framework. It adds audio content and audio-path behaviour; it
does not define an API other plugins build on.

**Not reproduced, by design:** their hook sites, their asset-database format
implementation, their bank patching, and their in-memory module mapping.

---

## 4. Slice D - Aurora host contract v1 (what we adopt)

Our loader is stricter than theirs on every axis except breadth of plugin support.
The contract, implemented in `src/host_contract.*` and exercised by
`tests/test_host_contract.cpp`:

1. **Location.** `<game>\plugins`. No recursion, no path from config.
2. **Extensions.** A policy allow-set, default `.ftrib`; `.dlp`/`.asi` can be added
   only for inventory/diagnostic mode, never for silent execution.
3. **File kind.** Regular file only. Directories and reparse points are refused
   (a junction must not be able to redirect a trusted filename).
4. **Identity.** A filename is only loadable if it is in the build's approved
   registry, and its SHA-256 must equal the approved digest. Unknown filename ->
   refused. Digest mismatch -> refused. This is what makes "the user's plugin
   folder" safe to enumerate at all.
5. **Ordering.** Explicit order list first, then registry priority, then
   case-insensitive filename. **Directory iteration order is never used** - that is
   the one behaviour we deliberately refuse to copy, because it makes two
   identical installs behave differently.
6. **Duplicates.** Same filename twice: the later copy is refused. If the copies
   disagree on content, the *whole plan* is refused rather than guessing.
7. **Core dependency.** A build may declare that one entry is its core plugin; if
   that entry is missing or unusable, no other plugin loads and the plan says which
   dependency is missing. Their loader has the same coupling implicitly (it maps
   `cakehook.dlp` before anything else) but never reports it.
8. **Budget.** A hard cap on plugin count (`max_plugins`, default 64) so a hostile
   or broken folder cannot turn into an unbounded load storm.
9. **Explainability.** Every candidate gets a machine-readable reason code, a
   human sentence, and its load position; the plan serialises to deterministic
   JSON for the mod manager. A refusal is a first-class outcome, not a log line.

Exit semantics of the tool: plan valid -> 0; plan refused -> 1; usage/IO -> 2.

---

## 5. Failure modes

| Condition | Their loader | Aurora |
|---|---|---|
| Unreadable / corrupt plugin | `LoadLibraryA` fails, one log line; other plugins still load | refused in the plan with a reason; other plugins still load unless the failure is a conflict or the core is missing |
| Same filename twice | undefined (last writer wins by enumeration order) | refused; conflicting content refuses the plan |
| Unknown third-party plugin | loaded and executed | refused unless in the registry (inventory mode can still report it) |
| Plugin needs a helper plugin first | depends on enumeration order | explicit order list / core dependency |
| Game update changes the executable | nothing notices | profile hash + signature fallback, and the load is refused with a message |
| Loader crashes mid-ranking | no record | plan is computed before anything is loaded, so a bad folder cannot half-load |
| Symlink/junction in `plugins\` | followed | refused |
| Plugin count explosion | none | budget |

---

## 6. What Aurora does instead (per slice)

* **Proxy** - keep `loaders/Secure-DataCtrlLink-WWE2K26/src/proxy.cpp` as is.
  It already forwards more exports than theirs, resolves the system DLL once via
  `INIT_ONCE`, and identifies the game by executable hash before loading anything.
  Decision: `integrate-existing`, no code change.
* **Discovery / ordering / validation / reporting** - implement the contract above
  as a reusable, testable module (`addons/datactrllink-v3-0/src`), which the loader
  can call before `LoadLibrary`. Decision: `implement`.
* **Running unmodified `.dlp`/`.asi` plugins** - not adopted. We inventory them
  (`loaders/.../src/shared/dlp_inventory.*`) and, from this item, can produce an
  explained load plan for them, but we do not execute third-party code. Decision:
  `decline` (with the capability recorded, and the plan tooling available if the
  owner ever wants a compat path).
* **Their content plugin** - not adopted. The capability it represents (inject
  previous-game voice-line banks into 2K26's Wwise path) belongs to Aurora's asset
  pipeline, not to a cloned plugin. Decision: `decline` to reimplement, documented
  as a capability row.
* **In-memory module mapping / module spoofing** - not adopted. It exists to hide
  the loader from the process; we have no such requirement and it would only make
  our loader harder to audit.
