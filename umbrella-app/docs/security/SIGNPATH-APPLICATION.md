# SignPath Foundation application — AuroraForge NT100 (2-Series)

Draft application text. Copy the sections below into SignPath's application form and
adjust any field they name differently.

## Project

| Field | Value |
|---|---|
| Project name | AuroraForge NT100 (2-Series) |
| Repository | https://github.com/davegranlet/AuroraForge-NT100 (public) |
| License | GPL-3.0-or-later (`LICENSE` at the repository root, SPDX header included) |
| Website | https://auroraforge.live |
| Releases | https://github.com/davegranlet/AuroraForge-NT100-2-Series-Releases |
| Maintainer | Dave Granlet (VikingStudios), sole author |
| Language / stack | Electron (Node.js 20+), C++ loaders, PowerShell/Node build scripts |

## What the software is

AuroraForge NT100 is an offline Windows desktop application for modding WWE 2K26 on
PC. It reads and writes the user's own game files and their own project folders: CAK
archives, JSFB tables, SDB databases, entrance/victory data, textures and audio. It
has no telemetry, no advertising, no background service, and no remote code
execution. The only network access is an optional update check against GitHub
Releases and, when the user explicitly asks for it, downloading the same published
release.

The 2-Series is the free, open-source line. Its complete source is published in the
same repository and in every release's All-Source archive.

## Artifacts to sign

| Artifact | Type | Why it needs signing |
|---|---|---|
| `AuroraForge-NT100-Setup-<version>-x64.exe` | NSIS installer (electron-builder) | Unsigned NSIS self-extractors attract generic heuristics and SmartScreen warnings |
| `AuroraForge-WWE2K26-Loaders-Setup-<version>.exe` | NSIS installer (makensis) | Currently flagged by one engine as `Malware-Cryptor.NSISex.Heur`, a documented NSIS false-positive class |
| `AuroraForge NT100.exe` (payload inside the installer) | Electron executable | The inner binary is scanned independently of the installer |

## Build

```
cd umbrella-app
npm ci
$env:AURORA_RELEASE_VERSION = '<version from the tag>'
npm run build:free-2-series
```

- Node.js 20 or newer; Windows runner.
- `npm run verify` must pass before building; it is a source/syntax gate.
- The loader DLL is built from `loaders/Secure-DataCtrlLink-WWE2K26` with
  `build.ps1` (clang++/LLVM-MinGW) and embedded into the loaders installer.
- No prebuilt binaries are downloaded into the build; the only external inputs are
  npm packages pinned by `umbrella-app/package-lock.json`.
- Builds are made from a tagged commit in the public repository.

## Why signing matters here

The 2-Series has been shipped unsigned. VirusTotal reports **0 of 75 engines** on the
installer and **1 of 75** on the loaders installer, where the single detection is
VBA32's `Malware-Cryptor.NSISex.Heur` — a heuristic for the NSIS installer format
itself (see https://nsis.sourceforge.io/NSIS_False_Positives). Windows SmartScreen
also warns on every new unsigned build.

Signing lets users verify the publisher instead of trusting an anonymous binary, and
removes the class of false positive that currently requires a manual report per
release.

## Scope and exclusions

- Only the **2-Series** artifacts listed above are submitted. The separate 3-Series
  build is a paid, closed-source line and is deliberately **not** part of this
  application.
- Private research material, game data, credentials and the entitlement verifier are
  not in the public repository and are not part of any signed artifact.
- The project does not include or redistribute WWE game assets.

## Commitments

- Every submitted artifact is built from the public repository at the tagged commit.
- The signing pipeline will be published in the repository so the process is
  reviewable.
- The project will keep the GPL-3.0-or-later source available for each signed release.
