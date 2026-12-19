# AuroraForge In-Game Mod Manager

The 3.0a loader replaces the old blocking “mods registered” message box with a
topmost mod manager window.

## Open it

Press **F8** for the in-game panel, drawn inside the game by the loader itself
(Direct2D over the game's own D3D12 command queue; no overlay addon is needed).
Up/Down selects, Space toggles and saves, Enter or Esc closes.

The classic Win32 window is still available on **F7** as a fallback; it appears
over borderless/windowed games but not in exclusive fullscreen.

Both write the same file:

```text
mods/mod-selection.json
```

Toggles apply on the next launch. CAK archives are mounted during game startup;
the loader does not unmount a live archive mid-session.

## What it lists

- Every direct-child `mods/*.cak`.
- Every direct-child `sound/Custom*.pck`.
- Manifest entries that are not already present on disk.

Newly detected normal mods default to **enabled**. A stored selection wins on
later launches.

## CakeHook-style plug-ins (`.dlp` / `.plgn`)

The manager also inventories CakeHook plug-ins that are present in
`plugins/`, and **never loads them**.

Each `*.dlp` and `*.plgn` file is parsed as a PE image, read-only:

- machine (x86-64 / x86 / arm64), subsystem, whether it is a managed assembly
- the raw size of its resource directory (payload mods often embed content there)
- its export names, which identify what host API the plug-in expects
  (`GetGlobal_CKGui`, `GetModMenuApi`, `GetCakeHookGraphicsApiV4`, ...)
- its SHA-256

The result is logged as `Mod manager: CakeHook plug-in <file> ... (not loaded)`,
written to:

```text
plugins/aurora-dlp-inventory.json
```

and summarised in the mod manager title row, for example
`2 CakeHook plug-ins detected (not loaded)`.

No `.dlp` file is executed, mapped or added to `addons.txt`. Loading third-party
plug-in code is a separate, explicit decision.

## Display mode

The manager is a topmost Win32 window, not a Direct3D overlay. It appears over
borderless/windowed games. Exclusive-fullscreen mode can hide it; use borderless
or windowed mode when changing mods.

## User content

The loader does not make content decisions for your CAKs. Every detected
`mods/*.cak` and `sound/Custom*.pck` is listed, and an enabled CAK is mounted as
provided. The loader does not ship game data, including
`HideCtrlData.hidelink.jsfb`; that file only appears if you supply it in a CAK.

## Log

The old popup is gone. The mount summary is written to `DataCtrlLink.log` and
shown at the top of the mod manager window.
