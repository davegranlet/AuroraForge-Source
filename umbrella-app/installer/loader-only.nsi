Unicode true
RequestExecutionLevel admin

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"

!ifndef APP_ROOT
  !error "APP_ROOT define is required"
!endif
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "AuroraForge-WWE2K26-Loaders-Setup.exe"
!endif

Name "AuroraForge WWE 2K26 Loaders"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\AuroraForge WWE 2K26 Loaders"
InstallDirRegKey HKCU "Software\AuroraForge WWE 2K26 Loaders" "InstallDirectory"
BrandingText "AuroraForge NT100"
ShowInstDetails show
ShowUninstDetails show

VIProductVersion "${VERSION}.0.0"
VIAddVersionKey "ProductName" "AuroraForge WWE 2K26 Loaders"
VIAddVersionKey "FileDescription" "Secure DataCtrlLink and AuroraForge loader plugins for WWE 2K26"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "AuroraForge NT100"
VIAddVersionKey "LegalCopyright" "GPL-3.0-or-later"

Var GameDirectory
Var GameDirectoryInput
Var BrowseButton
Var LoaderStateDirectory

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install the AuroraForge WWE 2K26 loaders"
!define MUI_WELCOMEPAGE_TEXT "This small installer installs only Secure DataCtrlLink, the CAK Mod Loader, and the Custom Music Loader. It does not install the AuroraForge desktop app.$\r$\n$\r$\nExisting loader files are backed up and verified. Mods, CAKs, manifests, and sound packages are preserved. Close WWE 2K26 before continuing."
!insertmacro MUI_PAGE_WELCOME
Page custom GamePageCreate GamePageLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Loader setup is complete"
!define MUI_FINISHPAGE_TEXT "The loaders and plugins were installed and verified. Start WWE 2K26 normally. Use Windows Installed Apps to restore the previous loader files."
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  StrCpy $LoaderStateDirectory "$APPDATA\AuroraForge NT100\loader-backups"
  ReadRegStr $GameDirectory HKCU "Software\AuroraForge WWE 2K26 Loaders" "GameDirectory"
  ${If} ${FileExists} "$GameDirectory\WWE2K26_x64.exe"
    Return
  ${EndIf}
  StrCpy $GameDirectory ""
  ReadRegStr $0 HKCU "Software\Valve\Steam" "SteamPath"
  ${If} $0 != ""
    StrCpy $1 "$0\steamapps\common\WWE 2K26"
    ${If} ${FileExists} "$1\WWE2K26_x64.exe"
      StrCpy $GameDirectory $1
      Return
    ${EndIf}
  ${EndIf}
  ReadRegStr $0 HKLM "Software\WOW6432Node\Valve\Steam" "InstallPath"
  ${If} $0 != ""
    StrCpy $1 "$0\steamapps\common\WWE 2K26"
    ${If} ${FileExists} "$1\WWE2K26_x64.exe"
      StrCpy $GameDirectory $1
    ${EndIf}
  ${EndIf}
FunctionEnd

Function BrowseForGame
  nsDialogs::SelectFolderDialog "Choose the WWE 2K26 game folder" "$GameDirectory"
  Pop $0
  ${If} $0 != "error"
    StrCpy $GameDirectory $0
    ${NSD_SetText} $GameDirectoryInput $GameDirectory
  ${EndIf}
FunctionEnd

Function GamePageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 34u "Select the folder containing WWE2K26_x64.exe. The installer will add dinput8.dll and the two AuroraForge plugins. It will not remove or replace your mods, CAKs, manifests, or music packages."
  Pop $0
  ${NSD_CreateText} 0 42u 78% 13u "$GameDirectory"
  Pop $GameDirectoryInput
  ${NSD_CreateBrowseButton} 80% 41u 20% 15u "Browse..."
  Pop $BrowseButton
  ${NSD_OnClick} $BrowseButton BrowseForGame
  ${NSD_CreateLabel} 0 68u 100% 28u "Installed files: Secure DataCtrlLink, AuroraForge.CAKModLoader, and AuroraForge.CustomMusicLoader. Existing versions are backed up before replacement."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function GamePageLeave
  ${NSD_GetText} $GameDirectoryInput $GameDirectory
  ${IfNot} ${FileExists} "$GameDirectory\WWE2K26_x64.exe"
    MessageBox MB_ICONSTOP|MB_OK "That folder does not contain WWE2K26_x64.exe. Choose the WWE 2K26 game folder."
    Abort
  ${EndIf}
FunctionEnd

Section "Install loaders" SEC_LOADERS
  SetOutPath "$INSTDIR\loader-bundle"
  File /r "${APP_ROOT}\installer\loader-bundle\*.*"
  SetOutPath "$INSTDIR"
  File "${APP_ROOT}\scripts\install-game-loaders.ps1"

  nsExec::ExecToStack 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\install-game-loaders.ps1" -Mode Install -GameDirectory "$GameDirectory" -BundleDirectory "$INSTDIR\loader-bundle" -StateDirectory "$LoaderStateDirectory"'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "Loader installation failed:$\r$\n$1$\r$\n$\r$\nNo unverified installation was accepted."
    Abort
  ${EndIf}

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\AuroraForge WWE 2K26 Loaders" "InstallDirectory" "$INSTDIR"
  WriteRegStr HKCU "Software\AuroraForge WWE 2K26 Loaders" "GameDirectory" "$GameDirectory"
  WriteRegStr HKCU "Software\AuroraForge WWE 2K26 Loaders" "LoaderStateDirectory" "$LoaderStateDirectory"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "DisplayName" "AuroraForge WWE 2K26 Loaders"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "Publisher" "AuroraForge NT100"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ReadRegStr $GameDirectory HKCU "Software\AuroraForge WWE 2K26 Loaders" "GameDirectory"
  ReadRegStr $LoaderStateDirectory HKCU "Software\AuroraForge WWE 2K26 Loaders" "LoaderStateDirectory"
  ${If} $GameDirectory != ""
  ${AndIf} $LoaderStateDirectory != ""
    nsExec::ExecToStack 'powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\install-game-loaders.ps1" -Mode Uninstall -GameDirectory "$GameDirectory" -StateDirectory "$LoaderStateDirectory"'
    Pop $0
    Pop $1
    ${If} $0 != 0
      MessageBox MB_ICONSTOP|MB_OK "Loader rollback failed:$\r$\n$1$\r$\n$\r$\nThe support files were preserved so you can retry."
      Abort
    ${EndIf}
  ${EndIf}
  Delete "$INSTDIR\install-game-loaders.ps1"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\loader-bundle"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuroraForgeWWE2K26Loaders"
  DeleteRegKey HKCU "Software\AuroraForge WWE 2K26 Loaders"
SectionEnd
