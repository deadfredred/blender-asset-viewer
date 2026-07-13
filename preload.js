const { contextBridge, ipcRenderer, webUtils, shell } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  convertToGlb: (blendPath) => ipcRenderer.invoke('convert-to-glb', blendPath),
  getMetadata: (blendPath) => ipcRenderer.invoke('get-metadata', blendPath),
  getFileUrl: (absPath) => ipcRenderer.invoke('get-file-url', absPath),
  getFileInfo: (absPath) => ipcRenderer.invoke('get-file-info', absPath),
  getFilePath: (file) => webUtils.getPathForFile(file),
  checkBlender: () => ipcRenderer.invoke('check-blender'),
  locateBlender: () => ipcRenderer.invoke('locate-blender'),
  openExternal: (url) => shell.openExternal(url),
  openGodotProject: () => ipcRenderer.invoke('open-godot-project'),
  parseGlb: (filePath) => ipcRenderer.invoke('parse-glb', filePath),
  scanProjectFiles: (projectDir) => ipcRenderer.invoke('scan-project-files', projectDir),
  openAssetsFileDialog: (projectDir) => ipcRenderer.invoke('open-assets-file-dialog', projectDir),
});
