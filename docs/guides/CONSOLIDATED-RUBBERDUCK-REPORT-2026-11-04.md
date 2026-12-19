# Aurora Forge: the simple version

Date: November 4, 2026

This is the plain-English report about the files you gave me.

## The short version

Aurora Forge is a big toolbox for making and testing WWE PC game mods.

It has tools for animation, entrances and victories, CAK files, music, textures, loaders, roster and Universe data, Blender work, packaging, and rollback.

The project used to be many smaller projects. Those projects were brought together into one main project:

`C:\nt100-codebasemain`

The files say that the move brought in all of the outside source files that were found. They also say that some files have the same contents, and some old copies are only kept for history.

The most important rule is simple:

> The main project is the one under `C:\nt100-codebasemain`. Old folders are clues about the past, not places to start new work.

## What the project can do

Some tools are working. Some are partly working. Some only read files. Some are ideas for later.

That is why the documents use labels like Working, Experimental, Read-only, Planned, Research, Ready, Partial, and Verify.

These labels matter. A file existing does not mean the whole feature is finished.

For example:

- A reader may open a file but not save changes.
- A CAK may be built correctly but still need an in-game test.
- A button may exist even though the editor behind it is not finished.
- A research note may explain an idea without proving that the idea works in the game.

## The main parts

### The app

`umbrella-app` is the main Aurora Forge program. It contains the desktop window, pages, services, installer, and tool launcher.

### Animation tools

`animation\tools` contains the main readers, writers, converters, and tests for animation and game data.

The packaged copy of these tools is made from the canonical copy. The packaged copy should not become a separate competing version.

### CAK Foundry

CAK Foundry opens, extracts, rebuilds, and checks WWE 2K26 `.cak` files.

It can open CAKs, extract files, build a new CAK from a BakeMe folder, reopen the new CAK, check that stored files come back byte-for-byte the same, and use the user's own Oodle file when needed.

This proves that the archive is built correctly. It does not automatically prove that the game will show the mod correctly.

### Loaders

Secure DataCtrlLink is the safety gate between the game and the plugins.

The chosen design uses one main loader, a short list of approved Aurora plugins, version checks, checksum checks, and rollback.

The project rejected a free-for-all plugin loader because unknown native plugins would be unsafe.

### 100% Not Tribute

100% Not Tribute is Aurora Forge's own editor area.

It is not Tribute. It does not copy Tribute into the app. It does not need Tribute installed to run.

It uses Aurora's own readers and writers. Some editor cards are working, some are experimental, some only inspect files, and some are planned.

## What happened to the old projects

The project came from many older places, including tools for WWE 2K19, WWE 2K20, WWE 2K25, WWE 2K26, animation, CAKs, loaders, PAC files, Blender, music, textures, reverse engineering, and Wwise.

The audits found:

- 13,151 outside source files were covered by the import.
- 0 outside source files were reported missing.
- 8,576 import records were checked.
- 8,021 unique file contents were copied.
- 555 records already matched files that were present.
- 35 nested Git repositories were found and flattened.
- 194 groups of duplicate file contents remain inside the repository.

This means the source was gathered carefully. It does not mean every copy is current or every tool is finished.

## The release story

### Early versions

The first versions focused on prompts, project planning, and archive tools.

Version 1.7.5 made CAK Foundry a named standalone tool. It added strong archive checks and clean-package tests.

### Version 2.0

The app became a larger workbench. It gained the converter, Entry Studio, Audio Studio, CAK Foundry, PAC tools, DDS tools, projects, and tutorials.

### Version 2.1

The free 2.1 line removed the old Patreon/Discord lock from the free app.

The 2.1 releases then fixed packaging, the converter, the installer, the Universe editor, menu text, Oodle fallback, and the 100% Not Tribute hub.

### Important converter correction

An older 2.1.a note talked about a big conversion matrix with many game versions.

Later 2.1.8 documents corrected this:

> The working one-click converter is WWE 2K19 to WWE 2K26. Other choices may be shown, but they are disabled because they are not finished.

The later rule is the one to trust.

### Version 2.1.9

The 2.1.9 notes record a successful Candidate G Victory test.

That work kept the converted motion, put the body on the native 2K26 layout, restored native camera/targeting/foot-IK/dock/opponent tracks, and kept the record identity and frame count.

This is a real, specific Victory milestone. It does not mean every animation path is finished.

### Versions 3.0.1 and 3.0.2

The 3.0 line is the supporter line. Its source is not public yet.

3.0.1 added an in-game mod manager. Pressing F8 opens it, with F9/F10 fallbacks. It lets the user turn detected CAKs and Custom Music packages on or off for the next launch.

3.0.2 split the installers: one installer for the desktop app and one installer for the game loaders. The user can install either one or both.

## The animation story

The files describe careful work on old animation files, new animation files, timing, bones, body tracks, camera/support tracks, registration tables, CAKs, and validation.

The release notes record the Candidate G Victory success described above.

The older root ledger also records a 985E prototype that loaded and played but had poor framing/tracking. Later tests made test557 disappear or caused a whole CAK mount to fail. Those were older diagnostic results and rollbacks.

You later told me that both the converted entrance and victory played successfully in-game and that the project moved on. That is newer information than those older ledger entries. The earlier file set did not contain that later success record, so it should be added to the current ledger with the exact build and file hash.

The important lesson is:

> Old failed tests explain what happened before. They do not erase a later successful owner test.

## How testing works

The project keeps several tests separate:

1. Does the code understand the file?
2. Does the tool write a valid file?
3. Can the file be opened again?
4. Can a CAK be built and unpacked?
5. Does the loader accept it?
6. Does the game show the result correctly?
7. Did the owner actually watch it work?

Passing an earlier step does not automatically pass the later steps.

## Safety and rollback

The documents repeatedly say:

- Do not overwrite stock game CAKs.
- Keep finished CAK names unchanged.
- Close the game before changing loaders.
- Back up files before replacing them.
- Check hashes before restoring a backup.
- Stop rollback if a file changed unexpectedly.
- Do not install unknown loader versions.
- Keep private research and game data out of public releases.

The installer is designed to preserve user-modified loader files instead of overwriting them blindly.

## What the audits really prove

The audits prove that the source was gathered and compared, missing outer source files were not found, nested Git repositories were identified, duplicate contents were identified, and many capabilities and files are present.

The audits do not prove that every duplicate is the right copy to edit, every capability is finished, every editor has a working save button, every CAK will load in every game version, or every animation conversion has been accepted in-game.

## What is repeated across the files

The same ideas appear again and again:

- Work in `C:\nt100-codebasemain`.
- Old folders are historical references.
- Game files are read-only inputs.
- Do not publish private research or game data.
- Do not rename finished CAKs.
- Do not overwrite stock CAKs.
- Use checksums and rollback.
- Keep loader support fail-closed.
- Separate package testing from game testing.
- Label unfinished tools honestly.

## What is new in this group of files

This group adds these important facts:

- The outer-source audit found 13,151 covered files and 0 missing files.
- The import record contains 8,576 entries.
- 35 nested repositories were flattened.
- 194 duplicate-content groups exist inside the repository.
- The approved-addon loader design is a formal accepted architecture decision.
- The Not Tribute files explain the reader/editor/planned boundary in detail.
- The 2.1.9 release notes contain a specific Candidate G Victory runtime-success claim.
- The later 2.1.8 rule limits the real converter to 2K19 -> 2K26.

## Bottom line

Aurora Forge is a large toolbox built from many older projects.

The source import is well accounted for. The app has real working pieces. It also has experiments, read-only tools, research, and planned editors.

The safest way to understand the project is to ask two questions every time:

1. Is the tool or file present?
2. Has this exact thing been tested in the game and watched by the owner?

Those are different questions.

The later owner-reported success of both converted entrance and victory playback should be recorded in the current project ledger so future reports do not mistake older failed experiments for the final state.
