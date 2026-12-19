# Publishing rules

AuroraForge NT100 ships as **two separate release lines**. They must stay separate in source, binaries, downloads, and update feeds.

| Line | Version | Source | Feed |
| --- | --- | --- | --- |
| Free | 2.2.1 | Public under GPL-3.0-or-later | Public dedicated 2-Series feed `AuroraForge-NT100-2-Series-Releases` |
| Supporter | 3.0.x (current 3.0.2) | Not published yet | Public `AuroraForge-NT100-Releases` |

## Source code

- The free 2.2.1 source is public under GPL-3.0-or-later. Its complete source archive stays online.
- The 3.0.x source is not published yet because the code is not ready for public release. It will be released when it is ready. Until then, do not publish 3.0.x source archives, private research, the private verifier, or game data.
- The source repository is source-only. Do not commit installers, ZIPs, archives, game data, generated outputs, decompiled code, private research, secrets, or local state.
- The 2.2.1 source archive is the published source for the free release. Keep the Patreon verifier service, private research, game data, and secrets out of public artifacts.

## Public downloads

- `auroraforge.live` hosts every public download for both lines: Windows installers, Linux archives, loader installers, zipped source releases, checksums, and release notes.
- Keep both lines online. Uploading a 3.0.x build must not delete 2.2.1 binaries, and refreshing 2.2.x must not delete 3.0.x binaries.
- 3.0.2 does not supersede 2.2.1. They are different products for different access levels.
- Website files must be byte-identical to the tested builds, and every release must publish SHA-256 checksums.
- The 3.0.x source remains unpublished. The 2.2.1 source archive is published for the free line.

## Auto-updater

The auto-updater is part of the release, not an optional extra. Every release must be reachable from the immediately previous release through the same product-line feed and must provide the differential metadata needed for a small patch. Before publishing, inspect the previous package's embedded updater configuration, confirm the repository and channel are unchanged, verify `latest.yml` points to the new installer and matching blockmap, and perform a previous-version-to-new-version discovery check. Do not publish a release that requires users to download the full installer because the feed was changed or omitted. If an old build cannot reach the new feed, publish a migration update or repair the channel before declaring the release complete. Keep the full installer available as a recovery path.

- The 3.0.x supporter line uses the public `davegranlet/AuroraForge-NT100-Releases` GitHub feed.
- The free 2.2.x line uses the separate public `davegranlet/AuroraForge-NT100-2-Series-Releases` feed. Never point either line at the other line's feed.
- Existing 2.1.14 installs point to the historical private `AuroraForge-NT100` repository and need one manual install of 2.2.1 before public auto-updates work.
- Each release must attach the updater files to its own GitHub Release: `latest.yml`, the Windows NSIS installer, and the installer `.blockmap`.
- Never point an updater at the website, a generic feed, or a self-hosted `latest.yml`.
- Do not remove updater files from a published release.

## Release checklist

1. Decide the line: free 2.x or 3.0.x. Never mix version numbers across lines.
2. Bump the version in that line's app package, app config, manifest, website section, release notes, and version history.
3. Stage source-only changes. Confirm no generated, private, binary, or oversized files are included.
4. Run the source tests and app verification for that line.
5. Build the Windows installer and Linux archive for that line. Confirm no retired gated converter preview or protected entitlement payloads are packaged.
6. Upload the Windows installer, Linux archive, loader installer, and checksums to the matching website section. Verify every URL and hash.
7. Commit and push source only for the free 2.x line. The 3.0.x source is not published yet.
8. Create the `vX.Y.Z` GitHub Release on the correct repository with notes and website download links. Attach only that line's updater files.
9. Verify the updater metadata and both website download sections.

Do not force-push, rewrite published tags, or remove updater files from a published release without owner approval.
