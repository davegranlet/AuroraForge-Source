# SPEC — `managerplugin-v14`

Written 2026-11-09 from static evidence only (PE headers, Ghidra 12.2 output,
capstone disassembly). No game was launched. Nothing here is copied from the
author's source; the anchors are measurements of the *game* image, and the
descriptions are ours.

Both plugins are native x64 DLLs that run entirely from a worker thread started
in `DllMain`/`DLL_PROCESS_ATTACH`, log to a file next to themselves, and patch
the running `WWE2K26_x64.exe` image in place. Neither exports any symbol.

Common vocabulary:

* **anchor** — an AOB (array-of-bytes) signature with `??` wildcards, scanned
  over the executable sections of the *game* module. The plugin's own `.text` is
  skipped because only the game module is scanned.
* **match** — the address where an anchor's fixed bytes were found. A match is
  only accepted when it is **unique**; zero or two-or-more matches are both
  treated as "unsupported build".
* **slot** — an 8-byte function pointer inside a static vtable/object in the
  game image. Replacing the slot detours a virtual call without touching code.
* **code patch** — writing bytes over the start of a game function.

---

# Part A — `NoManagerEject.dlp` (reported version 1.0)

## A.1 Behaviour

In a manager-enabled match the referee normally walks to the ejected manager and
plays an ejection sequence. The plugin removes that behaviour by replacing two
function pointers in the game's referee-AI object with stubs that return 0
("false" / "do not do it"):

1. the *decision/transition* function that performs the ejection itself;
2. the *AI behaviour* function that makes the referee walk over and try.

Nothing else is modified. No code page is written, so the game's own anti-tamper
surface (if any) is untouched.

## A.2 Anchors

Both anchors are full function prologues; they are used only to obtain a code
address, never patched directly.

### A.2.1 "eject transition" — 69 bytes

```
83 FA 4B 0F 94 C0 C3 CC CC CC CC CC CC CC CC CC
40 53 48 83 EC 20 48 8B D9 E8 ?? ?? ?? ?? 4C 8B 43 08 B9 C9 02 00 00
```

Shape: a tiny function `cmp edx, 0x4B; sete al; ret` (returns "target role is
75"), followed by 0x10 bytes of `int3` padding, followed by the prologue of the
next function (`push rbx; sub rsp,0x20; mov rbx,rcx; call …; mov r8,[rbx+8];
mov ecx,0x2C9`). The 69-byte span is what makes the signature unique.

The match address is the start of the `cmp edx,0x4B` function — i.e. the address
the plugin needs, 0x10 bytes *before* the second function's prologue. This is
why the pattern includes the padding: it anchors on the preceding function.

### A.2.2 "eject AI behaviour" — 90 bytes

```
48 89 5C 24 08 48 89 74 24 10 57 48 83 EC 30 80 3D ?? ?? ?? ?? 00
48 8B FA 0F 85 ?? ?? ?? ?? 48 8B 9A 58 1C 00 00 48 85 DB 0F 84 ?? ?? ??
0F B6 83 C8 4C 00 00 3C 02 74 ?? 3C 14 0F 85
```

Reads a global "referee eject enabled" byte, then `[rdx+0x1C58]` (the manager
object linked to the referee's current focus), then the role byte at
`[manager+0x4CC8]` and compares it with 2 and 0x14 (20) — the two manager role
values. This is the "should I walk over and eject this manager" test.

## A.3 Address derivation and patch

For each entry, in table order:

1. `match = find_unique(pattern)`; if null → nothing for this entry.
2. Scan the non-executable, committed sections of the game image (`test byte
   [section+0x20], 0x20` skips executable ones) for an 8-byte value equal to
   `match`. This finds the **vtable slot** that points at the function. Code
   signatures themselves are only searched in executable sections.
3. Exactly one occurrence is required. Zero or more than one →
   "signature not unique", entry is marked failed and never retried.
4. `VirtualProtect(slot, 8, PAGE_READWRITE)`, write the replacement pointer,
   restore protection.

### A.3.1 Original vs replacement bytes

| Entry | Slot holds (original) | Replacement (8 bytes, little-endian) |
|---|---|---|
| transition | address of the `cmp edx,0x4B` function | address of our stub, `xor eax,eax; ret` (`31 C0 C3`) |
| AI behaviour | address of the 90-byte-matched function | address of our stub, `xor eax,eax; ret` (`31 C0 C3`) |

The stub is deliberately returning 0 for both: the transition function returns a
bool, and the AI behaviour function is expected to fail/no-op.

Because the replacement is a function pointer, the *bytes written* are
`<hook address as u64>`, not a fixed constant. The original 8 bytes are the
game's own function pointer and are preserved by the plugin in its own state
(and by us in the patch report) so the patch is reversible.

## A.4 Configuration

`NoManagerEject.ini`, next to the DLL, section `[Settings]`:

| Key | Default | Effect |
|---|---|---|
| `BlockEjection` | 1 | 0 disables the transition-slot patch |
| `BlockRefereeApproach` | 1 | 0 disables the AI-behaviour-slot patch |
| `PopupSeconds` | 6 | **read and discarded** — legacy of an on-screen popup |

The value is fetched with `GetPrivateProfileIntA`. Defaults are written back to
the INI on start-up (`WritePrivateProfileStringA`), so the file materialises on
first run. Log: `NoManagerEject.log`, same directory, lines of the form
`[HH:MM:SS] text\r\n`.

## A.5 Runtime loop and failure modes

* Worker starts, reads config, opens the log, resolves the game module base with
  `GetModuleHandleA(NULL)`, sanity-checks `MZ` / `PE\0\0`, and builds a local
  section table.
* It then retries the whole table **once per second for up to 180 seconds**
  (the game may still be unpacking its own image when the plugin's thread
  starts). A "not found" is therefore not fatal for the first three minutes.
* Per-entry permanent failure (ambiguous signature) is recorded and skipped.
* Both entries disabled via INI → the plugin logs a "disabled in INI" line per
  entry and does nothing.

Failure modes:

| Condition | Result |
|---|---|
| Game update changes either prologue | anchor not found → that behaviour returns (referee ejects again). The other entry still applies independently. |
| Signature becomes non-unique (two copies) | entry is abandoned, never patched. |
| The 8-byte scan finds 0 or ≥2 references | entry is abandoned ("signature not unique"). |
| Pointer target page is unreadable/guarded | entry is abandoned before any write. |
| `VirtualProtect` fails | entry is abandoned, nothing written. |
| Another plugin patched the same slot first | our write replaces its pointer; only the last writer wins. Loading order decides. |
| Referee AI never calls those two functions in the current match type | no effect, no error. |
| Game build older/newer than the signatures | plugin loads, logs, does nothing. |

---

# Part B — `ManagerBrawl.dlp` (version 14.0)

## B.1 Behaviour

ManagerBrawl turns a ringside manager into a temporary fighter and back:

* **Role switch.** The role byte at `[character+0x4CC8]` is the game's own role
  field; observed values are 2 and 20 for the two manager roles and 0 for a
  fighter. The plugin flips a manager to `FighterRole` (0) when their wait
  expires and back to a manager role when they must return to ringside.
* **Wait gating.** The wait is measured from the **opening bell**, not from match
  load. The plugin derives the address of a one-byte global that the game sets
  to 1 when the bell rings (see B.2.3), and reads it each tick. If that global
  cannot be found the plugin falls back to counting from the moment the
  character table first appears, and says so in the log.
* **Player vs AI.** A manager the player controls gets `DelaySeconds`; AI
  managers get `AIDelaySeconds` and are the only ones that roll for
  distractions and attack runs.
* **Distractions / attack runs (AI only).** Every `DistractEverySeconds` roll a
  `DistractChance` percent chance to distract (referee, or bait the opponent —
  chosen at random); every `AttackEverySeconds` roll an `AttackChance` percent
  chance to climb in and go after the opponent for `AttackSeconds`, then spend up
  to `ReturnSeconds` walking back to ringside.
* **Team and finishers.** A fighting manager is moved to team `ManagerTeam` (47)
  so the referee keeps counting pins/submissions for the two wrestlers, and their
  finisher gauge is raised to `StartFinishers` (3).
* **Targeting rules (v14).** Enforced *inside* the game's own target picker, so
  an illegal target is refused before the attack starts rather than corrected
  afterwards:
  * a manager cannot target the superstar(s) they came out with, and those
    superstars cannot target their manager (player-controlled included);
  * a manager cannot target itself or another character that is not a live
    fighter;
  * if a referee ends up focused on a fighting manager, the focus is pushed back
    to the two wrestlers.

## B.2 Anchors (9 signature strings, 8 used)

`find_unique` semantics are identical to Part A: unique match or nothing.

### B.2.1 AI-controller vtable construction site — 41 bytes

```
E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 49 89 06 4C 8B 3D ?? ?? ?? ??
49 81 C7 40 8B 03 00
```

Derivation: `disp = int32@(match+9)`; `vtable = match + disp + 0x0D`.

### B.2.2 Referee AI vtable construction site — 41 bytes

```
E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 49 89 06 48 8B 35 ?? ?? ?? ??
48 81 C6 40 8B 03 00
```

Same derivation: `vtable = match + int32@(match+9) + 0x0D`. Identical prefix,
different register in the second half — that is what distinguishes the two
objects.

### B.2.3 Bell flag — 40 bytes

```
48 8B 8B A0 00 00 00 48 8B 7C 24 30 C6 83 AC 00 00 00 01
C6 05 ?? ?? ?? ?? 01 48 85 C9
```

The last `C6 05 disp32 01` is `mov byte ptr [rip+disp], 1`. Derivation:

```
bell = match + 0x1A + int32@(match + 0x15)
```

i.e. the end of that instruction plus its displacement. The plugin also
range-checks the byte's page (state committed, not `PAGE_NOACCESS`, not
`PAGE_GUARD`) before trusting it.

### B.2.4 Character-table / finisher-meter accessor — 32 bytes

```
48 8B 80 ?? ?? ?? ?? 48 85 C0 74 ?? 48 8B 88 ?? ?? ?? ?? 48 85 C9 74 ??
C5 FA 10 41 ?? EB
```

Shape: `mov rax,[rax+d1]; test; je; mov rcx,[rax+d2]; test; je;
vmovss xmm0,[rcx+d3]; jmp`. Three displacements are extracted:

| Field | Offset in signature | Meaning |
|---|---|---|
| `d1` | +3 | char → component pointer |
| `d2` | +0xF | component → meter object pointer |
| `d3` | +0x1C | meter object → finisher gauge (`float`, 8-bit displacement) |

`d1` is sanity-checked `<= 0x10000`, `d2` `>= 0x10001`; failing that the plugin
declares itself inactive. This same chain is reused later for
`[char+0x1C58]`/`[char+0x700]` style links.

### B.2.5 Character-table bounds — 32 bytes (orphan)

```
45 33 C9 4C 8D 05 ?? ?? ?? ?? 81 F9 FF 00 00 00 73 ?? 8B C1 49 8B 8C C0 ?? ?? ?? ??
```

`39 1×` — this pattern is present in `.rdata` but **never referenced**, so it is
dead. Evidence that the same 0..0xFE character-table walk is still used
elsewhere is in B.3.

### B.2.6 AI-controller update function — 32 bytes

```
40 53 48 83 EC 20 80 B9 EE 10 00 00 00 48 8B D9 74 09
48 8B 01 FF 90 B8 00 00 00
```

`cmp byte [rcx+0x10EE],0; …; call [rax+0xB8]`. Used as the *expected value* of
the AI vtable slot at `+0x28`, and saved as the original to be re-invoked.

### B.2.7 AI-controller secondary slot — 32 bytes

```
48 89 5C 24 18 48 89 74 24 20 57 48 83 EC 20 48 8B 81 38 10 00 00
48 8B F9 48 63 F2
```

`mov rax,[rcx+0x1038]; movsxd rsi,edx`. Used as the *expected value* of the AI
vtable slot at `+0x48` (consistency check: proves the object layout before we
trust `+0x28`).

### B.2.8 Referee AI update function — 32 bytes

```
40 53 48 83 EC 20 48 8B 05 ?? ?? ?? ?? 48 8B D9 80 78 3E 00 74 05
E8 ?? ?? ?? ?? 48 8B 43 10 48 83 B8 00 07 00 00 00
```

Used as the *expected value* of the referee vtable slot at `+0x28`.

### B.2.9 Game target picker ("set-target") — 45 bytes

```
48 89 5C 24 18 48 89 6C 24 20 56 57 41 56 48 83 EC 40 48 8B 05 ?? ?? ?? ??
48 33 C4 48 89 44 24 38 45 33 F6 8B F2 41 0F B6 E8 48 8B D9
81 FA FF 00 00 00
```

`… cmp edx,0xFF` — the second argument is a character index in 0..0xFE, matching
the character table in B.2.5/B.3. This function is **patched in place**.

## B.3 State read and written

Character object (offsets measured on the current 2K26 build; all of them are
re-derived or validated through signatures before use):

| Offset | Width | Read | Write | Meaning (observed use) |
|---|---|---|---|---|
| `+0xA0` | u32 | yes | no | character index; must match its table slot |
| `+0xC0`,`+0xC4`,`+0xC8` | f32 ×3 | yes | no | position, used for nearest-opponent search |
| `+0x700` | u64 | yes | no | character link checked by the referee AI |
| `+0x1038` | u64 | yes | no | object read by the AI secondary slot |
| `+0x10EE` | u8 | yes | no | "AI driven" flag tested by the AI update |
| `+0x1798` | u32 | yes | no | target / own-superstar character id |
| `+0x1C58` | u64 | yes | **yes** | manager → own superstar link |
| `+0x4CC8` | u8 | yes | **yes** | role: 0 fighter, 2 / 20 manager |

Globals the plugin owns: an 0..0xFE character-pointer table, eight 0x50-byte
manager slots (`{character*, …, own_superstar_id@+0x40}`), the bell-flag address,
the three accessor displacements, the saved original function pointers, and the
trampoline pointer.

## B.4 Patches

### B.4.1 AI controller vtable slot `+0x28`

1. match anchor B.2.1 → derive `vtable`.
2. require `*(u64*)(vtable+0x28) == match(B.2.6)` and
   `*(u64*)(vtable+0x48) == match(B.2.7)`; otherwise log
   "AI controller vtable did not match" and leave everything alone.
3. save the original, `VirtualProtect`, overwrite the 8 bytes with our AI-update
   hook, restore.

**Original bytes**: the game's AI-update function pointer.
**Replacement bytes**: `<aurora ai_update hook address as u64>`.

### B.4.2 Referee AI vtable slot `+0x28`

1. match B.2.2 → derive `vtable`.
2. require `*(u64*)(vtable+0x28) == match(B.2.8)`.
3. overwrite with our referee hook.

Same original/replacement shape as B.4.1.

### B.4.3 Game target picker — 14-byte inline jump

This is the only code patch in either plugin.

```
site:  48 89 5C 24 18 48 89 6C 24 20 56 57 41 56      (14 bytes, original)
```

replaced by

```
FF 25 00 00 00 00 <u64 hook>                          (jmp qword ptr [rip+0])
```

`<u64 hook>` points at our `target_hook` in the plugin. A 0x40-byte
`PAGE_EXECUTE_READWRITE` block is allocated for the trampoline:

```
trampoline:  48 89 5C 24 18 48 89 6C 24 20 56 57 41 56   (stolen 14 bytes)
             FF 25 00 00 00 00 <u64 site+0x0E>           (jmp back)
```

then `FlushInstructionCache`. The stolen 14 bytes are pure prologue
(`mov`-to-stack + `push`), so relocation is safe; the 15th byte
(`48 83 EC 40`, `sub rsp,0x40`) stays in place and is entered by the jump back.

### B.4.4 Hook behaviour

`target_hook(self, target_index, arg)`:

```
if target_index > 0xFE or self == null or plugin not armed        -> trampoline(self,target,arg)
target = char_table[target_index]
if target == null or target == self or target->index != target_index
                                                                 -> trampoline(...)
if self is one of the 8 manager characters:
    if target is the manager's own superstar, or target is a manager  -> refuse
if target is one of the 8 manager characters:
    if self is that manager's own superstar                          -> refuse
if the requester is the referee and target is a fighting manager     -> refuse
refuse => nearest legal character (3-D distance, excluding own ids)  -> retarget
```

Refusal is logged once per second at most (rate-limited by a 10-second stamp),
then the call is re-issued through the trampoline with the substituted index.

## B.5 Configuration

`ManagerBrawl.ini`, section `[Settings]` (values fetched with
`GetPrivateProfileIntA`, defaults written back on start):

| Key | Default |
|---|---|
| `DelaySeconds` | 60 |
| `AIDelaySeconds` | 60 |
| `StartFinishers` | 3 |
| `DistractChance` | 65 |
| `DistractEverySeconds` | 30 |
| `AttackChance` | 25 |
| `AttackEverySeconds` | 60 |
| `AttackSeconds` | 30 |
| `ReturnSeconds` | 15 |

Unpublished section `[Advanced]`:

| Key | Default | Effect |
|---|---|---|
| `ManagerRole1` | 2 | first manager role value |
| `ManagerRole2` | 20 | second manager role value |
| `FighterRole` | 0 | value written on switch |
| `ManagerTeam` | 47 | team id given to a fighting manager |

## B.6 Failure modes

| Condition | Result |
|---|---|
| Character-table anchor missing / bad displacements | plugin declares itself inactive, logs it, patches nothing. |
| Bell-flag anchor missing | falls back to a load-time clock; warned in the log. |
| AI or referee vtable site missing, or slot contents unexpected | that hook is skipped; distractions/attack-runs (resp. referee protection) stay off; the rest still runs. |
| Target-picker anchor missing | **the whole v14 targeting feature degrades** to a per-frame correction loop (log says so); targeting is then corrected after the fact, not refused at source. |
| `VirtualAlloc` fails for the trampoline | no target hook. |
| `VirtualProtect` fails | no code patch, no slot patch. |
| Two-or-more matches for any anchor | treated as "unsupported build"; that patch is skipped. |
| Another plugin hooks the same routine start or the same vtable slot | only one of them survives; load order decides. This is why B.4.3 and Part A's slot patches must be checked for overlap before shipping together. |
| Non-manager match | the 8 manager slots stay null; log only. |
| Player takes control of the manager mid-match | plugin stops issuing AI commands for that manager for the rest of the match. |
| New match loads with a manager still in fighter role | role is reset to manager until the next bell (fixes "manager starts in the ring"). |
| Finisher gauge not reachable for 30 s | gives up and logs why; managers keep their normal finishers. |
| Game build moves the target picker | anchor fails, no inline hook, and the game's own picker runs unmodified — never a half-written jump. |

---

# Part C — Interaction between the two plugins

They ship together because ManagerBrawl makes managers *fight*, and the moment a
manager is a legal fighter the referee's eject logic becomes hostile: it walks
over and ejects them, which immediately cancels the fight and desynchronises the
manager's slot state. `NoManagerEject` removes the referee's eject path, so
ManagerBrawl can rely on "the manager stays ringside / stays in play".

Concretely:

* ManagerBrawl turns a manager into role 0 → the referee's eject behaviour
  (Part A.2.2) matches "role is a manager" and would fire; blocking it is a
  functional prerequisite, not a cosmetic pairing.
* Both write into the referee's AI object but at **different** addresses: Part A
  replaces two function pointers found by pointer scan; Part B.4.2 replaces the
  `+0x28` slot of the object built at anchor B.2.2. A joint load must verify each
  slot still holds the expected original before writing, and must not assume
  ordering.
* Part A is inert without Part B (a manager that never fights never triggers
  eject disputes), and Part B is unusable without Part A (every fight ends in an
  ejection).
* Both use the same `.ini`-next-to-DLL + `.log`-next-to-DLL convention and both
  poll on their own thread; there is no IPC between them.

---

# Part D — What Aurora does instead

1. **One anchor engine, shared.** `addons/managerplugin-v14/src/anchor_engine.hpp`
   implements pattern parsing, unique-match scanning, pointer-slot resolution,
   fail-closed plan building and byte-exact patch reporting. Both plugins use it;
   so can every later T1 item. It is pure buffer code, so it is unit-testable
   without the game.
2. **`AuroraForge.NoManagerEject`** — a real Aurora loader plugin
   (`PluginInit`, not `DllMain`), same measured anchors, same two stubs, config
   keys read from the Aurora profile with the ini values as overrides. It is
   fail-closed: any missing anchor means nothing is written and the reason is
   logged.
3. **`AuroraForge.ManagerBrawl`** — the same three patches plus our own manager
   state machine. The targeting rules become pure predicates
   (`evaluate_target_request`) that are unit-tested offline; the hook is a thin
   marshalling layer around them.
4. **No gameplay file, no INI resurrection.** Defaults live in the Aurora
   profile; we do not write an ini back into the game folder.
5. **Explicit stage reporting.** Every patch reports `applied / skipped / failed`
   with the anchor address, so the loader's log says exactly which capability is
   live on an unknown build instead of failing silently.

Not reproduced (deliberately, see `REPORT.md`): the exact distraction/attack
animation commands, the team reassignment call and the finisher-gauge write are
implemented only up to the point where a game function must be called; those
three need a live game to identify and confirm, and are listed as gaps rather
than guessed.
