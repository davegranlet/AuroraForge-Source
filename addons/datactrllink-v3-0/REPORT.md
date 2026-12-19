# REPORT - `datactrllink-v3-0`

Worker W3, 2026-11-09 (America/New_York). Capability comparison and contract item.

## 1. Decisions per slice

| Slice | Decision | Why |
|---|---|---|
| Proxy mechanics (`dinput8.dll` vs our `proxy.cpp`) | **integrate-existing** | Ours already forwards more exports, resolves the system DLL once, and identifies the game build before loading anything. Nothing to add. |
| Plugin discovery / ordering / validation / reporting | **implement** | Ours validates but cannot *explain* a folder, has no dependency rule, and has no deterministic ordering contract independent of the selection file. Implemented as a pure module + CLI + tests. |
| The 5.7 MB `WEngine.DataCtrl.Link.dlp` | **decline (documented capability)** | It is a content-injection plugin with a vendored detour engine, not a framework. Its value is the voice-line asset DB for 2K20-2K25 plus Wwise wiring; reproducing it means reproducing their asset format and hook sites, which is out of scope and against the cleanroom rules. |
| Loading unmodified third-party `.dlp`/`.asi` | **decline** | Executing arbitrary third-party binaries is exactly the dependency this programme is replacing. We inventory them (`shared/dlp_inventory.*`) and can now produce an explained load plan for them, but we do not run them. |
| In-memory module mapping / module spoofing | **decline** | Anti-detection only; no requirement on our side, and it would make our loader harder to audit. |

## 2. Capability table

Legend: **T** = their `dinput8.dll`/plugin, **A** = Aurora
`loaders/Secure-DataCtrlLink-WWE2K26`, **D** = decision.

| Capability | T | A | D |
|---|---|---|---|
| `DirectInput8Create` proxy forwarding | yes, pointer installed by `InitHook` | yes, `INIT_ONCE` + `GetSystemDirectoryW` | integrate-existing |
| Other `dinput8` exports forwarded | no | yes (`DllGetClassObject`, `DllCanUnloadNow`, `DllRegisterServer`, `DllUnregisterServer`, `GetdfDIJoystick`) | ours is ahead |
| Game build identification before load | none (uses `cwd`) | SHA-256 of `WWE2K26_x64.exe` -> profile, then mapped-RVA signature fallback, then refuse | ours is ahead |
| Plugin discovery | `<cwd>\plugins\*.dlp|.asi`, recursive = no | `<game>\plugins\*.ftrib`, recursive = no | equivalent |
| Plugin identity check | none | approved filename registry + SHA-256 | ours is ahead |
| Entry-point contract | `DllMain` only (no exports required) | `PluginInit` export (explicit, ordered) | ours is stricter |
| Load ordering | directory enumeration order | `addons.txt` order, else registry order | **implemented** (explicit order + priority + name) |
| Dependency gating | implicit (`cakehook.dlp` mapped first), never reported | none | **implemented** (core rule) |
| Duplicate handling | undefined | none | **implemented** (refuse; conflict refuses plan) |
| Enable/disable | rename/delete the file | `addons.txt` filter | ours is ahead |
| Failure reporting | one debug log line | log file per phase | **implemented** (reason code + JSON plan) |
| Plugin budget | none | none | **implemented** (default 64) |
| Symlink/junction in plugin dir | followed | refused for approved entries | **implemented** (refused everywhere) |
| Run third-party plugins unmodified | yes | no | decline |
| Shared hook engine for plugins | no (this plugin embeds its own vendored one) | no (each plugin patches directly) | recorded as a gap |
| Asset/audio injection service | yes (this plugin: `adb2` + `lines_*.pck` + Wwise events) | no | decline to clone; belongs to our asset pipeline |
| Hide loader module from the process | yes (manual map) | no | decline |
| Config file for the loader | none | `DataCtrlLink.json`-style runtime config | ours is ahead |

The honest summary: **their loader is a 400-line convenience wrapper; ours is a
policy engine.** What they have that we do not is breadth - any community `.dlp`
runs without being reimplemented - and that is a deliberate, documented refusal,
not an oversight.

## 3. What was implemented

```
addons/datactrllink-v3-0/
  src/host_contract.hpp    policy, candidate, decision, plan types; reason codes
  src/host_contract.cpp    deterministic resolver + JSON report + summary
  src/load_plan_cli.cpp    read-only CLI: resolve a plan from a facts file or a directory scan
  tests/test_host_contract.cpp
  tests/run-tests.ps1
```

Contract rules (also in `SPEC.md` §4): extension allow-set; regular file only;
registry filename + SHA-256; explicit order → priority → name; duplicate and
conflict handling; core dependency; budget; machine-readable reason per decision;
deterministic JSON.

Nothing is loaded, mapped or executed by either the library or the CLI. The CLI is
a dry-run: it exists so the loader's decision can be reviewed before the game runs.

## 4. Tests - exact command and result

```
powershell -ExecutionPolicy Bypass -File addons\datactrllink-v3-0\tests\run-tests.ps1
```

Result (2026-11-09 19:52 ET): **36 checks, 0 failures**; the CLI built and ran
`--scan` over a synthetic `plugins` folder (2 load, 1 refused for `.dlp`), and wrote
a BOM-free `plan.json`.

Covered: extension/ASCII helpers; every refusal reason individually; duplicate vs
conflicting duplicates; registry priority vs explicit order; input-order
independence of the JSON; core-missing refusal and core-first ordering; budget;
summary text.

Build flags match the loader's own: `clang++ -std=c++20 -O2 -Wall -Wextra
-Wpedantic -Werror`. Artifacts go to
`.local/addons-analysis/datactrllink-v3-0/build/` only.

## 5. Statically verified vs needs a game launch

**Statically verified:** both PE layouts and hashes; the proxy's export set and
forward path; `InitHook`'s system-DLL resolution; the worker's `plugins\*.dlp|.asi`
scan and the special case for `cakehook.dlp`; the absence of any validation,
ordering or config in their loader; the plugin's RCDATA being a zstd frame that
decompresses to a 30.2 MB `RES1` archive with 18 named records; the presence of a
vendored detour engine, Wwise CAk handling, json/fmt and Steam API.

**Needs a game launch (not attempted):** nothing for the deliverable above. The
comparison is a static one. If the owner ever wants the *audio capability* (not the
plugin), that needs the game.

## 6. Remaining gaps

1. **Breadth.** We still cannot run a community `.dlp`/`.asi` without reimplementing
   it. This is the programme's core cost and this item does not change it; it only
   makes our side safe and explainable.
2. **Shared hook helper.** Three items in this programme now hand-roll detours
   (ManagerBrawl, NoManagerEject, and this comparison). A small shared "detour"
   helper in the loader tree would remove repeated code; not built here because it
   touches the loader tree, which is lead-owned.
3. **Their asset format.** `adb2` and their bank patching were not reverse
   engineered. If our audio pipeline ever needs the same data, that is a separate
   format item.
4. **Exact injection phase.** Their `InitHook` runs from a static initialiser, ours
   from `DllMain`; both are pre-first-frame, but we did not measure the delta.

## 7. Lead hand-off

Nothing outside `addons/datactrllink-v3-0/` was modified.

If the lead wants the contract wired into the loader (optional - it is a
behavioural change, so it needs its own decision):

1. Copy `src/host_contract.{hpp,cpp}` into
   `loaders/Secure-DataCtrlLink-WWE2K26/src/shared/`.
2. In `src/proxy.cpp::load_plugins`, replace the current
   `directory_iterator` + `approved_addon_for_filename` loop with:

```cpp
    std::vector<secure_dcl::host::Candidate> candidates;
    for (const auto& entry : std::filesystem::directory_iterator(plugins_dir)) {
        secure_dcl::host::Candidate c;
        c.filename = entry.path().filename().string();
        c.regular_file = entry.is_regular_file();
        c.reparse_point = entry.is_symlink();
        c.size = c.regular_file ? entry.file_size() : 0;
        c.sha256 = c.regular_file ? sha256_hex(entry.path()) : std::string{};
        candidates.push_back(std::move(c));
    }
    secure_dcl::host::Policy policy;                 // .ftrib only, approved list, optional order
    for (const auto& addon : secure_dcl::kApprovedAddons)
        policy.approved.push_back({std::string(addon.filename), addon.sha256, 0, false});
    policy.order = selection.present ? selection.filenames : std::vector<std::string>{};
    const auto plan = secure_dcl::host::resolve_plan(candidates, policy);
    log_line(secure_dcl::host::plan_json(plan));     // one explained decision per file
```

   then load `plan.loads` in order, using the existing hash + `PluginInit` checks.

3. Add `tests/host_contract_tests.cpp` to `build.ps1` next to the other unit tests.

**Next step (owner):** none. No game launch is needed for this item; the
deliverable is the contract and the tooling.

## 8. Note on item 1 (from the previous hand-off)

`managerplugin-v14` §7 now records the lead's decision that the two `.ftrib` are
staged as one pair, and that plugin-level fail-closed is the accepted policy
(applied to `REPORT.md` of that item on the lead's instruction).
