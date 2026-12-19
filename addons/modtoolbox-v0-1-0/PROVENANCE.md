# PROVENANCE — `modtoolbox-v0-1-0`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `ModToolbox v0.1.0` (T2, .NET tool — **specification only**)
**Input (read-only):** `D:\Addons-Torip\decompile\ModToolbox_v0.1.0\ModToolbox_v0.1.0\`

---

## 1. What was read

| Path | How | SHA-256 |
|---|---|---|
| `ModToolbox\ModToolbox.TributePlugin.dll` (103,424 B) | full `ilspycmd` 7.2.1 project decompile (14 files) + per-type listing | `9BF136EDFF165FA56DAC580D96D9AC0365A591B22E2A1B8CAD4F401AC209DD16` |
| `ModToolbox\plugin.json` | read | `0F123A4E3AD8B3047DA8539795B106581C02FC27CA020740E199AFE307D90C91` |
| `ModToolbox\ModToolbox.TributePlugin.deps.json` | read | `B007A5CD6083EE8069110003E2D93071A97142033ECD26A78B089B4529F131A6` |
| `INSTALL.txt` | read in full | `6FEBD37B608A98998E30AC46B57715FD7CAA41BBE4D4E6966D6A725C3C006382` |
| `install.ps1`, `installer_common.ps1`, `Install Mod Toolbox.bat` | hashed; installer behaviour taken from `INSTALL.txt` | see RECON §1 |
| `addons/showtabs-v1-3-1/SPEC.md` §10 | read, cited for the plugin-host contract | n/a (our own document) |

Nothing under the input folder was written, moved or deleted. Evidence at
`.local/addons-analysis/modtoolbox-v0-1-0/` (`ilspy/project/`, 14 `.cs` files). Not committed.

## 2. What was learned

Written up in SPEC.md:

1. The three capabilities and that they are independent: file moving (Mod Sets), a readmostly lint
   over Tribute's model (Health Check), and save-slot snapshotting (Universe Saves).
2. That the plugin **parses no game file at all** — every structural fact comes from `ITributeHost`,
   and two id families are read out of formatted display strings.
3. The exact rule set of the health check: 15 finding conditions with levels, fixes, ordering, the
   `Careful` flag and the model-folder bail-out.
4. The exact mod-set semantics: the folder *is* the state, apply is non-transactional, the undo
   record, the clash report, and the game-folder discovery order.
5. The Universe save flow, including Tribute's export-file discovery heuristic (2-second window,
   exclude `BakeMe*`/`Plugins`, prefer "univ").
6. That `Sheet.cs`, `SheetCache.cs` and `WikiPage.cs` are dead code in this build.

## 3. What was written

`RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`. **No `src/`, no `tests/`, no implementation** —
the handoff requires a different agent to implement a T2 item, and this task was specified as
specification-only.

No decompiled C# was copied into the deliverables. The spec states rules and, at most, one-line
illustrations of a call (for example the `AddTool` registration), which is permitted as evidence.

## 4. Statement on copying

* No source file, function body, string table, icon or asset from the input was copied.
* No binary from the input is in the repository.
* Behaviour is described in our own words, with `File.cs → member` evidence addresses instead of
  quoted code.
* The `ITributeHost` member names and the block/finding vocabulary are API identifiers of the host
  platform, not the author's expression.

## 5. Authorship / scope check

The tool manages a user's own mods and saves for a single-player game. It contains no payment check,
DRM, anti-cheat interaction or network code. Nothing here required declining on authorship grounds;
the declines in SPEC §9 are scope decisions (UI, installer, dead code, hosting their assembly).

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; hashes taken before use.
* Writes limited to `C:\nt100-codebasemain\addons\modtoolbox-v0-1-0\` and
  `.local\addons-analysis\modtoolbox-v0-1-0\`.
* No file in `animation/tools`, the loader tree, `inventory/`, `docs/private/`, `addons/_tools/` or
  another addon's folder was modified.
* No git operation was performed.
* No game was launched; no process or window was monitored.
* No secret, token or key was read or printed.
