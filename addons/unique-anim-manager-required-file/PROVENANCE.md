# PROVENANCE — `unique-anim-manager-required-file`

**Worker:** W1
**Date:** 2026-11-09
**Input (read-only):** `D:\Addons-Torip\decompile\Unique Anim Manager Required file\AnimSystem\wwe\wwe.adefs`
**Output:** `C:\nt100-codebasemain\addons\unique-anim-manager-required-file\`

## 1. What was read

| File | Bytes | How | What was learned |
|---|---:|---|---|
| Supplied `wwe.adefs` | 14 310 386 | envelope inspection; Oodle decode through the existing Aurora helper contract; tag/name census; payload diff | Modified project-variant ADefs: expanded 131 500 331 B; +2 378 B vs stock; +10 `sgra` entries; five new `Play_sfx_SF6_*` names. |
| Reference `wwe.adefs` (v116 extract) | 14 309 652 | same | Baseline: expanded 131 497 953 B; no `Play_sfx_SF6_*` names. |
| `animation/tools/adefs-tool.js` | — | read/run | Existing `inspect`/`inspect-modern` paths; both reject this file. |
| `animation/tools/adefs-container.js`, `adefs-file.js`, `adefs-payload.js` | — | read | Envelope rules, Oodle helper contract, 64 MiB cap, sequential v1 grammar — none support this variant/size. |
| `animation/tools/adefs-format.md` | — | read | Authoritative description of the supported v1 profile (sgra/feda/tats/…). |

Decoded payload scratch (`stock.payload.bin`, `input.payload.bin`), the diff
report and test logs live only under
`.local/addons-analysis/unique-anim-manager-required-file/` and are not
committed.

## 2. What was written

| File | Origin |
|---|---|
| `RECON.md` | hashes, coverage measurements, delta facts |
| `SPEC.md` | project-variant description, delta, report contract, limits |
| `REPORT.md` | decisions, exact numbers, tests, gaps |
| `PROVENANCE.md` | this file |
| `src/adefs_variant_report.js` | our own read-only envelope/census/diff tool |
| `tests/adefs_variant_report.test.js` | synthetic wrappers + env-gated real pair |

## 3. Cleanroom confirmation

* **No `.adefs` copied into the repository.** The supplied file and the reference
  are read only; decoded payloads are scratch under `.local/`.
* **No source copied.** The new module was written for this item; it calls the
  existing Aurora helper executable and reuses the documented request contract
  and tags, not vendor code.
* **No strings or assets redistributed.** The five new names are reported as
  evidence of the delta; no file content is embedded.
* **Read-only input respected.** Nothing under `D:\Addons-Torip\decompile` or the
  game extract was written, renamed or deleted.
* **No game launch**, no writes to game/mods/sound/CAK, no git operations.
* **Authorship.** Community data file for a paid/free mod workflow; we document
  the delta and provide an inspection tool, not the data.
* **3-Series only.** Any integration note targets the 3-Series app; the 2-Series
  line is bug-fix-only.
