# wwe26-loader-v1.72

**Free WWE 2K26 loader. Not tied to any app version and not an app installer.**

This release installs the loader and its two plugins into your WWE 2K26 game folder.
It contains no mods, no CAKs, no textures, no music and no game data. It is free.

## What it installs (exactly three files)

| File | What it is | What it does |
|---|---|---|
| `dinput8.dll` | Loader core (Secure DataCtrlLink) | Starts with the game, finds the supported game build, mounts the mod CAKs, checks every addon hash, shows the startup toast and writes `DataCtrlLink.log`. |
| `plugins/AuroraForge.CAKModLoader.ftrib` | CAK mod plugin | Mounts the CAK files in `mods\` that your `manifest.json` enables, in manifest order. A CAK present but unlisted is enabled and appended. It refuses a CAK whose container is not WWE 2K26 and refuses two enabled CAKs that supply the same file. |
| `plugins/AuroraForge.CustomMusicLoader.ftrib` | Custom music plugin | Loads the custom music package(s) listed in the manifest so your music plays instead of the stock track. |

The installer writes a `manifest.json` of these three files with their SHA-256 values,
copies them transactionally, verifies them after copying, and rolls back if anything
does not match. Existing loader files are backed up first.

## What it does NOT do

- It does not install the AuroraForge app, and it does not require one.
- It does not contain or install any mod, CAK, texture, music package or game file.
- It does not change, delete or replace your CAKs, `manifest.json`,
  `manifest.imported.json`, `mod-selection.json`, `sound\*.pck` or mods folder.
- It does not remove other approved plugins you already have.

## Supported game build

- **WWE 2K26 Steam build 26478166** (`2026-11-18`) by exact executable hash.
- Earlier supported Steam builds are still recognised by their exact profiles.
- A future hotfix that only shifts the executable is located by a unique signature;
  if the hook signatures do not match, the loader refuses to mount instead of
  hooking a guessed address.

## Requirements and install

1. **Close WWE 2K26.** The installer refuses to run while `WWE2K26_x64.exe` is open.
2. Run `wwe26-loader-v1.70.exe` and choose the folder containing `WWE2K26_x64.exe`.
3. Launch the game from Steam, not from a shortcut pointed at the exe.

## How to confirm it worked

`DataCtrlLink.log` in the game folder should contain:

```
Identified game version: Steam 2026-11-18
Loaded approved addon: Aurora Forge CAK Mod Loader [AuroraForge.CAKModLoader.ftrib]
Loaded approved addon: Aurora Forge Custom Music Loader [AuroraForge.CustomMusicLoader.ftrib]
Load status: ... CAKs N listed ...
```

`CAKs N listed` must be greater than zero for CAK mods to be mounted. If it says
`3 loaded, 2 rejected`, the old core is still on disk — close the game and run this
installer again.

## Changes in 1.72

- Shared _textures.tdb is bake metadata carried by every Aurora CAK and is no longer treated as a file conflict at load time. Real content conflicts still refuse to mount. This matches the 3.0.38 manifest rule.

## Changes in 1.71

- **Correct archive-phase address for the 2026-11-18 build.** 1.70 used `0x27E4310`, which is 0x40 bytes into the phase function, so the CAK plugin aborted with `archive-phase signature does not match`. The real entry is `0x27E42D0`, confirmed against the running, decrypted game process.
- The CAK plugin no longer aborts when the protected archive-phase code is still encrypted at initialisation; the mount worker waits for the signature and refuses on timeout instead of failing early.
- Approves the 1.71 CAK plugin (`6011F955…`) and music plugin (`1BB2FFF1…`) hashes.

## Changes in 1.70

- Recognises the 2026-11-18 game build (26478166) with its validated mount and signature offsets.
- Addons are approved by **filename and hash**, so a rebuilt CAK or music plugin is no longer rejected.
- The startup toast measures wrapped lines, so long messages no longer draw over each other.

## Uninstall / rollback

Use Windows **Installed Apps → AuroraForge WWE 2K26 Loaders** to restore the previous
loader files. Your mods, CAKs, manifests and music packages are never part of that
rollback and are not removed.
