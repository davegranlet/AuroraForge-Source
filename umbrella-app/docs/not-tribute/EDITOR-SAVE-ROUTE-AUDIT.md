# Editor save-route audit — active project recording

Date: 2026-11-08. Scope: does every editor write route record its result on the
prompt-created project record?

## Method

- `rg -n "recordStudioEditorSave\(" umbrella-app/electron/main.js` → 35 call
  sites in `umbrella-app/electron/main.js` (the definition itself is not counted).
- `rg -o "handleIpc\('desktop:[a-z0-9-]+'" umbrella-app/electron/main.js` →
  the full renderer→main route list (about 190 routes).
- Each write-capable route was classified as **recorded** (wrapped in
  `recordStudioEditorSave`), **intermediate** (staging/selection, not a saved
  artifact), or **gap** (produces a saved artifact but is not recorded).

`recordStudioEditorSave(operation, wrestlerId, result)` is a no-op unless
`activeStudioProjectFile` is set (a prompt project was opened through
`desktop-bridge.js`). Standalone editor use is therefore unchanged, and a
recorded entry appends `{operation, wrestlerId, saved_at, root, sha256, hashes,
receipt}` while forcing `package_verified = false` and `game_verified = false`.
The record logic lives in `electron/services/studio-project-record.js`
(`recordStudioSave`) and is covered by `studio-project-record.test.js`.

## Recorded (35 call sites)

Universe profile copy/merge, WGE generic save copy, Entry Studio
create/write/roster-action/bake/stage, audio package build/import, arena profile
copy, prop map copy, props positions copy, Ent/Vic save, moveset save,
attributes save, attire save, roster `apply`, wrestler-slot, character-details,
character-mapping edit/new, arena slot/rename, movie GFX save, clips
replace/retime/splice, plus the eight artifact routes below.

## Artifact routes wired on 2026-11-08

| Route | Artifact | Operation | Receipt |
|---|---|---|---|
| `desktop:repackager-build` | new CAK in the project | `cak-bake` | streamed SHA-256; bytes/files/folders/verified |
| `desktop:converter-build` | converted entrance package | `converter-build` | SHA-256 + validation receipt |
| `desktop:dds-converter-run` | DDS/PNG output tree | `dds-converter` | per-file results; no single hash (tree) |
| `desktop:not-tribute-import-reference-package` | payload copied into `ModsGoHere` | `reference-package-import` | root is `ModsGoHere`; no single hash (many files); copied/conflicts/blocked counts and report path |
| `desktop:propmaps-import-arena-props` | merged prop map (+ optional MatchCreatorTables) | `prop-map-import` | streamed SHA-256 of the merged map; appended/duplicate/imported counts and MatchCreator output |
| `desktop:profile-text-save-copy` | `.arenaprofile` / `.propsprofile` copy | `arena-profile-copy` | streamed SHA-256; format, record count, placement flag |
| `desktop:jsfb-editor-export` | JSFB structure JSON | `jsfb-structure-export` | streamed SHA-256; output path, bytes, table identifier |
| `desktop:workshop-save-mod-manifest` | `mods/manifest.json` | `workshop-save-manifest` | journal `installedSha256` with streamed fallback; enabled CAK/package counts, previous hash, rollback backup, journal id |

`prop-map-import` and `arena-profile-copy` were already wrapped before this pass;
they were upgraded in place from an empty record (no `root`/`sha256`/`receipt`)
to a hashed artifact. `workshop-save-mod-manifest` reuses the operation
journal's installed hash instead of re-reading a file it just wrote.

## Deliberately not recorded

| Route | Artifact | Reason |
|---|---|---|
| `desktop:pac19-replace` | rebuilt WWE 2K19 PAC | Legacy 2K19 line, not a 2K26 project payload; belongs to a separate legacy investigation |
| `desktop:profile-text-generate-prop` | generated `.propsprofile` | Not part of this pass; candidate for follow-up. Catalog-driven generation, so the receipt needs a catalog/plan count before it is meaningful |
| `desktop:roster-editor-export-entvic`, `desktop:roster-editor-export-moveset` | interchange JSON | Export/read-model only; writing a project receipt would imply the export is project payload |
| `desktop:jsfb-editor-export-compare`, `desktop:clips-editor-export-record` | comparison/report files, `.clip` | Read-model exports, not staged payload |
| `desktop:save-text-file`, `desktop:save-project-json` | user-chosen text/JSON | Generic document saves outside the editor payload flow; the project file itself is one of them |
| `desktop:cak-explorer-extract`, `desktop:cak20-extract` | extraction tree + report | Tool-level extraction of external archives, not an edit of the project payload |
| `desktop:workspace-provision`, `desktop:mod-suite-create-workspace`, `desktop:not-tribute-create-workspace` | new workspace scaffold | Creates the project container; no editor artifact yet |

## Intermediate (correctly not recorded)

Audio `add-files`, `choose-*`, `save-config`, `list`; entry `scan`, `entries`,
`get-entry`, `defaults`, `choose-folder`, `save-config`; roster `read-*`,
`preview-*`, `import-*`, `choose-*`, `calculate-rating`; converter `choose-*`,
`defaults`, `game-version`, `conversion-matrix`, `save-config`; CAK explorer
extract/open/search/status; DDS converter choose/status; format-inspector
choose/export/compare; tool-library run; project create/save/open; update
check/download/install; provision; `profile-text-choose-inspect`,
`propmaps-choose-inspect`, `jsfb-editor-choose-file/open-path/scan-folder`,
`jsfb-editor-compare`, `props-match-choose-*`, `clips-editor-choose-file/search`.

## Constraint

Do not record a bake as package verification. A recorded save means "a file was
produced", not "the archive was verified, the loader accepted it, or the game
ran it". Those remain separate gates, and a save always sets
`package_verified = false` and `game_verified = false`.

## Status

Wired: `repackager-build` → `cak-bake`, `converter-build` → `converter-build`,
`dds-converter-run` → `dds-converter`, `not-tribute-import-reference-package` →
`reference-package-import`, `propmaps-import-arena-props` → `prop-map-import`,
`profile-text-save-copy` → `arena-profile-copy`, `jsfb-editor-export` →
`jsfb-structure-export`, `workshop-save-mod-manifest` →
`workshop-save-manifest`.

Left unwired by choice: `pac19-replace` (legacy 2K19) and
`profile-text-generate-prop` (follow-up); export/report, generic document and
tool-extraction routes stay unrecorded per the reasons above.

Checks run 2026-11-08:

- `node --check umbrella-app/electron/main.js` — pass.
- `node --test umbrella-app/electron/services/studio-project-record.test.js` —
  7/7 pass, including the new `workshop-save-manifest` receipt test (appends the
  entry, preserves the renderer result, keeps both acceptance flags false).
