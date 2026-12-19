# PROVENANCE — `joemashups-blood-overhaul`

Delta item, W5, 2026-11-09.

## 1. Sources read (read-only, never modified)

| Path | SHA-256 | How |
|---|---|---|
| `…\JoeMashups' Blood Overhaul\…\Plugins\JoeMashupsBlood.asi` | `548EE419…3EEE04` | `pefile`, capstone, `directorhub-2-0/src/build-delta.js` (read-only reuse), `.pdata` size analysis, IAT cross-reference |
| `…\Plugins\JoeMashupsBlood.ini` | `734EB5E5…FA2498` | read as text; structural and line diff |
| `…\Plugins\JoeMashupsBlood_gearstains.dds` | `9CBA2A3F…FF5099` | hashed only (22 MB; not copied, not decoded) |
| `…\mods\JoeMashupsBlood.cak` | `098B4C14…46C969` | hashed only (not extracted) |
| `…\BloodOverhaul_0.15.0_test\…\Plugins\BloodOverhaul.asi` | `078DA457…8B808D` | same tooling, comparison side |
| `…\Plugins\BloodOverhaul.ini` | `1E5A3B27…9275DDB` | comparison side |
| `…\Plugins\BloodOverhaul_gearstains.dds`, `…\mods\blood.cak` | as above | hashed only |

Also read: `addons/bloodoverhaul-0-15-0-test/{RECON,SPEC,REPORT}.md` and
`anchors/blood-2k26.json`, to avoid re-deriving anything that item already established.

No Ghidra run and no decompilation. The delta question was answered by section geometry,
`.pdata` function sizes (invariant under the address shift), import-table cross-references
and string sets.

## 2. What was learned

1. Same product: 0.15.0 → 0.15.1 patch, one day apart, assets byte-identical.
2. The only new behaviour is a single-instance/mutual-exclusion guard (+247 bytes in one
   function, using three newly imported APIs), plus module-stem-derived file names, plus a
   DX-module banner bump 0.11 → 0.12.
3. The hook set, the 19 anchor signatures, the known-build constant, the field map and the
   shader pipeline are unchanged — verified by presence counts and function sizes.

## 3. What was written

- `addons/joemashups-blood-overhaul/RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`
- `addons/joemashups-blood-overhaul/tests/delta.test.js` (8 checks; encodes the delta)
- evidence under `.local/addons-analysis/joemashups-blood-overhaul/` (not committed):
  `delta-asi.txt`, `func_size_delta.py`, `import_xrefs.py`, `anchors_check.{py,txt}`,
  `ini_delta.{py,txt}`, `ini_lines.{py,txt}`, `stem_check.py`, `section_delta.py`,
  `block_diff.py`, `byte_delta.py`, `facts.js`

No `src/` was created: no new capability to implement (see `REPORT.md` §3).

## 4. Cleanroom statement

- **No code copied.** Nothing was decompiled; no function body was read into any file.
- **No strings or data copied into the repo.** Strings quoted in `SPEC.md` are the two new
  user-facing warnings and the version banners, quoted to establish the guard's behaviour;
  the INI comment text is described, not reproduced. No INI line, texture, archive or
  catalogue entry exists in this folder.
- **No binaries or assets copied.** No `.asi`, `.dll`, `.cak`, `.dds`, `.exe`, `.zip`,
  `.rar`, `.jsfb`, `.sdb`, `.mcd` anywhere in this folder.
- **Authorship respected.** The product belongs to its author (the 0.15.1 banners name
  JoeMashups). This item documents interoperability only; it ships no replacement binary, no
  patch and no bypass. No payment, DRM or anti-cheat mechanism is present or discussed.
- **Read-only inputs.** Nothing under either input tree was written, moved, renamed or
  deleted; nothing was executed; no game was launched; no git operation was performed.
- **Scope.** Only `addons/joemashups-blood-overhaul/` and
  `.local/addons-analysis/joemashups-blood-overhaul/` were written. The sibling item's files
  were read, never modified.
