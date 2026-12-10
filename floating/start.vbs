' 启动「译声 · 悬浮翻译」，不弹控制台窗口。
Option Explicit

Dim shell, fso, scriptDir, pythonw, command
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
pythonw = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\pythonw.exe"

If Not fso.FileExists(pythonw) Then
    pythonw = "pythonw.exe"
End If

shell.CurrentDirectory = scriptDir
command = """" & pythonw & """ """ & scriptDir & "\translator.py"""
shell.Run command, 0, False
