# PROVENANCE — `tribute-cas-editor-v1-0`

**Worker:** W18 · **Date:** 2026-11-10 (America/New_York)
**Item:** `TRIBUTE Cas Editor v1.0` (T2, .NET tool — **specification only**)
**Input (read-only):** `D:\Addons-Torip\decompile\TRIBUTE Cas Editor v1.0\TRIBUTE Cas Editor\`

---

## 1. What was read

| Path | How | SHA-256 |
|---|---|---|
| `Tribute.CasEditor.dll` (106,496 B) | full `ilspycmd` 7.2.1 project decompile (24 `.cs`) | `AE805FAB8F3FC1CFD86C19B61739EFF0BD08834AFC8DAE38AF051A3FB376E8E7` |
| `Tribute.CasEditor.exe` (160,768 B) | size + `MZ` header check only | `5AAB681F2FE8C8387F17C3EDAE670B8E8618516B0A1D56F4AD88F46DA3517353` |
| `Tribute.CasEditor.deps.json` (443 B) | read in full | `BB97DB45A893C562A01566B3EFD0513EB4699D1A9075805BFEB790FEA7EE2B40` |
| `Tribute.CasEditor.runtimeconfig.json` (516 B) | read in full | `05917B409D59AF31BC8D3021BC06302A0C21C7D05B449603D6CC9F0301A2B66C` |
| `Catalog\CasCategories.json` (20,410 B) | parsed (99 records) | `92E0386FCF7B6689EA171E0E6FE38A86A1E01BA64A1B57A385D511ED0DC01D06` |
| `Catalog\CasParts.json` (3,088,563 B) | parsed (15,731 records), not copied | `F663278CB16DB1FC298CC62067096B7CD5F05257446797F52F05A1EF3B9DC92F` |
| `Catalog\thumbs\**\*.png` (18,335 files) | counted, extension/size/PNG-signature check only | not hashed individually; not read as images |

Nothing under the input folder was written, moved, renamed or deleted. Evidence at
`.local/addons-analysis/tribute-cas-editor-v1-0/ilspy/` (24 `.cs` files). Not committed.

## 2. What was learned

Written up in SPEC.md:

1. The tool edits **attire in a `.tcaw` export container** and the folder JSON export
   (`CAWSlot*.json` / `.attire.json` / `.meta.json`); it does not touch game CAS object files.
2. The TCAW container: `TCAW` magic, version 1, flags 3, AES-256-GCM with a static derived key,
   12-byte nonce, AAD = full header, zlib inner, `CINT` member table, 8 member ids.
3. The attire JSON schema (2 attires × 2 layers × 60 pieces; 4 colours + 4 materials per piece),
   the `#BBGGRRAA` colour packing, and the 17-entry material table.
4. The exact invariants: shape padding, 60-index capacity, occupancy rule (`id != -1 &&
   partsNo != 0`), piece id assignment, schema 1/2 detection, open/save precedence.
5. The operation set: swap/add/remove, copy-from-pack, 4 outfit slots, colour/material editing.
6. Failure modes and the 256 MiB / 255-byte name limits.
7. The author's catalog is a 15,731-row index DB plus 18,335 PNG previews — assets, declined.

## 3. What was written

`RECON.md`, `SPEC.md`, `PROVENANCE.md`. **No `src/`, no `tests/`, no implementation** — the
handoff requires a different agent to implement a T2 item, and this task was specification-only.

## 4. Statement on copying

* No source file, function body, string table, icon, BAML or PNG from the input was copied.
* No binary from the input is in the repository.
* Behaviour is described in our own words with `File.cs → member` evidence addresses. Format
  constants (magic numbers, member ids, field names, the derived 32-byte container key) are
  interoperability facts required to read and write the format, not the author's expression.
* The derived container key is a **static format constant embedded in a distributed tool**, not a
  credential or secret; it is documented because a compatible reader/writer cannot be built
  without it.
* The 18,335 PNGs, `app.ico`, the embedded WPF UI and the author's catalog JSON are explicitly
  declined and were not analysed beyond counting/parsing their index.

## 5. Authorship / scope check

The tool edits a user’s own exported CAW packs for a single-player game. It contains no payment
check, DRM, anti-cheat interaction, network code or game-process manipulation. Nothing required
declining on authorship grounds; the declines in SPEC §9 are scope decisions (UI, icons, preview
assets, the author’s catalog data, the absent exporter).

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; hashes taken before use.
* Writes limited to `C:\nt100-codebasemain\addons\tribute-cas-editor-v1-0\` and
  `.local\addons-analysis\tribute-cas-editor-v1-0\`.
* No file in `animation/tools`, the loader tree, `inventory/`, `docs/private/`, `addons/_tools/`
  or another addon’s folder was modified.
* No git operation was performed.
* No game was launched; no process or window was monitored; their app was not executed.
* No credential, token or secret was read or printed.
