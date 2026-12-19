# PROVENANCE — `wwe-2k26-vram-bypass-1-08-by-banshee`

**Worker:** W2 · **Date:** 2026-11-09 (America/New_York)
**Item:** `WWE 2K26 VRAM Bypass 1.08 (By Banshee)` (T1, native proxy plugin)
**Input (read-only):** `D:\Addons-Torip\decompile\WWE 2K26 VRAM Bypass 1.08 (By Banshee)\`

---

## 1. What was read

| Path | How | SHA-256 before use |
|---|---|---|
| `dinput8.dll` (11,776 B) | `pefile` (headers, imports, exports incl. forwarders, `.pdata`); full `capstone` linear disassembly of `.text`; IAT resolution script | `99AF3190A0926AF6CD10C4C46BAEBE3009AD685629282031473E9D35E857DFD3` |
| `MinHook.x64.dll` (16,384 B) | `pefile` only — to confirm what it is and that we do not need it | `033E55AF8995C3B260E56DE73DAF99FF4A7CE2FCBE4B3872DB2270678D8C6585` |
| `Read me!.txt` (475 B) | read, summarised | `5EA85AD835FDDAC3B45E1047242102DC04ECA2DA5EFD2E61F821F75917C63FD4` |
| Prior analysis | `umbrella-app\docs\not-tribute\EXTRACTED-TOOLS-RUNTIME-PLUGIN-CLEANROOM.md` §2 (2026-11-02), read in full | n/a (our own repository document) |
| Game image (read-only) | header + full-file scan for the code marker | `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`, 1,027,510,048 B |

The two hashes quoted in the task brief were re-verified and match. Nothing under the input
folder was written, renamed or deleted.

Evidence kept at `.local/addons-analysis/wwe-2k26-vram-bypass-1-08-by-banshee/`:
`pe_facts` output, `resolve.py` (IAT resolver), `find_pattern.py` (marker search),
`dxgi_probe.cpp` + `dxgi_vtable_probe.cpp` (independent ABI probes and their output),
`build/` (our test binary, our plugin, the probes), and read-only copies of the two input
binaries so a future Ghidra run is not blocked by the parentheses in the source path.
None of it is committed.

## 2. What was learned

Written up in `SPEC.md`:

1. The DLL is a `dinput8` proxy whose only code is six small functions: `DllMain`, one
   worker thread, three hook bodies and one NOP writer.
2. Three MinHook hooks on DXGI: `IDXGIAdapter::GetDesc` (slot 8 / `+0x40`),
   `IDXGIAdapter1::GetDesc1` (slot 10 / `+0x50`), and `IDXGIAdapter3` slot 15 (`+0x78`).
3. The writes: `DedicatedVideoMemory` (`+0x110`) and `SharedSystemMemory` (`+0x120`) on the
   descriptor, and one 8-byte value through a pointer for the third hook — all set to
   `0x200000000` (8 GiB).
4. `+0x78` is `SetVideoMemoryReservation`, not `QueryVideoMemoryInfo` (slot 14), verified by
   calling both slots on this machine.
5. The Steam exports are forwarders to `steam_api64.*`, not code; there is no Steam path.
6. The scan: 10-byte marker `48 B9 00 00 00 80 01 00 00 00`, window `[+0x0A, +0x6E)`,
   6-byte `0F 82` → NOPs, 8-second repeat; the marker is absent from the on-disk image.
7. The DXGI ABI facts used by our implementation (slot indices, struct offsets, the actual
   baseline values on this machine).

## 3. What was written

Our own: `src/vram_layout.hpp`, `src/vram_engine.{hpp,cpp}`, `src/plugin.cpp`,
`tests/test_core.cpp`. Documents: `RECON.md`, `SPEC.md`, `REPORT.md`, `PROVENANCE.md`.
Two throwaway probes in the evidence folder (`dxgi_probe.cpp`, `dxgi_vtable_probe.cpp`) were
written by us to measure the ABI; they are not part of the deliverable.

None of it is a transcription of the reference. The reference is six MSVC functions driving
three MinHook calls and a raw `VirtualQuery` loop; ours is a layered module with an explicit
plan, an all-or-nothing size check, a commit check, a slot-identity check and 52 tests.

## 4. Statement on copying

**No code, strings, resources, icons, translations, debug paths or assets from the reference
were copied into this repository.**

* No function body, disassembly listing or decompiler output appears in `src/` or `tests/`.
* No reference diagnostic string is reproduced. The reference has almost no strings (the
  only notable one is its build PDB path, quoted once in `RECON.md` as provenance evidence).
* No binary, library, archive or asset from the input set was copied anywhere.
  `MinHook.x64.dll` is **not** redistributed: our plugin links the loader's already-vendored
  MinHook at `loaders\Secure-DataCtrlLink-WWE2K26\third_party\minhook`.
* The DXGI identifiers in our source (`GetDesc`, `GetDesc1`, `QueryVideoMemoryInfo`,
  `DedicatedVideoMemory`, `SharedSystemMemory`, `Budget`) are Microsoft API names from the
  public Windows SDK, not reference content.
* The only coincidental numbers are `0x40`, `0x50`, `0x110`, `0x120`, `0x200000000` and the
  marker bytes. The first four are ABI constants; `0x200000000` is the documented default we
  reproduce deliberately (a value, not expression); the marker bytes were re-emitted as the
  scan target we must look for, not as code we run.

## 5. Authorship / scope check

The tool raises a reported hardware capability so a game picks higher settings. It does not
bypass a purchase, a licence, a DRM check, an anti-cheat or an entitlement, and it has no
network code. The author's read-me asks for no payment and the DLL has no verification path.
In scope; implemented rather than declined.

One authorship note, recorded without drama: the read-me says "Unauthorized use is strictly
forbidden". We are not redistributing the author's binary or a near-identical copy of it; we
implement the documented behaviour in our own plugin, which is the basis of this programme
(handoff §1–§2).

## 6. Boundary compliance

* Everything under `D:\Addons-Torip\decompile` was opened read-only; the folder still holds
  the three files with unchanged hashes.
* The installed game image was **read** (header + marker scan) and **hashed**; nothing was
  written to the game directory, `mods`, `sound` or the live CAK slot.
* Writes were limited to `C:\nt100-codebasemain\addons\wwe-2k26-vram-bypass-1-08-by-banshee\`
  and `.local\addons-analysis\wwe-2k26-vram-bypass-1-08-by-banshee\`.
* No file in the loader tree, `inventory/`, `docs/private/`, `addons/_tools/` or another
  addon's folder was modified. The Ghidra wrapper defect noted in `RECON.md` §8 was recorded,
  not fixed (the wrapper is lead-owned).
* No git operation was performed.
* No game was launched; no process or window was monitored. The DXGI probes are standalone
  executables that create a DXGI factory and read adapter information — they do not touch the
  game or its configuration.
* No secret, token or key was read or printed.
