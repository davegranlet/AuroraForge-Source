# Addons cleanroom programme

Source of truth for the work: `inventory/addons-decompile/WORK-QUEUE.json`.
Brief: `docs/private/aug26/HANDOFF-ADDONS-CLEANROOM-2026-11-09.md`.

Input set (read-only, never written): `D:\Addons-Torip\decompile`.

## Purpose

Aurora Forge must own a capability for everything in the addon set: a format
reader/writer, an editor operation, a loader plugin, or our own asset pipeline.
We do not redistribute other people's binaries, assets or near-identical code.

## Layout

```
addons/
  README.md              this file
  _tools/                lead-owned shared tooling (workers: read-only)
    ghidra/              headless import + decompile export
    work-queue.mjs       queue state CLI (lead only)
  <slug>/
    RECON.md             file list, hashes, classification, dependencies
    SPEC.md              behaviour/format spec written from evidence, no code copied
    REPORT.md            decision, implementation summary, tests, gaps
    PROVENANCE.md        what was read, what was learned, "nothing copied"
    src/                 our implementation (only when decision = implement)
    tests/               our tests and our own fixtures
```

Analysis evidence (decompiler output, strings dumps) is written to
`.local/addons-analysis/<slug>/export/` and is **never committed**. Decompiler
output is evidence about someone else's binary, not our source.

## Pipeline (per item)

1. Recon, 15 min cap: list files, classify PEs, hash, note config/dependencies.
2. Spec from evidence.
3. Decision: `implement`, `integrate-existing`, or `decline` (with reason).
4. Implement, reusing existing Aurora readers (`animation/tools/*`,
   `aurora-formats/*`, `loaders/Secure-DataCtrlLink-WWE2K26`).
5. Test offline. No game launch.
6. Verify: re-read spec, run tests, grep for distinctive literals from the original.
7. Report + provenance, then the lead marks the queue item `done`.

## Hard rules

- **3-Series only (owner decision, 2026-11-09).** 2-Series 2.2.7 is the final feature release of
  the free line; that line now takes bug fixes only, for code already shipped in it. Everything in
  this programme is new capability, so all integration notes target the **3-Series** app (repo
  `umbrella-app` is on 3.0.x). Never propose a 2-Series change, never target the 2-Series updater
  channel, and never let a 2-Series patch absorb a 3-Series feature.
- Read-only input; hash before relying on a file.
- Cleanroom: no copied source, strings, icons, translations or assets. Quote at
  most a few lines in a report as evidence; never paste a function body into `src/`.
- Spec first; for T2/T3 a different agent implements than the one that wrote the spec.
- No binaries or assets from the input set in git.
- No game launch, no writes to the installed game/mods/sound/CAK slot.
- No git commits or pushes by workers; the lead reviews and commits.
- Never print secrets.
- One owner per item.

## Tooling

| Need | Tool |
|---|---|
| x64 native decompilation | `addons/_tools/ghidra/run-headless.ps1 -Slug <slug> -InputFile <path>` (Ghidra 12.2 + Temurin 25) |
| Quick PE facts (sections, imports, CLR) | `python` + `pefile` 2024.8.26 |
| Quick disassembly / pattern scan | `python` + `capstone` 5.0.7 |
| .NET decompilation | `C:\nt100-codebasemain\.local\installed-tools\ilspycmd\ilspycmd.exe` (7.2.1.6856, installed 2026-11-09 for dotnet 6.0.421) |
| Existing format readers | `animation/tools/*`, `aurora-formats/*` |
| Aurora loader plugin framework | `loaders/Secure-DataCtrlLink-WWE2K26/src` (`addon_registry.*`, `src/plugins/*`) |

## External inputs in tests

Never bake an absolute machine path (the input root, the reference extraction, the game
directory) into shipped code or a committed test. Read them from environment variables:

- `AURORA_ADDONS_INPUT` — root of the add-on input set
- `AURORA_2K26_EXTRACT` — the `…\Root` directory itself (it already ends in `\Root`; do not append
  another one). That tree contains more than one copy of some stock files — the authoritative game
  tree is the one under `Root`, which is why the variable points there.

Skip real-file checks cleanly when a variable is unset, and say so in `REPORT.md`.
`addons/_tools/verify-cleanroom.mjs` fails a file that hardcodes the input root.

## What the `.dlp` container actually is

Measured 2026-11-09: every `.dlp` inspected so far (`TRIBUTE_JiggleForce.dlp`,
`AltAttireRenderLimitUnlocker.dlp`, `ManagerBrawl.dlp`, `NoManagerEject.dlp`,
`ShowTabs.dlp`) is a plain Windows PE32+ image (x64, `MZ`/`PE\0\0`, no CLR
directory). The extension is a naming convention used by the Tribute loader, not
a packed container. Record the measured facts per item; do not assume.

Loader contract measured across the `.dlp` set (`tribute-jiggleforce-v1-2` SPEC Part A):

- No export directory and no delay imports. The host cannot `GetProcAddress` an entry
  point; execution starts at the standard `DllMain`, which starts its own worker thread.
  A `.dlp` is self-contained: it finds its own path, reads its own config, scans the game
  image, and installs its own hooks. It calls no host API.
- `.fptable`, when present, is a reserved `0x100`-byte zero-filled writable scratch section
  used as a lazy function-pointer cache (identical geometry in the six files that carry it,
  no relocations into it). It is **not** part of the loader contract: images without it load
  fine. Ignore it in later items.

So "plugin support" in Aurora means our own `.ftrib` module registered with the loader —
never loading, wrapping or re-hosting a third-party `.dlp`.

### The CakeHook-family variant

`.dlp` files built for CakeHook are **not** standalone. They rendezvous through a proxy
`dinput8.dll` that exports `getGlobalCKGuiLink` / `setGlobalCKGuiLink` (one process-wide
pointer) and, optionally, a registry (`getGlobalModMenuApiV3`,
`publishGlobalCakeHookHostApiBundleV1`, `setGlobalModMenuApiV3`,
`setGlobalCakeHookGraphicsApiV4`). There is no manifest, shared memory or named object:
publication of the link object doubles as the framework's single-instance lock. A `.dlp`
in a `plugins\` folder may therefore be loaded by the Tribute loader *or* by CakeHook.

Layout, resolution order and validators: `addons/cakehook-3-0-2/SPEC.md` Part A and
`src/framework_contract.*`. Comparison with the standalone `.dlp` measured in
`tribute-jiggleforce-v1-2`: same PE container, but exports and host discovery matter.
