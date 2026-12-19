# AuroraForge - Version History

## 3.6.3 - 2026-12-04

**Setup Import now scans loose mod folders as well as CAKs. 3.6.2 is superseded.**

- **Setup → Import is a drop zone.** The card scans every direct child of `<game>\imports`: CAK files/folders, loose Tribute/CAE folders, archives, and model/attire/prop payloads. The imports root is never treated as one mod.
- **CAKs install.** Accepted CAKs copy into `<game>\mods`, update `manifest.imported.json`, the deterministic loader index and the catalog, and verify the loader queue.
- **Loose CAE installs.** A complete five-phase Tribute/CAE child is baked with the additive converter into a proper CAK, copied into mods, and committed through the same CAK path. Partial or no-free-id payloads stay must-ask.
- **One shared SDB service.** Additive entrance/particle/prop naming uses a reusable `shared-sdb-service` against the user's decoded `Sdb/ENG.sdb`: free uint32 id allocation, append/edit, stock-record preservation, name dedupe, exhaustion and multi-provider checks, and re-read verification. The service is built against the 2K26 schema library (610 `.fbs`, 190 group-4 tables); the 2K25 particle schema is the fallback until a 2K26 particle schema exists.
- **Renamed CAKs are refused.** A finished CAK's key is derived from its basename. The scan and commit now compare the archive key with `deriveArchiveKeyV99(filename)` and refuse a renamed file with a rebake instruction instead of silently copying it under the old key.
- **Explicit next actions.** Model/attire/prop payloads stay `unsupported-adapter` (no 3.6.3 bake adapter) and archives stay `extract-archive`; both show a concrete next step and are not claimed as imported. The 3.6.4 work is the model/attire/prop/archive adapters.
- **Everything from 3.6.2 is included.**

## 3.6.2 - 2026-12-03

**Audio Studio and the import pipeline ship, and the loader bundle is corrected.**

- **Audio Studio uses the FFmpeg bundled with the app.** The encoder no longer asks for an FFmpeg folder, and the track is built on the game-table base so the existing music list stays authoritative.
- **Import pipeline Phases 1-4 are in.** A pre-install gate shows what will be installed; backup, imports and commit are one reviewed flow with fail-closed classification, a run journal and rollback; the CAK index is deterministic; and a tooling preflight reports missing helpers before a run starts.
- **AF- additive entrance converter.** The converter reports 10 YES / 17 PARTIAL / 4 NO conversions, derives entry names, shares the SDB safely and preserves stock rows.
- **Loader bundle correction.** 3.6.1 shipped `AuroraForge.CustomMusicLoader.ftrib` `20026597…` (1,629,184 B), which host `dinput8.dll` `FFB52932…` does not allowlist, so the app's loader install would reject it. 3.6.2 ships the approved `1b99d647…` music loader (1,625,088 B) with the same host.
- **Stable channel and source publication.** 3.6.2 is the first Stable release in the new public `davegranlet/AuroraForge-Stable` repository. The All-Source and per-tool archives are published there under GPL-3.0-or-later; private verifier code, private research, game data, secrets, the support bot and generated outputs are excluded. Development stays on `davegranlet/AuroraForge_Development_Branch`; the legacy 2.x line stays on `davegranlet/AuroraForge-FREE-Stable` (archive only).
- **Upgrading from 2.x is a manual install.** The 2.x and 3.x apps use different appIds and update feeds, so install Stable 3.6.2 once; later Stable updates arrive through the new feed.
- **Everything from 3.6.1 is included.**

## 3.6.1 - 2026-12-02

**Hair Lab and native hair collision.**

- **Hair Lab is in The Furnace.** Scan an extracted 2K25/2K26 `Characters` folder, list every hair-bearing YCL, and apply a global radius scale and skin margin to the whole roster or a single model. Every write keeps a timestamped backup beside the YCL and reads the new values back before replacing the file.
- **Native YCL collision writer.** The decoder resolves the collision name table, joint table, 100-byte shape records, local transforms and shape slots. Unchanged profiles re-emit 592/592 corpus files byte-identically.
- **Hair collision controls in Blender.** Added skin margin, collision iterations, and optional body-mesh BVH collision to the hair solver, plus profile export from Hair Lab.
- **Validated on the real hair rig.** The 2K19 Jeff Hardy hair bake logged 1,622 collision hits over 120 frames; the strongest profile reduced deep proxy penetration by 11.5% and maximum depth by 4.5 cm.
- **Everything from 3.6.0 is included.**

## 3.6.0 - 2026-11-29

**The app is just AuroraForge.**

- **NT100 is gone from the product.** The window title, every page, the sidebars, the About/FAQ text, the installer name, the shortcut and the application folder now say **AuroraForge** (the Development build is **AuroraForge 3** so it can sit beside the free line).
- **Settings survive the rename.** On first launch the app copies the old `AuroraForge` / `AuroraForge 3` profile to the new folder, so settings, projects and stored verification carry over.
- **Installer and artifacts renamed:** `AuroraForge-Setup-<version>-x64.exe` and `AuroraForge-<version>-Linux-x64.tar.gz`.
- **The Furnace** keeps the 3.5.1 hub layout with no competing-suite branding.
- **Everything from 3.5.1 is included.**

## 3.5.1 - 2026-11-28

**The editor hub is now The Furnace, and it stands on its own.**

- **Renamed.** "100% Not Tribute" is now **The Furnace** everywhere: sidebar, page title, tools page and manifest.
- **The comparison section is gone.** The "What this page actually is" panel, the "No Tribute install" line and the "roadmap to Tribute parity" subtitle are removed.
- **Tool cards describe the tool.** The Tribute-area line and the Tribute-style planned copy are gone; the catalogue no longer carries comparison fields.
- **Help text cleaned.** The tools page, manifest descriptions, GFX and roster help, and Mod Suite details now describe what the tool does without naming another suite.
- **About keeps its story.** The legacy character guide and handbook still cite their original source material.
- **Everything from 3.5.0 is included.**

## 3.5.0 - 2026-11-28

**The 100% Not Tribute hub is organised the way the work is organised.**

- **Five sections, in order.** Tools, Editors, Advanced Editors, Prompt Builders, and Experimental and Planned at the bottom. Each card is one line about what it does, with its own open button.
- **All 13 prompt builders are in one section.** Complete Character, Face Texture, Tattoo, Luchador Mask, Gear/Attire, Entrance Gear, Material/Fabric, Normal/Shader, Logo/Emblem, Reference Cleanup, Championship Belt, Arena/Ring Branding and Faction Pack.
- **Internal helpers are no longer shown.** Format Inspector, External Mod Package Adapter, Existing Wwise Package Inspector/Importer, Mod Manifest and Load-Order Manager, ModsGoHere Folder Audit and the WGE/TCAW Container Browser are hidden from the hub and its search.
- **Entry Studio opens again.** Its page called an undefined `byId` helper and stopped at load; the page now uses its own element helper.
- **FFmpeg is included with the app.** Audio Studio no longer asks for an FFmpeg folder; the encoder uses the bundled binary.
- **Everything from 3.1.1 is included.**

## 2.3.2 - 2026-11-28

**FFmpeg is included, and the Audio Studio no longer asks for it.**

- **No FFmpeg setup.** The encoder now runs the FFmpeg that ships inside the app. The folder picker and override field are gone from Audio Studio, so a new track just works.
- **Shipped with the app.** FFmpeg and its license travel with the installer and the Linux archive. Nothing has to be installed on the machine, and PATH is only used as a fallback.
- **Same app as 2.3.1 otherwise.** Current layout, current editors, free edition, no Patreon or Discord verification.

## 2.3.1 - 2026-11-28

**Stable now ships the current workspace, not a frozen 2-Series snapshot.**

- **The old page restore is gone.** The free build used to swap in a captured 2.2.11 sidebar, home page, Setup page and 100% Not Tribute page. That is why 2.3.0 opened on the retired Forge Home and showed the old menu while missing current tools. A 2.x build now stages the current pages and the current navigation.
- **Same layout as Development.** Setup, 100% Not Tribute and About, the same editors and the same tools. The only difference is the free edition: no Patreon verification, no Discord role, no membership prompt.
- **Free access unchanged.** A 2.x version still selects the free edition and the no-gate path.
- **Binary release.** Source is not included with this build.

## 2.3.0 - 2026-11-27


**Stable now carries the current Development code.**

- **Both lines are the same build.** The free Stable line is no longer an older feature set: this release is the 3.1.1 code with the same editors, the same tools and the same loader, packaged for the free channel.
- **Free access unchanged.** A 2.x version still selects the free edition: no Patreon gate, no Discord requirement, the Stable start page.
- **No separate loaders download.** The app installs and updates the loaders itself.
- **No source archive for this release.** Stable now contains the Development code, so 2.3.0 ships binaries only until the source policy changes.

## 3.1.1 - 2026-11-27

**The VRAM addon no longer hangs the game at start, and the loaders now live only in the app.**

- **Loader 1.75 installs the DXGI hooks after boot.** Installing them from the loader's own initialisation deadlocked the game: the log stopped right after the VRAM line and the process never opened a window. They are now installed by a worker thread five seconds in, with a quiet retry window, so a slow start cannot block the game.
- **One download path.** The separate loaders-only installer is gone from the site and the download routes. The app installs and updates the loaders itself, so users only need the newest app build.
- **Everything from 3.1.0 is included**: the lifted update cap, the VRAM Budget Override addon and the loader bundle.

## 3.1.0 - 2026-11-27

**Updates are switched back on.**

- **The 3.0.52 update cap is gone.** From this build, every release published on the 3-Series channel is offered normally again: no ceiling, no silent refusal, no "newer versions are not offered on this channel" dialog.
- **First uncapped build, so this one is a fresh download.** Builds already on 3.0.x still carry the old cap and will not offer 3.1.0 themselves. Install 3.1.0 once; after that, updates flow normally again.
- **Everything from 3.0.83 is included**: the VRAM Budget Override addon and loader 1.74.

## 3.0.83 - 2026-11-27

**Optional VRAM budget override for cards below the game's threshold.**

- **New addon: VRAM Budget Override.** It reports 8 GiB of video memory through three standard DXGI adapter calls, so the game's own texture/streaming budget does not assume a card under 6 GiB. Cards already above the threshold see no change.
- **Cleanroom implementation.** Written from the behaviour of the Banshee VRAM Bypass 1.08 reference, with our own source in the loader tree, no replacement `dinput8.dll`, and no separate MinHook DLL. The reference's third hook pointed at the wrong adapter slot; this one hooks `QueryVideoMemoryInfo` correctly.
- **Off by default: the memory scan.** The reference also patches a bound-check instruction it finds at runtime. That path exists here but stays disabled, because the instruction does not exist in the installed image and its purpose cannot be established.
- **Loader 1.74** carries the addon in its signed allowlist and bundles it with the app. It is selected in `plugins/addons.txt` only when you enable it.
- **Verified offline:** 52 core checks pass, the loader allowlist tests pass, and the built addon matches the allowlist hash.

## 3.0.82 - 2026-11-27

**Custom music shows the track name and sorts like every other entry.**

- **The star field is the track name.** The picker shows and orders entries by that field, so a new track used to appear as "CUSTOM MUSIC" and cluster with the others. It is now written from the track title, which is what the game loads.
- **Existing rows are relabelled and reordered on the next build.** Custom rows still carrying the old placeholder are rewritten from their titles and sorted by title, matching the game's case-insensitive order.
- **Both fields carry the track name**, so the entry reads and sorts correctly whichever one the game uses for the label.
- **Verified offline:** the live 785-row table now lists 11 custom entries by title, sorted by title.

## 3.0.81 - 2026-11-26

**Custom music entries appear in the game menu and play.**

- **Force Unlock is written on every new row.** Tribute's own editor sets the `x_1` row field (flatbuffer field 10) from its "Force Unlock in Menu?" checkbox; the full Tribute 26 decompile shows `EditMusicListEntry` writing `MusicCreationParams` offset 98, which is `x_1`. The music writer now marks that field present and sets it to 1 on every appended row.
- **The nested flags table is cloned correctly.** A new row used to inherit a stock `flags` pointer that landed on its title string, marking the row as removed. The writer now clones the flags vtable and object and repairs rows written by older builds.
- **Builds start from the installed game's 774-row table**, never the bundled 757-row snapshot.
- **Verified in game:** a newly added track appears in the entrance music list, shows its label, and previews and plays.

## 3.0.69 - 2026-11-23

**The build takes its registry from the game and keeps your tracks.**

- **Rebased onto the game's own table.** A build now reads `Audio/MusicList.jsfb` from your WWE 2K26 install and carries your existing custom rows onto it, so a re-bake cannot inherit an older stock base from an earlier CAK or from the app's snapshot. With your 11 tracks that is 774 + 11 rows, and the CAK carries `Audio/MusicList.jsfb` only — the same shape as the 2-Series build that works in game.
- **Re-bake without new files** is included from 3.0.68: **Build & Stage** with an empty Custom Tracks panel re-bakes the loaded list and rebuilds `Custom_Music.pck` from the WEMs already in the workspace.
- **Rollback copy** of the previous CAK before the build, by-name CAK reader, and the pre-build backup all remain.

## 3.0.68 - 2026-11-23

**You can re-bake the list that is already loaded.**

- **Build with no new files.** When the existing `CustomMusic.cak` already carries custom rows, **Build & Stage** now re-bakes that list instead of refusing with "Add at least one custom track first". Adding new files still appends to it.
- **The package is rebuilt from the WEMs that are already in the workspace**, so a re-bake keeps every track that has audio, and reports any row whose WEM is missing instead of dropping it silently.
- Nothing else changed: the base order, the CAK contents and the pre-build backup are the same as 3.0.67.

## 3.0.67 - 2026-11-23

**Matched to the 2-Series music editor that works in game.**

- **The build now carries only what the 2-Series build carries.** A music-only build bakes `Audio/MusicList.jsfb` alone. The ring-announcer table is only written when you actually register a choice, and a stock copy is never baked. Comparing the two code bases showed this was the one behaviour that differed.
- **Reading the slot catalog no longer creates the ring-announcer table.** Opening the screen used to create it, which put it into every following build.
- **Base table** is the existing `CustomMusic.cak`, else the installed game's own table, else the workspace copy.

## 3.0.66 - 2026-11-23

**Audio Studio builds on the game's own music table, not the app's old snapshot.**

- **The base is the installed game's `Audio/MusicList.jsfb`.** A build now starts from the existing `CustomMusic.cak` when there is one, and otherwise reads the table straight out of your WWE 2K26 install. The bundled table the app ships is older than the installed game — 757 rows against the game's 774 — and building on it produced a table the game did not show.
- **The workspace upgrades itself.** If the Audio Studio workspace still holds a copy that is identical to the bundled snapshot, it is replaced with the game's own table the next time the screen opens. Your own edits are never touched.
- **The audio table panel resolves its files itself.** It reads Audio tables from the Audio Studio workspace and the rest from the shared workspace; the Choose folder button is gone from that panel.
- **A rollback copy before every build** and the by-name CAK reader are both still in place.

## 3.0.65 - 2026-11-23

**You choose the Audio Studio workspace folder.**

- **A folder you pick.** The Audio Studio screen now has a **Choose** button for its workspace, saved with the other folders. Nothing is assumed about your PC: the folder is created and seeded when you choose it, and the screen shows the path in use.
- **Moving it reloads the screen.** Picking a different folder reloads the music rows and the slot catalog from that folder instead of showing the old ones.
- **Seeded once, never replaced.** A new workspace gets `Audio/MusicList.jsfb` from the shared workspace table when one exists, otherwise the stock table. Existing files are left alone.

## 3.0.64 - 2026-11-23

**Audio Studio is rolled back and now works in its own workspace.**

- **Rolled back.** The audio code is the pre-change version again: the build starts from your existing `CustomMusic.cak` first, then the workspace table, then the bundled table; the write-back, the Audio Studio screen, the ring-announcer registration and the shared-bake behaviour are the versions that worked.
- **Its own ModsGoHere.** Audio Studio keeps `AudioStudio-ModsGoHere` beside the shared ModsGoHere. `Audio/MusicList.jsfb` and `Audio/RingAnnouncer.jsfb` live there, the picker, the track editor and the bake all read and write that folder, and the shared ModsGoHere is never used for audio.
- **Seeded once.** The first time the screen opens, the workspace is created and its MusicList is copied from the shared workspace (the table provisioning fetched) or, if that is absent, from the stock table. Existing files are never replaced.
- **The MusicList chooser is gone** from the screen; the panel shows the workspace folder instead.
- **A rollback copy before every build.** `CustomMusic.cak` is copied to a timestamped `.before-build.bak` and hash-verified; the build refuses to continue if that backup cannot be written.
- **The CAK reader finds the table by name.** A music CAK carries more than one file, so reading `Audio/MusicList.jsfb` no longer depends on it being the first entry.

## 3.0.63 - 2026-11-23

**Audio Studio is back to the code that worked, and a build can no longer destroy your music CAK.**

- **The build starts from your existing `CustomMusic.cak` again.** The base selection, the read order and the write-back are the pre-change versions: configured source, then the workspace copy, then the bundled table, and an existing music CAK is read first.
- **A rollback copy is written before every build.** `CustomMusic.cak` is copied to a timestamped `.before-build.bak`, the copy is hash-verified, and the build refuses to continue if that backup cannot be written or verified.
- **The CAK reader fix is kept.** The custom music CAK carries more than one file, so the reader finds `Audio/MusicList.jsfb` by its stored name instead of assuming it is the first entry — without this, "read the existing CAK" never actually read it.
- **Everything else I added in 3.0.59–3.0.62 is removed:** the audio-mods folder, the open-time reset, the game-table fetch, the row merge, the extra ring-announcer copy and the replaced folder controls.

## 3.0.62 - 2026-11-23

**Audio Studio now starts from the game's own audio table, which fixes the custom-music crash.**

- **The fresh copy comes from the installed game.** Opening the screen reads `Audio/MusicList.jsfb` and `Audio/RingAnnouncer.jsfb` out of your WWE 2K26 install and works from that. The table bundled with the app was a 757-row snapshot; the current game ships 774 rows, so building on the snapshot replaced the game's table with a shorter one and the game failed when it loaded custom music.
- **Loading an old CAK brings back only its custom rows.** It no longer re-imports that CAK's stock rows, so an older mod cannot drag a stale table back in. Your tracks are merged onto the game's current table.
- **A repaired `CustomMusic.cak` was built for this install** from the game's 774-row table plus the 11 custom rows (785 rows total), verified by reopening the archive.

## 3.0.61 - 2026-11-23

**Audio Studio starts clean, and only reuses a CAK you pick.**

- **Opening the screen makes brand-new files.** Every open writes a fresh `Audio/MusicList.jsfb` and `RingAnnouncer.jsfb` into the audio-mods folder from the stock tables. The previous working copy is kept as a timestamped backup; nothing from an earlier session is inherited.
- **Saving builds a new CAK from those files.** Rows you add or edit are written into the new working copy and baked into `CustomMusic.cak`; the CAK that was just written becomes the starting point for the next open.
- **Load an old mod only when you choose it.** "Load a custom music CAK..." asks for a specific `.cak` and takes both tables from inside it. Without that choice the editor always starts from stock.
- **The audio table panel stops asking for a folder.** It reads the Audio tables from Audio Studio's own folder and the shared workspace automatically, so it no longer fails with "That folder does not contain Audio/MusicList.jsfb".

## 3.0.60 - 2026-11-23

**Audio Studio creates its own audio files; there is nothing to choose.**

- **No more MusicList picker.** The "Override base" button and its file dialog are gone. Audio Studio sets the location itself: `audio-mods\Audio\MusicList.jsfb` and `RingAnnouncer.jsfb` beside the shared workspace (or in the app's data folder when no workspace is set).
- **The files are produced by the editor.** On first use it writes both tables: from the `CustomMusic.cak` already in your mods folder when one exists, otherwise from the stock tables. Every bake reads and writes that folder and builds the music CAK from it.
- **The screen shows the folder, not a chooser.** The Folders panel reports where Audio Studio is working and what it owns; the only folder you set is the game folder.

## 3.0.59 - 2026-11-23

**Audio Studio works in its own `audio-mods` folder, so the shared ModsGoHere bake and the music CAK no longer fight over the audio tables.**

- **A second workspace.** Audio Studio owns `<parent of ModsGoHere>\audio-mods\Audio\MusicList.jsfb` and `RingAnnouncer.jsfb`. Opening the screen creates the folder and seeds both tables: from the `CustomMusic.cak` already in your `mods\` folder when one exists, otherwise from the stock tables.
- **Your existing music mod is the starting point.** The CAK reader now finds the table by name inside the archive instead of assuming it is the first stored file. Your current `CustomMusic.cak` opens as its own 748-row list, custom rows included, and the next bake continues from that copy.
- **The shared CAK stops carrying audio tables.** Bakes write the rows and both tables into `audio-mods` and build the music CAK from that folder. `ModsGoHere` never receives `Audio/MusicList.jsfb` or `Audio/RingAnnouncer.jsfb`, so the loaders no longer refuse the pair over a duplicate file.
- **A stale MusicList path is ignored.** An old `musicListSource` in the app config no longer decides which file is edited; it only reports where Audio Studio is working.
- **Ring-announcer registration** reads and writes the same `audio-mods` copy, so a registered choice travels inside the music CAK instead of being left in the shared workspace.

## 3.0.57 - 2026-11-22

**The Hide and Unlock screen unlocks, and nothing blocks your own files any more.**

- **Open either input.** The screen now accepts a `.hidelink.jsfb` or the `.cak` that contains one; a CAK is read with the v9.9 reader and `Hide/HideCtrlData.hidelink.jsfb` is extracted automatically. The format is decided from the file's own bytes, not its extension.
- **Unlock writes a new copy.** `Unlock — write new copy` clears the type field in every entry whose child table has one and reports the count per section. A 7,400,000-byte stock table reports **15,924** cleared values and still parses as a valid JSFB.
- **The hide table is no longer blocked from baking.** Every guard that refused to package `Hide/HideCtrlData.hidelink.jsfb` is gone: the repackager, the CAK backend, the package importer and the JSFB duplicate path. No marker file and no flag — the app has no say over what you put in your own CAK.
- **A new workspace no longer seeds the audio tables.** `Audio/MusicList.jsfb` and `Audio/RingAnnouncer.jsfb` were being provisioned into ModsGoHere and then baked, which made the shared CAK conflict with `CustomMusic.cak`. Provisioning now skips both; Audio Studio's CAK remains their only provider.
- **One reader, not two.** The Hide screen reads through the Universal JSFB Editor service instead of its own table walker.

Artifacts for 3.0.57:

```
AuroraForge-NT100-Setup-3.0.57-x64.exe
```

## 3.0.55 - 2026-11-21

**Hide and Unlock actually saves, and the shared bake stops stealing the music table.**

- **Saving is instant.** The editor was routed through the generic JSFB writer, which walks all 165,867 tables three times; a single save took about 55 minutes on an 11.7 MB hide table. Values are now written at their exact byte offset with their original width: a no-change copy takes **65 ms**, a one-value edit **56 ms**, and the no-change copy is still byte-identical.
- **The music table belongs to Audio Studio.** The shared ModsGoHere bake now skips `Audio/MusicList.jsfb` and packs from a staging copy without it, so a bake and `CustomMusic.cak` can be enabled together without the loader refusing a shared-file conflict.
- Nothing else changed from 3.0.54.

Artifacts for 3.0.55:

```
AuroraForge-NT100-Setup-3.0.55-x64.exe
AuroraForge-NT100-3.0.55-Linux-x64.tar.gz
```

## 3.0.54 - 2026-11-21

**The Hide and Unlock table has its own editor.**

HideCtrlData is the table that decides what the game hides and what it unlocks. It is now openable and editable in the app instead of only in a generic JSFB view.

- **Open** a `.hidelink.jsfb` and the page lists its sections, the entries in each section, and the editable value in every entry.
- **Edit** any value in a box beside the entry and **save a new copy** when done. Value edits are written at the field's original width, so a save can never move the file's structure; references are shown but stay read-only.
- **The original is never overwritten.** A save always writes the new file you choose, and a save with no changes produces a **byte-identical** copy — the service compares the SHA-256 of the input and the output before it reports success.
- The editor is reached from **Hide & Unlock** in 100% Not Tribute, beside the other direct editor surfaces.
- Nothing else changed from 3.0.53.

Artifacts for 3.0.54:

```
AuroraForge-NT100-Setup-3.0.54-x64.exe
AuroraForge-NT100-3.0.54-Linux-x64.tar.gz
```

## 3.0.53 - 2026-11-20

**Importing works in the installed app.**

The import scanner loaded from the package but then reached for `../../cak-foundry/electron/cak-reader` — a path that only exists in the development tree. So the module was found and still failed, which is why the message never changed.

- The scanner now accepts a CAK reader by injection: it uses the repository reader when that tree exists, and otherwise the host hands it the reader the app already ships. Nothing in the import path depends on where the file happens to sit any more.
- Five tests reproduce an installed layout (scanner copied to a folder with no `cak-foundry` beside it) and prove: it loads, it reports a missing reader clearly instead of failing at require time, and an injected reader makes it usable.
- A build check fails if the scanner stops accepting an injected reader or the importer stops supplying one.
- Nothing else changed from 3.0.52.

Artifacts for 3.0.53:

```
AuroraForge-NT100-Setup-3.0.53-x64.exe
AuroraForge-NT100-3.0.53-Linux-x64.tar.gz
```

## 3.0.52 - 2026-11-20

**The editor catalogue leads with what works, and the page stops duplicating the import.**

- The catalogue is ordered **Working → Experimental → Read-only → Planned**, alphabetical inside each group, so what works is at the top and the roadmap is at the bottom.
- **Direct editor surfaces** moved to the bottom of the page, below the catalogue. Until those editors are built out properly, the shortcut row was confusing people about what it does.
- **Import Compatible Files is gone** from External package compatibility: importing now lives in Setup's Imports panel. Analysis stays, and its message points to Setup.
- The paragraph that described the removed import button now says what the page actually does.
- Nothing else changed from 3.0.51.

Artifacts for 3.0.52:

```
AuroraForge-NT100-Setup-3.0.52-x64.exe
AuroraForge-NT100-3.0.52-Linux-x64.tar.gz
```

## 3.0.51 - 2026-11-20

**Setup tells the truth about your mods folder, and imports work in the installed app.**

- The Mod CAKs panel prints the folder it actually read instead of "mods folder unknown". The manifest reader returned the CAK list but never the paths behind it.
- **Fix for "The import check is not available in this build yet":** the import scanner was required from the repository layout, which does not exist inside an installed app. It now resolves the copy that is actually packaged, falling back to the repository path in development. Seven tests cover the resolution.
- Each CAK row now says **"shares a file with …"** when another enabled CAK supplies the same path, so a clash like `Sdb/ENG.sdb` is visible before you press Save.
- New **Resolve duplicates** button keeps the first provider of each shared file and unticks the rest, then tells you what it changed. The save itself still refuses conflicts — that rule protects you from a silent overwrite.
- Nothing else changed from 3.0.49.

Artifacts for 3.0.51:

```
AuroraForge-NT100-Setup-3.0.51-x64.exe
AuroraForge-NT100-3.0.51-Linux-x64.tar.gz
```

## 3.0.49 - 2026-11-20

**One answer to "where is the game folder".**

The Mod CAKs list failed three times, and the last error named the real cause: Setup said the folder was Ready while the services behind the list answered "Choose the WWE 2K26 folder first". That was not a drawing bug. The app kept **two persisted copies** of the same fact — Setup's tool config, and an install registry file that only Mod Workshop's folder chooser ever filled.

- The install registry is now a **projection** of the Setup game folder, rebuilt whenever the services are used, and **removed** when the folder is cleared or disappears. It can no longer be missing or stale.
- Changing the game folder in Setup, clearing it, or choosing it in Mod Workshop all write the same single value.
- The registry gained the `remove` it never had; without it a cleared folder would have left a stale entry.
- Nine tests cover it, including the two cases that produced this bug: nothing registered, and an entry left behind after clearing.

Artifacts for 3.0.49:

```
AuroraForge-NT100-Setup-3.0.49-x64.exe
AuroraForge-NT100-3.0.49-Linux-x64.tar.gz
```

## 3.0.47 - 2026-11-20

**The CAK list actually renders, and it shows which folder it read.**

- The list stayed empty because the drawing code called an escaping helper that lived in a different script. Pressing Refresh threw before drawing, so the panel never changed and no error appeared. The helper is defined in the page now, and any failure is printed in the panel instead of disappearing.
- The panel now names the folder it read and the manifest path, so "no CAKs" is distinguishable from "wrong folder".
- A verification rule was added so a page that calls a helper it does not define fails the build.
- Nothing else changed from 3.0.46.

Artifacts for 3.0.47:

```
AuroraForge-NT100-Setup-3.0.47-x64.exe
AuroraForge-NT100-3.0.47-Linux-x64.tar.gz
```

## 3.0.46 - 2026-11-20

**Setup lists your CAKs, and imports work from the file it already had.**

- The Mod CAKs panel now fills itself when Setup opens instead of waiting for a button press.
- Fixed the reason it stayed empty: the Setup script called a desktop helper that only existed in another script, so pressing Refresh failed silently. The helper is defined now, and a missing bridge reports itself instead of doing nothing.
- New **Imports** panel: choose the folder your downloaded CAKs live in, scan it, tick the ones to import, and press Import ticked CAKs. It uses the existing reviewed import pipeline — accepted files are copied into the game's `mods` folder and listed in the imported manifest; rejected files are reported and left untouched.
- Tick boxes decide what mounts; nothing is deleted.
- Nothing else changed from 3.0.45.

Artifacts for 3.0.46:

```
AuroraForge-NT100-Setup-3.0.46-x64.exe
AuroraForge-NT100-3.0.46-Linux-x64.tar.gz
```

## 3.0.45 - 2026-11-20

**Turn mod CAKs on and off from Setup.**

- New **Mod CAKs** panel in Setup: it lists every `.cak` in the game's `mods` folder with a tick box, so enabling or disabling a mod no longer means editing `manifest.json` by hand.
- **Save enabled mods** writes the manifest through the same writer the Mod Workshop uses: it backs up the existing file, refuses a shared-file conflict instead of guessing, verifies what it wrote, records the operation, and refreshes the loader index.
- Nothing is moved or deleted; the list only decides what mounts.
- Nothing else changed from 3.0.44.

Artifacts for 3.0.45:

```
AuroraForge-NT100-Setup-3.0.45-x64.exe
AuroraForge-NT100-3.0.45-Linux-x64.tar.gz
```

## 3.0.44 - 2026-11-20

**The app opens on Setup.**

- `index.html` is now a redirect to Setup, matching the free line.
- The landing page that greeted you first is no longer the entry point; every tool is still one click away from the sidebar.
- Nothing else changed from 3.0.43.

Artifacts for 3.0.44:

```
AuroraForge-NT100-Setup-3.0.44-x64.exe
AuroraForge-NT100-3.0.44-Linux-x64.tar.gz
```

## 3.0.43 - 2026-11-19

**Removes the dead Setup header block.**

- The "Put every location in one place" panel and the jump-link row under it are gone. The buttons in that panel did nothing useful; the folder cards below already check and save themselves.
- The small status line under the page title stays, so saving a folder path still reports itself.
- Setup opens straight into your mods folder, then game folders, creative programs, preferences and the summary.
- Removed the now-unused "Setup marked complete" line from the summary and the code that wrote it.
- Nothing else changed from 3.0.42.

Artifacts for 3.0.43:

```
AuroraForge-NT100-Setup-3.0.43-x64.exe
AuroraForge-NT100-3.0.43-Linux-x64.tar.gz
```

## 3.0.42 - 2026-11-19

**WWE 2K25 gets the custom music loader, not just CAK mods.**

- The 2K25 loader now installs three files: the core, the CAK mod plugin, and a new **Custom Music Loader** plugin built from this repository's 2K25 music source.
- The 2K25 core registry approves that exact music build, so the core loads it instead of rejecting it.
- Setup's Install / Repair copies all three into the 2K25 folder, hash-verified, with the same backup and refusal rules as before.
- The 2K25 loader version is now 1.1.
- **Not yet confirmed playing in WWE 2K25.** The plugin registers packages listed in `mods/manifest.json` `packageOrder` and loads their banks; whether 2K25's own Wwise exports behave the same as 2K26's is unproven until someone launches the game.
- Nothing else changed from 3.0.41.

Artifacts for 3.0.42:

```
AuroraForge-NT100-Setup-3.0.42-x64.exe
AuroraForge-NT100-3.0.42-Linux-x64.tar.gz
```

## 3.0.41 - 2026-11-19

**Setup installs the WWE 2K25 loader, the way it already installs the 2K26 one.**

- Setup now has a **WWE 2K25 game folder** entry beside the 2K26 one, so the app knows where that game lives.
- The Aurora loader panel has a game selector. **Install / Repair Aurora Loaders** and **Check Loader Files** now act on the selected game.
- The app bundles the WWE 2K25 loader pair it already shipped as a download (`dinput8.dll` core plus the CAK mod plugin), verified against the compatibility record before it is copied into the game folder.
- The install writes transactionally, backs up anything it replaces, refuses to run while the game is open, and refuses to overwrite non-regular files.
- Fixes the loader panel's Check button doing nothing: the page had two buttons with the same id.
- The 2K25 loader mounts CAK mods only; there is no custom-music plugin for that game.
- Nothing else changed from 3.0.40.

Artifacts for 3.0.41:

```
AuroraForge-NT100-Setup-3.0.41-x64.exe
AuroraForge-NT100-3.0.41-Linux-x64.tar.gz
```

## 3.0.40 - 2026-11-19

**Setup installs loader 1.73: a missing CAK index no longer blocks your mods.**

- The bundled loader is now 1.73. If `mods/aurora-cak-index.txt` is missing or
  unreadable, the loader logs a warning and mounts instead of refusing and sending you
  to the app.
- Only a real conflict listed in an existing index refuses, naming the file and both
  CAKs.
- Setup > Install / Repair Aurora Loaders now installs 1.73.
- Nothing else changed from 3.0.39.

Artifacts for 3.0.40:

```
AuroraForge-NT100-Setup-3.0.40-x64.exe
AuroraForge-NT100-3.0.40-Linux-x64.tar.gz
wwe26-loader-v1.73.exe
```

## 3.0.39 - 2026-11-19

**Setup installs the loader, and the app writes the loader index automatically.**

- Setup now installs or repairs the free Aurora loader directly into the chosen
  WWE 2K26 folder: the bundled loader is hash-verified, existing files are backed up,
  and the game must be closed.
- The app writes `mods/aurora-cak-index.txt` at startup and after loader install, so
  CAK mods mount without opening Mod Workshop and pressing Save first.
- The bundled loader is **wwe26-loader 1.72**, the same free build offered on the
  download page.
- Nothing else changed from 3.0.38.

Artifacts for 3.0.39:

```
AuroraForge-NT100-Setup-3.0.39-x64.exe
AuroraForge-NT100-3.0.39-Linux-x64.tar.gz
wwe26-loader-v1.72.exe
```

## 3.0.38 - 2026-11-19

**Saving a multi-CAK manifest is possible again: shared `_textures.tdb` is metadata, not a content conflict.**

- Every Aurora-baked CAK carries `_textures.tdb`. The manifest save treated that shared
  metadata as a content conflict, so a normal multi-CAK setup could not be saved and
  the loader had no file index to read.
- Shared `_textures.tdb` is now a warning, not a refusal. Real content conflicts, SDB
  conflicts and duplicate paths still refuse the save.
- The free loader 1.72 applies the same rule at load time.
- Nothing else changed from 3.0.37.

Artifacts for 3.0.38:

```
AuroraForge-NT100-Setup-3.0.38-x64.exe
AuroraForge-NT100-3.0.38-Linux-x64.tar.gz
wwe26-loader-v1.72.exe
```

## 3.0.37 - 2026-11-18

**Loader profile for the 2026-11-18 game patch (build 26478166).**

- The loader recognises the 2026-11-18 game build by its exact hash, with the validated
  mount, signature and phase offsets.
- Signature-derived profiles no longer guess the registry pointer; on a moved build that
  data section can shift independently, so registry-dependent diagnostics stay off instead
  of reading an unrelated address.
- Nothing else changed from 3.0.36.

Artifacts for 3.0.37:

```
AuroraForge-NT100-Setup-3.0.37-x64.exe
AuroraForge-NT100-3.0.37-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.37.exe
```

## 3.0.36 - 2026-11-18

**Pyro editor colours and assignments, JSFB wrapper support, and a loader that survives a Steam build shift.**

- Custom Pyro Effects is character-first: pick a character already in ModsGoHere, see every
  slot, recolour the effect's colour textures (blue flame, coloured smoke and so on) and save
  into the mods folder with backups. Stock character pyro lists are provisioned automatically.
- Pyro effects can be reassigned to any of the 594 catalogue effects and saved straight into
  ModsGoHere, no output folder needed.
- Universal JSFB Editor opens zlib-wrapped and short-prefixed tables, and an unreadable file now
  reports its first bytes instead of a parser error.
- The 2K26 loader locates its hook sites by a unique signature in the running game image, so a
  Steam hotfix that shifts the executable still works; an ambiguous or moved build is refused
  rather than hooked at a guessed address.
- The source tree's `check:game-build` command reports the installed hash, profile and Steam build
  IDs before you launch.

Artifacts for 3.0.36:

```
AuroraForge-NT100-Setup-3.0.36-x64.exe
AuroraForge-NT100-3.0.36-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.36.exe
```

## 3.0.35 - 2026-11-18

**The ADefs editor now lists and edits every value in a definition file, and opens stock game files.**

- The ADefs editor lists every value the definition file carries - state fields, node fields, DTT
  entries, event values, trigger values and argument values - and saves any changes to a validated
  copy.
- Stock Oodle-compressed ADefs files now open: the editor was not given the game codec, so it
  reported a missing codec on real game files.
- Derived byte offsets are shown read only with the reason, and a value whose type or format cannot
  be written is refused with a message naming it instead of writing a broken file.
- Rename, rescale and JSON export are unchanged.

Artifacts for 3.0.35:

```
AuroraForge-NT100-Setup-3.0.35-x64.exe
AuroraForge-NT100-3.0.35-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.35.exe
```

## 3.0.34 - 2026-11-18

**Ring-announcer choice list available; the loader refuses CAKs that supply the same file.**

- Audio Studio now shows the ring-announcer choice list instead of "unavailable": the shipped
  RingAnnouncer table is part of the base tables and is provisioned into the workspace.
- The loader refuses to mount when two enabled CAKs supply the same file, naming the file and both
  CAKs, instead of one silently overwriting the other.
- Saving the mod manifest also refuses to enable two providers for the same file, so the conflict
  cannot reach the loader.
- The free Stable line is unaffected.

Artifacts for 3.0.34:

```
AuroraForge-NT100-Setup-3.0.34-x64.exe
AuroraForge-NT100-3.0.34-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.34.exe
```

## 3.0.33 - 2026-11-17

**Pyro editor: swap effects, move emissions and edit step timing. Entry Studio can edit every
table field.**

- Pyro Effects can open a scene or ParticleSet file, list every effect it places, swap an effect
  (all 16 shipped fog colours included) and move the emission position inside the verified record
  layout â€” a copy is written, every changed byte is read back, and the source is untouched.
- Pyro Effects can open an interactive-entrance Sequence, read its timed steps with the placement
  each fires at, and change a step's time in a verified copy.
- Positions and times are refused on records whose layout has not been verified, so a wrong-family
  file cannot be corrupted.
- Entry Studio can list and edit the fields of the working entrance and victory tables with a
  timestamped backup that is restored if the saved file does not read back.
- The free Stable line is unaffected.

Artifacts for 3.0.33:

```
AuroraForge-NT100-Setup-3.0.33-x64.exe
AuroraForge-NT100-3.0.33-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.33.exe
```

## 3.0.32 - 2026-11-17

**Audio Studio: saving a track edit writes the MusicList you are looking at.**

- Saving a track edit could read a different MusicList from the one the picker showed and report
  "Music id 3000 is not in this MusicList". The save now resolves the same file the picker listed.
- A backup is written before the edit and the value is read back from the saved file.
- The free Stable line is unaffected.

Artifacts for 3.0.32:

```
AuroraForge-NT100-Setup-3.0.32-x64.exe
AuroraForge-NT100-3.0.32-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.32.exe
```

## 3.0.31 - 2026-11-16

**Saving a track edit in Audio Studio works again.**

- Saving a track edit failed with "readMusicList is not defined". Title, star name, cue point and type now write to
  the workspace MusicList with a backup, and the file is read back before the save is reported.
- Renaming a track used the same missing reader and is fixed the same way.
- Two regression tests cover both saves and fail with the original error if the reader is ever unbound again.
- The free Stable line is unaffected.

Artifacts for 3.0.31:

```
AuroraForge-NT100-Setup-3.0.31-x64.exe
AuroraForge-NT100-3.0.31-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.31.exe
```

## 3.0.30 - 2026-11-16

**The access check no longer stores a personal hostname, and the membership date now controls the expiry.**

- The app's access check goes through auroraforge.live instead of a personal account hostname, so no personal
  hostname is stored in the app or in the installer.
- The verifier now returns the date Patreon reports as paid through, and the app stores that date as the expiry â€”
  no lookup happens until it passes.
- The campaign owner's own account is kept live without a re-check, because campaign ownership has no paid-through
  date to wait for.
- Sign-in works exactly as before; existing access records keep working while their entitlement is live.
- The free Stable line is unaffected.

Artifacts for 3.0.30:

```
AuroraForge-NT100-Setup-3.0.30-x64.exe
AuroraForge-NT100-3.0.30-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.30.exe
```

## 3.0.29 - 2026-11-16

**The app uses your membership date, so it stops asking once that date is in the record.**

- When the verifier returns the date the membership is paid through, the app stores that date and does not ask again
  until it passes â€” no lookups in between.
- Until the verifier is updated to return that date, the record's own expiry is used, so nothing changes yet for
  existing installs.
- The free Stable line is unaffected.

Artifacts for 3.0.29:

```
AuroraForge-NT100-Setup-3.0.29-x64.exe
AuroraForge-NT100-3.0.29-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.29.exe
```

## 3.0.28 - 2026-11-16

**Access is remembered on your PC for a month.**

- Once access is verified, the record stored on your PC keeps the app open across updates and restarts for thirty
  days. Previously the record was only good for a few hours, which is why the sign-in screen kept returning even
  though nothing had changed.
- After thirty days the app asks once and refreshes the record from your Patreon entitlement.
- The free Stable line is unaffected.

Artifacts for 3.0.28:

```
AuroraForge-NT100-Setup-3.0.28-x64.exe
AuroraForge-NT100-3.0.28-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.28.exe
```

## 3.0.27 - 2026-11-16

**Clicking a track really opens its editor now.**

- In 3.0.26 the picker rows were clickable but nothing happened: the click handler and the function that opens the
  editor lived in different scopes, so the call failed silently. The selection now travels as a document event.
- The harness test clicks the first row in the picker and requires the editor strip to appear, so a build where the
  row cannot open the editor fails instead of shipping quietly.
- Selecting a track opens its title, star, cue and type, pre-filled; saving writes them into the workspace MusicList
  with a timestamped backup.

Artifacts for 3.0.27:

```
AuroraForge-NT100-Setup-3.0.27-x64.exe
AuroraForge-NT100-3.0.27-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.27.exe
```

## 3.0.26 - 2026-11-15

**Click a track and edit its whole record.**

- Music picker rows are clickable. Selecting one opens that track's own fields â€” title, star name, cue point and
  type â€” pre-filled, and Save writes them together into the workspace MusicList with a timestamped backup.
- This is the whole record for a track rather than a single field: the earlier rename box touched only the title, and
  the numeric editor could not reach strings at all.

Artifacts for 3.0.26:

```
AuroraForge-NT100-Setup-3.0.26-x64.exe
AuroraForge-NT100-3.0.26-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.26.exe
```

## 3.0.25 - 2026-11-15

**Tracks can be renamed.**

- Audio Studio gains **Rename This Track**: enter the music id and the new title; the title string inside
  `MusicList.jsfb` is rewritten in the workspace file, read back to confirm, and the previous file is kept as a
  timestamped backup.
- The title is an inline string in the record rather than a numeric field, which is why the field editor could not
  change it. This is the first string edit in the tool.

Artifacts for 3.0.25:

```
AuroraForge-NT100-Setup-3.0.25-x64.exe
AuroraForge-NT100-3.0.25-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.25.exe
```

## 3.0.24 - 2026-11-15

**Records can be edited in place, and verification stops being requested at every update.**

- Selecting a row in the audio tables turns every field into an editable box. Change the title, star, cue or any
  numeric field, then save: all changed fields are written in one pass, read back to confirm, and applied to the
  workspace table with a timestamped backup. The old field-number box is gone.
- A verified record now carries across releases â€” the app looks for any live record, not only the current version's â€”
  so an update does not ask you to verify again while the subscription period is current.

Artifacts for 3.0.24:

```
AuroraForge-NT100-Setup-3.0.24-x64.exe
AuroraForge-NT100-3.0.24-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.24.exe
```

## 3.0.23 - 2026-11-15

**Table edits can be applied to the workspace, and the manifest explains its two lists.**

- The audio table editor writes the change into the workspace file itself when "write the change into the workspace
  file" is ticked, keeping a timestamped backup beside it â€” before this, saving produced a copy that nothing else
  read.
- Mod Workshop explains its two lists in plain words, and the Audio Studio build log says the same in one line:
  `CustomMusic.cak` registers the tracks, `Custom_Music.pck` supplies the audio.

Artifacts for 3.0.23:

```
AuroraForge-NT100-Setup-3.0.23-x64.exe
AuroraForge-NT100-3.0.23-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.23.exe
```

## 3.0.22 - 2026-11-15

**Music entries are saved to the ModsGoHere folder set in Setup, and listed first.**

- The build writes the appended MusicList rows to the exact file it read â€” the workspace MusicList under the
  ModsGoHere folder set in Setup. It previously used a different configured path, which is how a build could report
  eleven entries while the screen still said "0 custom".
- Custom entries are listed first in the music picker and marked, instead of sitting at the end of the 700-row stock
  list.
- The previous workspace list is kept as a timestamped backup before it is replaced.

Artifacts for 3.0.22:

```
AuroraForge-NT100-Setup-3.0.22-x64.exe
AuroraForge-NT100-3.0.22-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.22.exe
```

## 3.0.21 - 2026-11-15

**Updates no longer ask you to verify access again while your subscription is live.**

- The access record stored on this PC stays valid across updates until the subscription period ends. Previously every
  new version required a fresh verification, which cost the user a step each release.
- Once the record has lapsed, Aurora asks once and refreshes it from the Patreon entitlement.
- The free Stable line is unaffected; it has never required verification.

Artifacts for 3.0.21:

```
AuroraForge-NT100-Setup-3.0.21-x64.exe
AuroraForge-NT100-3.0.21-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.21.exe
```

## 3.0.20 - 2026-11-15

**Music built in Audio Studio now appears in the workspace MusicList.**

- The appended rows are written back to `ModsGoHere/Audio/MusicList.jsfb` after a build, so the table shows the new
  entries â€” music id, title, star, cue â€” with the custom count, instead of reloading the old base and reporting
  "0 custom" while the CAK already held them.
- The previous workspace list is backed up as `MusicList.jsfb.<timestamp>.before-append.bak` before it is replaced,
  and the build log names the file the rows were saved to.
- The CAK, `.pck` and manifest behave exactly as before: what you see in the workspace is what was baked.

Artifacts for 3.0.20:

```
AuroraForge-NT100-Setup-3.0.20-x64.exe
AuroraForge-NT100-3.0.20-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.20.exe
```

## 3.0.19 - 2026-11-15

**ModsGoHere is seeded with the required base tables, and Audio Studio points at it automatically.**

- **A new workspace is never empty.** The 27 required base tables are copied from the bundled set â€”
  `Audio/MusicList.jsfb`, `Characters/CharacterMapping.jsfb`, `Sdb/ENG.sdb` and the rest â€” so every editor has
  something to edit before a game folder is chosen. Provisioning used to return early until the game folder was
  configured, which left ModsGoHere as an empty folder layout. Existing files are never overwritten.
- **Audio Studio** now uses the ModsGoHere folder for its music, sound-bank and soundtrack tables instead of asking
  which folder contains `Audio/MusicList.jsfb`.

Artifacts for 3.0.19:

```
AuroraForge-NT100-Setup-3.0.19-x64.exe
AuroraForge-NT100-3.0.19-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.19.exe
```

## 3.0.18 - 2026-11-15

**Shared ModsGoHere bake with conflict refusal, and Audio Studio repairs.**

- **One workspace, one CAK.** Mod Workshop can bake the whole ModsGoHere folder into a single CAK
  (`app-editor-BAKEME.cak`) in the game's `mods` folder, replacing the previous bake each time and enabling it in the
  manifest. A separate CAK carrying only one editor's files can still be built on request.
- **Conflicts are refused at bake time.** Before anything is written, every ModsGoHere file is compared against the
  files provided by the other CAKs in `mods`; any overlap stops the bake and lists the file and the CAK that already
  provides it.
- **Audio Studio.** Table edits now save instead of failing with "Choose where to save the edited copy", and a build
  reports the MusicList entry it wrote: music id, title, sound id and the CAK it went into.
- Windows, Linux and loaders are rebuilt; the Linux archive carries `chrome-sandbox` as `-rwsr-xr-x`.

Artifacts for 3.0.18:

```
AuroraForge-NT100-Setup-3.0.18-x64.exe
AuroraForge-NT100-3.0.18-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.18.exe
```

## 3.0.17 - 2026-11-14

**Bug-fix release for the 3-Series.**

- **Linux builds start on every distribution.** The Linux package shipped its sandbox helper without the setuid bit, so on systems that disable unprivileged user namespaces the app refused to start with "The SUID sandbox helper binary was found, but is not configured correctly". The helper is packaged correctly now, and the archive step that sets its permissions is part of the build.
- Windows and the loaders installer are unchanged from 3.0.16 apart from the version.

Artifacts for 3.0.17:

```
AuroraForge-NT100-Setup-3.0.17-x64.exe
AuroraForge-NT100-3.0.17-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.17.exe
```

## 2.2.25 - 2026-11-20

**Setup is the development page again, and Audio Studio shows its new controls disabled.**

- The ModsGoHere block is back in Setup — Choose mods folder, Create mods folder…, Open folder, Back up now and Check my mods, with restore points and the folder check. I had removed it in 2.2.22 when you asked for the 3-Series page; that was my mistake, and Setup is now identical to the development page.
- Audio Studio keeps everything it already had: Build & Stage, the custom track list, and the audio tables editor with Load, Duplicate and Save edited copy.
- The 3-Series Audio Studio additions — Rename track id and the in-place track editor — are shown disabled with a note, because this build does not implement them.
- Nothing else changed from 2.2.23.

Artifacts for 2.2.25:

```
AuroraForge-NT100-Setup-2.2.25-x64.exe
AuroraForge-NT100-2.2.25-Linux-x64.tar.gz
```

## 2.2.23 - 2026-11-20

**The 2-Series opens on Setup, and the landing page is gone.**

- index.html is now a redirect to setup.html, so the app opens where you configure it.
- The workflow cards page (Start with what you are trying to make) is no longer part of the build; the frozen copy that restored it during packaging was removed.
- Nothing else changed from 2.2.22.

Artifacts for 2.2.23:

```
AuroraForge-NT100-Setup-2.2.23-x64.exe
AuroraForge-NT100-2.2.23-Linux-x64.tar.gz
```

## 2.2.22 - 2026-11-20

**One menu on every page, and Setup drops the block you marked.**

- Every page now carries the same navigation as the development app, with the current page marked. Some pages previously showed ten links and others three.
- Setup no longer shows the mods-folder block (Your mods folder / restore points / folder check); it was reporting that no mods folder was configured.
- Game folders, the game selector, Install / Repair and Check Loader Files are unchanged.

Artifacts for 2.2.22:

```
AuroraForge-NT100-Setup-2.2.22-x64.exe
AuroraForge-NT100-2.2.22-Linux-x64.tar.gz
```

## 2.2.21 - 2026-11-20

**Fixes the 2.2.20 launch crash. Use this instead of 2.2.20.**

- 2.2.20 could not start: the packaged app contained no dependencies and failed with Cannot find module fs-extra.
- 2.2.21 is built from a real node_modules copy, so the package contains fs-extra and electron-updater again.
- The build now refuses to produce a package without those dependencies, so this cannot ship again.
- 2.2.20 was withdrawn and its release deleted.

Artifacts for 2.2.21:

```
AuroraForge-NT100-Setup-2.2.21-x64.exe
AuroraForge-NT100-2.2.21-Linux-x64.tar.gz
```

## 2.2.19 - 2026-11-19

**Bug-fix patch: Setup installs loader 1.73, and a missing CAK index no longer blocks mods.**

- The bundled free loader is now 1.73. When `mods/aurora-cak-index.txt` is missing or
  unreadable it logs a warning and mounts; only a real conflict in an existing index
  refuses.
- Setup > Install / Repair Aurora Loaders installs 1.73.
- The app still writes the index automatically when it runs, but that is no longer
  required for the loader to work.
- No new features; fixes only.

Artifacts for 2.2.19:

```
AuroraForge-NT100-Setup-2.2.19-x64.exe
AuroraForge-NT100-2.2.19-Linux-x64.tar.gz
wwe26-loader-v1.73.exe
AuroraForge-NT100-All-Source-2.2.19.zip
```

## 2.2.18 - 2026-11-19

**Bug-fix patch: Setup installs the loader, and the app writes the loader index.**

- Setup installs or repairs the free **wwe26-loader 1.72** into the chosen game folder:
  hash-verified, backed up, refused while the game is running. The loader is the same
  free build used by the 3-Series; it is not tied to the app version.
- The app writes `mods/aurora-cak-index.txt` at startup and after loader install, so
  CAK mods mount without opening Mod Workshop and pressing Save.
- Shared `_textures.tdb` is metadata, not a manifest conflict; real content, path and
  SDB conflicts still refuse to save. This makes a normal multi-CAK setup possible.
- No new features; fixes only.

Artifacts for 2.2.18:

```
AuroraForge-NT100-Setup-2.2.18-x64.exe
AuroraForge-NT100-2.2.18-Linux-x64.tar.gz
wwe26-loader-v1.72.exe
AuroraForge-NT100-All-Source-2.2.18.zip
```

## 2.2.17 - 2026-11-18

**Bug-fix patch to the frozen 2-Series line for the 2026-11-18 game patch (build 26478166).**

- The loader recognises the 2026-11-18 game build by its exact hash, with the validated mount, signature and phase offsets.
- Signature-derived profiles no longer guess the registry pointer; that data section can shift independently, so registry-dependent diagnostics stay off instead of reading an unrelated address.
- Nothing else changed from 2.2.16.

Artifacts for 2.2.17:

```
AuroraForge-NT100-Setup-2.2.17-x64.exe
AuroraForge-NT100-2.2.17-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.17.exe
AuroraForge-NT100-All-Source-2.2.17.zip
```

## 2.2.16 - 2026-11-18

**Bug-fix patch to the frozen 2-Series line for the 2026-11-18 game patch.** 2.2.7 remains the final feature release; this build carries fixes only.

- **Universal JSFB Editor opens more real tables.** A file that arrives as a zlib stream or with a short binary prefix is unwrapped and opened when it has a printable identifier and a resolvable root table; a genuinely unreadable file now reports its first 16 bytes and points at the CAK extractor instead of failing with `root offset out of bounds`.
- **The 2K26 loader survives a shifted Steam build.** It locates the mount hook by a unique signature in the mapped game image and derives the dependent sites from the same distances used since v1.14. An ambiguous anchor, a missing anchor or a moved signature prefix refuses to mount instead of hooking a guessed address.
- **CAK baking stores textures headerless**, matching the game's `.tex` payloads, so DDS texture replacements stay valid.

Artifacts for 2.2.16:

```
AuroraForge-NT100-Setup-2.2.16-x64.exe
AuroraForge-NT100-2.2.16-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.16.exe
AuroraForge-NT100-All-Source-2.2.16.zip
```

## 2.2.15 - 2026-11-14

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release.

- **Linux builds start on every distribution**, for the same reason as 3.0.17: the sandbox helper is packaged with the permissions it needs.
- Windows and the loaders installer are unchanged from 2.2.14 apart from the version.

Artifacts for 2.2.15:

```
AuroraForge-NT100-Setup-2.2.15-x64.exe
AuroraForge-NT100-2.2.15-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.15.exe
```

## 2.2.14 - 2026-11-14

**Fixes 2.2.13, which shipped without its bundled helper programs.**

- **The CAK extractor works again.** 2.2.13 was built from the source-only archive and packaged none of the helper programs, so extraction failed with "The included AuroraForge extraction helper is missing." The CAK helper, the FDIR 9.3 tool, texconv, the Pac19 helper and the 2K25 loader DLL are all included again.
- **The build now refuses to package without them.** The staging step checks for every required helper and stops with a named error instead of producing an installer that fails later.

Artifacts for 2.2.14:

```
AuroraForge-NT100-Setup-2.2.14-x64.exe
```

## 3.0.16 - 2026-11-13

**Everything accumulated since 3.0.13: the editor coverage work, the loader and CAK changes, and the workspace fix.**

Editors and table coverage:

- **A 61-table section map is now the spine of the JSFB Editor.** Every native table is classified once into one of 14 sections, each naming the single editor that owns it, what is proven, and what is still a gap. The map is validated at build time, so a table cannot drift out of coverage unnoticed.
- **Match Types & Rules editor.** Reads all 156 parallel rows from `GameTypeData`, `TagRuleData` and `MatchCreatorTables`, resolves every composition and rule name through `ENG.sdb`, writes verified same-width field copies, and appends a new match type through the existing writer.
- **Cutscene editor.** Registry, cast and fallback tables: inspect every field, write verified copies, append a registry row through the clips appender, duplicate cast or fallback rows.
- **Team Editor stable tables**, **Audio Studio audio tables** (MusicList, BnkPckData, Soundtracks) and **Roster locations and referees** â€” read, verified field copy, duplicate row, always into a new file you name.
- **Universe Profile Editor rebuilt.** Choosing a base now inspects it immediately and shows file, size, schema version, validation state and per-array record counts instead of dumping raw JSON; overlay merge previews show deltas before anything is written.
- **New writers with tests:** GMMode `stars` append, PropsSet casket append, and a read-only Universe profile inspector.

Loader and CAK:

- **The CAK Mod Loader mounts only what a manifest lists.** `mods\manifest.json` and `mods\manifest.imported.json` decide what loads; the old behaviour of mounting every `.cak` in the folder is gone, which is what made abandoned experiments crash world loads.
- **An import folder with validation.** Drop archives in `<game>\import`, run the scanner, and it validates each one, writes `manifest.imported.json` for the ones that pass, and reports the rest in plain language with a fix where a safe one exists.
- **The notification GUI now belongs to the loader.** The startup toast and the F8 mod panel are drawn by the loader itself, which is the only component that knows what loaded and what was rejected; the separate overlay plugin is retired.
- **The shared CAK entry point dispatches by format generation**, so 2K26 (FDIR 9.9) archives open instead of being rejected as an unknown backend version.

Workspace:

- **A mods folder is filled when you choose it.** The base tables ship with the app, so a new workspace is complete in under a second instead of sitting empty while a multi-gigabyte archive scan runs. If a folder cannot be completed, Setup refuses it and says why. The game archives are only consulted for anything the bundled set does not carry.

Version and verification:

- **The access screen shows the real version.** It had carried a hardcoded 3.0.5 for three releases; it now reads the running build, so what the first screen tells you always matches what you actually installed.
- **A page smoke test now gates the build:** every page is loaded in a real window with the real preload, and seven editors are driven end to end against real tables â€” 61 pages, 56 pass, 5 documented shims.

Artifacts for 3.0.16:

```
AuroraForge-NT100-Setup-3.0.16-x64.exe
```

## 2.2.13 - 2026-11-13

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release; nothing here is a new feature.

- **A new project is no longer created with an empty ModsGoHere.** The base tables ship with the app, so the folder is complete in about a second and no longer needs the game folder just to be usable. The game folder is only consulted for anything the bundled set does not carry.
- **Existing projects are untouched.** The seed only adds files that are missing; nothing already in ModsGoHere is overwritten.

Artifacts for 2.2.13:

```
AuroraForge-NT100-Setup-2.2.13-x64.exe
```


## 2.2.12 - 2026-11-11

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release.

- **The free build no longer ships a generated tool library.** 2.2.11 packaged a 391 MB snapshot of the repository that was never part of the published source, so that build could not be reproduced from its own source archive. The snapshot is gone: the download is smaller and the build matches the source. The Tool Library screen is retired; every editor is still available.
- **No source archive is published with this patch.** The last published 2-Series source archive remains available.

Artifacts for 2.2.12:

```
AuroraForge-NT100-Setup-2.2.12-x64.exe
AuroraForge-NT100-2.2.12-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.12.exe
```

## 2.2.11 - 2026-11-10

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release; this build only makes a failure the 2-Series already had non-fatal. Nothing here is a new feature.

- **A damaged installation can no longer crash the app at startup.** The updater used to be required as the main process loaded, so if its module tree was broken the app died before any window appeared. One 2.2.10 user hit exactly that with `Cannot find module 'fs-extra'`: the published 2.2.10 package does contain that dependency, so the installation was damaged locally, but the result was still a fatal error instead of a running app.
- **Updates now disable themselves with a clear message.** The updater is loaded lazily and guarded; when it cannot load, the app starts normally, the status reports `Updates are unavailable in this build: <reason>`, checking for updates returns `updater-unavailable`, and a manual check explains that the app should be reinstalled. Nothing else about the app changes.

Artifacts for 2.2.11:

```
AuroraForge-NT100-Setup-2.2.11-x64.exe
AuroraForge-NT100-2.2.11-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.11.exe
AuroraForge-NT100-All-Source-2.2.11.zip
```

## 2.2.10 - 2026-11-10

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release; this build fixes texture extraction the 2-Series already shipped. Nothing here is a new feature.

- **Extracted 2K26 textures now open in any image tool.** WWE 2K26 texture payloads are bare block-compressed data: the payload carries no `TEX!` or `DDS` header, so extraction used to write files named `.dds` that no viewer would open. Extraction now runs a converter over each file it writes and adds the real 128-byte DDS header, so the result opens directly in an image viewer or editor.
- **The header is filled from the archive's own texture database.** When the extraction includes `_textures.tdb`, the converter reads that database (`T_DB` v6), looks records up by the FNV-1a64 of the lowercased `.tex` virtual path, and maps the record's format hash to BC1..BC5.
- **Missing records are inferred instead of failing.** If the database or the record for a file is absent, the geometry is inferred from the payload size and the format code in the payload, so extraction still produces a usable file.
- **Files that already have a header are left alone.** Anything already starting with `DDS ` is skipped, and each extraction result now reports width, height, mip count and format.

Artifacts for 2.2.10:

```
AuroraForge-NT100-Setup-2.2.10-x64.exe
AuroraForge-NT100-2.2.10-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.10.exe
AuroraForge-NT100-All-Source-2.2.10.zip
```

## 2.2.9 - 2026-11-10

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release; this build contains only fixes for code the 2-Series already shipped. Nothing here is a new feature.

- **Runtime signature survey no longer fails in an installed copy.** In an installed build the survey command failed with `Error invoking remote method 'desktop:runtime-signature-survey': Error: Cannot find module '...\resources\animation\tools\runtime-signature-survey.js'`. The handler looked for the tool in a repository-relative `animation/tools` folder, which does not exist beside `resources/` in a packaged install; the bundled tools ship under `resources/app.asar.unpacked/app/tools/entry-studio/tools/`. The bundled copy is now preferred, with the repository path kept as a fallback for running from source.
- **Merge UPDATE files was broken by the same packaged path.** The `plan-2k26-update-merge` tool was resolved the same way, so planning and applying an UPDATE merge failed in an installed build. Both handlers now resolve through one helper.
- **A genuinely missing tool reports a readable error instead of throwing.** If neither location contains the tool, the command returns a message asking for a reinstall or a source-tree run, rather than surfacing a raw module-not-found exception.

Artifacts for 2.2.9:

```
AuroraForge-NT100-Setup-2.2.9-x64.exe
AuroraForge-NT100-2.2.9-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.9.exe
AuroraForge-NT100-All-Source-2.2.9.zip
```

## 2.2.8 - 2026-11-09

**Bug-fix patch to the frozen 2-Series line.** 2.2.7 remains the final feature release; this build carries one loader fix only, for code the 2-Series already shipped.

- **A CAK in `mods/` is no longer ignored just because `manifest.json` does not list it.** The manifest used to act as an allowlist: a CAK dropped in by another tool (CakeView, a manual copy) was never considered, threw no error, and silently did not load. The manifest now decides ordering and explicit disables only. Any `*.cak` present in `mods/` but unlisted is enabled and appended after the manifest's order, and the loader log reports it as `AUTO-ENABLED CAK` when a manifest exists. An invalid manifest now logs that it is continuing with every CAK in `mods/` enabled.
- **`mod-selection.json` still wins.** A CAK disabled there is skipped and logged as `DISABLED CAK`, whether or not the manifest lists it. The existing archive cap is still respected.
- **Wrong-generation archives are still refused, with guidance.** `validate_cak` rejects a CAK whose magic/version is not WWE 2K26 before mounting, and the log now says to import it with Aurora Forge first.

Artifacts for 2.2.8:

```
AuroraForge-NT100-Setup-2.2.8-x64.exe
AuroraForge-NT100-2.2.8-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.8.exe
AuroraForge-NT100-All-Source-2.2.8.zip
```

## 2.2.7 - 2026-11-09

**Final feature release of the 2-Series.** The free line remains available and will still receive bug fixes for code it already contains, but no new features, tools or editors are added to it from this point. All development after 2.2.7 is 3-Series only.

Free 2-Series patch that packages three changes finished after the 2.2.6 build was snapshotted.

- **Entry Studio staging preserves your mods.** `stage()` now merges the mod manifest instead of replacing it: existing `cakOrder`/`packageOrder` are kept, an enabled CAK keeps its position, a new CAK is appended, the previous manifest and any replaced CAK are backed up, and a corrupt manifest is refused before anything is touched. Dropped entries are reported as `droppedMissing`.
- **Multi-person entrance fields corrected.** Entry Studio labels field 6 as Double champion motion and field 7 as MITB motion, and `edit-2k25-entrance-entry.js` aliases `--double-title` to field 6 and `--mitb-motion` to field 7.
- **One-time release note.** The app shows a single release note after updating, with a Help > Release Notes item to reopen it.

Also included from 2.2.6: update checks retry transient failures, and update status reports the real state.

## 2.2.6 - 2026-11-09

Free 2-Series patch for update reliability. On 2026-11-09 GitHub intermittently answered the release feed with `504 Gateway Time-out`, and the app reported "Update check failed" on the first hiccup even though the release was fine.

- **Update checks retry.** A transient failure (HTTP 408/429/5xx, timeout, connection reset, DNS failure) is retried up to three times with a short backoff, and the retry is shown in the status line. A configuration or authorisation failure still fails immediately. The error dialog appears only after the final attempt.
- **Update status now reports the real state.** `status.state` was stuck on `idle` for every result because the state string was being spread into the status object instead of assigned; the UI could never reflect `checking`, `available`, `downloaded` or `error`.
- **New tests** cover retry-then-succeed, exhausting the attempt budget, not retrying a permanent error, transient-vs-permanent classification, and the reported status.

## 2.2.5 - 2026-11-08

Free 2-Series rebuild that brings the Windows/Linux binaries back in line with the published source archive. 2.2.4 was built from a snapshot taken before the following five changes landed, so its installer did not contain them.

- **Readable wrestler slot names:** the Roster Editor accepts an optional readable name, appends the name record to the shared `ModsGoHere/Sdb/ENG.sdb`, and links it from `CharProfileTable` field 7. Slot rows now show the resolved name and fall back to the numeric ID when a slot has no name.
- **Advanced entrance lighting:** Entry Studio reads and writes the advanced profile (EntranceListData section 8) as 11 light channels â€” 4 groups of 6 lights with RGB per light â€” in `getAdvancedProfile` / `writeAdvancedProfile`, with a lighting panel in the page.
- **Crowd layout reader:** `animation/tools/arena-crowd-layout.js` reads arena `.inst` crowd layouts, with tests, and is registered in the Tool Library.
- **Show-asset field map:** `animation/tools/arenafx-showassets-map.js` maps the ArenaFX show-asset fields and is registered in the Tool Library.
- **Source archive:** the All-Source zip no longer ships the root `tmp_*` scratch dumps (47 entries / 164.6 MB uncompressed in 2.2.4).

Artifacts for 2.2.5:

```
AuroraForge-NT100-Setup-2.2.5-x64.exe
AuroraForge-NT100-2.2.5-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.5.exe
AuroraForge-NT100-All-Source-2.2.5.zip
```

## 2.2.4 - 2026-11-08

Free 2-Series patch built on 2.2.3. It contains one critical fix that landed after the 2.2.3 snapshot, plus the audio-build and Tool Library changes that were staged with it.

- **Workspace provisioning cache fix (critical):** the archive scan stored hits under the lowercase relative path while the lookup and cache-hit path used the catalogue casing. The first provision of a workspace worked, and every later provision through the same index cache found nothing and left `ModsGoHere` empty. Hits are now normalised on insert and lookup, with a regression test that provisions twice through one cache.
- **Audio:** the CustomMusic build now includes the registered ring-announcer slot payloads the Audio Studio wrote into the shared `ModsGoHere` folder (`Audio/RingAnnouncer.jsfb`). Each payload is validated before anything is written, and the build reports the shared SDB dependency instead of baking a second `Sdb/ENG.sdb`.
- **Tool Library:** the rebuilt tool catalogue exposes the newly bundled Aurora tool sources.

Artifacts for 2.2.4:

```
AuroraForge-NT100-Setup-2.2.4-x64.exe
AuroraForge-NT100-2.2.4-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.4.exe
AuroraForge-NT100-All-Source-2.2.4.zip
```

## 2.2.3 - 2026-11-08

Final free-line sync. This build contains every fix and feature finished as of this snapshot; from this point new feature work is 3-Series only. Patreon and Discord verification is disabled for the 2.x package. Windows updates use the dedicated public 2-Series feed.

Highlights:
- **Zero-setup workspace:** creating a project now copies the 19 base files the editors need out of your own WWE 2K26 install (newest archive layer wins), including the shared SDB. No manual extraction.
- **Shared SDB decoded:** the game's packed `Sdb/ENG.sdb` is decoded from its cake v9.9 container (rotate + ChaCha20) to a raw 113,992-record SDB, so name-based editors work from a fresh workspace.
- **Simpler project folder:** `ModsGoHere/`, `Builds/`, `Backup/`, `project.json`, `README.txt` â€” the numbered folder maze and metadata pile are gone. Existing projects still open.
- **CAK helper fix:** multi-chunk payloads now extract (previously any payload over 1 MiB from an Aurora-built CAK failed).
- **Audio:** extended slot catalogue and allocation (music, ring announcer, belts, teams, hometowns, voiceover, SFX), ring-announcer registration with reopen checks, duplicate custom-music-ID refusal, and Audio Studio now edits the workspace `MusicList.jsfb`.
- **Roster:** replace a selected CharacterMapping wrestler ID with duplicate and stale-selection refusal (2-byte write, every other row preserved).
- **Project receipts:** CAK bake, animation-converter build, DDS conversion, reference-package import, prop-map import, profile save and mod-manifest saves now record their result on the active project.
- **Gem authoring (texture-space):** paint ruby/sapphire/emerald/amethyst/diamond gems into a belt plate's colour/metal/roughness/normal maps, with a DDS adapter for real plate textures.
- **ArenaFX prop sets mapped** (31,342 oracle checks, 0 mismatches) with a verified field editor.
- **Fixes:** a package-lock entry that broke every `npm ci` build, a stale SDB test fixture, and parity-documentation claims that overstated what the tests prove.

Artifacts for 2.2.3:

```
AuroraForge-NT100-Setup-2.2.3-x64.exe
AuroraForge-NT100-2.2.3-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.2.3.exe
AuroraForge-NT100-All-Source-2.2.3.zip
```

## 2.2.1 - 2026-11-08

Free 2-Series update built from the current 3-Series workbench code. Patreon and Discord verification is disabled for this 2.x package; 3-Series access remains separate. The Windows installer preserves the original 2-Series app identity, and Windows updates use a dedicated public 2-Series GitHub release feed. Linux x64 and the complete GPL-3.0-or-later source archive are included. Private verifier service code, private research, and game data are excluded.

Existing 2.1.14 installs must install 2.2.1 once manually because their embedded updater points to the old private repository. Later 2-Series updates are delivered through the new public feed.

## 3.0.13 - 2026-11-11

3.0.13 supporter build for the 3-Series.

- **AuroraForge never picks a folder for you.** Startup no longer assigns or creates a mods folder. "Create mods folder" now asks where to put it and creates `ModsGoHere` only inside the location you choose.
- **Work on a project copy.** The destructive attire operations have a "Work on a copy of the project" option: the project is duplicated, the edit is applied to the copy, and the original tables are proven unchanged.
- **Delete a wrestler registration.** A new confirmed delete removes a wrestler across CharacterMapping, CharProfileTable and only provably linked CostumesTable, FaceTextures and CharProfilePro rows. It refuses protected/unassigned ids, unproven links, shared links and multi-attire wrestlers unless explicitly confirmed, and verifies every retained row afterwards.
- **Team rename and delete.** A team's name is two ENG.sdb string ids; rename now points them at a name that already exists (it never invents a string), and delete compacts the top-level team slot in place so no record or child reference can be invalidated. Both were checked with the game's own schema codec, not only Aurora's reader.

Honest limits:

- Rename cannot create a new ENG.sdb string; adding names is a separate shared-SDB operation.
- Deleting a team or wrestler leaves the removed row bytes unreferenced and does not shrink the file or rewrite references in other tables (teams, movesets, entrances, shared SDB).
- No in-game acceptance is claimed for any deletion or rename.

Artifacts for 3.0.13:

```
AuroraForge-NT100-Setup-3.0.13-x64.exe
AuroraForge-NT100-3.0.13-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.13.exe
```

## 3.0.12 - 2026-11-11

3.0.12 supporter build for the 3-Series. Hotfix.

- **Every button works again.** 3.0.11 loaded the renderer bridge through local module requires, which a sandboxed preload cannot do, so the bridge failed and every page reported "Native desktop helpers are unavailable" with dead buttons. The bridge is declared inline again, and the source check now fails if preload requires a local module or if a bridge channel is missing from preload.
- **Create mods folder is back.** Setup has a one-click action that creates the default mods folder and its restore-point folder and remembers it.
- **Roster extras trust boundary.** The new slot/attire operations read the active project from the main process instead of accepting a folder from the page.
- A startup log line now reports whether the renderer bridge loaded.

Artifacts for 3.0.12:

```
AuroraForge-NT100-Setup-3.0.12-x64.exe
AuroraForge-NT100-3.0.12-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.12.exe
```

## 3.0.11 - 2026-11-11

3.0.11 supporter build for the 3-Series.

- **JSFB duplicate record.** The Universal JSFB Editor can now duplicate a record into a separate copy for tables with a tested structural writer, then re-read the output to confirm every other record is unchanged. Tested on CharacterMapping, CharProfileTable, TeamsTable, PropsPositions, ArenaData, MusicList, NameplateData, GameTypeData and TagRuleData. Tables whose shape cannot be duplicated safely refuse with a named error instead of writing.
- **Team and stable editor.** A new screen lists teams and their members and writes a separate copy with a cloned team, an added member or a removed member. Every other team is re-read and must be unchanged. Team ids and members are validated; duplicate ids and overwrites are refused.
- **Roster and attire.** Wrestler slot assignment now checks for collisions across CharacterMapping, CharProfileTable, CharProfilePro, FaceTextures and CostumesTable before writing. Attire inventory can add, duplicate and remove an entry across the three linked tables, with stale-link and last-attire refusals. Attribute and AI-tendency index ranges are documented on the page.
- **Structure, not gameplay.** Every claim above is structural: files are re-read after writing and originals are never modified. No in-game acceptance is claimed for duplicated records, teams or attire.

Limits worth knowing:

- Duplicated records reuse shared child tables; a team clone shares the template's child records.
- No team rename or delete yet, and no standalone wrestler-slot deletion.
- 47 JSFB tables remain field-only (no structural writer); field editing works on all tables.

Artifacts for 3.0.11:

```
AuroraForge-NT100-Setup-3.0.11-x64.exe
AuroraForge-NT100-3.0.11-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.11.exe
```

## 3.0.10 - 2026-11-11

3.0.10 supporter build for the 3-Series. Hotfix.

- **Checking for updates no longer crashes.** The update service was being constructed without the application handle it needs for its first version read, so "Check for Updates" threw in the main process. It is constructed with the handle again, and the source check now fails if that wiring regresses.
- **Stale setup wording removed.** The setup page no longer refers to a Beta3 workflow or to projects.

Artifacts for 3.0.10:

```
AuroraForge-NT100-Setup-3.0.10-x64.exe
AuroraForge-NT100-3.0.10-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.10.exe
```

## 3.0.9 - 2026-11-11

3.0.9 supporter build for the 3-Series.

- **JSFB field editor.** Every table the decoder can reach now exposes its fields inside the Universal JSFB Editor. Edits are same-width, written to a new copy, and verified so no byte outside the edited fields changes. Structural writers (appending or reshaping rows) stay with the tables that have a tested appender.
- **ADEFS editor.** A dedicated screen opens an ADEFS container, reports its codec, definitions, states, clips and events, exports that report as JSON, and writes validated copies with a renamed definition identity or a rescaled end frame. The source file is never modified.
- **More editors exposed inside Not Tribute.** The WWE 2K19 PAC Explorer, the WWE 2K20 CAK Workbench, the Championship Belt Studio, the Faction Pack Builder and the Arena and Ring Branding Studio are now first-class entries instead of hidden pages.
- **Status correction.** The 2K19 to 2K26 animation converter is marked ready. It has been completed and verified in game repeatedly; the experimental label was stale.

Artifacts for 3.0.9:

```
AuroraForge-NT100-Setup-3.0.9-x64.exe
AuroraForge-NT100-3.0.9-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.9.exe
```

## 3.0.8 - 2026-11-11

3.0.8 supporter build for the 3-Series.

- **Sign-in moved to the new verifier host.** The previous host is retired, so this build is required to sign in. The Patreon creator account and every active paid tier are accepted, together with the linked Discord role.
- **Unlocked releases stay unlocked.** Each release you unlock is remembered permanently. A newer release needs a fresh unlock; if a subscription has ended, the gate names the last release you unlocked and tells you to install that version, which keeps working.
- **Role cleanup.** A daily maintenance run removes the paid Discord roles from members whose Patreon membership is no longer active. The admin role is never touched.
- **100% Not Tribute is the app.** Setup, 100% Not Tribute and About are the only sections. Prompt Builders, Character GFX, the Luchador Mask Studio, the modding handbook and the character guide are inside Not Tribute. Forge Home is retired.
- **One mods folder.** Setup chooses it once; every editor uses it. Automatic restore points sit beside it, and "Check my mods" verifies every CAK with the same reader the editors use.
- **The bundled command-line tool library is no longer shipped.** It was a generated 391 MB copy of the repository that was never in source.

Artifacts for 3.0.8:

```
AuroraForge-NT100-Setup-3.0.8-x64.exe
AuroraForge-NT100-3.0.8-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.8.exe
```

## 3.0.2 - 2026-11-01

3.0a supporter build. The 3.0.2 source is not published yet; it will be released when the code is ready. The last public source archive is 2.1.14.

- **Loader installer split:** the desktop app installer now installs the desktop app only. The WWE 2K26 loaders (Secure DataCtrlLink, the CAK Mod Loader, and the Custom Music Loader) ship in the separate loader-only installer, so you install exactly what you need.
- **Per-release challenge refreshed:** the 3.0.2 build uses a new verification challenge. Earlier sessions do not unlock 3.0.2.

Artifacts for 3.0.2:

```
AuroraForge-NT100-Setup-3.0.2-x64.exe
AuroraForge-NT100-3.0.2-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.2.exe
```

The GitHub Release carries the Windows updater files. Public app downloads are hosted on auroraforge.live. The 2.1.14 source archives remain public; 3.0.1+ source is private.

## 3.0.1 - 2026-11-01

First 3.0a release. Internal build 3.0.1. The 3.0.1 source is not published yet; it will be released when the code is ready. The last public source archive is 2.1.14.

- **Universal JSFB Editor:** opens any JSFB table, detects its identifier and schema, walks tables, vectors, and fields, lists root-vector records, exports a structure report, and routes writer-backed schemas to dedicated editors.
- **Roster and Registration Editors:** character mapping, profile table/pro rows, teams and stables, face textures, moveset SDB slots, and CAM move data with preserved-graph writers, backups, and before/after proof.
- **100% Not Tribute:** top-level sidebar destination with the plain-language Tribute boundary and direct editor links.
- **In-game mod manager:** F8 opens a topmost manager with per-mod enable/disable for detected CAKs and Custom PCKs. No blocking startup popup.
- **Persistent selection:** toggles save to `mods/mod-selection.json` and apply on the next launch.
- **No content gatekeeping:** the loader does not filter CAK names or payloads. Every detected CAK and Custom PCK is listed, and an enabled CAK mounts as provided. The JSFB Editor treats Hide control data like any other JSFB file.
- **Verification restored:** compiled 3.0a requires an active Patreon tier plus the linked Discord VIP role, with OAuth sign-in, a release-bound session, and a per-release challenge.
- **Pyro and LightShow:** readable through the JSFB structure editor; no proven timeline writer is claimed.
- **Conversion matrix unchanged:** one-click output is 2K19 to 2K26 only.

Artifacts for 3.0.1:

```
AuroraForge-NT100-Setup-3.0.1-x64.exe
AuroraForge-NT100-3.0.1-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-3.0.1.exe
```

The GitHub Release carries the Windows updater files. Public app downloads are hosted on auroraforge.live. The 2.1.14 source archives remain public; 3.0.1+ source is private.

## 2.1.14 - 2026-10-31

Patch release for the 2.1.a / Beta 4 line.

- **100% Not Tribute is now a main app destination:** top-level sidebar link on every app page, plus home hero, job lane, and workbench card links.
- **Plain-language definition in the hub:** Tribute is a separate third-party WWE 2K26 editor suite; 100% Not Tribute is AuroraForge's own forward-facing editor layer built on Aurora readers and writers, with no Tribute install or runtime dependency.
- **Honest per-card status:** Working, Experimental, Read-only, and Planned are reported separately; a planned card is not a shipped editor.
- **Per-card architecture:** every capability names the Tribute area it targets and the Aurora reader/writer engine behind it.
- **Reader/writer vs editor distinction:** seven planned editors already have an Aurora reader/writer behind the Advanced Writer; the card names it instead of implying no support exists.
- **Regression checks:** the verifier fails if any app page loses the 100% Not Tribute sidebar link or contains a Unicode replacement character.

Artifacts for 2.1.14:

```
AuroraForge-NT100-Setup-2.1.14-x64.exe
AuroraForge-NT100-2.1.14-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.13 - 2026-10-31

Patch release for the 2.1.a / Beta 4 line.

- **100% Not Tribute editor hub committed:** lists every AuroraForge editor, converter, inspector, and packaging tool for WWE 2K26.
- **Workspace creation:** creates a ModsGoHere folder layout with the payload root and support folders.
- **Catalog-driven:** the hub and generated layout come from `app/data/not-tribute-2k26.json`.
- **Two-dropdown conversion matrix framework.**
- **Oodle fallback.**
- **Audio Studio FFmpeg folder support.**

Artifacts for 2.1.13:

```
AuroraForge-NT100-Setup-2.1.13-x64.exe
AuroraForge-NT100-2.1.13-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.12 - 2026-10-31

Patch release for the 2.1.a / Beta 4 line.

- **100% Not Tribute editor hub:** lists every AuroraForge editor, converter, inspector, and packaging tool for WWE 2K26.
- **Workspace creation:** creates a ModsGoHere folder layout with the payload root and support folders.
- **Catalog-driven:** the hub and generated layout come from `app/data/not-tribute-2k26.json`.
- **Two-dropdown conversion matrix framework.**
- **Oodle fallback.**
- **Audio Studio FFmpeg folder support.**

Artifacts for 2.1.12:

```
AuroraForge-NT100-Setup-2.1.12-x64.exe
AuroraForge-NT100-2.1.12-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.11 - 2026-10-31

Patch release for the 2.1.a / Beta 4 line.

- **Audio Studio FFmpeg fix:** the FFmpeg path selector now accepts a folder, resolves `ffmpeg.exe` or `ffmpeg` from it, falls back to PATH when the saved path is stale, and clears the status cache when the path changes.
- **Conversion matrix and 2K26-only converter retained.**
- **Oodle fallback retained.**

Artifacts for 2.1.11:

```
AuroraForge-NT100-Setup-2.1.11-x64.exe
AuroraForge-NT100-2.1.11-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.10 - 2026-10-31

Patch release for the 2.1.a / Beta 4 line.

- **Conversion matrix framework:** every source/target pair is listed with its status and the exact missing piece; the converter dropdowns and the service both read it, and unsupported pairs are refused instead of silently baking a different game.
- **2K19 native Victory layout reconstruction** and the standalone WWE 2K26 loaders installer ship in this build.

Artifacts for 2.1.10:

```
AuroraForge-NT100-Setup-2.1.10-x64.exe
AuroraForge-NT100-2.1.10-Linux-x64.tar.gz
AuroraForge-WWE2K26-Loaders-Setup-2.1.10.exe
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.9 â€” 2026-10-31

- Added the runtime-validated native-layout Victory reconstruction tool.
- Converted choreography remains bit-exact; native 2K26 tracking and rig channels are restored in native order.
- Added strict structural and decoded readback validation.
- Added a separate WWE 2K26 loader-only installer with verified backup, installation, and rollback.

## Scheme (locked)

- The current release line starts at **2.0**.
- Every future update/release gets the next letter: **2.0.a â†’ 2.0.b â†’ 2.0.c â†’ ...** (then 2.1, 2.1.a, ...)
- One letter per shipped build. The version appears in the app (About / build chip / manifest), in every download filename, and in this file.
- This file is the map: find the version on your download, find it here, see exactly what that build contains.

## 2.1.8 â€” 2026-10-30

Patch release for the 2.1.a / Beta 4 line.

- **Two-dropdown converter:** explicit From and To selectors list every game generation.
- **Only 2K19 to 2K26 is enabled:** all other source/target pairs are marked not implemented and disabled.
- **Wrong-target rejection:** the service rejects unsupported pairs and any target folder that is not WWE 2K26.
- **Error label fixed:** the old stale 2K25 failure label now reports the actual requested game.
- **Oodle fallback retained:** failed per-file compression stores raw and continues with a warning.
- **Messaging corrected across app, website, and source pages.**

Artifacts for 2.1.8:

```
AuroraForge-NT100-Setup-2.1.8-x64.exe
AuroraForge-NT100-2.1.8-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.7 â€” 2026-10-30

Patch release for the 2.1.a / Beta 4 line.

- **Oodle compression fallback:** when the helper fails on an individual payload, the CAK repackager stores that payload without compression and continues, reporting a warning instead of failing the whole library build.
- **Foundry EPERM, menu encoding, universe profile startup, installer, and updater fixes retained.**
- **Install guide:** updated for 2.1.7.

Artifacts for 2.1.7:

```
AuroraForge-NT100-Setup-2.1.7-x64.exe
AuroraForge-NT100-2.1.7-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.6 â€” 2026-10-30

Patch release for the 2.1.a / Beta 4 line.

- **Animation Converter foundry EPERM fixed:** each build now uses a fresh unique `foundry-*` shim directory instead of deleting and recreating the old `foundry` directory containing a Windows junction.
- **Menu encoding repair retained:** the 2.1.5 UTF-8 navigation icon and punctuation fix remains.
- **Installed-app startup fix retained:** the packaged universe profile module fix from 2.1.4 remains.
- **Installer and updater retained:** the Windows installer packages the refreshed runtime staging tree and writes GitHub updater metadata.
- **Source downloads:** public source archives are regenerated for 2.1.6.

Artifacts for 2.1.6:

```
AuroraForge-NT100-Setup-2.1.6-x64.exe
AuroraForge-NT100-2.1.6-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.5 â€” 2026-10-30

Patch release for the 2.1.a / Beta 4 line.

- **UTF-8 menu repair:** restored the navigation icons, arrows, punctuation, and separators in the app pages that were re-encoded as Windows text in the 2.1.4 build.
- **Installed-app startup fix retained:** the packaged universe profile module fix from 2.1.4 remains.
- **Installer and updater retained:** the Windows installer packages the refreshed runtime staging tree and writes GitHub updater metadata.
- **Source downloads:** public source archives are regenerated for 2.1.5.

Artifacts for 2.1.5:

```
AuroraForge-NT100-Setup-2.1.5-x64.exe
AuroraForge-NT100-2.1.5-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.4 â€” 2026-10-30

Patch release for the 2.1.a / Beta 4 line.

- **Installed-app startup fixed:** the packaged app now resolves the universe profile module from the staged `entry-studio/tools/aurora-formats` runtime path instead of a repository-relative path that does not exist in the installed app.
- **Installer runtime refreshed:** the installer now packages the current runtime staging tree, including the entry-studio tools, and writes GitHub updater metadata.
- **New Universe Profile editor:** preload bridge, IPC handlers, validation, merge preview, and save-as-copy support.
- **New format and analysis tools:** ADefs, DDS metadata, JSFB, MTLS, profile text, SDB, TCAW, TDB, and YCL readers/inspectors; decompilation function inspection, coverage, evidence audit, Ghidra export helpers, Tribute corpus audits, Entry Studio roster actions, and Blender smoke tooling.
- **Installer work:** loader bundle preparation, game-folder detection, transactional loader install, checksum verification, uninstall rollback, and owner-file preservation.
- **Source downloads:** public source archives are regenerated for 2.1.4. Game data, binaries, private research, generated decompilation output, and website source remain excluded.

Artifacts for 2.1.4:

```
AuroraForge-NT100-Setup-2.1.4-x64.exe
AuroraForge-NT100-2.1.4-Linux-x64.tar.gz
```

The GitHub Release carries the Windows updater files. Public app and source downloads are hosted on auroraforge.live.

## 2.1.3 â€” 2026-10-30

Maintenance release for the 2.1.a / Beta 4 line.

- **Animation source update:** new and revised 2K26 victory/entrance tooling, ADefs file and payload helpers, pair-asset builders, source body and camera clip builders, facial layout and dictionary readers, FOP19 readers/models, SDB 2K26 index handling, victory registration and fidelity checks, YAMM19 reading, and additional PE/Ghidra analysis utilities. Modified clips layout, conversion, cutscene F7, skeleton refresh, and SDB tools are included. The 2K26 victory framing issue remains an open research item; this release does not claim it is fixed.
- **New and updated tool source:** WWE 2K19 PAC Tools, Custom Music Loader (2K25 and 2K26), DDS Converter, Entry Studio public/server split, and the latest CAK Foundry source.
- **Loaders:** Secure DataCtrlLink 2K25, the Aurora CAK Mod Loader and its 2K25 variant, and additional Secure DataCtrlLink 2K26 tests/scripts.
- **Licensing and protection:** CAK Foundry is now GPL-3.0-or-later, matching the main application. The BakeMe validator rejects protected HideCtrlData entitlement payloads.
- **Packaging:** Windows NSIS installer via electron-builder with the existing GitHub auto-update path; Linux x64 tar.gz via the native packager fallback.
- **Source downloads:** public source archives are regenerated for 2.1.3. Game data, binaries, private research, generated decompilation output, and website source remain excluded.

Artifacts for 2.1.3:

```
AuroraForge-NT100-2.1.3-Windows-x64-Setup.exe
AuroraForge-NT100-2.1.3-Linux-x64.tar.gz
```

Hashes are published in `SHA256SUMS.txt` alongside the downloads.

## 2.0 â€” 2026-10-01

First build on the 2.0 line. Contains the entire Oct 1 work day:

- **Security fixes.**
- **Crystal design** across the app: black/red/silver theme, faceted glass panels, cut-corner panels, metallic silver headings, red energy accents, no blue anywhere, no glow hints, no default blue links, text-presentation icons.
- **2K26 everywhere**: converter/entry copy announces 2K25/2K26; version registry across 2K19/2K20/2K25/2K26.
- **Converter pipeline hardening**: byte-preserving registration writers (Victory/Entrance/Cutscene originals kept exactly as shipped), anchor template never shipped in the CAK, refreshed 2K26 skeleton bundled, FDIR 9.9 bake path.
- **Website**: Beta 3 long-form page, self-hosted downloads, free-subscription links on every $3 mention, locked public claims (100% Not TRIBUTE section, no competitor links).
- **Linux**: GPU-less startup by default (VPS-friendly); Windows + Linux x64 builds.

Artifacts for 2.0:

```
AuroraForge-NT100-2.0-Windows-x64.zip
AuroraForge-NT100-2.0-Linux-x64.tar.gz
Aurora-Forge-2.0-Preview.exe
Aurora-Forge-2.0-Preview.tar.gz
```

Hashes are published in `SHA256SUMS.txt` alongside the downloads.

## Next

- The next **published** build takes the next letter: **2.0.a**. Already queued for it (committed in source, deliberately not republished - internal-only):
  - Converter window copy fixes: the per-build labels no longer say "BETA2"/"BETA3" anywhere - the status banner and page titles now read 2.0.
  - Standing work: in-game entry validation results, creator acceptance for the owner's own accounts, verifier KV binding.

### Rule reminder

An internal-only fix does not trigger a rebuild, rehash, or reupload. When a build
is next published for any reason, all queued fixes ship together under the next
letter and get an entry in this file.

## 2.1.2 - 2026-10-30

Patch build for the 2.1.a / Beta 4 line.

- Fixed the Animation Converter packaged-app skeleton refresh failing because the bundled skeleton lives inside app.asar; the service now materializes it to the writable user-data folder before spawning refresh-2k26-skeleton.js.
- Switched packaging to electron-builder (Windows NSIS installer, Linux AppImage) and added electron-updater with GitHub Releases as the update source.
- Added Help > Check for Updates... and automatic startup checks in packaged builds.
- Added the focused source patch at umbrella-app/patches/animation-converter-asar-skeleton-fix.patch.

