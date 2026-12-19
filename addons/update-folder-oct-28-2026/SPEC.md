# SPEC — update-folder delta manifest + validator

**Item:** `update-folder-oct-28-2026`
**Spec author:** W1, 2026-11-09
**Evidence:** `RECON.md`, `.local/addons-analysis/update-folder-oct-28-2026/manifest.json`.

---

## 1. Purpose

A broad pack (47 JSFB + 1 SDB) must be reduced to one machine-readable manifest
that a bake step can consume: for each file — family, class, change kind and
whether Aurora tooling can express the change as a patch. The manifest is
produced by hash comparison against a stock reference; only changed files get
deeper analysis.

## 2. Classification rules

1. File absent from the reference → `new`.
2. SHA-256 equal to reference → `stock` (no further work).
3. Otherwise `changed` and a change kind is derived.

Change kind per file type:

| Kind | Meaning | Patchability |
|---|---|---|
| `in-place` | record ids unchanged, same byte length, equal/edited records | `field-editor` |
| `append` | records added, none changed/removed | `append-tool-unverified` |
| `append+changes` | records added **and** records reported changed | `no` |
| `structural` | records removed or negative reference band | `no` |
| `large-append-or-structural` | >120 KB, positive root bands | `unverified` |
| `large-in-place-or-repack` | >120 KB, no root bands | `unverified` |
| `raw-store` | raw 2K26 SDB ciphertext | `raw-only` |
| `other` | non-JSFB/SDB file changed | `no` |
| `unclassified` | analysis threw | `unverified` |

`append+changes` is deliberately **not** patchable: in this pack it is
indistinguishable from index-shift noise, and a generic appender cannot prove
which rows are semantic edits.

The record walk is quadratic in the existing reader, so files above 120 000 B
are **not** record-diffed. They get byte delta + root-reference bands and are
marked `unverified` rather than guessed.

## 3. SDB handling

`Sdb/ENG.sdb` is the 2K26 offset-keyed ciphertext format (`u32 version`,
`u32 count`, `count × {u32 offset, u32 length, u32 id}`). The manifest reports
version, record counts, added/removed ids and a small decoded sample as
evidence. Change kind is fixed at `raw-store`, patchability `raw-only`: an
archive must contain the pack file byte-for-byte, never a re-encryption.

## 4. Manifest schema `aurora-forge/update-manifest/v1`

```json
{
  "schema": "aurora-forge/update-manifest/v1",
  "pack": "<absolute pack root>",
  "reference": "<absolute reference Root>",
  "totals": { "files": 0, "stock": 0, "changed": 0, "new": 0, "unclassified": 0 },
  "families": { "Audio": { "stock": 0, "changed": 0, "new": 0, "unclassified": 0 } },
  "files": [
    {
      "rel": "Audio/MusicList.jsfb",
      "family": "Audio",
      "bytes": 0,
      "sha256": "...",
      "stockBytes": 0,
      "stockSha256": "...",
      "class": "stock | changed | new",
      "changeKind": "in-place | append | append+changes | structural | large-append-or-structural | large-in-place-or-repack | raw-store | other | unclassified",
      "patchable": "field-editor | append-tool-unverified | raw-only | unverified | no",
      "delta": {
        "bytesDelta": 0, "firstDifference": 0, "commonSuffix": 0,
        "recordsA": 0, "recordsB": 0,
        "recordsAdded": 0, "recordsChanged": 0, "recordsRemoved": 0,
        "referenceBands": { "rootFields": 0, "bands": [{ "delta": 0, "firstTarget": 0, "firstField": 0 }] }
      }
    },
    {
      "rel": "Sdb/ENG.sdb",
      "class": "changed", "changeKind": "raw-store", "patchable": "raw-only",
      "versionA": 256, "versionB": 256,
      "recordsA": 113838, "recordsB": 113992,
      "added": 154, "removed": 0, "addedSample": [{ "id": 0, "text": "..." }]
    }
  ],
  "errors": [{ "rel": "...", "message": "..." }]
}
```

`delta.records*` is `null` for files above the record-diff cutoff and for
non-JSFB files; `delta.referenceBands` is present for every changed JSFB.

## 5. CLI

```
node addons/update-folder-oct-28-2026/src/update_manifest.js <pack root> \
  --reference <extract Root> [--out manifest.json]
```

Without `--out` the manifest goes to stdout. Exit 1 if any file failed
analysis. The tool never writes into the pack.

## 6. Measured result

* 48 files: **30 stock, 18 changed, 0 new, 0 unclassified**.
* Kinds: `append+changes` 7, `large-append-or-structural` 6, `append` 2,
  `large-in-place-or-repack` 2, `raw-store` 1.
* SDB: +154 ids, 0 removed, version 256 both sides.
* No `errors[]` entries.

## 7. Limits

* Large-file kinds are byte/band evidence only; record semantics unproven.
* SDB contents are reported as id counts/samples; no attempt to author SDB rows.
* No engine-acceptance claim; offline only.
* 120 KB record-diff cutoff is a practical limit of the shared walker.
