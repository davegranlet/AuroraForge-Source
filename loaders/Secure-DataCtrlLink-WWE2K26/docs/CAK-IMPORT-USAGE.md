# CAK import, mod mounting and the in-game panel — instructions

Applies to the 3-Series Secure DataCtrlLink loader (build `d507ccb3…`) and later.

## 1. What changed and why

The loader used to mount **every** `.cak` in `mods\`. That meant abandoned experiments mounted too —
41 archives at one point — and the game failed to load a world.

Now the loader mounts **only what a manifest lists**:

- `mods\manifest.json` — your curated list (written by you or the app).
- `mods\manifest.imported.json` — written automatically by the import scanner, and only for archives
  that passed validation.

Anything in `mods\` that is not listed does not mount. It is not deleted, and it stays visible to the app
for toggling later.

## 2. Adding a mod (the intended route)

1. Put the new archive in `<game>\import\` — **not** in `mods\`.
2. In Aurora, press **Scan import folder** (or run
   `node animation/tools/cak-import-scan.js "<game folder>"`).
3. The scanner validates each archive with the CAK reader and writes:
   - `mods\manifest.imported.json` — accepted archives only
   - `mods\import-scan-report.json` — every accepted and rejected archive with a reason
4. Launch the game. Accepted archives mount in the order listed; rejected ones never do.

Nothing in `import\` is mounted directly, so a bad file cannot break a launch.

## 3. When an archive is rejected

Each rejection carries a plain-language reason and, when the tooling can do it, a fix:

| Reason | Fix available |
|---|---|
| Older game generation | Re-wrap through CAK Foundry |
| Catalogue names unresolved | Rebuild from a sibling `<name>\` or `<name>.files\` folder |
| Wrong key / renamed archive | Rebuild from the source folder with the intended name (a plain rename is **not** a fix) |
| Exact duplicate of a mounted archive | Drop the copy |
| Newer generation than this loader reads | No — needs a newer loader |
| Truncated / unreadable | No — the bytes are missing |
| Conflicts with another mod's tables | No — decide which one you want |

"Apply fixes" never deletes anything: it backs up first, rewrites in place, re-validates, and only then adds
the archive to `manifest.imported.json`.

## 4. Manual control (no app)

- Mount a specific archive: add its filename to `cakOrder` in `mods\manifest.json`, then launch.
- Stop mounting one: remove it from both manifests.
- Disable one without editing manifests: add it to `mods\mod-selection.json` as disabled.

## 5. In-game panel (F8)

**F8** opens the mod panel in game. The panel is part of the loader (`dinput8.dll`), so
no addon, no `addons.txt` entry and no separate `AuroraForge.NoticeOverlay.ftrib` file is
required: arrow keys move, **Space** toggles the selected mod, **Enter** saves, **Esc**
closes. Toggles are written to `mods\mod-selection.json` and apply on the next launch.

If F8 does nothing, the loader did not reach its overlay stage — check `DataCtrlLink.log`
for the `Notice:` lines, which name the exact failing stage (`disabled - <reason>`).

## 6. Rollback

Every step keeps a `.bak`: `dinput8.dll.*.bak` for the loader, `manifest.json.before-*.bak` for manifests.
Copy the `.bak` back and relaunch.

---

## Changelog entry — draft for the next 3-Series release

> Do **not** paste this into `VERSION-HISTORY.md` until the release is being cut: that file generates the
> public changelog and its announcer.

```markdown
## 3.0.x - unreleased

- **Mods mount only when listed.** The loader no longer auto-mounts every `.cak` in `mods\`; it mounts
  `manifest.json` and `manifest.imported.json` in order, honours per-mod disables, and fails closed on an
  invalid manifest. This fixes launches that died because abandoned experiment archives were mounted
  alongside real mods.
- **Import folder with validation.** New `<game>\import\` folder plus a scanner (`cak-import-scan`) that
  validates each archive, writes `manifest.imported.json` for the ones that pass, and reports the rest with
  a plain-language reason. Where a safe fix exists it is offered, applied only with confirmation, and the
  archive is re-validated afterwards.
- **In-game panel.** F8 opens the mod panel; it is drawn by the loader itself, so no overlay addon is
  needed. Arrow keys select, Space toggles, Enter saves, Esc closes.
- **Loader approval list.** The approval table now carries the installed builds of CAK Mod Loader and
  Custom Music Loader in the slot the loader actually consults, so a registered build is no longer rejected
  because an older build of the same plugin sat ahead of it.
```
