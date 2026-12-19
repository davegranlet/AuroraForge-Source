# AuroraForge NT100 2.2.2 — Free 2-Series update

This release brings the current AuroraForge 3-Series workbench code into the free 2-Series app. It remains free to use; Patreon and Discord are not required.

## What changed

- Corrected the 2-Series title, sidebar, home screen, FAQ, and About page so the free app identifies itself as 2-Series without 3-Series access labels.
- Removed misleading membership and source-status copy from the free app.

- Carries the current app editors, services, readers, writers, and tools into a free 2-Series build.
- Keeps the original 2-Series Windows app identity and user-data location so it installs over the existing 2-Series app and alongside the separately installed 3-Series app.
- Removes the Patreon/Discord access requirement from the 2-Series build. The 3-Series build keeps its own access flow.
- Uses a dedicated public 2-Series GitHub Releases feed for Windows auto-updates, separate from the 3-Series release feed.
- Provides a native Linux x64 application archive.
- Publishes the full source archive for this release under GPL-3.0-or-later. Private verifier service code, private research, and game data are excluded.

## Downloads

- Windows x64 installer: `AuroraForge-NT100-Setup-2.2.2-x64.exe`
- Linux x64 archive: `AuroraForge-NT100-2.2.2-Linux-x64.tar.gz`
- WWE 2K26 loaders: `AuroraForge-WWE2K26-Loaders-Setup-2.2.2.exe`
- Complete source: `AuroraForge-NT100-All-Source-2.2.2.zip`
- Windows updater metadata: `latest.yml` and the matching installer blockmap are attached to the GitHub release.
- SHA-256: `SHA256SUMS-2.2.2.txt`

## Notes

- Existing 2.1.14 installations use the old private GitHub update endpoint and cannot discover this public feed automatically. Install 2.2.2 once from the Windows installer; subsequent 2-Series updates use the new public feed.
- This release has not been runtime-validated in WWE 2K26. Feature status remains as shown by each editor in the app.
- Windows binaries are not code-signed; Windows SmartScreen may show its standard first-run warning.
