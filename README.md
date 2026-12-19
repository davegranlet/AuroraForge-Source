# Aurora Forge — current source and Main Workbench

Current release: **3.0.17** (Development line) and **2.2.15** (Stable line). Both lines build from this
same source tree; the Stable line is produced with `umbrella-app/electron-builder.2-series.config.cjs` and
`AURORA_RELEASE_VERSION`.

Where things live:

| Kind | Location |
|---|---|
| Current rules and state | `AGENTS.md`, `docs/private/aug26/CURRENT-STATE.md` (private, not in Git) |
| Long-form handbooks and reviews | `docs/guides/` |
| Raw investigation output (dumps, captured tables) | `research/artifacts/` |
| Historical one-off probe scripts, kept as evidence | `tools/scratch/` |
| Generated review bundles and benchmark data (local only, deliberately not in Git) | `CODE-REVIEW-2026-11-04/`, `bench/`, `outputs/` |
| Supported tools and libraries | `animation/tools/`, `umbrella-app/electron/services/`, `loaders/` |

`docs/guides/`, `research/artifacts/` and `tools/scratch/` each carry a `README.md` that indexes every file
and says what it is. The scripts in `tools/scratch/` are not supported tools: they document how findings were
produced, and several expect absolute game paths.

Publishing rules: all source stays on GitHub. Public downloads, including the Windows installer, Linux archive, zipped source releases, and checksums, are hosted on [auroraforge.live](https://auroraforge.live/#downloads). GitHub Release pages link to the website. The Windows auto-updater stays on GitHub Releases. See [PUBLISHING.md](PUBLISHING.md).

This repository contains the current Aurora Forge tool source, including shared
libraries, native helper projects, animation workflow scripts and one-off
utilities. The Windows application is distributed as one Main Workbench download.

Start with [BUILD-CURRENT.md](BUILD-CURRENT.md) for the source map, build commands,
runtime requirements and verification steps.

The current app entry is umbrella-app/electron/workbench-main.js. Its Tool
Library exposes the included code and supports Node command tools, exported
JavaScript functions and host-runtime launches for Python, PowerShell and .NET
projects. Specialized CAK, PAC, animation, audio and texture pages use the shared
desktop services. Generated copies are synchronized from canonical sources.

CAK Foundry source is in cak-foundry. Current animation readers, writers,
converters and validators are in animation/tools. Entrance and Victory one-offs
are in animation/workflows. SOURCE-SNAPSHOT.json identifies exact released
source files by SHA-256 when viewing a release snapshot.

Research notes, logs, dumps, game inputs, secrets, private verifier backend and
generated decompilation output are excluded. Authored analysis utilities are
source code and are included. Runtime dependencies and synthetic or
specimen-specific validation have their own requirements; source availability
does not certify every game conversion or every historical script as complete.