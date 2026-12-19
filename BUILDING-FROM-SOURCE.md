# Build AuroraForge NT100 from source - plain-English guide

This is the "explain it like I'm five" version. Follow it top to bottom on a Windows PC.
Nothing here publishes anything; every command only writes files into the folder you
already have.

You are building **two separate things**:

1. **The app** - the big installer (`AuroraForge-NT100-Setup-...exe`) people double-click.
2. **The loaders** - the small separate installer that copies `dinput8.dll` and the
   `.ftrib` plugins into the game folder. The app installer does not contain them.

The loaders are built **first**, because the app build packs them inside the
"Loaders" installer it produces.

---

## Part 1 - Install the tools (once per PC)

| Tool | Why | Where |
|---|---|---|
| Node.js 22 or newer (24.x is what the releases are built with) | runs every build script | https://nodejs.org - take the LTS installer |
| Python 3 | builds the Linux `.tar.gz` that ships with the free line | https://python.org - tick **"Add python.exe to PATH"** |
| LLVM-MinGW | the C++ compiler for the loader DLL | https://github.com/mstorsjo/llvm-mingw/releases - unzip somewhere simple like `C:\llvm-mingw` |

To check the first two, open **PowerShell** and run:

```powershell
node -v
python --version
```

You should see version numbers, not "not recognized".

Make sure **long file paths** are allowed, and build from a short path such as
`C:\af-build`. Windows will otherwise complain about paths over 260 characters once
Electron is unpacked.

You also need about **10 GB free**. Electron plus build output is not small.

---

## Part 2 - Put the code on the PC

Use the full source, not just the app folder, because the app build needs the
sibling folders (`cak-foundry`, `animation`, `loaders`) next to `umbrella-app`.

- If you downloaded `AuroraForge-NT100-All-Source-<version>.zip`, unzip it so you have
  a folder containing `umbrella-app`, `cak-foundry`, `animation` and `loaders`.
- If you have the repository, use the repository root.

Open PowerShell **in the folder that contains `umbrella-app`** and install the app's
dependencies:

```powershell
cd umbrella-app
npm install
```

This downloads Electron and the build tools (a few hundred MB) and takes a few minutes.
Warnings during install are normal. Errors are not - fix those before continuing.

---

## Part 3 - Build the loaders

### 3a. Compile the loader DLL

```powershell
cd ..\loaders\Secure-DataCtrlLink-WWE2K26
.\build.ps1
```

If PowerShell blocks the script, run it like this instead:

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

If it says `LLVM-MinGW was not found`, either put its `bin` folder on PATH or point at it:

```powershell
$env:LLVM_MINGW_ROOT = 'C:\llvm-mingw'
.\build.ps1
```

When it finishes, `loaders\Secure-DataCtrlLink-WWE2K26\build` contains
`dinput8.dll` and a `plugins` folder with two `.ftrib` files. That is the input the
installer needs.

### 3b. Pack them into the loaders installer

```powershell
cd ..\..\umbrella-app
npm run dist:loaders
```

Result:

```
umbrella-app\dist\loader-installer\AuroraForge-WWE2K26-Loaders-Setup-<version>.exe
```

If it says **"NSIS compiler was not found"**, the installer tool has not been
downloaded yet. Do Part 4 once (it downloads it), then run this command again.

---

## Part 3c - Change the version (only when you are cutting a release)

The app reads its own version at runtime, so no page needs editing by hand. One
command moves every place that has to agree, then checks the result:

```powershell
cd umbrella-app
node scripts\set-version.js 3.0.16
```

That updates `package.json`, `package-lock.json` (root fields only — never a
dependency), the version text in About and the FAQ, and regenerates the
per-release access challenge. It finishes by running `npm run verify`, which
fails if any shipped page still shows a different 3.x number.

Preview it without writing anything:

```powershell
node scripts\set-version.js 3.0.16 --dry-run
```

Two rules worth knowing:

- **Do not bump the version for a plain rebuild.** A new version regenerates the
  challenge and every verified user has to sign in once. Rebuilds of the same
  release keep the same number on purpose.
- **Never edit a version into a page by hand.** The gate reads the running
  version, and `npm run verify` rejects a hardcoded 3.x number that is not the
  current one. That guard exists because "3.0.5" sat on the access gate through
  three releases.

## Part 4 - Build the 2-Series app

The free line is built by one script that produces the whole release set: Windows
installer, Linux tarball, loaders installer and the source archive.

```powershell
cd umbrella-app
$env:AURORA_RELEASE_VERSION = '2.2.12'
npm run build:free-2-series
```

- The version **must** look like `2.x.y`, otherwise the script stops on purpose.
- Use whatever number you are building; it becomes the file names.
- It runs for roughly 15-30 minutes and prints a lot. Do not close the window.

Everything lands in:

```
umbrella-app\build\releases\2.2.12\
  AuroraForge-NT100-Setup-2.2.12-x64.exe
  AuroraForge-NT100-Setup-2.2.12-x64.exe.blockmap
  latest.yml
  AuroraForge-NT100-2.2.12-Linux-x64.tar.gz
  AuroraForge-WWE2K26-Loaders-Setup-2.2.12.exe
  AuroraForge-NT100-All-Source-2.2.12.zip
  SHA256SUMS-2.2.12.txt
```

### If you don't need the Linux tarball or source zip

Run only the Windows installer step:

```powershell
$env:AURORA_RELEASE_VERSION = '2.2.12'
npm run prepare:runtime
npm run prepare:installer
npx electron-builder --config electron-builder.2-series.config.cjs --win nsis --x64 --publish never
```

The installer appears in `umbrella-app\dist\installer`.

### First-time-only gotcha (worth knowing before you hit it)

`electron-builder` downloads its NSIS installer tool the first time it runs, and the
loader-only step needs that tool. On a brand-new PC, run this once **after Part 3**:

```powershell
npm run dist:win
```

It produces a 3-Series development installer you can ignore or delete; its only job
here is to download NSIS. After that, `npm run dist:loaders` and the 2-Series build
work normally.

---

## Part 5 - Check you got what you expected

- The app installer is roughly **300 MB**. If it is a few MB, the build was cut short.
- The loaders installer is roughly **1.7 MB**.
- Optional source checks: `npm run verify` (should end with "source verification passed").

The installers are **unsigned** unless a signing certificate is configured, so Windows
SmartScreen will warn the first time you run them. That warning is expected and is not
a sign the build failed.

---

## Part 6 - When something goes wrong

| Message | What it means | Fix |
|---|---|---|
| `NSIS compiler was not found` | electron-builder's installer tool is missing | run `npm run dist:win` once, then retry |
| `Required loader artifact is missing ... dinput8.dll` | loaders were not compiled | do Part 3a |
| `'python' is not recognized` | no Python on PATH | install Python 3 and tick "Add to PATH", or skip the 2-Series bundle and use the Windows-only command above |
| `LLVM-MinGW was not found` | no clang | set `LLVM_MINGW_ROOT` as shown in 3a |
| `EBUSY` / `EPERM` / `Access is denied` | a file is open | close AuroraForge, Explorer windows on `dist`, and any running node processes |
| `ENAMETOOLONG` / path too long | build path is deep | move the source to `C:\af-build` and start again |
| `electron-packager exited with code 1` on the Linux step | known occasional transient | re-run the 2-Series command; if it repeats, `set AURORA_SKIP_RUNTIME_PREPARE=1` then run `node scripts/build-native-linux.js`, `node scripts/build-source-downloads.js` by hand |
| `npm install` fails behind a company proxy | registry blocked | `npm config set registry https://registry.npmjs.org/` and retry |

---

## Part 7 - Words in the output, in plain English

- **Node / npm** - the program that runs the build scripts, and its package installer.
- **Electron** - the browser engine the app is made of. `npm install` downloads it.
- **asar** - a single archive file containing the app's own files.
- **NSIS** - the program that turns files into a Windows `.exe` installer.
- **LLVM-MinGW** - the compiler that turns the loader's C++ into `dinput8.dll`.
- **Code signing** - proving who made an `.exe`. Optional here; unsigned builds work.
- **blockmap / latest.yml** - the two files the auto-updater uses to download only the
  parts of an installer that changed.
- **SHA256SUMS** - a fingerprint list so anyone can check the downloaded files.

---

## What the published "All-Source" archive does and does not contain

The All-Source zip is the code. It deliberately excludes generated and compiled things:

- compiled loader binaries (`dinput8.dll`, `.ftrib`) - build them with Part 3,
- game files, private research and the private verifier.

So if you start from that archive instead of the working repository, expect to run
Part 3 before any app installer can be built. Nothing else is missing: the old bundled
command-line tool library is no longer shipped at all, so no staging mirror is needed.
