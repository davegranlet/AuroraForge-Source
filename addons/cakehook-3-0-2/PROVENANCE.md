# PROVENANCE — `cakehook-3-0-2`

Date: 2026-11-09 (America/New_York). Worker W4.

## Inputs read (read-only, never modified)

| Path | Use | SHA-256 |
|---|---|---|
| `D:\Addons-Torip\decompile\Cakehook 3.0.2\Plugins\cakehook.dlp` | static analysis (Ghidra, PE, strings) | `87AA55640888048A09C0D6845D986BD9D3891761002168C6CBC5F666BEEAD26C` |
| `…\Plugins\mod_menu.dlp` | static analysis (Ghidra, PE, strings, exports) | `50B504423F7C61C13A29D9799790186A29C1856819761BB8E5157CC30D36E73C` |
| `D:\Addons-Torip\decompile\DataCtrlLink_v3.0\DataCtrlLink_v3.0\dinput8.dll` | export table + disassembly of the four exports, to confirm the rendezvous ABI | read only; belongs to `datactrllink-v3-0`, not this item |
| `D:\Addons-Torip\decompile\DirectorHub-2.0\Simple Cakehook Users\dinput8.dll` | export table only, to rule it out as a host | read only |
| `D:\Addons-Torip\decompile\WWE 2K26 VRAM Bypass 1.08 (By Banshee)\dinput8.dll` | export table only, to rule it out | read only |
| whole input tree scan (`.dll/.exe/.dlp/.asi/.plgn/.node/.pyd`) | find every provider of the contract export names | read only |

No file under `D:\Addons-Torip` was created, renamed, moved or deleted. The installed game was not
touched or launched.

## What was learned (documented in RECON/SPEC)

- The CakeHook framework contract: rendezvous module, six export names, link header shape, bundle
  layout and gates, and the exact consumer/producer ordering including the single-instance lock.
- How the family differs from a standalone `.dlp` (JiggleForce): discovery, host dependency,
  configuration format, and the fact that `cakehook` is itself a second `.dlp` loader.
- The hook mechanism: inline detours with relay, vtable swaps per subsystem, an IAT patch of
  `Sleep`, DXGI/D3D12 hooks, signature-based address resolution with fallbacks, and the
  fail-closed/inert behaviour when a build moves.
- Where the state lives on disk (`plugins\*.json`, per-feature logs, camera presets, ASCII CAK
  aliases) and which third-party libraries are embedded (ImGui 1.90.5, MinimalDX12Hook 1.0.0,
  nlohmann/json 3.11.2).

## Cleanroom statement

- **No code was copied.** `src/` and `tests/` are newly written C++17. Decompiler output was read
  as evidence; no function body, control flow or naming scheme was transcribed.
- **No text or strings were copied.** The reference binaries' log lines, menu labels, shader text,
  embedded fonts and JSON defaults were not reused. The identifiers in our code are **ABI facts**
  (export names, tag bytes, offsets, version numbers) that a compatible implementation must match
  character-for-character; they are quoted in `SPEC.md` only where the contract requires them.
- **No resources or assets** were extracted (the `RT_RCDATA` blob and embedded fonts were not
  opened).
- **No binary or asset from the input set is in the repository.** Build outputs live only under
  `.local/addons-analysis/cakehook-3-0-2/build/`.
- **No secrets**: neither binary contains credentials, tokens or endpoints; none were printed.

## Verification of our own output

- `52 checks, 0 failures` in `tests/test_contract.cpp` (link tag/version/legacy fallback, bundle
  gate, resolution order, producer structure, publication routes, hook pre-screen including
  relative-branch-inside, RIP-relative, function-boundary, out-of-image and unknown-opcode cases).
- Cleanroom literal grep over `src/` + `tests/`: no reference strings.
- CLI end-to-end: `contract` and `hooks` run against the real `cakehook.dlp`.

## Authorship / scope note

These are community plug-ins for offline use. This item exists to give Aurora Forge its own
understanding of the contract so we can recognise, validate and refuse third-party plug-ins and
build our own host contract; it does not republish, recompile, wrap or redistribute the originals,
and it does not clone their menu.
