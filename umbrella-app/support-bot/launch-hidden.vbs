' Runs launch.cmd with no visible console window.
' Used by the logon scheduled task and by the Startup-folder shortcut fallback.
Dim fso, shell, folder
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.Run """" & folder & "\launch.cmd""", 0, False
