AuroraForge NT100 WWE 2K25 loader set

Install together in the WWE 2K25 game folder:
  dinput8.dll
  plugins\AuroraForge.CAKModLoader.ftrib
  plugins\AuroraForge.CustomMusicLoader.ftrib

The CAK Mod Loader mounts mod CAKs. The Custom Music Loader registers custom sound
packages listed in mods\manifest.json packageOrder and loads their banks.

SHA-256:
  see SHA256SUMS.txt in this folder

Verified behavior:
- WWE 2K25 v1.23 and Saturday Night's Main Event profiles.
- CAK mods are injected from the game's boot archive sequence on the boot thread.
- New entrance/victory registry rows appear when the target-build CAK is compatible.

Do not mix this core with another addon build. The core approves the exact addon hashes
listed in its own registry. Back up an existing loader installation before replacing
anything.

Custom music in WWE 2K25: the package is registered from manifest.json packageOrder and
the .pck must physically exist in the game's sound folder. The owner confirmed custom
music playing in WWE 2K25 on 2026-11-19.
