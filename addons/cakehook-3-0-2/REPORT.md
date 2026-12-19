# REPORT — `cakehook-3-0-2`

Date: 2026-11-09 (America/New_York). Worker W4. Tier T1. Input read-only.

## Decision

**implement** — the framework **contract** and an **offline hook-site pre-screen** are delivered as
Aurora-owned, tested code. The menu is deliberately not cloned; the runtime hooks are specified but
not implemented (they need a game launch and belong in an Aurora plug-in).

Not a DRM/payment/anti-cheat item: neither binary contains licence, payment, network or anti-cheat
logic.

## What the framework contract turned out to be

Three artefacts, no manifests and no shared memory:

1. a proxy `dinput8.dll` in the game directory that stores one process-wide pointer
   (`setGlobalCKGuiLink` / `getGlobalCKGuiLink`) and optionally a registry
   (`getGlobalModMenuApiV3`, `publishGlobalCakeHookHostApiBundleV1`,
   `setGlobalModMenuApiV3`, `setGlobalCakeHookGraphicsApiV4`);
2. `cakehook.dlp` — the consumer that hooks the game, loads other `.dlp` plug-ins from `plugins\`,
   mounts `.cak` mods, and reads the registry to draw;
3. `mod_menu.dlp` — the producer that owns the ImGui 1.90.5 / DX12 UI and publishes its API.

The link object is tag + version + bundle pointer at `+0x10`, with an untagged legacy slot at
`+0x3B0`. The bundle is a host-owned registry gated on version `>= 4` and non-null `+0x40`/`+0x48`.
Publication is also the single-instance lock of the whole framework. Only the two `CKGuiLink`
exports exist anywhere in the 11.9 GB input set (in `DataCtrlLink_v3.0\dinput8.dll`); everything
else is probed and optional. Full detail: `SPEC.md` Part A.

## What was built

| File | Purpose |
|---|---|
| `src/framework_contract.hpp/.cpp` | ABI constants, link/bundle/publish validators, resolution order behind an injectable export source, publication route selection, publisher result interpretation, contract report |
| `src/hook_site.hpp/.cpp` | offline hook-site pre-screen: executable section, window bounds, function boundary, stolen-window decode, relative-branch-inside refusal, RIP-relative warning, fail-closed on unknown opcodes |
| `src/main.cpp` | `contract`, `link <file>`, `hooks <image> <base> <site> <len>` |
| `tests/test_contract.cpp` | 52 offline checks |

No PE header parser was written; the tool takes explicit section/function ranges instead of
duplicating `dlp_inventory`'s job.

## Exact test commands and results

```powershell
$b = 'C:\nt100-codebasemain\.local\addons-analysis\cakehook-3-0-2\build'
clang++ -std=c++17 -O2 -Wall -Wextra -Werror -Isrc -o "$b\test_contract.exe" `
    tests\test_contract.cpp src\framework_contract.cpp src\hook_site.cpp
clang++ -std=c++17 -O2 -Wall -Wextra -Werror -Isrc -o "$b\contract-tool.exe" `
    src\main.cpp src\framework_contract.cpp src\hook_site.cpp
```

| # | Test | Result |
|---|---|---|
| 1 | `..\build\test_contract.exe` | **pass** — `52 checks, 0 failures` (exit 0) |
| 2 | `contract-tool contract` | **pass** — prints the ABI; evidence `.local\...\contract-report.txt` |
| 3 | `contract-tool hooks <cakehook.dlp> 0 0xED9A8 5` | **pass** — `OK`, decodes the overwritten window (entry point, file offset) |
| 4 | Cleanroom literal grep over `src/` + `tests/` | **pass** — only our own identifiers; no reference strings |

## Statically verified vs needs a game launch

Verified statically and in our own code: the contract's exports, link/bundle layouts, resolution
order, publication order and owner lock; the hook techniques and their fail-closed behaviour; the
`.dlp` facts (PE32+, no CLR, `.fptable` irrelevant).

Needs a game launch (not attempted): that the reference framework's hooks still resolve on the
installed build; that a second instance really is refused in practice; anything about our own
runtime behaviour, which does not exist yet.

## Gaps

1. **No runtime component.** The natural next step is an Aurora plug-in that (a) reports which
   third-party contracts a user's `plugins\` folder needs, and (b) installs one hook only after
   `pre_screen` passes and the anchor is unique. That needs a launch to validate.
2. **`dinput8.dll` (77 KB, DataCtrlLink) not decompiled** — it belongs to `datactrllink-v3-0`. We
   confirmed its export table and the two getter/setter bodies by disassembly only.
3. **`publishGlobalCakeHookHostApiBundleV1` absence** means the legacy setter path is the one that
   actually runs with the host present in this set; recorded, not resolved.
4. **Which loader wins** (Tribute's or cakehook's own) for a given `.dlp` in `plugins\` is not
   established; both are possible and nothing in the file distinguishes them.
5. **Menu/feature surface** (camera presets, upscaler, VRAM bypass) is content/feature work, out of
   scope for a contract item.

## Proposed shared-file change (for the lead, not applied)

`addons/README.md` — after the `.dlp` section, add a pointer so later items do not re-derive it:

```markdown
CakeHook-family `.dlp` files are not standalone: they rendezvous through a proxy `dinput8.dll`
that exports `getGlobalCKGuiLink`/`setGlobalCKGuiLink` (one process-wide pointer) and optionally a
registry (`getGlobalModMenuApiV3`, `publishGlobalCakeHookHostApiBundleV1`, `setGlobalModMenuApiV3`,
`setGlobalCakeHookGraphicsApiV4`). Layout, order and validators: `addons/cakehook-3-0-2/SPEC.md`
Part A and `src/framework_contract.*`. No manifest, shared memory or named object is involved.
```

## Hand-off

- Reusable contract text: `SPEC.md` Part A, including the explicit comparison with the standalone
  `.dlp` measured in `tribute-jiggleforce-v1-2`.
- Validators and pre-screen ready to be lifted into a shared loader module when the lead wants it.
- No binaries, no copied code, no game writes, no git operations.

**Next step (owner):** none for this item — it is offline and validated without a launch.
