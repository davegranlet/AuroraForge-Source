# Loader Overlay

The in-game overlay is part of **the loader**, not a plugin. The loader is the only
component that knows which addons loaded, which were rejected and why, and how many
CAK archives were queued, so it is also the only component that can report those
facts on screen. `AuroraForge.NoticeOverlay.ftrib` is **retired**: once the loader
draws, the plugin is no longer built, shipped or required in `plugins\addons.txt`.

Code: `src/core/overlay.{hpp,cpp}` (rendering, input, panel) and
`src/core/overlay_summary.{hpp,cpp}` (pure text/alpha logic, unit tested).
Entry point: `secure_dcl::overlay::start(...)`, called from `src/proxy.cpp` after the
addon pass.

## Rendering approach (unchanged, already proven)

1. Hook `IDXGIFactory2::CreateSwapChainForHwnd` and `IDXGIFactory::CreateSwapChain`
   to capture the game's `ID3D12CommandQueue` / `ID3D12Device` at creation time.
   A swap chain does not expose its queue, so this is the only reliable way to draw
   in the same submission order as the presented frame.
2. Hook `IDXGISwapChain::Present` **and** `IDXGISwapChain1::Present1` (resolved
   from a private probe swap chain).
3. Wrap every back buffer as a D3D11-on-12 resource and draw with Direct2D.

Details that matter and are preserved from the plugin version:

- **Hook prototypes must match the COM method order exactly.** A detour for
  `IDXGIFactory2::CreateSwapChainForHwnd` written as `(factory, HWND, device, ...)`
  receives the HWND where the `IUnknown *pDevice` belongs; the queue capture then
  dereferences the window handle and the game dies at swap-chain creation with no
  log line after `Notice: Present hooked`. `capture_queue` now also refuses any
  argument that does not look like a live COM object.
- A flip-model swap chain rotates several back buffers; each one gets its own
  wrapped resource and Direct2D target, selected with
  `IDXGISwapChain3::GetCurrentBackBufferIndex`.
- The Direct2D bitmap format must equal the wrapped resource format;
  `R8G8B8A8_UNORM` is only valid with `D2D1_ALPHA_MODE_IGNORE`.
- Back buffers are wrapped with `PRESENT` as both the input and output state,
  because that is the state a D3D12 flip-model buffer is in when `Present` is
  called; 11on12 then issues the real `PRESENT -> RENDER_TARGET -> PRESENT`
  transitions itself and releases the buffer back to D3D12 before the real
  `Present` runs.
- An app may present through `Present1` instead of `Present`. Hooking only
  `Present` looks exactly like a dead overlay, so both are hooked.
- Targets are rebuilt when the swap chain changes shape (checked every 60th frame).
- Drawing on a **private** command queue (game queue not captured) was proved by
  the harness to remove the device on the next `Present`. The overlay therefore
  fails closed in that case instead of killing the game.


## What it draws, and when

| Element | When | Content |
|---|---|---|
| Startup toast | First 12 s after the first Present, 1.8 s linear fade | Addon pass result from the loader's status model: N loaded, N rejected with reasons, CAK queue counts, and the `F8` hint |
| Memorial notice | First 12 s after the first Present, 1.8 s linear fade | `In Memory of The Best Girl Ever` (text unchanged) |
| Mod panel | While open (toggled with **F8**) | Mod list with `[x]` / `[ ]`, arrow-key selection, **Space** toggles, **Enter**/**Esc** closes; toggles are written to `mods\mod-selection.json` |

## Where the data comes from

The overlay never parses `DataCtrlLink.log`. `proxy.cpp` maps the loader's own
`secure_dcl::LoadStatus` (`src/shared/load_status.hpp`, the same instance the addon
pass and `mod_loader` fill in) into a `secure_dcl::overlay::LoadSummary` and hands it
to `overlay::start` right after the addon pass:

| Overlay field | Source |
|---|---|
| `addons_loaded` / `addons_rejected` | `LoadStatus::addons_loaded` / `addons_rejected` |
| `rejection_lines` | `LoadStatus::addon_rejections` (`"file.ftrib: reason"`) |
| `caks_queued` / `caks_rejected` | `LoadStatus::caks_queued` / `caks_rejected` |

`LoadSummary::caks_queued` / `caks_rejected` default to `-1` = unknown; the CAK line
is then omitted instead of claiming zero. The proxy supplies real values today, so a
run with no mod archives shows `CAKs: none queued`.

## Failure modes

Every stage fails closed, is logged with a `Notice:` line and disables drawing
without throwing into the game. The first line of `overlay::start`
(`Notice: starting loader overlay`) is written before any hook exists and through
the same `log_to_file` path the rest of the loader uses, so a log that lacks it
means the overlay never ran at all:

| Failure | Behaviour |
|---|---|
| MinHook init / `Present` create-or-enable hook fails | Overlay disabled, reason logged |
| `Present1` cannot be hooked | `Present` still draws; the limitation is logged (an app that presents only through `Present1` would not draw) |
| No DXGI factory, or factory slots cannot be hooked | Overlay disabled when the first `Present` cannot get the game queue |
| Game command queue not captured | Overlay disabled, reason logged (a private queue removed the device in the harness) |
| Swap chain is not D3D12 / not `IDXGISwapChain3` | Overlay disabled, reason logged |
| `D3D11On12CreateDevice`, D2D factory/device/context, DWrite, brushes, text formats fail | Overlay disabled, reason logged |
| `GetBuffer` / `CreateWrappedResource` / `CreateBitmapFromDxgiSurface` fail | Overlay disabled, reason logged |
| `EndDraw` fails | Overlay disabled, reason logged |
| Swap chain resize | Targets rebuilt; failure disables the overlay |
| Hook installed but no `Present` within 10 s | `Notice: WARN no Present after 10s ...` names the module `Present` resolved from |

A local `dxgi.dll` proxy (ReShade) hands back factory and swap-chain methods that
live in the proxy module. The log names that module, and the hooks are installed on
those methods because the game reaches its swap chain through them.

Known limitations:

- The overlay draws over whatever swap chain presents; if a launcher or menu uses a
  different swap chain the hook still applies, but content is only as correct as
  that chain's back buffers.
- Input is polled with `GetAsyncKeyState`, so **F8** is also seen by the game and
  cannot be captured from other windows.
- No clipping against game UI; the panel is drawn on top unconditionally.
- The toast is a snapshot taken after the addon pass. A CAK rejection that happens
  later (for example during mount) is in the log but not in that toast.

## Relationship to the retired plugin

The plugin version of this overlay is superseded. It could not report addon
acceptance or rejection because a plugin runs after the accept/reject decision and
cannot see sibling addons. Its source (`src/plugins/notice_overlay/`) and build
target were removed when the code moved here; the approved-addon registry entry is
left in place so older installs still hash-match, and it will be dropped when the
registry is next revised.

## Tests

`tests/overlay_summary_tests.cpp` covers the pure parts only — toast line
formatting (counts, rejection capping, clipping, unknown CAK counts) and the fade
curve (`notice_alpha`).

`tests/overlay_harness/main.cpp` covers the drawing path outside the game: a real
D3D12 device and a real flip-model swap chain on a hidden window, presented in a
loop. It exits non-zero on any of: MinHook init, `Present`/`Present1` resolution,
`ID3D11On12Device` creation, D2D factory/format, per-back-buffer target creation,
the draw of the toast text (verified by reading the drawn pixels back from the
back buffer), F8 opening the panel after the startup toast has expired, and the
fail-closed path when the game queue was not captured.

```powershell
& .\build\overlay_harness.exe present  rgba
& .\build\overlay_harness.exe present  bgra
& .\build\overlay_harness.exe present1 rgba
& .\build\overlay_harness.exe present  rgba noqueue
```

