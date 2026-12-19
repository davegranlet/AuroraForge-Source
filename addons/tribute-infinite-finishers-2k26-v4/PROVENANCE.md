# PROVENANCE — `tribute-infinite-finishers-2k26-v4`

Date: 2026-11-09 (America/New_York). Worker W4.

## Inputs read (read-only, never modified)

| Path | Use | SHA-256 |
|---|---|---|
| `D:\Addons-Torip\decompile\TRIBUTE INFINITE FINISHERS 2K26 V4\TRIBUTE INFINITE FINISHERS 2K26 V4\TRIBUTE INFINITE FINISHER 2K26.exe` | static analysis only (Ghidra, `pefile`, `capstone`, string and constant scans) | `BCCD512C9400507285F6BFBC4DBC9CD5BA5AF05D20A8E37F14A0DFF19018F12D` |
| `C:\SteamLibrary\steamapps\common\WWE 2K26\WWE2K26_x64.exe` | read-only section lookup to test whether the tool's RVA is still valid | not hashed (1,027,510,048 B, 2026-10-28) |
| `animation\tools\runtime-signatures\wwe2k26.json` | existing capability entry, read only | — |

No file under `D:\Addons-Torip` was created, renamed, moved or deleted. The installed game was not
written to, and no process was opened or launched.

## What was learned

- The tool is an external live memory writer, not a file patcher/injector/dropper (no file APIs,
  no injection APIs; only `OpenProcess`/`ReadProcessMemory`/`WriteProcessMemory` + toolhelp).
- The exact gate: a 32-bit float finisher counter, reached from `moduleBase + 0x4998360` by seven
  `deref + add` hops with offsets `0x10, 0x368, 0xA0, 0x2F8, 0x1D8, 0x130, 0x8`, forced to `3.0f`
  once per second.
- The reference has no anchor verification, no value plausibility check, no rollback and no error
  logging; its "changes released" message does not restore anything.
- The hard-coded RVA is stale for the installed build: it lands in `.rodata` among non-pointer
  8-byte values, so the chain cannot resolve and the tool is inert there.
- The existing `infinite-finishers` signature entry refers to this tool; its open question
  ("save data, profile data, or runtime memory") is answered as runtime memory.

## Cleanroom statement

- **No code was copied.** `src/` and `tests/` are new C++17. Decompiler output was read as
  evidence; no function body, control flow or identifier scheme was transcribed.
- **No text or strings were copied.** The program's banner/log strings were used only to establish
  behaviour and are quoted in `RECON.md` as a short evidence block, not reused in code. The PDB path
  seen in the debug directory is recorded as a build fact only.
- **No resources or icons** were extracted.
- **No binary from the input set is in the repository.** Build outputs live only under
  `.local/addons-analysis/tribute-infinite-finishers-2k26-v4/build/`.
- **No secrets**: the binary contains none.

## Verification of our own output

- `41 checks, 0 failures` in `tests/test_finisher.cpp` (chain happy path, unreadable/null/
  non-canonical/misaligned/cycle/depth failures, write/skip/refuse policy, rollback, sampling, and
  an end-to-end replay of the reference chain).
- `finisher-tool lock` reproduces the documented chain on a synthetic snapshot and reproduces the
  installed-build refusal on the stale snapshot.
- Cleanroom literal grep over `src/` + `tests/`: no reference strings.
- No binary in the addon folder.

## Authorship / scope note

The reference is a free community tool. This item documents its mechanism and implements a safe,
verifiable equivalent design; it does not republish, rebuild or wrap the original, and it does not
write to the game. No DRM, payment or anti-cheat logic is involved.
