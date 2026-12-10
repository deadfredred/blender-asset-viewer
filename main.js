const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');

const BLENDER_SCRIPTS_DIR = path.join(__dirname, 'blender');
const TEMP_DIR = path.join(app.getPath('userData'), 'temp');
let serverUrl = null;

const MIME_TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

let mainWindow = null;
let customBlenderPath = null;
let updateCheckTimer = null;

function setupAutoUpdater() {
  // Updates are only available from packaged builds published on GitHub.
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', async (info) => {
    if (!mainWindow) return;
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update available',
      message: `Deadfred Blender Checker ${info.version} is available.`,
      detail: 'Download the update now? The application will restart after the download is complete.',
      buttons: ['Download update', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (result.response === 0) {
      try {
        await autoUpdater.downloadUpdate();
      } catch (error) {
        dialog.showErrorBox('Update failed', error.message);
      }
    }
  });

  autoUpdater.on('update-downloaded', async () => {
    if (!mainWindow) return;
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update ready',
      message: 'The update has been downloaded.',
      detail: 'Restart now to install the latest version.',
      buttons: ['Restart and install', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (result.response === 0) autoUpdater.quitAndInstall();
  });

  autoUpdater.on('error', (error) => {
    console.error('Update check failed:', error.message);
  });

  updateCheckTimer = setTimeout(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('Update check failed:', error.message);
    });
  }, 5000);
}

function startAssetServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let filePath;
      if (req.url.startsWith('/asset/')) {
        filePath = decodeURIComponent(req.url.slice(7));
      } else {
        filePath = path.join(__dirname, req.url.split('?')[0]);
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => {
      serverUrl = `http://127.0.0.1:${srv.address().port}`;
      resolve(serverUrl);
    });
  });
}

function findBlender() {
  if (customBlenderPath && fs.existsSync(customBlenderPath)) {
    return customBlenderPath;
  }

  const candidates = [];

  if (process.env.PATH) {
    for (const dir of process.env.PATH.split(path.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      candidates.push(path.join(trimmed, 'blender'));
      candidates.push(path.join(trimmed, 'blender.exe'));
    }
  }

  const programFiles = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
    process.env['LOCALAPPDATA'],
    'C:\\Program Files',
    'C:\\Program Files (x86)',
  ];

  for (const pf of programFiles) {
    if (!pf) continue;
    const bf = path.join(pf, 'Blender Foundation');
    if (fs.existsSync(bf)) {
      for (const entry of fs.readdirSync(bf)) {
        if (entry.toLowerCase().startsWith('blender')) {
          candidates.push(path.join(bf, entry, 'blender.exe'));
        }
      }
    }
  }

  candidates.push(
    '/usr/bin/blender',
    '/Applications/Blender.app/Contents/MacOS/blender',
    '/snap/bin/blender',
  );

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function checkBlender() {
  const exe = findBlender();
  if (exe) return { found: true, path: exe };
  return {
    found: false,
    message:
      'Blender not found.\n\n' +
      'Install Blender from https://www.blender.org/download/\n' +
      'or ensure "blender" is available in your system PATH.',
  };
}

function runBlender(args) {
  return new Promise((resolve, reject) => {
    const blenderExe = findBlender();
    if (!blenderExe) {
      return reject(new Error(
        'Blender is not installed.\n\n' +
        'Download it from https://www.blender.org/download/\n' +
        'Then restart this application.'
      ));
    }
    const child = spawn(blenderExe, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        const detail = `--- STDOUT ---\n${(stdout || '').trim()}\n--- STDERR ---\n${(stderr || '').trim()}`;
        reject(new Error(`Blender exited with code ${code}\n\n${detail.slice(0, 4000)}`));
      }
    });
    child.on('error', (err) => {
      if (err.code === 'ENOENT') {
        reject(new Error(
          'Blender is not installed.\n\n' +
          'Download it from https://www.blender.org/download/\n' +
          'Then restart this application.'
        ));
      } else {
        reject(err);
      }
    });
  });
}

function toAssetUrl(absPath) {
  return `${serverUrl}/asset/${absPath.replace(/\\/g, '/')}`;
}

function createTempFile(blendPath) {
  const hash = crypto.createHash('md5').update(blendPath + Date.now()).digest('hex');
  return path.join(TEMP_DIR, `${hash}.glb`);
}

function cleanupTemp() {
  if (!fs.existsSync(TEMP_DIR)) return;
  for (const e of fs.readdirSync(TEMP_DIR)) {
    try { fs.unlinkSync(path.join(TEMP_DIR, e)); } catch {}
  }
}

async function convertToGlb(blendPath) {
  const glbPath = createTempFile(blendPath);
  const script = path.join(BLENDER_SCRIPTS_DIR, 'export_glb.py');
  const { stdout, stderr } = await runBlender([
    '--background',
    blendPath,
    '--python', script,
    '--',
    blendPath,
    glbPath,
  ]);
  if (!fs.existsSync(glbPath)) {
    const detail = `--- STDOUT ---\n${(stdout || '').trim()}\n--- STDERR ---\n${(stderr || '').trim()}`;
    throw new Error(`Blender export produced no GLB file.\n\n${detail.slice(0, 4000)}`);
  }
  return glbPath;
}

async function extractMetadata(blendPath) {
  const script = path.join(BLENDER_SCRIPTS_DIR, 'extract_metadata.py');
  const { stdout } = await runBlender([
    '--background',
    blendPath,
    '--python', script,
    '--',
    blendPath,
  ]);

  const lines = stdout.trim().split('\n');
  const jsonLine = lines.filter((l) => l.startsWith('{')).pop();
  if (!jsonLine) throw new Error('No JSON metadata found in Blender output');
  return JSON.parse(jsonLine);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: 'Deadfred Blender Checker',
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL(`${serverUrl}/public/index.html`);
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('open-file-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: '3D Files', extensions: ['blend', 'glb', 'gltf'] },
      { name: 'Blender Files', extensions: ['blend'] },
      { name: 'GLB/GLTF Files', extensions: ['glb', 'gltf'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('convert-to-glb', async (_event, blendPath) => {
  const localPath = await convertToGlb(blendPath);
  return toAssetUrl(localPath);
});

ipcMain.handle('get-metadata', async (_event, blendPath) => {
  return extractMetadata(blendPath);
});

ipcMain.handle('get-file-url', (_event, absPath) => {
  return toAssetUrl(absPath);
});

ipcMain.handle('get-file-info', (_event, absPath) => {
  const stat = fs.statSync(absPath);
  return {
    name: path.basename(absPath),
    size: stat.size,
  };
});

ipcMain.handle('check-blender', () => {
  return checkBlender();
});

ipcMain.handle('locate-blender', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Locate Blender',
    properties: ['openFile'],
    filters: [
      { name: 'Blender', extensions: ['exe'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const selected = result.filePaths[0];
  const basename = path.basename(selected).toLowerCase();
  if (basename !== 'blender.exe' && basename !== 'blender') {
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'Not Blender?',
      message: `"${path.basename(selected)}" doesn't look like a Blender executable. Continue?`,
      buttons: ['Cancel', 'Use this file'],
    });
    if (confirm.response === 0) return null;
  }

  customBlenderPath = selected;
  return { found: true, path: selected };
});

function parseGodotProject(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const settings = {};
  let section = '';
  for (const line of content.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith(';') || t.startsWith('#')) continue;
    if (t.startsWith('[')) { section = t.slice(1, -1).trim(); continue; }
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    let val = t.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    settings[`${section}/${t.slice(0, eq).trim()}`] = val;
  }
  return settings;
}

ipcMain.handle('open-godot-project', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Godot Project File',
    properties: ['openFile'],
    filters: [{ name: 'Godot Project', extensions: ['godot'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const projectPath = result.filePaths[0];
  const s = parseGodotProject(projectPath);

  const projectDir = path.dirname(projectPath);
  return {
    name: s['application/config/name'] || path.basename(projectDir),
    path: projectPath,
    dir: projectDir,
    renderingMethod: s['rendering/renderer/rendering_method'] || 'forward_plus',
    vramETC2: s['rendering/textures/vram_compression/import_etc2_astc'] === 'true',
    vramBPTC: s['rendering/textures/vram_compression/import_bptc'] === 'true',
    vramS3TC: s['rendering/textures/vram_compression/import_s3tc'] === 'true',
  };
});

ipcMain.handle('scan-project-files', (_event, projectDir) => {
  const glbs = [];
  const tscns = [];
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === '.godot' || e.name === 'import' || e.name === '.import') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full); continue; }
      const low = e.name.toLowerCase();
      if (low.endsWith('.glb')) glbs.push(full);
      else if (low.endsWith('.tscn')) tscns.push(full);
    }
  }
  walk(projectDir);
  // Limit results
  return {
    glbs: glbs.slice(0, 50).map((f) => ({ path: f, name: path.relative(projectDir, f) })),
    tscns: tscns.slice(0, 50).map((f) => ({ path: f, name: path.relative(projectDir, f) })),
  };
});

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) throw new Error('Not a GLB file');
  const ver = buf.readUInt32LE(4);
  let offset = 12, jsonStr = '';
  while (offset < buf.length) {
    const clen = buf.readUInt32LE(offset);
    const ctype = buf.readUInt32LE(offset + 4);
    const data = buf.slice(offset + 8, offset + 8 + clen);
    if (ctype === 0x4E4F534A) { jsonStr = data.toString('utf-8'); break; }
    offset += 8 + clen;
  }
  if (!jsonStr) throw new Error('No JSON chunk in GLB');
  const doc = JSON.parse(jsonStr);
  const info = analyzeGltfDoc(doc);
  info.version = ver;
  return info;
}

function parseGltf(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const doc = JSON.parse(content);
  return analyzeGltfDoc(doc);
}

function analyzeGltfDoc(doc) {
  const info = { version: (doc.asset && doc.asset.version) || 2, nodes: 0, meshes: [], totalVertices: 0, totalFaces: 0, materials: [], textures: [], animations: [], boundingBox: null, hasDraco: false, generator: '' };

  info.generator = (doc.asset && doc.asset.generator) || '';
  info.nodes = (doc.nodes || []).length;

  const accessors = doc.accessors || [];
  const matMap = doc.materials || [];
  const texMap = doc.textures || [];
  const imgMap = doc.images || [];
  const animMap = doc.animations || [];

  if (doc.extensionsUsed && doc.extensionsUsed.includes('KHR_draco_mesh_compression')) info.hasDraco = true;

  for (const t of texMap) {
    const src = t.source != null && imgMap[t.source] ? imgMap[t.source] : null;
    info.textures.push({ name: src ? (src.name || src.uri || '') : '', sampler: t.sampler || 0 });
  }

  for (const m of matMap) {
    const pbr = m.pbrMetallicRoughness || {};
    info.materials.push({
      name: m.name || '',
      baseColor: pbr.baseColorFactor || [1, 1, 1, 1],
      metallic: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 1,
      roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 1,
    });
  }

  for (const mesh of doc.meshes || []) {
    let v = 0, f = 0;
    const mats = [];
    for (const prim of mesh.primitives || []) {
      if (prim.attributes.POSITION != null) {
        const acc = accessors[prim.attributes.POSITION];
        if (acc) {
          v += acc.count || 0;
          if (prim.indices != null && accessors[prim.indices]) {
            const idxAcc = accessors[prim.indices];
            f += idxAcc.count || 0;
            if (!info.boundingBox && acc.min && acc.max) {
              info.boundingBox = { min: acc.min, max: acc.max, size: acc.min.map((_, i) => acc.max[i] - acc.min[i]) };
            }
          }
        }
      }
      if (prim.material != null && matMap[prim.material]) mats.push(matMap[prim.material].name || '');
    }
    info.totalVertices += v; info.totalFaces += f / 3;
    info.meshes.push({ name: mesh.name || '', vertices: v, faces: Math.round(f / 3), materials: mats });
  }

  for (const anim of animMap) {
    let duration = 0;
    for (const samp of anim.samplers || []) {
      if (samp.input != null && accessors[samp.input]) {
        const input = accessors[samp.input];
        if (input.max && input.max[0] > duration) duration = input.max[0];
      }
    }
    info.animations.push({ name: anim.name || '', duration: Math.round(duration * 100) / 100 });
  }

  return info;
}

ipcMain.handle('open-assets-file-dialog', async (_event, projectDir) => {
  const assetsDir = path.join(projectDir, 'assets');
  const startDir = fs.existsSync(assetsDir) ? assetsDir : projectDir;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Reference Asset',
    defaultPath: startDir,
    properties: ['openFile'],
    filters: [
      { name: '3D Files', extensions: ['glb', 'gltf', 'blend'] },
      { name: 'GLB/GLTF Files', extensions: ['glb', 'gltf'] },
      { name: 'Blender Files', extensions: ['blend'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('parse-glb', (_event, filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.gltf') return parseGltf(filePath);
  return parseGlb(filePath);
});

app.whenReady().then(async () => {
  await startAssetServer();
  fs.mkdirSync(TEMP_DIR, { recursive: true });
  cleanupTemp();
  createWindow();
  setupAutoUpdater();
});

app.on('window-all-closed', () => {
  if (updateCheckTimer) clearTimeout(updateCheckTimer);
  cleanupTemp();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
