# Install Aurora Forge Loaders for WWE 2K26

This guide installs the Aurora Forge loaders that allow WWE 2K26 to load Aurora Forge CAK mods.

Video guide: [How To Install AuroraForge Mod Loaders](https://youtu.be/Z7ulY1VkuwI)

The screenshots below were taken from the supplied local recording and are included as visual examples.

## Before you begin

- Close WWE 2K26 completely.
- Make sure you have the current Aurora Forge WWE 2K26 loader installer.
- Know where WWE 2K26 is installed.
- You need the game folder containing `WWE2K26_x64.exe`.

Do not choose the Steam library folder above the game folder. Choose the folder that actually contains `WWE2K26_x64.exe`.

## 1. Download the loader installer

Download the current **Aurora Forge WWE2K26 Loaders Setup** installer from the release/download location provided with this post.

Do not use an old installer if a newer one is available.

![Aurora Forge loader installers in the download folder](assets/install-guide/loader-video-downloads.jpg)

The file name will look similar to:

`AuroraForge-WWE2K26-Loaders-Setup-<version>.exe`

The version number may be different from the screenshot.

## 2. Run the installer

Double-click the loader installer.

If Windows asks whether you want to allow the installer to make changes, choose **Yes**.

## 3. Select the WWE 2K26 game folder

When the installer asks for the game folder, select the folder that contains:

`WWE2K26_x64.exe`

Example:

`C:\SteamLibrary\steamapps\common\WWE 2K26`

Your drive letter or Steam library location may be different.

![Installer asking for the WWE 2K26 game folder](assets/install-guide/loader-video-installer-folder.jpg)

If the installer cannot find `WWE2K26_x64.exe`, use **Browse** and select the correct folder.

## 4. Install the loaders

Click **Install**.

The loader installer installs the files needed for Aurora Forge CAK loading and the approved Aurora Forge loader components. Existing loader files are backed up before replacement.

![Loader installer ready to install](assets/install-guide/loader-video-install-confirmation.jpg)

Wait until the installer reports that the installation has finished.

## 5. Add a CAK mod

After the loader is installed:

1. Close the installer.
2. Open the WWE 2K26 game folder.
3. Open the `mods` folder.
4. Copy your finished `.cak` mod file into that folder.

The result should look similar to:

`C:\SteamLibrary\steamapps\common\WWE 2K26\mods\YourMod.cak`

Do not rename a finished CAK after it has been built. If you want a different name, rebuild it using the final name.

## 6. Start WWE 2K26

Start the game normally.

The loader will check the game and load supported CAK files from the `mods` folder.

Test the content that your CAK is supposed to change.

## If the mod does not appear

Check these first:

1. WWE 2K26 was completely closed during installation.
2. The installer was pointed at the folder containing `WWE2K26_x64.exe`.
3. The CAK is directly inside the game’s `mods` folder.
4. The CAK was built for WWE 2K26, not another WWE game.
5. The CAK was not renamed after it was built.
6. The loader installer matches the current release.
7. The game was restarted after changing the mod files.

If the game still does not show the mod, remove the new CAK, start the game without it, and report the exact loader version and the exact CAK filename.

## Removing the loaders

Close WWE 2K26 first.

To remove the Aurora Forge loaders, use the loader installer’s uninstall option if available, or restore the backed-up loader files from the game folder. Do not delete unrelated game files, mods, or CAK archives.

## Short Discord version

**Install Aurora Forge loaders for WWE 2K26**

1. Close WWE 2K26.
2. Download the current **AuroraForge-WWE2K26-Loaders-Setup** installer.
3. Run it.
4. Select the folder containing `WWE2K26_x64.exe`.
5. Click **Install**.
6. Put your finished `.cak` file directly in the game’s `mods` folder.
7. Start WWE 2K26 and test the mod.

If it does not work, confirm that you selected the actual game folder, not just the Steam library folder, and that the CAK was built for WWE 2K26.

Video: [How To Install AuroraForge Mod Loaders](https://youtu.be/Z7ulY1VkuwI)
