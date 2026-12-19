# CAK Import UI contract (3-Series)

Status: contract only. No code in this document is implemented yet.
Owner of this document: S5 (documentation/integration planning). Implementation is the lead's.

Purpose: give the lead an exact, guess-free target for wiring the CAK import flow into the
existing 3-Series app, and a fixed vocabulary for what the user is told.

Terminology used here:

- **import folder** - a folder the user picks that contains CAK archives to bring in.
- **scanner** - `cak-import-scan.js`. Fixed name. Reads the folder, returns an import/reject report.
- **classifier** - `cak-import-fixes.js`. Fixed name. Reads a scanner report, marks each rejected
  item as fixable or not, and applies only the fixes the user approves.
- **imported manifest** - `mods/manifest.imported.json`. Same schema as `mods/manifest.json`.
- **loader** - `loaders/Secure-DataCtrlLink-WWE2K26` (`mod_loader.cpp`, `shared/mod_manifest.cpp`,
  `shared/mod_selection.cpp`).

---

## 1. Where it lives in the 3-Series app

### Who owns mod management today

| Concern | File |
| --- | --- |
| The manifest that decides what mounts, and its validation/backup/journal | `umbrella-app/electron/services/mod-manifest-manager.js` |
| Which folder is "your mods folder" (`ModsGoHere`), backups root | `umbrella-app/electron/services/mods-workspace-service.js` |
| Existing single-CAK / folder importer from the previous year (different job: converts 2K19 derived CAKs) | `umbrella-app/electron/services/mod-import-service.js` |
| Collision / load-order scan of `mods/*.cak` | `umbrella-app/electron/services/cak-collision-service.js` |
| The page the user actually sees | `umbrella-app/app/mod-workshop.html` + `umbrella-app/app/assets/js/mod-workshop.js` (section "Enable, disable, and order mods without moving files") |
| IPC registration | channels registered in `umbrella-app/electron/main.js` via `handleIpc(...)`; newer groups live in `umbrella-app/electron/ipc/*.js` and self-register with `register(handleIpc, helpers)` |

`mod-manifest-manager.js` is the owner. It already holds `cakOrder`, `packageOrder`, the 32 CAK /
16 package limits, the "game must be closed" rule, and the rollback-journal write. The import flow
must go through it, not around it.

### Smallest addition (no new window)

One new panel in the existing `mod-workshop.html`, immediately above the current manifest panel:

```html
<section class="ai-panel app-panel">
  <div class="section-label">Import</div>
  <h2>Bring in a folder of CAK mods</h2>
  <p id="importSummary">No folder scanned yet.</p>
  <div class="ai-actions">
    <button class="ai-btn" id="chooseImportFolder">Choose Import Folder</button>
    <button class="ai-btn" id="scanImportFolder" disabled>Scan Import Folder</button>
    <button class="ai-btn secondary" id="showRejected" disabled>Show Rejected Mods</button>
    <button class="ai-btn secondary" id="applyImportFixes" disabled>Apply These Fixes</button>
    <button class="ai-btn" id="commitImport" disabled>Use This Mod Set</button>
  </div>
  <p class="cak-message" id="importMessage" aria-live="polite"></p>
  <div id="importRejected"></div>
</section>
```

Three files are added, none of them a new window:

1. `umbrella-app/electron/services/cak-import-service.js` - thin adapter. Owns the scan cache
   (one in-flight scan at a time, keyed by a generated `scanId`), calls the scanner and classifier,
   and writes the imported manifest through `mod-manifest-manager.js`.
2. `umbrella-app/electron/ipc/cak-import-ipc.js` - `register(handleIpc, helpers)` module, following
   `roster-tables-ipc.js`.
3. The panel above plus a small block in `mod-workshop.js`.

Wiring in `main.js`: one `require` of the ipc module and one `register(handleIpc, { dialog, path,
getModsRoot, workshopServices })` call, alongside the existing ipc modules. No new BrowserWindow,
no new route, no new sidebar entry.

---

## 2. Exact user-facing strings

Rules: plain English, no jargon, no false promises. Never use "corrupt", "invalid", "failed to
mount", "guaranteed", "compatible", "safe". Numbers are substituted at runtime.

### Scan started

```
Checking the folder now. Large folders can take a minute.
```

### Scan finished, nothing imported

```
Checked <seen> files in <folder>. Nothing was imported.
```

### Scan finished, N imported, N rejected (the summary line)

```
Checked <seen> files in <folder>. <imported> imported, <rejected> rejected.
```

Singular forms must be handled: `1 imported, 1 rejected`.

If a limit was hit, append a separate line, never merge it into the counts:

```
Only the first 32 archives are kept. <extra> more were left out because the loader reads at most 32 mod archives at a time.
```

### Rejection line (one per rejected file)

Base line, always the same shape:

```
<file> - <reason> (<fix state>)
```

`reason` must come from the fixed table in section 5. `<fix state>` is exactly one of:

```
you can fix this here
you can fix this here by choosing a different name
this cannot be fixed here
```

Fill-ins (full lines, ready to paste):

```
broken-wall.cak - This file could not be opened as a CAK archive, so nothing was added. (this cannot be fixed here)
SmackdownRoster.cak - Another mod in this folder already uses this name. (you can fix this here by choosing a different name)
old-attire.cak - This archive uses a version this loader does not read. (this cannot be fixed here)
my-mod.cak - This file is larger than the loader can open in one piece. (this cannot be fixed here)
texture-pack.cak - This mod replaces a shared SDB file that another selected mod also replaces. (you can fix this here)
```

When the user asks for detail on a rejection, show this single extra sentence, one at a time:

```
Aurora opened the file and stopped after <n> bytes: <short technical note>.
```

No colour-coded adjectives, no "bad", no "dangerous".

### "Apply these fixes?" prompt

Shown as a confirm dialog with these exact strings:

```
Title:   Apply these fixes?
Body:    Aurora will change <n> file(s) in your import folder. Each change is copied first, so you can undo it.
         These items will stay rejected:
         - <file> - <reason>
         Continue?
Buttons: Apply Fixes / Cancel
```

If every rejection is unfixable, the button must be disabled and the tooltip is:

```
Nothing in this list can be fixed by Aurora. Choose a different folder or remove these files yourself.
```

### Post-fix summary

```
Applied <applied> fix(es). <still> item(s) are still rejected.
```

Then, only when true:

```
Rechecking the folder now.
```

and after the automatic rescan, reuse the summary line. If the rescan was not run:

```
The folder has not been rechecked yet.
```

Two explicit non-claims that must appear after any fix:

```
Renaming or copying a file does not prove the game will load it. Only you can confirm the result in-game.
```

### Not-yet-implemented states (do not fake progress)

```
The import check is not available in this build yet.
The fixes step is not available in this build yet.
```

---

## 3. IPC / API surface

All channels are registered exactly as written. All payloads are plain objects, all responses
plain objects with `ok`, and all thrown/returned errors are strings a user can read (the renderer
shows `error.message` directly, as `mod-workshop.js` already does).

### Preload (renderer-facing names)

```js
cakImport: {
  chooseFolder:  () => invoke('desktop:cak-import-choose-folder'),
  scan:          (request) => invoke('desktop:cak-import-scan', request),
  rejects:       (request) => invoke('desktop:cak-import-rejects', request),
  planFixes:     (request) => invoke('desktop:cak-import-plan-fixes', request),
  applyFixes:    (request) => invoke('desktop:cak-import-apply-fixes', request),
  commit:        (request) => invoke('desktop:cak-import-commit', request),
  discard:       (request) => invoke('desktop:cak-import-discard', request)
}
```

### 3.1 `desktop:cak-import-choose-folder`

Request: none. `dialog.showOpenDialog({ title: 'Choose the folder of CAK mods to import',
properties: ['openDirectory'] })`.

```js
// cancel
{ ok: false, canceled: true }
// picked
{ ok: true, folder: 'C:\\Users\\a\\Downloads\\mods-pack' }
```

### 3.2 `desktop:cak-import-scan`

Request:

```js
{ folder: '<absolute path>', mode: 'add' | 'replace' }   // mode defaults to 'add'
```

`mode` means: `add` = keep whatever the imported manifest already lists and add the new files;
`replace` = the imported manifest becomes exactly this scan's result.

Response:

```js
{
  ok: true,
  scanId: 'scan-2026-11-11T21-44-02-123Z-8f2c',
  folder: '<absolute path>',
  mode: 'add',
  startedAt: '<ISO>',
  finishedAt: '<ISO>',
  counts: { filesSeen: 44, imported: 39, rejected: 5, fixable: 2 },
  imported: [
    { file: 'ArenaPack.cak', bytes: 18233423, sha256: 'AB12...', entryCount: 412, archiveKey: 3120451 }
  ],
  rejected: [
    {
      id: 'rej-0001',
      file: 'broken-wall.cak',
      bytes: 1204,
      reasonCode: 'not-a-cak',
      reason: 'This file could not be opened as a CAK archive, so nothing was added.',
      fixAvailable: false,
      fixId: null,
      detail: ''
    }
  ],
  limits: { maxCaks: 32, maxPackages: 16, truncated: false, extraSkipped: 0 },
  warnings: ['Only the first 32 archives are kept. 7 more were left out.']
}
```

`imported` and `rejected` are capped at 32 and 500 entries respectively in the IPC response; the
full lists stay in the cached scan and are paged through `desktop:cak-import-rejects`.

Error cases return a thrown `Error` with a user-readable message, e.g.
`The folder no longer exists. Choose it again.`

### 3.3 `desktop:cak-import-rejects`

Request:

```js
{ scanId: 'scan-...', offset: 0, limit: 50 }
```

Response:

```js
{ ok: true, scanId: 'scan-...', total: 512, offset: 0, limit: 50,
  rejected: [ /* same row shape as cak-import-scan, including detail */ ] }
```

Errors: `That scan is no longer available. Scan the folder again.`

### 3.4 `desktop:cak-import-plan-fixes`

Pure planning. Writes nothing.

Request:

```js
{ scanId: 'scan-...', rejectIds: ['rej-0001'] }   // omit rejectIds to plan all fixable items
```

Response:

```js
{
  ok: true,
  scanId: 'scan-...',
  planned: [
    { rejectId: 'rej-0002', file: 'SmackdownRoster.cak', fixId: 'rename',
      action: 'Rename to SmackdownRoster-2.cak',
      touchesDisk: true, reversible: true }
  ],
  notPlanned: [
    { rejectId: 'rej-0001', file: 'broken-wall.cak', why: 'This cannot be fixed here.' }
  ]
}
```

`touchesDisk: true` means the confirm prompt in section 2 must be shown before
`cak-import-apply-fixes`. The renderer must never auto-confirm.

### 3.5 `desktop:cak-import-apply-fixes`

Request (explicit approval is required, `approve` must be the literal `true`):

```js
{ scanId: 'scan-...', rejectIds: ['rej-0001'], approve: true }
```

Response:

```js
{
  ok: true,
  applied: [
    { rejectId: 'rej-0002', fixId: 'rename', before: 'SmackdownRoster.cak',
      after: 'SmackdownRoster-2.cak', backup: 'C:\\...\\AuroraForge-Backups\\import-...\\SmackdownRoster.cak' }
  ],
  stillRejected: [ { rejectId: 'rej-0001', file: 'broken-wall.cak', why: 'This cannot be fixed here.' } ],
  rescanRecommended: true,
  rescanRan: false
}
```

Guards, all mandatory:

- `approve` not exactly `true` -> throw `Applying fixes needs your confirmation.`
- game running -> throw `Close WWE 2K26 before changing mod files.` (same rule as `mod-manifest-manager`)
- any target outside the scanned import folder -> throw `Aurora only changes files inside the import folder.`
- always copy to `mods-workspace-service.js` backup root before the first write.
- never delete a file. Renames and copies only.

### 3.6 `desktop:cak-import-commit`

This is the only call that produces the loader-visible manifest.

Request:

```js
{ scanId: 'scan-...', cakOrder: ['ArenaPack.cak', 'RingMat.cak'], packageOrder: ['CustomMusic.pck'] }
```

Response:

```js
{
  ok: true,
  importedManifest: 'C:\\...\\WWE 2K26\\mods\\manifest.imported.json',
  sha256: 'AB12...',
  caks: 2,
  packages: 1,
  skippedRejected: 5,
  operationId: 'op-...',
  validation: { collisions: 'scanned', sharedSdbConflicts: 0, unreadableEnabled: 0 }
}
```

Rules the commit must enforce, reusing existing code:

- go through `mod-manifest-manager.js` (`validateOrder`, `validateSharedSdbProviders`) so the same
  32/16 limits, duplicate rules and shared-SDB refusal apply.
- refuse while the game is running.
- back up any existing `manifest.imported.json` to the journal rollback folder before replacing it.
- write UTF-8 **without BOM**, atomically (`tmp` + rename), and re-read to verify the hash.
- reject `cakOrder` entries that are not in the scan's `imported` list:
  `Manifest refused: a listed file is not part of this scan. Scan the folder again.`

### 3.7 `desktop:cak-import-discard`

```js
// request
{ scanId: 'scan-...' }
// response
{ ok: true, discarded: true }
```

Frees the cached scan. No disk writes. The renderer calls this when the user leaves the panel.

### 3.8 Scanner and classifier call shape (internal, fixed module names)

```js
// umbrella-app/electron/services/cak-import-scan.js
const { scanImportFolder } = require('./cak-import-scan');
scanImportFolder({ folder, knownCaks, maxCaks, maxPackages, openArchive, readDictionary, log })
  -> { folder, filesSeen, imported, rejected, limits, warnings }

// umbrella-app/electron/services/cak-import-fixes.js
const { planFixes, applyFixes } = require('./cak-import-fixes');
planFixes({ scan, rejectIds, backupRoot, log }) -> { planned, notPlanned }
applyFixes({ scan, rejectIds, backupRoot, approve, log }) -> { applied, stillRejected }
```

Neither module touches IPC, Electron dialogs, or `manifest.json`. If the other workers put these
files somewhere other than `umbrella-app/electron/services/`, only the two `require` lines in
`cak-import-service.js` change; the IPC surface above does not.

---

## 4. Flow

```text
[user picks import folder]
        |
        v
choose-folder  ->  desktop:cak-import-scan
                        |
                        v
                  cak-import-scan.js
                  - list regular direct-child *.cak
                  - open each archive read-only
                  - compare names and shared SDB paths
                        |
              +---------+----------+
              |                    |
        opens cleanly        does not open / rule broken
              |                    |
              v                    v
        imported[]            rejected[] (reasonCode, fixAvailable)
              |                    |
              +---------+----------+
                        |
                        v
              scanId kept in memory (nothing written)
                        |
                        v
        renderer: "<n> imported, <n> rejected"
                        |
                        v
        [user presses "Show Rejected Mods"]  -> desktop:cak-import-rejects
                        |
                        v
        [user presses "Apply These Fixes"]   -> plan-fixes -> confirm prompt
                        |
                        v
                 apply-fixes (approved only, backups first)
                        |
                        v
                 automatic rescan (new scanId)
                        |
                        v
        [user presses "Use This Mod Set"] -> desktop:cak-import-commit
                        |
                        v
        mod-manifest-manager: validate order, shared SDB, 32/16 limits
                        |
                        v
        mods/manifest.imported.json  (version 1, cakOrder, packageOrder only)
                        |
                        v
        loader: manifest.imported.json present
                 -> mount ONLY the listed archives, in the listed order
                 -> ignore unlisted mods/*.cak
                        |
                        v
        game restart -> mount summary in DataCtrlLink.log
```

Required loader change (lead's call, not this document's): `load_mod_manifest` currently reads only
`mods/manifest.json`, and `discover_mods` + `merge_discovered` add every `mods/*.cak` with
`enabled = true`. For the flow above, when `manifest.imported.json` exists and parses, the loader
must treat it as the complete mount list and not auto-add unlisted archives.

---

## 5. Failure wording rules

### Never claim

| Do not write | Why |
| --- | --- |
| "corrupt" | Nothing in the flow proves corruption. A file that fails to open may be a different format, a partial download, or a rename. |
| "invalid archive" as a bare statement | Same problem. Say what was observed. |
| "fixed" for a rename/copy | A rename changes a name, not the contents. Say "renamed to ...". |
| "will not crash" / "safe to enable" | Mount success is not playability. Only the owner can confirm in-game. |
| "compatible with your game version" | The scanner reads the CAK container, not every payload it contains. |
| "the game rejected this" | The game was not running. Aurora rejected it. |
| "removed the bad mods" | The flow never deletes. |
| "N mods loaded" | The flow writes a manifest. Loading happens on the next launch. |
| "hash mismatch means tampering" | A mismatch means the file changed since it was recorded. |

### Always phrase observations, not verdicts

State what was attempted, what happened, and what is therefore unknown:

```text
Good:  "Aurora opened the archive header and could not read the file list, so nothing was added."
Bad:   "Corrupt archive."

Good:  "This file has the same name as another mod in the folder, so only one can be used."
Bad:   "Duplicate detected; fix required."

Good:  "This archive replaces a shared SDB file that another selected mod also replaces. Aurora will not choose between them."
Bad:   "Conflicting mods; disable one."
```

### "Cannot be fixed" wording

Three separate cases, three separate sentences. Never merge them.

1. Wrong format or unreadable in a way Aurora cannot repair:
   `This cannot be fixed here. Aurora did not modify the file.`
2. Needs content Aurora cannot produce (merged SDB, rebuilt archive):
   `Fixing this means rebuilding the archive. Aurora does not rebuild mods for you.`
3. Needs a decision only the user can make (which of two mods to keep):
   `You need to choose which of these mods you want. Aurora will not choose for you.`

Never imply a future automatic fix: no "will be fixed in a later step", no "retry to repair".

### Numbers and counts

- Counts describe files, not gameplay: "39 imported" means 39 files were accepted into the list.
- If a count was truncated, say so in the same breath: "Only the first 32 archives are kept."
- Rejected items are never hidden behind a success message. The rejected count is always shown,
  even when it is zero: `<imported> imported, 0 rejected.`

### Evidence boundary

The import panel reports four independent things and must not blur them:

1. what the scanner read, 2. what the fixer changed, 3. what the manifest now contains,
4. what the game did (always unknown until the owner launches).

---

## Current behaviour warning

The shipping loader does not treat `mods/manifest.json` as a whitelist. `discover_mods`
(`src/shared/mod_selection.cpp`) adds every manifest entry **and** every regular direct-child
`mods/*.cak`; `merge_discovered` then sets `enabled = true` for any name with no stored selection,
and `selection_enabled` defaults to `true` when a name is absent. Net effect: every CAK in `mods\`
mounts, and `manifest.json` can only reorder or disable for this and later launches.

That is how 41 archives were all mounted on one launch and world load crashed. The count is not the
disease by itself - the archives were supplied by the user, unread, all at once.

The import flow replaces this behaviour in three steps, and all three are needed:

1. Only scanned-and-accepted files reach `mods\` (the import folder is the review gate).
2. `mods/manifest.imported.json` becomes the complete mount list, not a hint.
3. The loader ignores unlisted `mods/*.cak` while that manifest is present and valid.

Until step 3 lands, "Use This Mod Set" cannot honestly promise a smaller mount count, and the panel
must say so:

```
This build still mounts every CAK in the mods folder. The list above is saved but will not limit what loads until the loader supports it.
```
