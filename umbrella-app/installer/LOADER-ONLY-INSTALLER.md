# AuroraForge WWE 2K26 Loader Installer

This installer is intentionally separate from the AuroraForge desktop application. It installs only:

- Secure DataCtrlLink (`dinput8.dll`)
- AuroraForge CAK Mod Loader
- AuroraForge Custom Music Loader

It asks for the folder containing `WWE2K26_x64.exe`, verifies the embedded bundle, backs up existing loader files, installs through temporary verified copies, and records rollback state. Uninstall restores unchanged original files and preserves loader files modified by the user after installation.

Build and verify:

```powershell
npm run dist:loaders
npm run verify:loaders
```

Output:

```text
dist/loader-installer/AuroraForge-WWE2K26-Loaders-Setup-<version>.exe
```
