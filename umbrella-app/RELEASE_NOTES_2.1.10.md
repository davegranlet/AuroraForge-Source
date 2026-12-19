# Aurora Forge NT100 2.1.10

Patch release for the 2.1.a / Beta 4 line.

## Conversion matrix framework

- **One published matrix:** a new conversion matrix lists every source game and every target game, with the status of each pair and the exact reason anything is not ready.
- **Honest dropdowns:** the From and To lists in the Animation Converter are now built from that matrix. Only pairs marked ready can be selected, and every other pair is labelled with what is still missing.
- **No silent wrong target:** the converter service validates the pair against the matrix and refuses anything that is not built, instead of quietly baking a different game.
- **Readable reasons today:**
  - 2K19 to 2K26: ready.
  - 2K19 to 2K25: waiting on a 2K25 skeleton refresh (FDIR 9.3 native read).
  - 2K19 to 2K20 / 2K22 / 2K23 / 2K24: waiting on a CAK bake profile for that FDIR layout.
  - Any other source: waiting on an in-app motion decoder for that game.

## Also in this build

- 2K19 native Victory layout reconstruction work and the standalone WWE 2K26 loaders installer.
- The 2K26 loader-only installer ships as `AuroraForge-WWE2K26-Loaders-Setup-2.1.10.exe`.

## Downloads

- Release page: https://auroraforge.live/#downloads
- Windows x64: https://auroraforge.live/downloads/AuroraForge-NT100-Setup-2.1.10-x64.exe
- Linux x64: https://auroraforge.live/downloads/AuroraForge-NT100-2.1.10-Linux-x64.tar.gz
- Loaders only: https://auroraforge.live/downloads/AuroraForge-WWE2K26-Loaders-Setup-2.1.10.exe
- Source ZIPs: https://auroraforge.live/source.html
- Install guide: https://auroraforge.live/install.html
- CAK guide: https://auroraforge.live/cak-foundry.html

The GitHub Release carries the Windows updater files.

## Notes

- Windows binaries are not code-signed; SmartScreen may warn on first run.
- No sign-in, Patreon gate, Discord role check, or in-app verifier.
- Aurora Forge source is GPL-3.0-or-later. Third-party components keep their own licenses.
