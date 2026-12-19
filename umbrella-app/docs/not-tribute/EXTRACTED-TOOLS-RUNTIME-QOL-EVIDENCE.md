# QOL intro-skip: runtime evidence

Date: 2026-11-02 (America/New_York)

Target: `WWE2K26_x64.exe`, build **Steam 2026-10-28**, SHA-256
`7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`, 1,027,510,048 bytes,
image base `0x140000000`.

Everything below is read-only static analysis of the installed executable plus the import/string tables of
the reference plug-ins. Nothing was patched, loaded, or executed.

## 1. How the reference tool works

The reference `NoIntroNews.asi` is a native x64 PE. Its own log strings describe its whole strategy:

```
[NoIntroNews] failed: could not find WWE18_OPEN_0 string
[NoIntroNews] failed: found %zu boot current-screen-finished candidates
[NoIntroNews] failed: found %zu BootMovieScreen::process candidates
[NoIntroNews] failed: could not find WWE18_OPEN_0 string
[NoIntroNews] failed: %s signature mismatch at RVA 0x%llX
[NoIntroNews] failed: VirtualProtect for %s at RVA 0x%llX
[NoIntroNews] patched %s at RVA 0x%llX
```

So it locates the intro path through the literal `WWE18_OPEN_0`, resolves three patch targets, verifies a
signature at each RVA, and fails closed on any mismatch. That is the same model Aurora uses.

## 2. The literal and its only reference

`WWE18_OPEN_0` occurs **exactly once** in the image, at **RVA 0x407E2A0**.
A RIP-relative scan of the whole image finds **exactly one** reference to it:

```
RVA 0x1A5EEBC   4C 8D 05 DD F3 61 02   lea r8, [rip + 0x261F3DD]   ; -> 0x407E2A0
```

That reference sits inside the function that starts at **RVA 0x1A5EEA0**.

## 3. The boot intro handler (RVA 0x1A5EEA0)

```asm
141A5EEA0  mov  [rsp+0x10], rbx
141A5EEA5  push rdi
141A5EEA6  sub  rsp, 0x30
141A5EEAA  mov  rax, [rip+0x2C2218F]        ; __security_cookie
141A5EEB1  xor  rax, rsp
141A5EEB4  mov  [rsp+0x28], rax
141A5EEB9  mov  rbx, rcx                    ; rbx = this
141A5EEBC  lea  r8, "WWE18_OPEN_0"          ; argument 4 = asset name
141A5EEC3  mov  rcx, [rcx+0x10]             ; argument 1 = this->manager
141A5EEC7  lea  rdx, [rsp+0x20]             ; argument 2 = &out
141A5EECC  xor  edi, edi
141A5EECE  mov  r9b, 1                      ; argument 5 = 1
141A5EED1  mov  [rsp+0x20], rdi             ; out = nullptr
141A5EED6  call 0x141D88350                 ; bool loaded = LoadByName(manager, &out, ?, name, 1)
141A5EEDB  test al, al
141A5EEDD  je   0x141A5EF09                 ; not loaded -> return
141A5EEDF  mov  rcx, [rsp+0x20]             ; rcx = loaded object
141A5EEE4  test rcx, rcx
141A5EEE7  je   0x141A5EF02
141A5EEE9  cmp  byte [rcx+0x134], 7         ; object type must be 7
141A5EEF0  cmovne rcx, rdi                  ; otherwise rcx = nullptr
141A5EEF4  test rcx, rcx
141A5EEF7  je   0x141A5EF02
141A5EEF9  call 0x141E8BFD0                 ; bool played = PlayState(object)
141A5EEFE  test al, al
141A5EF00  je   0x141A5EF09                 ; play failed -> return without the flag
141A5EF02  mov  dword [rbx+0x50], 0xAEBB86A0   ; mark the boot movie finished
141A5EF09  mov  rcx, [rsp+0x28]
141A5EF0E  xor  rcx, rsp
141A5EF11  call 0x1435354F0                 ; __security_check_cookie
141A5EF16  mov  rbx, [rsp+0x48]
141A5EF1B  add  rsp, 0x30
141A5EF1F  pop  rdi
141A5EF20  ret
```

`0xAEBB86A0` occurs **exactly once** in the entire 1 GB image, as the immediate of that completion
write. That is strong evidence this function is the only boot-movie completion path.

The two callees confirm the reading:

- **`FUN_0x1D88350`** (156 direct callers) is a shared named-asset loader. It null-checks the out
  pointer, reads the manager's vtable, checks a flag at `+0x24A`, and calls `strrchr(name, '\\')`,
  so it handles resource paths before resolving the name.
- **`FUN_0x1E8BFD0`** is a short state check: `cmp byte [rcx+0x43B], 0; jne …; mov al, 1; ret` —
  it returns true when the object is already in the state it is being asked about.

## 4. Patch candidates (documented, not applied)

To skip the movie and still report it finished, force the completion write:

| Candidate | Site RVA | Original bytes | Replacement | Target |
| --- | --- | --- | --- | --- |
| 2-byte | `0x1A5EEDB` | `84 C0` (`test al, al`) | `EB 25` (`jmp +0x25`) | `0x1A5EF02` |
| 5-byte | `0x1A5EED6` | `E8 75 94 32 00` (`call`) | `E9 27 00 00 00` (`jmp`) | `0x1A5EF02` |

The 2-byte form keeps the asset load and only skips the play; the 5-byte form never opens the asset.
Neither has been applied, tested in game, or packaged. The reference tool also patches a separate
release-notes gate, which Aurora has **not** located.

## 5. What Aurora now has

Six verified anchors for this capability, all recorded in
`animation/tools/runtime-signatures/wwe2k26.json` and checked by
`animation/tools/runtime-signature-survey.js`:

| Anchor | RVA |
| --- | --- |
| `WWE18_OPEN_0` literal | `0x407E2A0` |
| Handler prologue | `0x1A5EEA0` |
| Name reference site | `0x1A5EEBC` |
| Branch site | `0x1A5EEDB` |
| Completion write (`mov dword [rbx+0x50], 0xAEBB86A0`) | `0x1A5EF02` |
| Named-asset loader | `0x1D88350` |
| State check | `0x1E8BFD0` |

Running the survey against the installed build reports `qol-skip-boot-movie-patch` as resolved with
`implementation: documented-not-built`, so nothing can claim it is shipped.

## 6. Aurora implementation status

The skip is implemented as an Aurora loader plugin, not a binary edit:

| Item | Value |
| --- | --- |
| Source | `loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/qol_skip/qol_skip.cpp` |
| Built plugin | `build/plugins/AuroraForge.QoLSkip.ftrib` |
| SHA-256 | `a8b25fb4e0a5c74aef552d08992019f9c12d6eeb708c25f57a7fbd279cf742de` |
| Registered | `src/core/addon_registry.hpp` (the proxy only loads hash-pinned addons) |
| Receipt | `loaders/Secure-DataCtrlLink-WWE2K26/outputs/loader-staging/qol-skip-build-20261102.json` |

The plugin verifies all three anchors against the running image before it touches anything. If any
anchor misses, it patches nothing and logs which one failed, so a game update disables it instead of
corrupting it. The build is reproducible: rebuilding produced the same SHA-256.

**Installed and runtime-verified 2026-11-02.** The owner launched the game, it loaded normally, and the intro movie was skipped.
SHA-256 `a8b25fb4…742de`, `Plugins/addons.txt` lists it after the owner's two original entries, and the
live `dinput8.dll` carries the matching registry entry. The previous `dinput8.dll` and `addons.txt` are
backed up at `aurora-loader-backup-20261102-qol-skip/`.

A concurrent loader session replaced the proxy after this pass installed its own build. The newer proxy
was built from the same tree and still contains the `AuroraForge.QoLSkip.ftrib` registry entry (verified
by reading the registry strings out of the live binary), so the plugin stays accepted. `AuroraForge.CAKModLoader.ftrib`
was never replaced by this pass, and `mod_selection.cpp` is not linked into the proxy at all, so
mod-selection behaviour is unchanged by anything here. Receipt:
`loaders/Secure-DataCtrlLink-WWE2K26/outputs/loader-staging/qol-skip-staged-20261102.json`.

Note for the record: the installed `AuroraForge.CAKModLoader.ftrib` was already built from a tree without
the Hide-content name filter (its binary contains no `hidelink` literal). This pass did not change that
either way; restoring the filter would mean replacing that plugin, which is a separate decision.

## 7. Release-notes gate (added 2026-11-02)

The reference tool's own patch table was read out of its bytes:

| Gate | Expected | Replacement | Effect |
| --- | --- | --- | --- |
| news | `40 53 48` | `31 C0 C3` | `xor eax,eax; ret` — returns false |
| attention | `40 53 48` | `B0 01 C3` | `mov al,1; ret` — returns true |

Its finder signature `40 53 48 83 EC 20 48 89 CB B1 01 E8` occurs **exactly once** in the installed
image at RVA `0xEA92550`. That address is a confirmed function start: the preceding bytes are
`C3 66 90` (ret + nop padding), and the prologue begins with the same three bytes the patch replaces.
The function takes one argument, calls `0x141933180` with `cl = 1`, tests `al`, and branches on the
result — a boolean gate.

The plugin now verifies the 16-byte prefix and replaces the 3-byte prologue with `31 C0 C3`.

| Item | Value |
| --- | --- |
| Plugin SHA-256 | `e4bc2ce132509644c33f17cbfc96309890c82b88849e43f2fc47a1f2b055a7c8` |
| Proxy SHA-256 | `d97e0f44f95f21f2cd2884944f3355fe15981efb2356615b68cef7d2912159b7` |
| Rollback | `aurora-loader-backup-20261102-qol-newsgate/` |
| Runtime test | **Pending** — the release-notes change has not been observed in game. |

The attention gate (`B0 01 C3`) is documented but deliberately **not** patched: which of the two belongs
to news versus attention still needs one confirmation, and a wrong direction could suppress a
legitimate prompt.

## 8. What is still missing

- The release-notes gate. The reference tool patches three targets; Aurora has one.
- Any runtime proof. A patch is not a feature until it is tested, and only the owner launches the game.
- A decision on packaging: Aurora ships loader plug-ins, not .asi file patches, so this would become a
  `qol_skip` plugin using the same fail-closed anchor checks rather than a binary edit.
