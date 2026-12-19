# Entrance 60 FPS

AuroraForge replacement for the external `60 FPS Entrance 2K26` patcher
(`60FPS_ENT.exe`, MD5 `422e4a742421d820b13ba4fa1a165c85`).

## Why it exists

The reference tool is a separate program: it finds `WWE2K26_x64.exe`, opens the
process and writes one byte (`0x3C` = 60) to two absolute addresses, once per
second, for as long as the game runs.

Doing that inside the loader removes the extra process, the admin requirement
and the race where the game starts before the patcher runs.

## What the addresses actually are

Recovered from the reference tool's own decompilation and checked against the
installed executable
(`WWE2K26_x64.exe` SHA-256 `7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5`):

| Absolute | RVA | Contents at rest | Effect |
| --- | --- | --- | --- |
| `0x1446B8C24` | `0x46B8C24` | `uint32 1` | frame-rate field; writing `60` is the patch |
| `0x1446B8C40` | `0x46B8C40` | low byte of float `426.4102` | **no effect** — writing `0x3C` yields `426.408` |

The second address in the reference tool is mis-aimed. Only the first is
reproduced.

The field lives in a `0x20`-byte record in `.rodata`:

```text
+0x00  float  426.4102   (0x43D53480)
+0x04  uint32 1          <- the patched field
+0x08  uint32
+0x0C  uint32 hash
+0x10  float
```

## Safety

- The record head (`0x43D53480`) and the field (`1` or already `60`) are checked
  before any write. Anything else disables the plug-in and logs the observed
  values.
- The write is re-applied once a second because the game can rewrite the field,
  matching the reference tool's behaviour.
- Removing the `addons.txt` line disables it; no game file is modified on disk.

## Log

```text
Entrance 60 FPS: verifying record head and field
Entrance 60 FPS: patched field 0x00000001 -> 0x0000003C
Entrance 60 FPS: enabled
```

Failure:

```text
Entrance 60 FPS: disabled - anchors do not match this game build (record=0x... field=0x...)
```
