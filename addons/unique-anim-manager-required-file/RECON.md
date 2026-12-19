# RECON — `unique-anim-manager-required-file`

**Item:** Unique Anim Manager Required file (ADefs data, T0)
**Input (read-only):** `D:\Addons-Torip\decompile\Unique Anim Manager Required file\AnimSystem\wwe\wwe.adefs`
**Recon date:** 2026-11-09
**Worker:** W1

## 1. File and hashes

| | Input | Reference (v116 extract) |
|---|---:|---:|
| Path | `AnimSystem\wwe\wwe.adefs` | `AnimSystem\wwe\wwe.adefs` |
| Bytes | **14 310 386** | 14 309 652 |
| SHA-256 | `1BB7789D6339F6513EF7B2D1AEBFC68FDB12BE65152DB426ACF50472C8E0A788` | `C6D56F234607112BBB90EA3E90B605F924A712A6E2499C23D49F5427C261256C` |
| Wrapper | `_rev` v6, Oodle (byte 24 ≠ `0x78`) | same |
| Expanded payload | **131 500 331 B** | 131 497 953 B |

Reference root used: `AURORA_2K26_EXTRACT` (this machine: the v116 full extract).

## 2. Classification

* **ADefs data file**, not code. It is **modified**, not stock: +2 378 expanded
  bytes and a different compressed stream.
* Payload variant: `epyt` **version 0** followed by `jorp` (project tree:
  `Project`, `Names`, `Paths`, `Defaults`, `Assets`), *not* the sequential
  animation-definition payload (`epyt` v1, `sgra`/`feda`/`tats`…) that
  `animation/tools/adefs-payload.js` parses.
* Envelope is Oodle; payload exceeds the 64 MiB guard in
  `animation/tools/adefs-file.js`.

## 3. Existing Aurora tooling and coverage

| Tool | Coverage of this file |
|---|---|
| `aurora-formats/adefs.js` | envelope only; delegates to `adefs-file` |
| `adefs-container.js` | zlib wrappers only (`_rev` v6 + `czis/uzis`); rejects Oodle |
| `adefs-file.js` | zlib + Oodle via AuroraCakHelper, but **caps payload at 64 MiB** → `inspect`, `inspect-modern`, `export-modern` all fail on this 131 MB payload |
| `adefs-payload.js` | sequential v1 grammar only; rejects `epyt` version 0 / `jorp` |
| `decode-adefs-inventory.js` | same 64 MiB cap and same grammar |
| `adefs-symbol-compare.js`, `adefs-json-export.js` | operate on the v1 graph only |

Measured: `node animation/tools/adefs-tool.js inspect <input>` →
`ADefs container magic…`/zlib error; `inspect-modern` → **`Invalid ADefs envelope
sizes`** (64 MiB guard). **No existing Aurora tool reads this file.**

## 4. What was measured instead

Decoded with the same helper contract `adefs-file.js` uses (no cap in our copy),
then compared payloads:

* first difference at payload offset **618 952**: the 4-byte value there changes
  `0x00003907` (14 599) → `0x00003911` (14 609) — **+10**;
  the surrounding records are the `sgra` collection whose entries carry a
  64-bit id, a type byte and a length-prefixed value;
* common prefix 618 952 B, common suffix 10 844 B, total delta **+2 378 B**;
* exactly **5 new NUL-bounded names**, all of the form
  `Play_sfx_SF6_*`: `electric_thunder`, `parry`, `psycho_crusher`,
  `shoryuken`, `spiral_arrow`; **no name removed**.

So the file adds ten argument entries to the global AnimSystem project catalog,
five of which carry new sound-event names, enabling SF6-style unique moves.

## 5. Files produced

`src/adefs_variant_report.js` (any-size envelope decode, tag/name census,
reference diff), `tests/adefs_variant_report.test.js`, and the four documents.
Evidence: `report.json`, `node-test.txt`, `input-hashes.txt`,
`stock.payload.bin` / `input.payload.bin` (decoded scratch, not committed) under
`.local/addons-analysis/unique-anim-manager-required-file/`.
