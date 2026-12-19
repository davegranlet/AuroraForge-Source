# INTERNAL DRAFT — VERIFY BEFORE POSTING

# Aurora Forge 2-Series Is Growing: A Bigger, More Complete WWE Modding Workbench

**Reddit post draft — no links included**

Aurora Forge is expanding the free 2-series workbench with a much broader set of editors and tools for WWE game modding. The goal is a practical, connected workflow: inspect your files, make changes, keep the project organized, and package your work from one Aurora Forge workspace.

This update brings the familiar 2-series tools together with the editors and workflows being built to cover the full set of confirmed Tribute 26 use cases. The tools are Aurora Forge’s own implementations; Tribute remains a separate product and is not required.

## What’s in the workbench

### Build and organize mods

- **CAK Archive Explorer and Foundry** — browse and search CAKs, extract copies, build new archives, and verify the result.
- **External Mod Package Adapter** — inspect BakeMe and native-path packages, review animation dependencies and registrations, identify conflicts, and copy supported content into a project while keeping a file-level record.
- **ModsGoHere workspace** — keep payloads and supporting files in a consistent project layout.
- **Mod Workshop** — organize CAK and custom music package order, validate the manifest, and guard against conflicting SDB providers.
- **Folder Audit and File Comparison** — inventory project folders, compare changes, calculate hashes, inspect DDS headers, and flag unexpected paths.

### Create and register roster content

- **Character Slot and Roster Manager** — create a character slot, work with roster IDs, and associate character and profile data.
- **Attire Manager** — add alternate attire entries, set menu names, and connect render and default-render assets.
- **Roster Attributes and Default Data tools** — edit supported attributes and move supported character, moveset, and entrance/victory profile data between save and Default data.
- **Team and Stable Editor** — add and manage team records.
- **Render, Face Texture, and GFX tools** — register character presentation assets, including titantron, banner, apron, stage, and barricade media.
- **Moveset and Move Data tools** — work with moveset slots and move registrations.
- **Match Type Editor** — add match types while preserving the existing match-type records.

### Build entrances and animation packages

- **Entrance Entry Studio** — find and edit supported entrance templates, save new entries, and create additive entrance registrations.
- **Victory Registration tools** — add victory entries and work with entrance/victory registration data.
- **Advanced Entrance Profile tools** — coordinate entrance, victory, camera, lighting, event, and presentation data.
- **2K19-to-2K26 Animation Converter** — convert supported motion and prepare additive 2K26 animation package data.
- **CLIPS Editor** — inspect records and frame samples, export and replace records, slice frame ranges, splice ordered slices, and retime supported records.
- **Custom Animation and Cutscene tools** — build supported CLIPS/ADEFS data and assemble cutscene packages.

### Work with arenas, props, and presentation

- **Arena Manager** — create arena slots and edit supported arena names and records.
- **Arena and Prop Profile Editor** — inspect and edit supported profile fields, validate records, preview placements, and save a separate copy.
- **Prop Profile Generator** — place, rotate, arrange, and export prop profiles from a Blender reference scene.
- **Arena Props and Prop Map tools** — inspect prop-map data and work with arena and match prop workflows.
- **Show Asset and Arena Effects tools** — convert supported show-asset references and connect supported assets with arena presentation.
- **Belts, movies, crowd signs, models, and materials** — supporting editors and registration workflows are part of the expanding workbench.

### Handle music and game data

- **Custom Music Audio Studio** — prepare audio, create Wwise Opus files and PCK packages, add music-list entries, and build a custom-music CAK.
- **Audio Package Inspector and Importer** — inspect supported Wwise package metadata and import packages with conflict checks and receipts.
- **Ring Announcer and Extended Audio Slot tools** — register supported announcer and audio-slot data for related game content.
- **Shared SDB name handling** — editors that add English names use one shared `ModsGoHere/Sdb/ENG.sdb` file so names stay consistent across the project.
- **Universe Profile Copy Editor** — inspect Universe profiles, preview overlay merges, and save edited copies.
- **WGE/TCAW Container Browser (experimental)** — inspect supported container files and readable members, edit JSON member data, and save a separate copy. Support for actual Steam Cloud game-save files and typed profile import/export has not been established.
- **Typed Save and Default Profile workflows** — connect supported character, attire, moveset, entrance/victory, team, and Universe profile data.
- **UPDATE merge tools** — selectively bring supported roster, SDB, belt, prop, move, movie, arena/GFX, music, crowd-sign, team/template, and entrance/victory data into a project.
- **BakeMe staging and Auto-Bake-style project preparation** — organize generated native paths for packaging through Aurora Forge’s own Foundry.

### Inspect and prepare assets

- **Format Inspector** — identify supported formats, inspect structures, compare arena scenes, check prop dependencies, and export reports.
- **DDS and PNG Converter** — convert and resize textures, generate mipmaps, and match reference DDS settings.
- **Character Model and Texture Preview** — preview supported character models and images and capture reference screenshots.
- **Aurora Format Tools** — inspect and validate supported JSFB, SDB, CLIPS, ADEFS, MTLS, TDB, DDS, and TCAW data.

## Built around a connected workflow

Aurora Forge is being shaped as a workbench, not just a collection of disconnected buttons. Project files, registration data, names, media, and package output are handled together so creators can follow their work from source assets to a new mod archive.

The 2-series is the public, free line. It continues to grow as the editor suite and the supporting readers, writers, and packaging workflows come together.

## A note about development builds

The 3-series is bleeding-edge development code and may crash. This announcement is about the 2-series update.

## Ready to build?

Bring your project, pick the workflow you need, and help shape a more complete, creator-friendly WWE modding workbench. Keep an eye out for the 2-series update announcement.

---

**Internal editorial note:** This is a pre-publication draft. Verify feature names, final 2-series availability, release details, and wording against the actual release package before posting. Add links separately after approval.
