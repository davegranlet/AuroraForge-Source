# D:\AuroraForge-Aug26 → C:\nt100-codebasemain Transfer Audit

**Date:** 2026-11-04
**Source:** `D:\AuroraForge-Aug26` (previous codebase, 69 top-level dirs, 11,477 code/note files)
**Destination:** `C:\nt100-codebasemain` (current codebase)

## Executive summary

Most source code was successfully transferred and reorganized. The current codebase has **more** code files than Aug26 (26,425 vs 11,477) because it includes consolidated research, documentation, and new work. However, **several categories of files were NOT transferred**:

1. **Research probe scripts** (15 files) — 2K20→2K22 animation bridge probes
2. **Knowledgebase handoffs** (5 files) — status/handoff docs
3. **Forgeproject analysis data** (66 files) — research JSON/pac manifests
4. **Research analysis scripts** (4+ files) — analyze-2k25-phase.py, extract-current-unresolved.js, etc.
5. **Top-level utility scripts** (13 files) — scan-2k22-*.js, convert_*.py, create_*.py, get-2k22-sig.js
6. **Build/dist artifacts** (54+ files) — RELEASE_IDENTITY.txt, THIRD-PARTY-NOTICES, obj/ files
7. **Historical handoffs** (~80 files) — AURORA-FORGE-*.md, DEEPSEEK-*.md, HANDOFF-*.md
8. **Toolchain files** (6 files) — .NET SDK files
9. **Ghidra NativeAOT** — Java source (partially in .local/ consolidation)

**Total genuinely missing source code: ~100 files** (mostly research probes, utility scripts, and analysis data)
**Total missing historical docs: ~80 files** (handoffs, status reports)
**Total missing build artifacts: ~70 files** (build logs, obj/, dist/)

---

## What WAS transferred (mapped directories)

| Aug26 directory | Current location | Status |
|---|---|---|
| `Aurora-CAK-Foundry` | `cak-foundry/` | Source transferred; build/dist artifacts left behind |
| `Aurora-Forge-2K19-PAC-Tools` | `100-not-tribute/Aurora-Forge-2K19-PAC-Tools/` | Transferred |
| `Aurora-Forge-2K19-to-2K20-Converter` | `animation/` (tools) | Transferred |
| `Aurora-Forge-Animation-Probes` | **NOT TRANSFERRED** | 15 research probe scripts missing |
| `Aurora-Forge-Blender-Animation-Tools` | `animation/blender_addon/` | Transferred |
| `Aurora-Forge-CAK-Mod-Loader` | `loaders/Aurora-Forge-CAK-Mod-Loader/` | Transferred |
| `Aurora-Forge-CAK-Mod-Loader-WWE2K25` | `loaders/Aurora-Forge-CAK-Mod-Loader-WWE2K25/` | Transferred |
| `Aurora-Forge-Clips-Tools` | `animation/tools/clips-codec/` | Transferred |
| `Aurora-Forge-Converter-App` | `umbrella-app/` | Transferred (reorganized) |
| `Aurora-Forge-Custom-Music-Loader` | `100-not-tribute/Aurora-Forge-Custom-Music-Loader/` | Transferred |
| `Aurora-Forge-Custom-Music-Loader-WWE2K25` | `100-not-tribute/Aurora-Forge-Custom-Music-Loader-WWE2K25/` | Transferred |
| `Aurora-Forge-DDS-Converter` | `100-not-tribute/Aurora-Forge-DDS-Converter/` | Transferred |
| `Aurora-Forge-Knowledgebase` | **PARTIALLY** | 5 handoff/status docs missing |
| `Aurora-Forge-Patreon-Verifier` | `umbrella-app/Aurora-Forge-Patreon-Verifier/` | Transferred |
| `Aurora-Forge-Research` | `research/` | Transferred |
| `Aurora-Forge-WWE2K19-Animation-Research-Public` | `research/` | Transferred |
| `AuroraForge_WWE_PC-Game_Modding_Tool` | `umbrella-app/` or `tools/` | Mostly transferred (8 build-log files missing) |
| `Secure-DataCtrlLink-WWE2K25` | `loaders/Secure-DataCtrlLink-WWE2K25/` | Transferred |
| `Secure-DataCtrlLink-WWE2K26` | `loaders/Secure-DataCtrlLink-WWE2K26/` | Transferred |
| `Sanitized-Research` | `research/` | Transferred |
| `examples` | `examples/` | Transferred |
| `ghidra_scripts` | `ghidra-projects/` or `tool-forensics/` | Transferred |
| `history` | `docs/` or `.local/` | Transferred |
| `reverse-analysis` | `.local/consolidation-2026-10-16/sources/aug26/reverse-analysis/` | Consolidated (byte-preserved) |
| `scripts` | `scripts/` | Transferred |
| `Sept18th-2026` | `.local/` or `docs/` | Partially transferred |
| `WWE2K19-to-2K26-Entrance-Prototype` | `animation/workflows/` | Transferred (reorganized) |
| `_archive` | `.local/` or `docs/` | Historical (77 files not transferred) |
| `_knowledge` | `.local/` or `docs/` | Consolidated |
| `_research` | `.local/consolidation-2026-10-16/sources/aug26/` | Consolidated (68 files not in main tree) |
| `_toolchains` | Not transferred | .NET SDK files (6 files) |
| `_tools` | `tools/` | Transferred |
| `_work` | `.local/` | Consolidated |
| `_worktrees` | `.local/` | Consolidated |
| `forge2` | **PROTECTED** — never touched | Not transferred (correct) |
| `tmp/*` | Not transferred | Temporary files (correct) |

---

## GENUINELY MISSING (not in current codebase anywhere)

### Category 1: Research probe scripts (15 files) — HIGH VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\Aurora-Forge-Animation-Probes\`

These are self-contained Node.js research probes from the 2K20→2K22 animation bridge sessions. They contain CRC dictionaries, YANM→TBUF rosetta tables, and bone naming logic that may be useful for the current conversion work.

| File | Purpose |
|---|---|
| `bracket-insert.js` | YANM→TBUF positional pair analysis, bracket insertion detection |
| `crc-dictionary.json` | CRC32C dictionary (45 entries, 31,137 kids) mapping hash→bone name |
| `dict-expand.js` | CRC dictionary expansion (all rig-proto strings × name variants) |
| `gen-inventory.js` | Full function inventory across all repos |
| `harvest-names.js` | Harvest strings from 2K22 Victory .adefs, CRC32C each |
| `harvest-rosetta.js` | Harvest YANM→TBUF hash pairs from shared animations |
| `inspect-conflicts.js` | Inspect conflicts between 2K20 and 2K22 animation streams |
| `locate-insert.js` | Localize insertion point (YANM vs TBUF index offset) |
| `name-bones.js` | Name YANM hashes via cross-animation positional pairs + TBUF CRC dict |
| `probe-entrlist.js` | FlatBuffer walk of 2K22 EntranceListData.jsfb |
| `probe-plusone.js` | YANM→TBUF stream census, entry-0 analysis |
| `scan-2k20-profile.js` | 2K20 PE loader profile (CAK strings, RIP-relative LEA xrefs) |
| `split-manifest.txt` | Split manifest for animation data |
| `validate-crc.js` | CRC validation (CRC32C + CRC32 IEEE) |
| `yanm-tbuf-rosetta.json` | YANM→TBUF rosetta table (hash pairs) |

**Recommendation:** Recover these into `animation/tools/` or `research/`. They contain hard-coded paths that need updating.

### Category 2: Knowledgebase handoffs (5 files) — MEDIUM VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\Aurora-Forge-Knowledgebase\`

| File | Purpose |
|---|---|
| `handoffs/AURORA-FORGE-COMPLETE-GAME-VERIFICATION-HANDOFF-2026-09-09.md` | Game verification handoff |
| `handoffs/CHATGPT-WEB-AURORA-FORGE-HANDOFF-2026-09-07.md` | ChatGPT web handoff |
| `status/PROJECT-STATUS.md` | Project status snapshot |
| `status/REPOSITORY-SCOPE-AUDIT-2026-09-09.md` | Repository scope audit |
| `status/WWE2K25-V123-OVERRIDE-TEST-CHECKPOINT-2026-09-08.md` | 2K25 override test checkpoint |

**Recommendation:** These are historical handoffs. May be useful for context but likely superseded by CURRENT-STATE.md. Recover if needed for historical reference.

### Category 3: Forgeproject analysis data (66 files) — MEDIUM VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\Forgeproject\WWE2K19-to-2K26-Entrance-Prototype\analysis\`

These are research data files (pac manifests, crosswalks, analysis JSON, decoded payloads). They document the 2K19→2K26 entrance conversion analysis but are not source code.

Key files:
- `2k25-tribute-entry-14000-findings.md` — Tribute entry findings
- `2k25-victory-rock-100.json` — Victory rock analysis
- `cae-menu.json`, `cae_item_p*.json` — CAE menu item analysis
- `research-findings-log.json` — Research findings log
- Various `*-aurora-pac-manifest.json` — PAC manifest files
- Various `*-analysis.json` — Analysis results
- Various crosswalk JSON files (2k19-2k25, 2k22-2k23, etc.)
- Various decoded payload JSON files

**Recommendation:** These are research data. The current codebase has similar analysis in `animation/workflows/` and `docs/`. Recover if specific data is needed.

### Category 4: Research analysis scripts (4+ files) — HIGH VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\_research\`

| File | Purpose |
|---|---|
| `analyze-2k25-phase.py` | Phase analysis for 2K25 |
| `extract-current-unresolved.js` | Extract unresolved items |
| `cak-path-recovery-current-2k26.json` | CAK path recovery data for 2K26 |
| `import_mpb.py` | MPB (moveset package builder?) import |

Plus the Bakery tool (bakery-2.0.1) and Ghidra NativeAOT analyzer are in `.local/consolidation-2026-10-16/sources/aug26/` (consolidated but not in main tree).

**Recommendation:** Recover the analysis scripts. The Bakery tool and NativeAOT are in .local/ consolidation sources.

### Category 5: Top-level utility scripts (13 files) — MEDIUM VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\` (root)

| File | Purpose |
|---|---|
| `get-2k22-sig.js` | Get 2K22 signature |
| `scan-2k22-cak-str.js` | Scan 2K22 CAK strings |
| `scan-2k22-examine-fn.js` | Examine 2K22 functions |
| `scan-2k22-find-sig.js` | Find 2K22 signatures |
| `scan-2k22-mount-fn.js` | Mount function analysis |
| `scan-2k22-mount.js` | Mount analysis |
| `scan-2k22-xref.js` | Cross-reference analysis |
| `convert_email_pdf.py` | Convert email to PDF |
| `convert_public_notice.py` | Convert public notice to PDF |
| `convert_to_pdf.py` | Convert to PDF |
| `create_addendum.py` | Create legal addendum |
| `create_exhibit_b.py` | Create legal exhibit B |
| `create_exhibit_b_complete.py` | Create complete exhibit B |

**Recommendation:** The scan-2k22-*.js scripts are useful reverse engineering tools. The convert_*.py and create_*.py are legal document tools (not code). Recover the scan scripts if needed.

### Category 6: Build/dist artifacts (54+ files) — LOW VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\Aurora-CAK-Foundry\build\` and `dist\`

These are build outputs (RELEASE_IDENTITY.txt, THIRD-PARTY-NOTICES, asar-audit files). Not source code. Can be regenerated.

### Category 7: Historical handoffs (~80 files) — LOW VALUE

**Location in Aug26:** Root level + `_archive/`

Various AURORA-FORGE-*.md, DEEPSEEK-*.md, HANDOFF-*.md, allfiles-*.md files. These are historical handoffs. Many may have been consolidated into `docs/` or `.local/`.

Key ones that might be useful:
- `AURORA-FORGE-MASTER-KNOWLEDGE.md` (354KB) — master knowledge base
- `AURORA-FORGE-LOADER-SESSION-LOG.md` (195KB) — loader session log
- `kb.md` (28KB) — knowledge base
- `allfiles.md` (94KB) — file inventory

**Recommendation:** These are historical. The current codebase has CURRENT-STATE.md (8,567 lines) as the authoritative ledger. Recover specific files if needed for historical reference.

### Category 8: Toolchain files (6 files) — LOW VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\_toolchains\dotnet9\`

.NET SDK files (netstandard.xml, .config, version.txt, NOTICES.txt, THIRD-PARTY-NOTICES.txt). These are SDK installation files, not source code. The current codebase uses the system .NET SDK.

### Category 9: AuroraForge build logs (8 files) — LOW VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\AuroraForge_WWE_PC-Game_Modding_Tool\build-logs\`

CAK path recovery logs and multi-install parse results. Build artifacts, not source code.

### Category 10: Ghidra NativeAOT (Java source) — MEDIUM VALUE

**Location in Aug26:** `D:\AuroraForge-Aug26\_research\ghidra-nativeaot\`

Java source for a Ghidra extension (NativeAOT analyzer). This is in `.local/consolidation-2026-10-16/sources/aug26/.tools/ghidra_12.1.3_PUBLIC/Ghidra/Extensions/ghidra-nativeaot/` but NOT in the main `research/` directory.

**Recommendation:** Move to `research/` or `ghidra-projects/` if actively used.

---

## Partially transferred (in .local/ but not in main tree)

These items exist in `.local/consolidation-2026-10-16/sources/aug26/` but are NOT in the main codebase tree:

| Item | .local path | Main tree? |
|---|---|---|
| Bakery tool (bakery-2.0.1) | `.local/consolidation-2026-10-16/sources/aug26/_research/bakery-2.0.1/` | No |
| Ghidra NativeAOT | `.local/consolidation-2026-10-16/sources/aug26/.tools/ghidra_12.1.3_PUBLIC/Ghidra/Extensions/ghidra-nativeaot/` | No |
| CakeView decompiled code | `.local/consolidation-2026-10-16/sources/aug26/reverse-analysis/` | No |
| Loader decompiled code | `.local/consolidation-2026-10-16/sources/aug26/reverse-analysis/` | No |
| Ghidra scripts | `.local/consolidation-2026-10-16/sources/aug26/ghidra_scripts/` | No |
| Various research data | `.local/consolidation-2026-10-16/sources/aug26/` | Partially |

---

## Files that ARE in current but were in Aug26 (confirmed transferred)

These were verified by basename match (100% found):
- All loader C++ source (Secure-DataCtrlLink-WWE2K25/26)
- All CAK mod loader source
- All DDS converter source
- All PAC tools source
- All custom music loader source
- All entry studio source
- All clips tools source
- All converter app source
- All blender animation tools
- All examples
- All ghidra scripts
- All reverse analysis code
- All Secure-DataCtrlLink source

---

## Priority recovery recommendations

### HIGH PRIORITY (recover now)
1. **Aurora-Forge-Animation-Probes** (15 files) — CRC dictionaries and rosetta tables may contain useful bone-mapping data
2. **Research analysis scripts** (4 files) — analyze-2k25-phase.py, extract-current-unresolved.js, cak-path-recovery-current-2k26.json, import_mpb.py
3. **scan-2k22-*.js** (7 files) — reverse engineering tools for 2K22 CAK analysis
4. **Ghidra NativeAOT** — Java source for Ghidra extension (in .local/ consolidation, move to research/)

### MEDIUM PRIORITY (recover if needed)
5. **Forgeproject analysis data** (66 files) — research JSON, may contain useful findings
6. **Aurora-Forge-Knowledgebase** (5 files) — historical handoffs
7. **Bakery tool** — in .local/ consolidation, move to research/ if used
8. **AURORA-FORGE-MASTER-KNOWLEDGE.md** (354KB) — master knowledge base

### LOW PRIORITY (probably not needed)
9. **Build/dist artifacts** (54+ files) — can be regenerated
10. **Historical handoffs** (~80 files) — superseded by CURRENT-STATE.md
11. **Toolchain files** (6 files) — system SDK available
12. **Legal document tools** (convert_*.py, create_*.py) — not code

---

## How to recover missing files

To recover any missing file, copy it from Aug26 to the current codebase:

```bash
# Example: recover animation probes
cp -r "D:\AuroraForge-Aug26\Aurora-Forge-Animation-Probes" "C:\nt100-codebasemain\research\animation-probes"

# Example: recover a specific script
cp "D:\AuroraForge-Aug26\get-2k22-sig.js" "C:\nt100-codebasemain\tools\"

# Example: recover analysis data
cp -r "D:\AuroraForge-Aug26\Forgeproject" "C:\nt100-codebasemain\research\forgeproject-archive"
```

**Note:** Per AGENTS.md, all code must be developed inside `C:\nt100-codebasemain`. Missing legacy code must be recovered INTO this repository before editing or running it.

---

## Summary

- **Total files in Aug26:** 11,477 code/note files
- **Files with matching basenames in current:** ~9,388 (82%)
- **Files genuinely missing (not in current anywhere):** ~2,089 basenames, but most are build artifacts, historical docs, game data, or temp files
- **Genuinely missing source code:** ~100 files (probe scripts, utility scripts, analysis scripts)
- **Genuinely missing research data:** ~70 files (analysis JSON, pac manifests)
- **Genuinely missing historical docs:** ~80 files (handoffs, status reports)
- **Genuinely missing build artifacts:** ~70 files (build logs, obj/, dist/)

The most important missing items are the **15 animation probe scripts** (with CRC dictionaries and rosetta tables) and the **4 research analysis scripts**. These contain potentially useful bone-mapping and analysis data that is not available in the current codebase.