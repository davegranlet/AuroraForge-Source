# SPEC — `wwe.adefs` project-variant coverage and delta

**Item:** `unique-anim-manager-required-file`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `.local/addons-analysis/unique-anim-manager-required-file/report.json`.

---

## 1. What the file is

`AnimSystem\wwe\wwe.adefs` is the animation system's **project definition
database**:

* wrapper: `_rev` u32 6, `czis` compressed size, `uzis` expanded size, Oodle
  stream (`_rev` v6);
* payload starts `epyt` **u32 0**, then `jorp` (project) with a tree containing
  `Project`, `Names`, `Paths`, `Defaults`, `Assets` and a large `sgra`
  collection of argument records (`u64 id`, `u8 type`, `u32 length`, payload).

This is a **different ADefs variant** from the sequential animation-definition
payload (`epyt` v1, `sgra`/`feda`/`tats`/`cnys`/`edne`…) that
`animation/tools/adefs-payload.js` implements, and it is larger than the
64 MiB guard in `adefs-file.js`.

## 2. Stock vs supplied file

| | Reference | Supplied |
|---|---:|---:|
| wrapper bytes | 14 309 652 | 14 310 386 |
| expanded bytes | 131 497 953 | 131 500 331 (**+2 378**) |
| SHA-256 | `C6D56F23…261256C` | `1BB7789D…C8E0A788` |

Payload delta (measured, not inferred):

| Measure | Value |
|---|---|
| first differing payload offset | 618 952 |
| value there | `0x3907` (14 599) → `0x3911` (14 609), **+10** |
| common prefix | 618 952 B |
| common suffix | 10 844 B |
| payload delta | +2 378 B |
| new NUL-bounded names | 5 |
| removed names | 0 |

New names (all sound/event style):

```
Play_sfx_SF6_electric_thunder
Play_sfx_SF6_parry
Play_sfx_SF6_psycho_crusher
Play_sfx_SF6_shoryuken
Play_sfx_SF6_spiral_arrow
```

The changed 4-byte value sits at the head of the `sgra` argument collection;
its +10 matches ten added argument entries. Five of them carry the new names
above; the other five are non-name arguments (values/paths) and are not
individually proven.

## 3. Why a "Unique Anim Manager" needs it

A unique-animation manager adds **new animation/sound events** on top of the
stock move set. In this database that means:

* appending argument entries to the global `sgra` collection (the +10 count),
* supplying new event names for them (`Play_sfx_SF6_*`),
* leaving every existing definition/name untouched (0 removed names; payload
  diff is an insertion region, not a rewrite).

The five names are SF6 move names (shoryuken, parry, spiral arrow, psycho
crusher, electric thunder), i.e. the manager is registering unique-move
sounds/events. It does not add new animation definitions in this sample
(nothing in the sequential definition grammar changes because this file does not
use that grammar).

## 4. Aurora capability after this item

| Capability | State |
|---|---|
| zlib ADefs envelope, ≤64 MiB | existing (`adefs-container`, `adefs-file`) |
| Oodle ADefs envelope, ≤64 MiB | existing (`adefs-file` + helper) |
| **Oodle/zlib envelope of any size** | **added** (`src/adefs_variant_report.js` → same helper contract, no cap) |
| Sequential v1 payload parse | existing (`adefs-payload`), not applicable to this file |
| **Project-variant (`epyt` v0 / `jorp`) index** | **added**: tag census, name census, reference diff |
| **Project-variant semantic writer** | **not implemented** — grammar below `jorp` is not mapped; no write path |
| Runtime acceptance | not proven without a game launch |

The added module is a **report/index tool**, not a second parser: it decodes the
envelope, counts tags/names and diffs two payloads; it deliberately does not
claim to serialize the project graph.

## 5. Report contract

```
node addons/unique-anim-manager-required-file/src/adefs_variant_report.js \
  analyze <file> [--reference <other.adefs>] [--oodle <oo2core.dll>] [--work <dir>]
```

Output (`aurora-forge/adefs-variant-report/v1`):

* `wrapper`: codec, compressed/expanded sizes;
* `payload`: bytes, sha256, head, `hasProjectTag`, `hasSequentialTags`,
  `tagCensus` (top 40 reversed tags), `nameStrings` count;
* with `--reference`: `payloadBytesDelta`, `firstDifference`, `commonPrefix`,
  `commonSuffix`, `changedRegionBytes`, `newNameStrings`, `removedNameStrings`.

Name extraction is NUL-bounded over `[A-Za-z0-9_./%-]`, word-shaped, and drops
binary runs such as `K2l2_prg`. The tool is read-only; it never writes an
`.adefs`.

## 6. Explicit limits

* Project-variant grammar below `jorp` is **unmapped**: no field semantics, no
  writer, no per-argument index. The delta is measured at the byte/name level
  only.
* The +10 argument records are not individually enumerated; five new names and
  the count delta are proven.
* No engine acceptance claim.
* The 131 MB decoded payload is written only to the workspace scratch path and
  is cleaned/never committed.
