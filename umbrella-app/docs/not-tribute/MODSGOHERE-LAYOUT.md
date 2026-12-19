# ModsGoHere contract for WWE 2K26

Status: proposed implementation contract, 2026-10-31 (America/New_York).

## Decision

`ModsGoHere` is the clean CAK payload root. It replaces the user-facing name
`BakeMe`; it does not change the native paths stored inside the CAK. Only files
that are intended to be packaged may exist below it.

Project notes, source files, backups, reports, temporary files, generated CAKs,
PCKs, and manifests stay beside `ModsGoHere`, never inside it. The CAK builder
receives `ModsGoHere` as its input directory.

The app must create the complete directory contract but copy a stock carrier
file only when a selected editor requires it. Copying the current 14000 template
wholesale is rejected: that template contains 130 payload files, example weapon
assets, and `Hide/HideCtrlData.hidelink.jsfb`. The standing project rule says
that Hide payload must never be touched or shipped.

## Workspace layout

```text
AuroraForge-WWE2K26-Mod/
|-- ModsGoHere/                         # CAK payload root; no support files
|-- AudioPackages/                      # generated .pck files; installed beside CAKs
|-- Backups/                            # untouched source carriers and pre-edit copies
|-- SourceReferences/                   # user-owned extracted inputs; never baked
|-- WorkingFiles/                       # PNG, WAV, OBJ, JSON exports, Blender files
|-- EditorProfiles/                     # portable Aurora editor profiles
|-- Reports/                            # audits, round-trip reports, hashes
|-- TestBuilds/                         # generated CAKs and validation reports
|-- ReleasePackage/                     # files the user intentionally distributes
|-- aurora-mod-project.json             # project metadata and enabled editor packs
|-- mods-go-here-manifest.json          # payload provenance/hash inventory
`-- README_MODSGOHERE.txt
```

`mods/manifest.json` is an installed-loader manifest and is not a CAK payload.
It belongs in a release/install package or the game's `mods` directory, never
inside `ModsGoHere`.

## Complete payload directory contract

Empty directories are allowed in the workspace but do not need to be emitted by
the CAK. Dynamic names appear in angle brackets.

```text
ModsGoHere/
|-- Animation/
|   |-- CaeAdvanced/                    # phased advanced entrance assets
|   |-- Entrance/                       # <motion-id>.clips/.adefs
|   `-- Victory/                        # <motion-id>.clips/.adefs
|-- AnimSystem/                         # future skeleton/animation-system editors
|-- Arena/                              # ArenaData and arena-owned assets
|-- Audio/
|   |-- Generated/                      # BnkPckData registration
|   `-- RA_LINES_PS/                    # announcer directory data
|-- Belts/
|   `-- BeltsData/                      # belt asset map
|-- Championship_Titles/                # belt catalog records
|-- Characters/                         # character-to-asset mapping
|-- CreateShow/                         # show graphics/menu registration tables
|-- Cutscene/
|   |-- CaeAdvanced/                    # generated pair/phase presentation files
|   `-- ListData/                       # cast/presentation catalogs
|-- Entrances/                          # entrance and victory list tables
|-- Environment/
|   |-- EnvironmentSetup/               # prop placement tables
|   `-- PropsSet/                       # match/arena prop-set tables
|-- GMMode/                             # GM data editors
|-- Logo/                               # crowd-sign/logo registration
|-- MatchCreator/                       # match type tables
|-- MoveData/                           # CAMMoveData and future move tables
|-- Movies/                             # movie/GFX registration
|-- MSC/
|   `-- Global/                         # global soundtrack/game tables
|-- Particle/                           # particle configuration
|-- Props/
|   |-- PropsData/                      # global prop asset map
|   `-- <prop-id_name>/
|       |-- Textures/
|       `-- havok/
|-- Roster/                             # character profile/moveset/face tables
|-- Rules/                              # future verified rule editors
|-- Sdb/                                # localized string databases
|-- SharedGameplay/                     # future verified gameplay editors
|-- Stable/                             # team/stable tables
`-- UI/
    |-- Assets/
    |   |-- Jukebox/ALBUM_ART/
    |   |-- movies/superstar_nameplates/
    |   |-- Roster/TypeA/
    |   `-- Textures/
    |       |-- 2K20_Renders/Weapons/<weapon>/
    |       `-- create/create_weapon_wheel/
    |-- Projects/ShowAssets/superstar_nameplates/
    `-- PropMods/<prop-name>/
```

There is intentionally no `Hide` directory. If an imported project contains
`Hide/HideCtrlData.hidelink.jsfb`, the audit and baker must block it rather than
silently package it.

The top-level roots in the existing Mod Suite that are not represented by a
working writer (`AnimSystem`, `Rules`, `SharedGameplay`) remain reserved. They
are created to stabilize the project layout, but no editor may put data in them
until a format-specific writer and round-trip test exist.

## Starter-file packs

Binary starter files are never empty placeholders. Each is copied from a
verified matching WWE 2K26 extraction or a byte-verified bundled stock fixture,
then recorded in `mods-go-here-manifest.json` with source, SHA-256, size, game
build, editor pack, and current output hash.

### Entrance and Victory editor pack

Required carriers and destinations:

```text
Entrances/EntranceListData.jsfb
Entrances/VictoryListData.jsfb
Cutscene/CutsceneNoRegistry.jsfb
Sdb/ENG.sdb
```

Generated files may include:

```text
Animation/Entrance/<id>.clips
Animation/Entrance/<id>.adefs
Animation/Victory/<id>.clips
Animation/Victory/<id>.adefs
Animation/CaeAdvanced/<phase-id>.clips
Animation/CaeAdvanced/<phase-id>.adefs
Cutscene/CaeAdvanced/<motion-id>.jsfb
Cutscene/CaeAdvanced/<phase-id>.jsfb
```

Evidence: `umbrella-app/electron/services/entry-studio-service.js` uses a
`BakeMe` tree and edits the two Entrances carriers plus SDB; canonical
`animation/tools/convert-2k19-animation-to-2k25-entry.js` emits Entrance,
Victory, and CaeAdvanced animation paths and writes Cutscene registration.
The current service must therefore ensure `CutsceneNoRegistry.jsfb` is present
before invoking its converter; the existing two-file `stageStockTree` alone is
not a complete prerequisite set.

### Character, roster, moveset, team, and move packs

```text
Characters/CharacterMapping.jsfb
Roster/CharProfileTable.jsfb
Roster/CharProfilePro.jsfb
Roster/CharMoveSetDataTable.jsfb
Roster/FaceTextures.jsfb
Stable/TeamsTable.jsfb
MoveData/CAMMoveData.jsfb
Sdb/ENG.sdb                         # when a new visible name is added
```

Evidence: Entry Studio's `applyRosterAction` currently exposes append writers
for CharacterMapping, CharProfileTable, CharProfilePro, FaceTextures,
TeamsTable, CAMMoveData, and CharMoveSetDataTable. These are real writer
capabilities, although the present UI does not yet expose all of them as
dedicated user-facing editors.

### Music editor pack

```text
Audio/MusicList.jsfb
```

Generated outside the CAK payload:

```text
AudioPackages/Custom_Music.pck
```

Possible later registration carriers, only when their writers use them:

```text
Audio/Generated/BnkPckData.jsfb
MSC/Global/Soundtracks.jsfb
Audio/RA_LINES_PS/directory_listing.adb2
UI/Assets/Jukebox/ALBUM_ART/<name>.dds
```

Evidence: `umbrella-app/electron/services/audio-studio-service.js` currently
writes only `Audio/MusicList.jsfb` into its CAK tree and creates the PCK in the
game `sound` directory. The other files exist in the bundled 14000 template but
must not be included until a corresponding editor changes them.

### Arena and show pack

```text
Arena/ArenaData.jsfb
CreateShow/CopyrightData.jsfb
CreateShow/EtcDesignData.jsfb
CreateShow/EtcDesignMenuAssetData.jsfb
CreateShow/MatchupMenuAssetData.jsfb
CreateShow/MatchUpScreenAsset.jsfb
CreateShow/NameplateAnimeData.jsfb
CreateShow/NameplateData.jsfb
CreateShow/ReplayData.jsfb
CreateShow/ReplayMenuAssetData.jsfb
CreateShow/TransitionData.jsfb
CreateShow/TransitionMenuAssetData.jsfb
Environment/EnvironmentSetup/PropsPositions.jsfb
Particle/gamejptclconfig.jsfb
```

The existing application has these carriers but does not yet establish all of
their format-specific writers. The pack remains unavailable until each invoked
editor has a preserved-graph or tested in-place writer.

### Prop pack

```text
Props/PropsData/PropsData_AssetMap.jsfb
Props/<prop-id_name>/<asset>.mcd
Props/<prop-id_name>/<asset>.mtls
Props/<prop-id_name>/<id>_PropConfig.jsfb
Props/<prop-id_name>/Textures/*.dds
Props/<prop-id_name>/havok/*.hkt
UI/PropMods/<prop-name>/*_render.dds
UI/PropMods/<prop-name>/*_wheel.dds
```

Only files for the selected prop belong in the project. The example weapons in
the 14000 template are fixtures, not a default ModsGoHere payload.

### Championship pack

```text
Belts/BeltsData/BeltsData_AssetMap.jsfb
Championship_Titles/BeltDataTable.jsfb
```

Model, material, texture, render, and presentation paths are added only for the
chosen belt profile. No dedicated current user-facing writer is proven by the
present app, so this pack is initially catalog/roadmap data.

### Movie, crowd sign, match, GM, and effects packs

```text
Movies/MovieDataTable.jsfb
Logo/CrowdSigns.jsfb
MatchCreator/MatchCreatorTables.jsfb
Environment/PropsSet/PropsSet_<type>.jsfb
GMMode/stars.jsfb
Particle/gamejptclconfig.jsfb
```

These carriers are present in the bundled template. Presence is not writer
proof; each editor remains disabled until the Aurora capability registry points
to a tested writer.

## Generated metadata

`aurora-mod-project.json`:

```json
{
  "schema": "auroraforge.wwe2k26.mod-project/v2",
  "game": "WWE 2K26",
  "gameBuild": "owner-selected-or-detected",
  "payloadRoot": "ModsGoHere",
  "enabledEditorPacks": [],
  "createdAt": "ISO-8601",
  "lastEditedAt": "ISO-8601",
  "validation": {
    "sourceHashesRecorded": false,
    "roundTripPassed": false,
    "cakVerified": false,
    "runtimeTested": false
  }
}
```

`mods-go-here-manifest.json` contains one record per payload:

```json
{
  "schema": "auroraforge.wwe2k26.mods-go-here/v1",
  "payloadRoot": "ModsGoHere",
  "files": [
    {
      "path": "Entrances/EntranceListData.jsfb",
      "editorPack": "entrance-victory",
      "source": "verified extraction or bundled fixture",
      "sourceSha256": "...",
      "outputSha256": "...",
      "bytes": 0,
      "operation": "preserved-graph append"
    }
  ]
}
```

These JSON files are support metadata and must never be baked into the CAK.
Entry descriptors such as `<id>-entry-descriptor.json` are also support data;
the current Entry Studio places them at the payload root, so the new workspace
service should relocate them to `EditorProfiles/` before baking.

## Editor-to-path map

| Editor/capability | Reads/writes below ModsGoHere | Writes outside payload |
|---|---|---|
| Entry Studio | Animation, Cutscene, Entrances, Sdb | EditorProfiles, TestBuilds |
| Animation converter | Animation, Cutscene, Entrances, Sdb; full mode may also use Characters, MoveData, Roster, Stable | Reports, TestBuilds |
| Audio Studio | Audio/MusicList.jsfb | AudioPackages/Custom_Music.pck, Reports |
| Roster actions | Characters, Roster, Stable, MoveData, Sdb | Reports |
| DDS converter | User-selected final UI/Props/Arena/etc. texture paths | WorkingFiles during conversion |
| CAK Foundry | Reads the whole ModsGoHere root | TestBuilds/<name>.cak and verification report |
| Mod audit | Reads all payload paths | Reports |
| Universe profile editor | No CAK payload contract established; save-copy JSON only | WorkingFiles/EditorProfiles |
| PAC19/CAK20 tools | Earlier-game workflows; not part of the 2K26 ModsGoHere contract | Separate versioned projects |

## Safety and validation rules

1. Never create, copy, edit, or package `Hide/HideCtrlData.hidelink.jsfb`.
2. Never place support JSON, source media, backups, logs, descriptors, or a CAK
   inside `ModsGoHere`.
3. Copy stock carriers from the selected current-build extraction or a bundled
   fixture whose build/hash is explicitly compatible. Do not mix game versions.
4. Record source and output SHA-256 for every carrier.
5. Writers preserve existing rows/graphs and append or patch only the selected
   record; old lossy rebuilders are not allowed.
6. A user must enable an editor pack before its carrier files are materialized.
7. The baker blocks unknown support files, forbidden Hide paths, symlinks,
   traversal, and nested CAKs.
8. The baker reopens the resulting CAK and checks every payload byte against the
   source tree before reporting success.
9. PCK files use the loader package order and remain outside the CAK.
10. Installed game/mod folders are a separate deployment step. Creating or
    editing a project never mutates them.

## Evidence used

- `AGENTS.md`: current ownership, editor-first, preserved-graph writer, Hide,
  staging, and archive-validation rules.
- `umbrella-app/electron/main.js`: current Mod Suite root list, audit behavior,
  and workspace creation.
- `umbrella-app/electron/services/entry-studio-service.js`: current tree,
  carrier, roster-action, bake, and stage operations.
- `animation/tools/convert-2k19-animation-to-2k25-entry.js`: exact animation,
  registration, cutscene, roster, stable, and move output paths.
- `umbrella-app/electron/services/audio-studio-service.js`: exact MusicList CAK
  and PCK outputs.
- `umbrella-app/app/skeletons/14000-base/BakeMe`: 83-directory/130-file
  bundled template used only to establish available carrier/path families.
- `umbrella-app/app/data/cak-known-paths.json`: current native path dictionary.
- History queries attempted before design:
  `aurora-project-history-search.js "WWE 2K26 BakeMe folder layout editor output ModsGoHere CustomMusic Entry Studio" --all`
  and `aurora-knowledge-query.js "BakeMe folder layout"` (zero indexed hits).

