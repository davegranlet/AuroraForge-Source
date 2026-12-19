# Aurora Forge NT100 2.1.14

Patch release for the 2.1.a / Beta 4 line.

## 100% Not Tribute is now a main app destination

- **Sidebar link on every page:** 100% Not Tribute is a top-level item next to Inspect & Convert, so it is reachable without opening the Tools page first.
- **Forge Home links:** the home hero, job lane, and workbench card all open the hub directly.
- **Plain-language definition:** the hub now states that Tribute is a separate third-party WWE 2K26 editor suite, and that 100% Not Tribute is AuroraForge's own forward-facing editor layer built on Aurora readers and writers.
- **No Tribute dependency:** nothing from Tribute is bundled, copied, installed, or required at runtime.
- **Honest status per card:** Working, Experimental, Read-only, and Planned are reported separately. A planned card is not a shipped editor.

## What the hub tracks

The catalog lists 11 AuroraForge capabilities and 14 Tribute-parity targets:

- **6 Working tools:** CAK Foundry, DDS/PNG Converter, Audio Studio, Universe Profile Editor, Mod Manifest Manager, and Folder Audit/File Comparison.
- **3 Experimental writers:** Entry Studio, 2K19 to 2K26 Animation Converter, and the registry batch writer.
- **2 Read-only inspectors:** Aurora Format Inspector and Character Preview.
- **14 Planned editors:** wrestler/attire slots, Default data, entrance/victory templates, teams, renders, arenas, props, belts, movies/GFX, crowd signs, movesets, move data, match types, and models/materials.

Planned means the dedicated Tribute-style editor screen is not shipped yet. Seven of those targets already have an Aurora reader/writer behind the Advanced Writer — wrestler slots, Default data, entrance/victory, teams, renders/nameplates, movesets, and move data — and each card names that engine. The reader/writer foundation is not presented as a finished editor.

Every capability card now also shows the Tribute area it targets and the Aurora reader/writer engine behind it.

## Also in this build

- Two-dropdown conversion matrix retained. One-click conversion is still **2K19 to 2K26 only**; every other pair stays disabled with its reason until that pipeline exists.
- Oodle fallback, Audio Studio FFmpeg folder support, CAK Foundry guide, and install guide retained.
- Regression checks now fail the build if any app page loses the 100% Not Tribute sidebar link or contains a Unicode replacement character.

## Downloads

- Release page: https://auroraforge.live/#downloads
- Windows x64: https://auroraforge.live/downloads/AuroraForge-NT100-Setup-2.1.14-x64.exe
- Linux x64: https://auroraforge.live/downloads/AuroraForge-NT100-2.1.14-Linux-x64.tar.gz
- Source ZIPs: https://auroraforge.live/source.html
- Install guide: https://auroraforge.live/install.html
- CAK guide: https://auroraforge.live/cak-foundry.html

The GitHub Release carries the Windows updater files.

## Notes

- Windows binaries are not code-signed; SmartScreen may warn on first run.
- No sign-in, Patreon gate, Discord role check, or in-app verifier.
- Aurora Forge source is GPL-3.0-or-later. Third-party components keep their own licenses.
