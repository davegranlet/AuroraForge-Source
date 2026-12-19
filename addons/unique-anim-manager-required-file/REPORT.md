# REPORT — `unique-anim-manager-required-file`

**Worker:** W1
**Date:** 2026-11-09 (America/New_York)
**Status:** done — `implement` (existing ADefs tooling cannot read this variant or
size); report/index tool added, no writer claimed.

---

## 1. What the file is

`AnimSystem\wwe\wwe.adefs` is a **modified** ADefs file, not stock:

| | Reference (v116) | Supplied |
|---|---:|---:|
| wrapper bytes | 14 309 652 | 14 310 386 |
| expanded payload | 131 497 953 | 131 500 331 (**+2 378**) |
| SHA-256 | `C6D56F23…261256C` | `1BB7789D…C8E0A788` |

It is Oodle-compressed (`_rev` v6, Oodle stream) and its payload is the
**project variant** `epyt` version 0 + `jorp` (Project/Names/Paths/Defaults/
Assets), not the sequential v1 animation-definition payload.

## 2. The delta (measured)

* first difference at payload offset **618 952**: the u32 there changes
  `0x3907` (14 599) → `0x3911` (14 609), i.e. **+10 entries** in the `sgra`
  argument collection;
* common prefix 618 952 B, common suffix 10 844 B, total **+2 378 B**;
* **5 new names, 0 removed**, all `Play_sfx_SF6_*`:
  `electric_thunder`, `parry`, `psycho_crusher`, `shoryuken`, `spiral_arrow`.

Interpretation: the Unique Anim Manager registers additional unique-move
sound/event arguments (SF6-style names) in the global project catalog. It does
not add sequential animation definitions in this file.

## 3. Existing Aurora coverage (measured, not assumed)

| Tool | Result on this file |
|---|---|
| `adefs-tool.js inspect` | fails: envelope is Oodle, not zlib |
| `adefs-tool.js inspect-modern` | fails: `Invalid ADefs envelope sizes` (64 MiB cap; payload is 131 MB) |
| `adefs-file.js` / `decode-adefs-inventory.js` | same 64 MiB cap |
| `adefs-payload.js` / `adefs-json-export.js` | sequential v1 grammar only; this payload is `epyt` v0 + `jorp` |

So the existing tooling has **no reading coverage** for this file. That partial
coverage is the finding.

## 4. Decision per slice

| Slice | Decision | Where |
|---|---|---|
| Envelope decode (zlib) | integrate-existing | `adefs-container` |
| Envelope decode (Oodle, any size) | **implement** (same helper contract, no cap) | `src/adefs_variant_report.js` |
| Payload census + reference diff | **implement** (report only) | same |
| Project-variant semantic parser/writer | **decline / not attempted** — grammar unmapped | — |
| Copying the `.adefs` | **decline** — binary redistribution | — |

## 5. What was added

`src/adefs_variant_report.js`:

* decodes an ADefs v6 wrapper at any size (zlib in-process, Oodle through
  `AuroraCakHelper` using the documented request contract);
* reports wrapper/payload sizes and hashes, payload head, project/sequential tag
  flags, top-40 reversed-tag census, name-count;
* with `--reference`, reports byte delta, first difference, common prefix/suffix,
  changed-region size and new/removed NUL-bounded names;
* read-only; no `.adefs` output path exists.

Name extraction is deliberately conservative (NUL-bounded, word-shaped) so
binary runs do not appear as names; it retains the five real new names.

## 6. Tests — exact command and result

```
node --test addons/unique-anim-manager-required-file/tests/adefs_variant_report.test.js
```

With `AURORA_ADDONS_INPUT`, `AURORA_2K26_EXTRACT`, `AURORA_OODLE_DLL` set:

```
tests 5
pass 5
fail 0
cancelled 0
skipped 0
```

Exit code 0 (`…/.local/addons-analysis/unique-anim-manager-required-file/node-test.txt`).
Real-file test ≈ 6.6 s. Without the env vars the real test skips; synthetic
tests still cover zlib wrapper decode, project-tag detection, reference
name/delta diff, bad-magic rejection and name filtering (`pass 4, skipped 1`,
exit 0, verified).

CLI evidence: `report.json` from the real pair — `expandedBytes 131500331`,
`payloadBytesDelta 2378`, new names exactly the five above, removed none.

## 7. Gaps

1. **Project-variant grammar is unmapped.** We can count names/tags and diff
   bytes; we cannot enumerate argument records, resolve `Paths`/`Names`
   semantics, or write the file. A writer would need the `jorp` schema.
2. **The five non-name added arguments are not individually proven**; only the
   count delta (+10) and five names are established.
3. **No engine acceptance claim**; offline only.
4. The 64 MiB cap in `adefs-file.js`/`decode-adefs-inventory.js` is a real
   coverage limit for any large ADefs (not only this file). Our module works
   around it for reporting; the shared tools were not modified.

## 8. Lead hand-off (3-Series only)

* No shared files touched. Suggested queue note: *“project-variant ADefs; existing
  readers cap at 64 MiB and support only the sequential v1 grammar; report tool
  added, no writer.”*
* If Unique Anim Manager support is wanted in the app, the prerequisite is a
  `jorp` project-grammar spec (names/paths/argument records) plus a writer test
  against the reference file. This item gives the first half (coverage report)
  and the delta target.
* Consider raising the 64 MiB guard in `adefs-file.js` only with a memory plan;
  it currently rejects all 131 MB ADefs files.
* 2-Series remains bug-fix-only; any integration is 3-Series.

## 9. Rules compliance

* Input read-only and hashed before use.
* No `.adefs` copied into the repository; decoded payload scratch lives under
  `.local/addons-analysis/<slug>/` and is not committed.
* No game launch, game/mods/sound/CAK writes, or git operations.
* Only this slug's folder and `.local/addons-analysis/<slug>/` were written.

**Next step (owner):** none required. If this file is to become a managed Unique
Anim Manager feature, authorise a `jorp` grammar mapping pass against the stock
and supplied pair.
