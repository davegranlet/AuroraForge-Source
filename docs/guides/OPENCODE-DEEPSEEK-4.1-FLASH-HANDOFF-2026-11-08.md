# Aurora Forge / OpenCode DeepSeek 4.1 Flash Handoff

Generated 2026-11-08 America/New_York. This is the active operational handoff for the next worker. Read this file together with `C:\nt100-codebasemain\AGENTS.md` and the current release instructions before changing anything.

## 1. Mission

Take over the Aurora Forge NT100 project in `C:\nt100-codebasemain` and continue the work without losing the separation between the free 2-Series and the separate 3-Series.

The immediate release objective is:

1. Keep the free 2-Series app completely independent in branding, access rules, code, package identity, and updater feed.
2. Keep the 3-Series as its own product line with its own current code, branding, access flow, and updater feed.
3. Maintain a real small-patch auto-update path. A full installer is a recovery option, not the normal update method.
4. Finish and verify the 2.2.2 website/download deployment without claiming FTP completion until every remote file has matching size and hash.

## 2. Absolute rules

- Canonical active tree: `C:\nt100-codebasemain`.
- `C:\AFnt100b3` is an alias to the same tree.
- Do not develop under Temp, the old Codex workspace, or `docs\private\aug26`.
- External game/resource files are read-only inputs.
- Read `AGENTS.md` completely before work.
- Search prior project knowledge before every new investigation or test:
  `node scripts/repo-knowledge/aurora-project-history-search.js "<specific terms>"`
- Do not repeat an already recorded test unless a new question is being tested.
- Do not launch WWE 2K26. Only the owner launches the game.
- If runtime testing is needed, give the owner one exact test and stop work that depends on its result.
- Never touch or ship `Hide\HideCtrlData.hidelink.jsfb`.
- Never enter `forge2\` or modify `D:\zips`.
- Preserve private verifier code, private research, game data, credentials, and owner keys.
- Do not commit or push unrelated dirty work.
- Do not reset, clean, or delete the dirty worktree.
- Do not publish 3-Series source unless the owner explicitly changes that instruction.
- Do not put FTP passwords, GitHub tokens, owner keys, or other secrets in this file, Git, release notes, or public archives.

## 3. Product separation

### Free 2-Series

- Current published build: `2.2.2`.
- Product name: `AuroraForge NT100`.
- No Patreon requirement.
- No Discord requirement.
- Source is public under GPL-3.0-or-later for the published release archive.
- Dedicated update repository:
  `davegranlet/AuroraForge-NT100-2-Series-Releases`
- GitHub release:
  https://github.com/davegranlet/AuroraForge-NT100-2-Series-Releases/releases/tag/v2.2.2

### 3-Series

- Separate product line.
- Current project references may mention `3.0.2`; do not copy those labels into a 2-Series package.
- Dedicated update repository:
  `davegranlet/AuroraForge-NT100-Releases`
- Keep 3-Series access, branding, and update feed separate.
- Do not infer the latest 3-Series version from old screenshots or old release notes. Verify it from the current package/repository before publishing anything.

## 4. Current release artifacts

Local release directory:

`C:\nt100-codebasemain\umbrella-app\build\releases\2.2.2`

Artifacts:

- `AuroraForge-NT100-Setup-2.2.2-x64.exe` — Windows app installer, 313,304,230 bytes.
- `AuroraForge-NT100-Setup-2.2.2-x64.exe.blockmap` — updater blockmap, 323,292 bytes.
- `latest.yml` — updater metadata for version 2.2.2.
- `AuroraForge-NT100-2.2.2-Linux-x64.tar.gz` — Linux x64 archive, 376,879,638 bytes.
- `AuroraForge-WWE2K26-Loaders-Setup-2.2.2.exe` — loader installer, 1,768,040 bytes.
- `AuroraForge-NT100-All-Source-2.2.2.zip` — public source archive, 60,161,946 bytes.
- `SHA256SUMS-2.2.2.txt` — checksums for the release artifacts.

GitHub verification completed:

- Release is public.
- Release is not a draft.
- Release is not a prerelease.
- Seven assets are attached.
- GitHub asset sizes match the local release directory.
- `latest.yml` reports version `2.2.2` and the matching Windows installer size.

## 5. Package verification already completed

The packaged Windows app was inspected from:

`C:\nt100-codebasemain\umbrella-app\dist\installer\win-unpacked\resources\app.asar`

Verified:

- Package version is `2.2.2`.
- Product name is `AuroraForge NT100`.
- Home page has no `3.0a`, `3.0.2`, `3-Series`, or `VERIFIED ALPHA` branding.
- FAQ has no old supporter-line wording.
- About page has no old 3-Series access wording.
- The free build uses the 2-Series access bypass.
- The updater configuration targets the dedicated 2-Series GitHub repository.

Important: source files can still contain 3-Series fallback strings needed by the separate build. The acceptance check applies to the packaged 2-Series artifact, not a blind search of the whole shared source tree.

## 6. Release implementation paths

2-Series builder:

`C:\nt100-codebasemain\umbrella-app\scripts\build-free-2-series-release.js`

2-Series Electron Builder config:

`C:\nt100-codebasemain\umbrella-app\electron-builder.2-series.config.cjs`

Runtime staging:

`C:\nt100-codebasemain\umbrella-app\scripts\prepare-runtime-staging.js`

Linux builder:

`C:\nt100-codebasemain\umbrella-app\scripts\build-native-linux.js`

Source builder:

`C:\nt100-codebasemain\umbrella-app\scripts\build-source-downloads.js`

Source export policy:

`C:\nt100-codebasemain\scripts\release\export-current-source.js`

Release notes:

`C:\nt100-codebasemain\umbrella-app\RELEASE_NOTES_2.2.2.md`

Website source:

`C:\nt100-codebasemain\umbrella-app\website`

## 7. Website and FTP status

FTP host and account details were supplied by the owner in the conversation. Retrieve them from the secure session context when needed. Never copy the password into this handoff or any project file.

Remote website root:

`/public_html`

The following website pages were uploaded and confirmed by the prior worker:

- `.htaccess`
- `index.html`
- `2-series.html`
- `3-series.html`
- `source.html`
- `tutorials.html`
- `mods.html`
- `install.html`
- `cak-foundry.html`
- `beta3.html`
- `beta4.html`
- `app.js`
- `styles.css`

`install.html` was updated to explain that 2.2.0 and older builds require one manual installation because they use the historical feed.

The live stable redirects were checked and returned 302 responses to the 2.2.2 GitHub assets:

- `https://auroraforge.live/downloads/2-series/windows`
- `https://auroraforge.live/downloads/2-series/linux`
- `https://auroraforge.live/downloads/2-series/loaders`
- `https://auroraforge.live/downloads/2-series/source`

### FTP upload warning

The 2.2.2 binary upload into `/public_html/downloads` was started but interrupted. The partial Windows installer was removed. Do not claim the 2.2.2 FTP download mirror is complete.

Required next action:

1. Upload all seven files from `umbrella-app\build\releases\2.2.2` to `/public_html/downloads`.
2. For every file, compare remote byte size with local byte size.
3. Download or hash-check the remote file where practical.
4. Keep older release files unless the owner explicitly requests removal.
5. Verify the website download links after the upload.

The website redirects currently point directly to the GitHub 2.2.2 release assets, so the website can function without the FTP binary mirror. Keep the mirror consistent with the site files rather than leaving partial files in place.

## 8. Auto-update failure that must not repeat

The previous mistake was changing the 2-Series updater destination while publishing a new build. Existing 2.1.14 and 2.2.0 installs could not reliably discover the new public 2-Series feed, forcing a full manual installer download.

Permanent rule now added to:

- `C:\nt100-codebasemain\AGENTS.md`
- `C:\nt100-codebasemain\PUBLISHING.md`

The rule requires:

- Inspect the previous package's embedded updater configuration.
- Preserve the same product-line feed.
- Verify `latest.yml` and the matching blockmap.
- Perform a previous-version-to-new-version discovery check.
- Never call a release complete if users need the full installer because the feed was changed or omitted.
- Publish a migration update or repair the feed when an old build cannot reach the new feed.
- Record the old version, new version, channel, repository, patch artifacts, and result in the release ledger.

Current known migration boundary:

- 2.1.14 and 2.2.0 may require one manual install of 2.2.2.
- After installing 2.2.2, future 2-Series releases should use the dedicated public feed.
- This is a known limitation, not a completed differential-update proof.

## 9. Dirty worktree warning

The repository has a large preexisting dirty tree containing source changes, generated files, research notes, editor work, release work, and untracked files. Do not use `git reset --hard`, `git clean`, broad deletion, or checkout operations.

Review changes surgically. Do not stage or publish unrelated files. The owner has authorized the public 2-Series release assets, but that does not authorize publishing private research, private verifier code, game data, credentials, or every dirty file in the repository.

## 10. Required first actions for OpenCode

1. Read `C:\nt100-codebasemain\AGENTS.md` completely.
2. Read this handoff completely.
3. Read `C:\nt100-codebasemain\PUBLISHING.md` completely.
4. Verify the local 2.2.2 release directory and GitHub release asset list.
5. Finish the FTP upload of the seven 2.2.2 release files and verify every remote size/hash.
6. Do not rebuild 2.2.2 unless verification finds a real artifact defect.
7. Before any future version, inspect the installed previous version's embedded `app-update.yml` and prove feed continuity.
8. Update stale release documentation that still says 2.2.1 if the owner wants the documentation synchronized with 2.2.2.
9. Record all actions and hashes in the active release ledger.

## 11. Acceptance criteria

The handoff task is complete only when:

- OpenCode can identify the canonical repository and current release without this chat.
- The 2-Series and 3-Series identities and feeds remain separate.
- GitHub 2.2.2 remains public with all seven assets.
- The live website pages are current.
- The FTP mirror has no partial 2.2.2 files.
- Every uploaded file has a verified remote size and hash.
- The updater channel is documented and the known 2.1.14/2.2.0 migration boundary is explicit.
- No private or protected material is published.

## Next step (owner)

OpenCode must finish and verify the seven-file 2.2.2 FTP upload, then report the remote sizes and hashes. It must not rebuild or republish the application unless that verification finds a concrete defect.
