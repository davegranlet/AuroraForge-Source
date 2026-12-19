# AuroraForge NT100 Live Site

Custom static site for auroraforge.live. Upload the contents of this folder to cPanel `public_html`; keep `index.html` at the web root. Website uploads are owner-managed, and no credentials are stored in the repository.

A release only changes two files on the server, because the binaries are served from GitHub. After a release, upload `.htaccess` and `downloads/SHA256SUMS.txt` — or run the helper, which asks for the password and then checks the live redirects:

```
.\scripts\deploy-website.ps1 -SiteHost ftp.auroraforge.live -SiteUser <cpanel-user> -Verify
.\scripts\deploy-website.ps1 -VerifyOnly     # check the live site without uploading
```

## Release downloads

The stable download routes are defined in `.htaccess`:

- `/downloads/2-series/windows`
- `/downloads/2-series/linux`
- `/downloads/2-series/loaders`
- `/downloads/2-series/source`
- `/downloads/3-series/windows`
- `/downloads/3-series/linux`
- `/downloads/3-series/loaders`

The current free 2-Series package is 2.2.7. It includes the Windows app, Linux x64 app, WWE 2K26 loader installer, and complete GPL-3.0-or-later source archive. Patreon and Discord are not required. Existing 2.1.14 installs need one manual install before using the separate public 2-Series auto-update feed.

**2.2.7 is the final feature release of the 2-Series.** The free line keeps working and will still receive bug fixes for code it already contains, but no new features, tools or editors are added to it. All new development happens in the 3-Series.

The 3-Series remains a separate build and uses its own release feed. Keep its files separate from 2-Series assets. Do not publish 3-Series source, private verifier service code, private research, game data, or credentials.

SHA-256 checksums for 2.2.7 are in `downloads/SHA256SUMS-2.2.7.txt`. Keep older releases online. The site source excludes the large binary downloads and source archives from Git.

## Pages

- `index.html` - main landing page and download links
- `2-series.html` - free app and loader download page
- `3-series.html` - separate 3-Series information
- `source.html` - public source information
- `tutorials.html` - installation and CAK tutorials
- `mods.html` - Aurora Forge mods and plugins
- `changelog.html` - generated release notes from `../VERSION-HISTORY.md` (run `npm run changelog`)
- `install.html` - install and update guide
- `cak-foundry.html` - CAK guide
- `app.js` - catalog search/filter and mobile menu
- `styles.css` - site theme
