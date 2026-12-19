# Aurora Forge NT100 2.1.11

Patch release for the 2.1.a / Beta 4 line.

## Audio Studio fix

- The FFmpeg path selector now accepts a folder and resolves `ffmpeg.exe` (or `ffmpeg` on Linux) from it. A saved folder path no longer breaks the build.
- If the saved path points at a folder, AuroraForge NT100 looks for `ffmpeg.exe` directly in that folder and in its `bin` subfolder.
- If the saved path no longer exists (for example after moving a Steam library), the build now falls back to FFmpeg on PATH instead of failing.
- The FFmpeg status cache is cleared when the path changes, so the build uses the new location immediately.

## Also in this build

- The conversion matrix framework, 2K26-only converter, Oodle fallback, and explicit messaging remain.
- The two-dropdown converter lists every source/target pair and disables the unimplemented ones.

## Downloads

- Release page: https://auroraforge.live/#downloads
- Windows x64: https://auroraforge.live/downloads/AuroraForge-NT100-Setup-2.1.11-x64.exe
- Linux x64: https://auroraforge.live/downloads/AuroraForge-NT100-2.1.11-Linux-x64.tar.gz
- Source ZIPs: https://auroraforge.live/source.html
- Install guide: https://auroraforge.live/install.html
- CAK guide: https://auroraforge.live/cak-foundry.html

The GitHub Release carries the Windows updater files.

## Notes

- Windows binaries are not code-signed; SmartScreen may warn on first run.
- No sign-in, Patreon gate, Discord role check, or in-app verifier.
- Aurora Forge source is GPL-3.0-or-later. Third-party components keep their own licenses.
