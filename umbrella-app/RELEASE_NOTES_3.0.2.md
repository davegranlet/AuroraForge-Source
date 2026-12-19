# Aurora Forge NT100 3.0a — build 3.0.2

3.0a supporter build. Public label: **3.0a**. Internal build: **3.0.2**. The 3.0.2 source is not published yet; it will be released when the code is ready. The last public source archive is **2.1.14**.

## Installers

- **The desktop app installer now installs the desktop app only.** The loader is no longer bundled into it, because the combined installer was confusing for end users.
- **The loader has its own installer.** Use the loader-only installer for Secure DataCtrlLink, the CAK Mod Loader, and the Custom Music Loader. It also backs up existing loader files before installing.
- **Install only what you need:** the app, the loader, or both.

## In-game mod manager

- **No more blocking popup:** the old “mods registered” message box is gone.
- **F8 mod manager:** press F8 in game to open a topmost manager window. The loader falls back to F9 or F10 if F8 is already registered.
- **Per-mod enable/disable:** Up/Down selects, Space toggles, Enter saves, Esc closes.
- **Detected mods:** every direct-child `mods/*.cak` and `sound/Custom*.pck`, plus manifest entries.
- **Persistent selection:** toggles are saved to `mods/mod-selection.json` and applied on the next launch. CAKs are mounted during startup, so live archives are not unmounted mid-session.
- **Mount summary:** the old popup text is written to `DataCtrlLink.log` and shown at the top of the manager window.
- **Borderless/windowed:** the manager is a topmost Win32 window. Exclusive-fullscreen mode can hide it.

## Mod content

- **No content gatekeeping:** every detected `mods/*.cak` and `sound/Custom*.pck` is listed in the manager. If you enable a CAK, the loader mounts it as provided. `mod-selection.json` does not reject names by content, and the loader does not inspect or filter payloads inside your CAK.
- **JSFB files are handled normally:** the Universal JSFB Editor opens any `.jsfb` table, including Hide control data, with the same structural report as any other table. The build does not include game data; it only operates on files you provide.
- **Addon registry refreshed:** the rebuilt CAK Mod Loader and Custom Music Loader SHA-256 hashes are approved, so the loader no longer rejects its own plugins.
- **Audio Studio addons.txt:** a missing `Plugins/addons.txt` uses the loader's default all-approved-addons behavior. Audio Studio no longer reports a false “install the loader first” error.

## Verification

- **Per-release challenge refreshed:** the 3.0.2 build uses a new verification challenge. Existing 2.1.14 sessions do not unlock 3.0.2.
- **Patreon + Discord gate retained:** active Patreon tier plus the linked Discord VIP role.

## Downloads

- Release page: https://auroraforge.live/#downloads
- Windows x64: https://auroraforge.live/downloads/AuroraForge-NT100-Setup-3.0.2-x64.exe
- Linux x64: https://auroraforge.live/downloads/AuroraForge-NT100-3.0.2-Linux-x64.tar.gz
- Loaders only: https://auroraforge.live/downloads/AuroraForge-WWE2K26-Loaders-Setup-3.0.2.exe
- Source status and 2.1.14 archives: https://auroraforge.live/source.html
- Install and verification guide: https://auroraforge.live/install.html

## Notes

- Windows binaries are not code-signed; SmartScreen may warn on first run.
- The loader builds are separate from the desktop app; the loaders-only installer contains Secure DataCtrlLink, the CAK Mod Loader, and the Custom Music Loader.
- No game data is included in this build; the loader and editors operate only on files you provide.
- The 3.0.2 source is not published yet; it will be released when the code is ready. The 2.1.14 source remains public under GPL-3.0-or-later. Third-party components keep their own licenses.
