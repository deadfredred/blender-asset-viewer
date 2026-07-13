Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "cmd /c cd /d C:\blender-asset-viewer && set PATH=C:\nodejs\node-v22.14.0-win-x64;%PATH% && npm start", 0, False
