# RECON — `joemashups-blood-overhaul`

Owner: W5. 2026-11-09. Tier T1 (native `.asi` + content pack).
**This is a delta item**: the subject is the difference from `bloodoverhaul-0-15-0-test`.
Decision: **integrate-existing** (sibling spec covers the capability); only the delta is
specified here.

## 1. Files and hashes

Input (read-only): `D:\Addons-Torip\decompile\JoeMashups' Blood Overhaul\JoeMashups' Blood Overhaul\`
Sibling input: `D:\Addons-Torip\decompile\BloodOverhaul_0.15.0_test\BloodOverhaul 0.15.0\`

| File | Bytes | SHA-256 | Same as sibling? |
|---|---:|---|---|
| `Plugins\JoeMashupsBlood.asi` | 2,093,056 | `548EE4199416E757244E63264BBA0069D9AB4F296B2114890634F2BDA13EEE04` | no (+512 B) |
| sibling `Plugins\BloodOverhaul.asi` | 2,092,544 | `078DA45772B96391C0CEB789E2D0AD58B4BAC39F237AADAE0BEBB12BD08B808D` | — |
| `Plugins\JoeMashupsBlood.ini` | 8,089 | `734EB5E5E172C301A97C32AFDCFDCDDC63A66CD8015D609861986CB0B1FA2498` | no (+177 B) |
| sibling `Plugins\BloodOverhaul.ini` | 7,912 | `1E5A3B2724E21B7E2B35B437ACC13ED016ACBE51A8F4EEB5DFBC5A0B29275DDB` | — |
| `Plugins\JoeMashupsBlood_gearstains.dds` | 22,369,768 | `9CBA2A3FCE1DEDDAB36E2DD78A755F086EA82240D7815ADE866792CFA8FF5099` | **yes, identical** |
| `mods\JoeMashupsBlood.cak` | 517,576 | `098B4C14392E7B001CA4AA9B5CA79E397CA808E49660E75FBFDD2507D146C969` | **yes, identical** |

No `README.txt` in this folder (the sibling ships one; this release does not).

Nothing under the input tree was written, moved, renamed or deleted. Nothing was executed.
Neither the texture nor the archive was copied into the repository.

## 2. Classification

Both `.asi` files are the same product image: PE32+ x64 DLL, image base `0x180000000`,
entry RVA `0x12E0` in `.text`, one export `dxhook_start`, six sections
`.text .rdata .data .pdata .tls .reloc`, no CLR directory, CRT + `KERNEL32`/`USER32` only.
Build times are one day apart: `2026-10-27T19:11:43Z` → `2026-10-28T20:20:20Z`.

The export moved `0x7CB0` → `0x7EF0` purely because `.text` grew by 512 bytes.

## 3. What was measured (evidence)

| Measurement | Script | Output |
|---|---|---|
| Section sizes/hashes, imports, string sets, Jaccard | `directorhub-2-0/src/build-delta.js` | `delta-asi.txt` |
| Per-function size delta from `.pdata` | `func_size_delta.py` | stdout |
| Call sites of the three new imports | `import_xrefs.py` | stdout |
| Known-build VAs and build constant | `anchors_check.py` | `anchors_check.txt` |
| INI structural + line diff | `ini_delta.py`, `ini_lines.py` | `ini_delta.txt`, `ini_lines.txt` |
| Stem/pattern strings | `stem_check.py` | stdout |

All under `.local/addons-analysis/joemashups-blood-overhaul/`. No Ghidra run was made:
the question is a delta, and `.pdata` sizes plus import cross-references answered it.

## 4. Summary of the delta

- `.text` +512 B, 865 functions in both, 8 functions changed size, one new 247-byte guard.
- Three new imports (`CreateMutexA`, `GetCurrentProcessId`, `_stricmp`), all used from that
  one guard function.
- Version strings `0.15.0` → `0.15.1`, DX module `0.11` → `0.12`, product renamed.
- Every name the plugin uses is now derived from its own module stem (`%s.ini`, `%s.log`,
  `%s_dx.log`, `%s_gearstains.dds`, `%s_shaders`, `%s.asi`).
- INI: +177 bytes of comment text only. 99 keys, 211 lines, zero value changes.
- Content pack: byte-identical.

Detail and consequences: `SPEC.md`. Decision and hand-off: `REPORT.md`.
