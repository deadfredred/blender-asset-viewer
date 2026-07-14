import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const canvas = document.getElementById('three-canvas');
const viewport = document.getElementById('viewport');
const dropOverlay = document.getElementById('drop-overlay');
const welcome = document.getElementById('welcome');
const loading = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const errorMsg = document.getElementById('error-msg');
const sidebar = document.getElementById('sidebar');
const openBtn = document.getElementById('open-btn');
const godotProjectBtn = document.getElementById('godot-project-btn');
const themeBtn = document.getElementById('theme-btn');

let currentGodotProject = null;
let referenceModel = null;
let referenceCube = null;
let axesHelper = null;
let axesLabels = [];
let referenceFiles = { glbs: [], tscns: [] };

let renderer, scene, camera, controls;
let currentModel = null;
let animationMixer = null;
let clock = new THREE.Clock();

const animPlayBtn = document.getElementById('anim-play-btn');
const animSelect = document.getElementById('anim-select');
const animTime = document.getElementById('anim-time');
let animClips = [];
let animActions = [];
let currentAnimIdx = 0;
let isPlaying = true;

function initThree() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);

  camera = new THREE.PerspectiveCamera(
    45,
    viewport.clientWidth / viewport.clientHeight,
    0.1,
    1000
  );
  camera.position.set(5, 3, 5);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.minDistance = 0.5;
  controls.maxDistance = 50;

  const ambient = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 2);
  keyLight.position.set(2, 5, 3);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x8888ff, 0.5);
  fillLight.position.set(-3, 1, -2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.8);
  rimLight.position.set(-1, 0, -4);
  scene.add(rimLight);

  const hemi = new THREE.HemisphereLight(0x87ceeb, 0x3a3a5c, 0.6);
  scene.add(hemi);

  const grid = new THREE.GridHelper(10, 20, 0x444466, 0x333355);
  scene.add(grid);

  window.addEventListener('resize', onResize);
  animate();
}

function onResize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  const delta = clock.getDelta();
  if (animationMixer) {
    animationMixer.update(delta);
    updateAnimTimeDisplay();
  }
  controls.update();
  renderer.render(scene, camera);
}

function fitCameraToObject(obj, offset = 1.5) {
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);

  if (maxDim === 0) return;

  const fov = camera.fov * (Math.PI / 180);
  let cameraZ = maxDim / (2 * Math.tan(fov / 2));
  cameraZ *= offset;

  controls.target.copy(center);
  camera.position.set(
    center.x + cameraZ * 0.5,
    center.y + cameraZ * 0.3,
    center.z + cameraZ
  );
  controls.update();
}

function clearModel() {
  if (currentModel) {
    scene.remove(currentModel);
    currentModel.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach(disposeMaterial);
        } else {
          disposeMaterial(child.material);
        }
      }
    });
    currentModel = null;
  }
  if (animationMixer) {
    animationMixer.stopAllAction();
    animationMixer = null;
  }
  animClips = [];
  animActions = [];
  currentAnimIdx = 0;
  isPlaying = true;
  document.getElementById('anim-controls').classList.add('hidden');
  animPlayBtn.innerHTML = '&#9654;';
  animSelect.innerHTML = '';
  animTime.textContent = '0:00 / 0:00';
}

function disposeMaterial(mat) {
  if (!mat) return;
  for (const key of Object.keys(mat)) {
    const val = mat[key];
    if (val && typeof val === 'object' && 'isTexture' in val) {
      val.dispose();
    }
  }
  mat.dispose();
}

function setupAnimControls(gltf) {
  const ctrl = document.getElementById('anim-controls');
  if (!gltf.animations || gltf.animations.length === 0) { ctrl.classList.add('hidden'); return; }

  animationMixer = new THREE.AnimationMixer(currentModel);
  animClips = gltf.animations;
  animActions = gltf.animations.map((clip) => animationMixer.clipAction(clip));

  animSelect.innerHTML = '';
  gltf.animations.forEach((clip, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = clip.name || `Anim ${i + 1}`;
    animSelect.appendChild(opt);
  });

  currentAnimIdx = 0;
  isPlaying = true;
  animPlayBtn.innerHTML = '&#9646;&#9646;';
  switchAnim(0);
  ctrl.classList.remove('hidden');
}

function switchAnim(idx) {
  animActions.forEach((a) => a.stop());
  currentAnimIdx = idx;
  if (animActions[idx]) {
    animActions[idx].reset().play();
    if (!isPlaying) animActions[idx].paused = true;
  }
  updateAnimTimeDisplay();
}

function updateAnimTimeDisplay() {
  const action = animActions[currentAnimIdx];
  if (!action) { animTime.textContent = '0:00 / 0:00'; return; }
  const clip = animClips[currentAnimIdx];
  const t = action.time || 0;
  const d = clip ? clip.duration : 0;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  animTime.textContent = `${fmt(t)} / ${fmt(d)}`;
}

animPlayBtn.addEventListener('click', () => {
  isPlaying = !isPlaying;
  animPlayBtn.innerHTML = isPlaying ? '&#9646;&#9646;' : '&#9654;';
  animActions.forEach((a) => { if (a) a.paused = !isPlaying; });
});

animSelect.addEventListener('change', () => {
  switchAnim(parseInt(animSelect.value));
});

function loadModel(glbUrl) {
  clearModel();

  const loader = new GLTFLoader();

  return new Promise((resolve, reject) => {
    loader.load(
      glbUrl,
      (gltf) => {
        currentModel = gltf.scene;
        scene.add(currentModel);

        fitCameraToObject(currentModel);
        resolve(gltf);
      },
      (xhr) => {
        if (xhr.total) {
          const pct = Math.round((xhr.loaded / xhr.total) * 100);
          loadingText.textContent = `Loading model... ${pct}%`;
        }
      },
      (err) => {
        reject(err);
      }
    );
  });
}

function showLoading(msg) {
  loadingText.textContent = msg || 'Processing...';
  loading.classList.remove('hidden');
  welcome.classList.add('hidden');
  errorMsg.classList.add('hidden');
}

function hideLoading() {
  loading.classList.add('hidden');
}

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.classList.remove('hidden');
  hideLoading();
  welcome.classList.add('hidden');
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function displayMetadata(meta) {
  document.getElementById('file-name').textContent = meta.file || '—';
  document.getElementById('file-size').textContent = formatFileSize(meta.file_size || 0);
  document.getElementById('blender-version').textContent = meta.blender_version || '—';
  document.getElementById('scene-name').textContent = meta.scene_name || '—';
  document.getElementById('stat-objects').textContent = meta.total_objects ?? '—';
  document.getElementById('stat-meshes').textContent = meta.total_meshes ?? '—';
  document.getElementById('stat-vertices').textContent = (meta.total_vertices ?? 0).toLocaleString();
  document.getElementById('stat-faces').textContent = (meta.total_faces ?? 0).toLocaleString();
  document.getElementById('stat-edges').textContent = (meta.total_edges ?? 0).toLocaleString();
  document.getElementById('stat-materials').textContent = meta.total_materials ?? '—';
  document.getElementById('stat-images').textContent = meta.total_images ?? '—';
  document.getElementById('stat-cameras').textContent = meta.total_cameras ?? '—';
  document.getElementById('stat-lights').textContent = meta.total_lights ?? '—';
  document.getElementById('stat-actions').textContent = meta.total_actions ?? '—';
  document.getElementById('stat-collections').textContent = meta.total_collections ?? '—';

  const objCount = document.getElementById('object-count');
  objCount.textContent = meta.objects?.length || 0;

  const list = document.getElementById('object-list');
  list.innerHTML = '';
  if (meta.objects) {
    for (const obj of meta.objects) {
      const item = document.createElement('div');
      item.className = 'object-item';
      const icon =
        obj.type === 'MESH'
          ? '\u25A0'
          : obj.type === 'LIGHT'
            ? '\u2605'
            : obj.type === 'CAMERA'
              ? '\u25CE'
              : '\u25CF';
      const verts = obj.vertices != null ? `${obj.vertices.toLocaleString()} v` : '';
      item.innerHTML =
        `<span class="obj-icon">${icon}</span>` +
        `<span class="obj-name">${obj.name}</span>` +
        `<span class="obj-type">${obj.type}</span>` +
        `<span class="obj-detail">${verts}</span>`;
      list.appendChild(item);
    }
  }

  displayGodotReport(meta.godot_compatibility);

  sidebar.classList.remove('hidden');
  welcome.classList.add('hidden');
}

const issueExplanations = {
  'UV Maps': 'The mesh has materials assigned but no UV coordinates. Without UVs, textures cannot be mapped onto the surface and will appear as a solid color. Select the mesh in Blender, enter Edit Mode, select all faces (A), and press U > Smart UV Project or Unwrap.',
  'Non-Po2': 'Texture dimensions are not powers of two (e.g. 256x512 is fine, 300x200 is not). Godot can use non-Po2 textures, but they consume more VRAM and disable mipmapping, hurting performance. Resize the texture to nearest power-of-two values in an image editor.',
  'Unreadable': 'The image file could not be read by Blender in background mode (unsupported format or missing file). The texture will be replaced with a magenta placeholder in the preview. Check that the texture file exists and uses a common format (PNG, JPEG).',
  'Missing data': 'The image has no pixel data — it may be a missing file or a transient viewer image. If it is a real texture, check the file path in Blender\'s Image Editor.',
  'Duplicate base': 'Multiple objects share the same base name (e.g. "Cube" and "Cube.001"). Godot may rename or conflict during import. Rename objects with unique, meaningful names in Blender\'s Outliner.',
  'Special chars': 'Object, bone, or action names contain non-ASCII or unusual characters. Godot may fail to import or produce errors. Use only letters, numbers, underscores, hyphens, and spaces.',
  'Missing UVs': 'The mesh has materials but no UV layers. Textures will not display correctly. UV-unwrap the mesh in Blender (Edit Mode > A > U > Smart UV Project).',
  'Tiny object': 'The object is extremely small (scale < 0.001). Godot may have physics, collision, or rendering issues. Model at real-world scale (1 Blender unit = 1 meter) or adjust the scale.',
  'Huge object': 'The object is extremely large (scale > 1000). Godot may have z-fighting or precision issues. Model at real-world scale or break into smaller pieces.',
  'Action name': 'Animation action names contain unusual characters. Godot may not import the animation correctly. Use only letters, numbers, and spaces in action names.',
  'Duplicate bone': 'Multiple bones share the same base name. This can break animation retargeting in Godot. Give each bone a unique name in Edit Mode.',
  'Bone name': 'Bone names contain unusual characters. Godot may fail to map animations correctly. Use only letters, numbers, and underscores.',
  'Non-PBR': 'The material does not use a Principled BSDF shader. Godot\'s glTF importer expects PBR materials; non-PBR materials may not convert correctly or may look different. Switch to Principled BSDF in Blender\'s Shader Editor.',
};

function displayGodotReport(report) {
  const container = document.getElementById('godot-checks');
  const badge = document.getElementById('godot-status-badge');

  if (!report || !report.checks) {
    container.innerHTML = '<div class="godot-empty">No compatibility data</div>';
    badge.textContent = '—';
    badge.className = 'badge';
    return;
  }

  const statusMap = { pass: 'PASS', warning: 'WARN', fail: 'FAIL' };
  const classMap = { pass: 'badge-pass', warning: 'badge-warn', fail: 'badge-fail' };
  badge.textContent = statusMap[report.overall] || 'PASS';
  badge.className = `badge ${classMap[report.overall] || 'badge-pass'}`;

  const categories = {};
  for (const check of report.checks) {
    (categories[check.category] = categories[check.category] || []).push(check);
  }

  let html = '';
  for (const [cat, checks] of Object.entries(categories)) {
    const statusIcon = checks.every((c) => c.status === 'pass') ? '\u2713' : '\u26A0';
    const statusClass = checks.every((c) => c.status === 'pass') ? 'godot-cat-pass' : 'godot-cat-warn';
    html += `<div class="godot-category"><span class="${statusClass}">${statusIcon}</span> ${cat}</div>`;
    html += '<div class="godot-items">';
    for (const check of checks) {
      const icon = check.status === 'pass' ? '\u2713' : check.status === 'warning' ? '\u26A0' : '\u2717';
      const cls = check.status === 'pass' ? 'check-pass' : check.status === 'warning' ? 'check-warn' : 'check-fail';
      const explain = lookupExplanation(check);
      const infoBtn = explain ? `<span class="godot-info" data-explain="${explain}">&#9432;</span>` : '';
      html += `<div class="godot-item ${cls}">
        <span class="godot-icon">${icon}</span>
        <div class="godot-item-body">
          <span class="godot-item-name">${check.name}${infoBtn}</span>
          <span class="godot-item-msg">${check.message || ''}</span>
        </div>
      </div>`;
    }
    html += '</div>';
  }

  if (report.warnings > 0 || report.errors > 0) {
    html += `<div class="godot-summary">
      ${report.errors > 0 ? `<span class="summary-error">${report.errors} error(s)</span>` : ''}
      ${report.warnings > 0 ? `<span class="summary-warn">${report.warnings} warning(s)</span>` : ''}
    </div>`;
  }

  container.innerHTML = html;
  container.querySelectorAll('.godot-info').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const existing = btn.parentElement.querySelector('.godot-tooltip');
      if (existing) {
        existing.remove();
        return;
      }
      document.querySelectorAll('.godot-tooltip').forEach((t) => t.remove());
      const tip = document.createElement('div');
      tip.className = 'godot-tooltip';
      tip.textContent = btn.dataset.explain;
      btn.parentElement.appendChild(tip);
    });
  });
  document.addEventListener('click', () => {
    document.querySelectorAll('.godot-tooltip').forEach((t) => t.remove());
  }, { once: false });
}

function lookupExplanation(check) {
  const name = check.name;
  for (const [key, text] of Object.entries(issueExplanations)) {
    if (name.includes(key)) return text;
  }
  return null;
}

function resetSidebar() {
  document.querySelectorAll('.section').forEach((s) => s.classList.remove('hidden'));
  document.getElementById('sidebar').classList.add('hidden');
}

function displayGlbMetadata(info) {
  resetSidebar();
  welcome.classList.add('hidden');

  document.getElementById('file-name').textContent = info.name || '—';
  document.getElementById('file-size').textContent = formatFileSize(info.fileSize || 0);
  document.getElementById('blender-version').textContent = info.generator || 'glTF 2.0';
  document.getElementById('scene-name').textContent = `GLB v${info.version}`;
  document.getElementById('stat-objects').textContent = info.nodes ?? '—';
  document.getElementById('stat-meshes').textContent = info.meshes?.length ?? '—';
  document.getElementById('stat-vertices').textContent = (info.totalVertices || 0).toLocaleString();
  document.getElementById('stat-faces').textContent = (info.totalFaces || 0).toLocaleString();
  document.getElementById('stat-edges').textContent = '—';
  document.getElementById('stat-materials').textContent = info.materials?.length ?? '—';
  document.getElementById('stat-images').textContent = info.textures?.length ?? '—';
  document.getElementById('stat-cameras').textContent = '—';
  document.getElementById('stat-lights').textContent = '—';
  document.getElementById('stat-actions').textContent = info.animations?.length ?? '—';
  document.getElementById('stat-collections').textContent = '—';

  if (info.boundingBox && info.boundingBox.size) {
    const s = info.boundingBox.size.map((v) => v.toFixed(2)).join(' x ');
    document.getElementById('stat-bbox').textContent = s;
  } else {
    document.getElementById('stat-bbox').textContent = '—';
  }

  // Objects list
  const objCount = document.getElementById('object-count');
  objCount.textContent = info.meshes?.length || 0;
  const list = document.getElementById('object-list');
  list.innerHTML = '';
  if (info.meshes) {
    for (const m of info.meshes) {
      const item = document.createElement('div');
      item.className = 'object-item';
      const verts = m.vertices ? `${m.vertices.toLocaleString()} v` : '';
      const matLabel = m.materials?.length ? m.materials.join(', ') : '';
      item.innerHTML =
        `<span class="obj-icon">&#9632;</span>` +
        `<span class="obj-name">${m.name || 'Mesh'}</span>` +
        `<span class="obj-type">MESH</span>` +
        `<span class="obj-detail" title="${matLabel}">${verts}</span>`;
      list.appendChild(item);
    }
  }

  // Godot checks from GLB data
  const glbChecks = [];
  let glbWarnings = 0;

  if (info.hasDraco) {
    glbChecks.push({
      category: 'Compression',
      name: 'Draco compressed',
      status: 'warning',
      message: 'Godot 4 supports Draco, but may have slower loading times.',
    });
    glbWarnings++;
  } else {
    glbChecks.push({
      category: 'Compression',
      name: 'No Draco compression',
      status: 'pass',
      message: 'Standard glTF — compatible with all Godot 4 versions.',
    });
  }

  for (const m of info.meshes || []) {
    if (m.name && !/^[\w\- .()]+$/.test(m.name)) {
      glbChecks.push({
        category: 'Naming',
        name: `Special chars: "${m.name}"`,
        status: 'warning',
        message: 'Non-ASCII or unusual chars in mesh name.',
      });
      glbWarnings++;
    }
  }

  for (const a of info.animations || []) {
    if (a.name && !/^[\w\- ]+$/.test(a.name)) {
      glbChecks.push({
        category: 'Animations',
        name: `Action name: "${a.name}"`,
        status: 'warning',
        message: 'Special characters in animation names.',
      });
      glbWarnings++;
    }
  }

  if (info.boundingBox && info.boundingBox.size) {
    const maxDim = Math.max(...info.boundingBox.size);
    if (maxDim < 0.01) {
      glbChecks.push({
        category: 'Scale',
        name: 'Very small model',
        status: 'warning',
        message: `Bounding box max dimension: ${maxDim.toFixed(4)} — may cause Godot physics issues.`,
      });
      glbWarnings++;
    } else if (maxDim > 1000) {
      glbChecks.push({
        category: 'Scale',
        name: 'Very large model',
        status: 'warning',
        message: `Bounding box max dimension: ${maxDim.toFixed(0)} — may cause Godot rendering issues.`,
      });
      glbWarnings++;
    }
  }

  const glbReport = {
    overall: glbWarnings > 0 ? 'warning' : 'pass',
    checks: glbChecks,
    warnings: glbWarnings,
    errors: 0,
  };

  displayGodotReport(glbReport);

  sidebar.classList.remove('hidden');
}

async function processBlendFile(blendPath) {
  showLoading('Extracting metadata...');
  errorMsg.classList.add('hidden');

  try {
    const [meta, glbUrl] = await Promise.all([
      window.electronAPI.getMetadata(blendPath),
      window.electronAPI.convertToGlb(blendPath),
    ]);

    showLoading('Loading 3D model...');
    displayMetadata(meta);

    const gltf = await loadModel(glbUrl);
    if (gltf) setupAnimControls(gltf);
    hideLoading();
  } catch (err) {
    console.error(err);
    showError(`Failed to process file: ${err.message}`);
  }
}

async function processGlbFile(glbPath) {
  showLoading('Loading 3D model...');
  errorMsg.classList.add('hidden');

  try {
    const url = await window.electronAPI.getFileUrl(glbPath);
    const [info, glbMeta] = await Promise.all([
      window.electronAPI.getFileInfo(glbPath),
      window.electronAPI.parseGlb(glbPath).catch(() => null),
    ]);

    const displayInfo = glbMeta || {};
    displayInfo.name = info.name;
    displayInfo.fileSize = info.size;
    displayGlbMetadata(displayInfo);

    const gltf = await loadModel(url);
    if (gltf) setupAnimControls(gltf);
    hideLoading();
  } catch (err) {
    console.error(err);
    showError(`Failed to load model: ${err.message}`);
  }
}

async function handleFile(file) {
  if (!file) return;
  const lowerName = (file.name || '').toLowerCase();
  const filePath = window.electronAPI.getFilePath(file) || file.path;

  if (filePath && lowerName.endsWith('.blend')) {
    await processBlendFile(filePath);
    return;
  }

  if (filePath && (lowerName.endsWith('.glb') || lowerName.endsWith('.gltf'))) {
    await processGlbFile(filePath);
    return;
  }

  if (lowerName.endsWith('.gltf')) {
    await processDroppedGltf(file);
    return;
  }

  if (lowerName.endsWith('.blend') || lowerName.endsWith('.glb')) {
    showError('Could not access file path. Try using the Open button instead.');
  } else {
    showError('Please drop a .blend, .glb, or .gltf file');
  }
}

async function processDroppedGltf(file) {
  showLoading('Loading GLTF...');
  errorMsg.classList.add('hidden');
  try {
    const text = await file.text();
    const doc = JSON.parse(text);
    const info = analyzeGltfDoc(doc);
    info.name = file.name;
    info.fileSize = file.size;

    const url = URL.createObjectURL(file);
    displayGlbMetadata(info);

    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
    if (gltf) setupAnimControls(gltf);
    hideLoading();
  } catch (err) {
    console.error(err);
    showError(`Failed to load GLTF: ${err.message}`);
  }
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
    info.materials.push({ name: m.name || '', baseColor: pbr.baseColorFactor || [1, 1, 1, 1], metallic: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 1, roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 1 });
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

async function handleFilePath(filePath) {
  if (!filePath) return;
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.blend')) {
    await processBlendFile(filePath);
  } else if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    await processGlbFile(filePath);
  } else {
    showError('Please select a .blend, .glb, or .gltf file');
  }
}

document.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('hidden');
});

document.addEventListener('dragleave', (e) => {
  if (e.relatedTarget == null || e.relatedTarget === document) {
    dropOverlay.classList.add('hidden');
  }
});

document.addEventListener('drop', (e) => {
  e.preventDefault();
  dropOverlay.classList.add('hidden');
  const files = e.dataTransfer.files;
  if (files.length > 0) handleFile(files[0]);
});

openBtn.addEventListener('click', async () => {
  const filePath = await window.electronAPI.openFileDialog();
  if (filePath) handleFilePath(filePath);
});

godotProjectBtn.addEventListener('click', async () => {
  const project = await window.electronAPI.openGodotProject();
  if (project) {
    currentGodotProject = project;
    referenceFiles = await window.electronAPI.scanProjectFiles(project.dir).catch(() => ({ glbs: [], tscns: [] }));
    displayProjectInfo(project);
  }
});

function displayProjectInfo(project) {
  const section = document.getElementById('project-section');
  section.removeAttribute('hidden');

  const container = document.getElementById('project-info');

  const rendererLabels = {
    forward_plus: 'Forward+ (full PBR)',
    mobile: 'Mobile (limited PBR)',
    gl_compatibility: 'GL Compatibility (basic)',
  };

  let html = `
    <div class="project-name">${project.name}</div>
    <div class="stat-grid">
      <div class="stat"><span class="label">Renderer</span><span class="value">${rendererLabels[project.renderingMethod] || project.renderingMethod}</span></div>
      <div class="stat"><span class="label">VRAM ETC2/ASTC</span><span class="value">${project.vramETC2 ? 'Yes' : 'No'}</span></div>
      <div class="stat"><span class="label">VRAM BPTC</span><span class="value">${project.vramBPTC ? 'Yes' : 'No'}</span></div>
      <div class="stat"><span class="label">VRAM S3TC</span><span class="value">${project.vramS3TC ? 'Yes' : 'No'}</span></div>
    </div>`;

  html += '<div class="godot-items" style="margin-top:8px;">';

  if (project.renderingMethod === 'gl_compatibility') {
    html += `<div class="godot-item check-warn">
      <span class="godot-icon">&#9888;</span>
      <div class="godot-item-body">
        <span class="godot-item-name">Limited PBR support</span>
        <span class="godot-item-msg">GL Compatibility mode may not render complex PBR materials correctly — normal maps and specular have reduced quality.</span>
      </div>
    </div>`;
  } else if (project.renderingMethod === 'mobile') {
    html += `<div class="godot-item check-warn">
      <span class="godot-icon">&#9888;</span>
      <div class="godot-item-body">
        <span class="godot-item-name">Mobile renderer</span>
        <span class="godot-item-msg">Mobile mode limits PBR features — avoid clearcoat, sheen, and subsurface scattering for best compatibility.</span>
      </div>
    </div>`;
  } else {
    html += `<div class="godot-item check-pass">
      <span class="godot-icon">&#10003;</span>
      <div class="godot-item-body">
        <span class="godot-item-name">Forward+ renderer</span>
        <span class="godot-item-msg">Full PBR support — all standard material features are compatible.</span>
      </div>
    </div>`;
  }

  if (!project.vramBPTC && !project.vramS3TC) {
    html += `<div class="godot-item check-warn">
      <span class="godot-icon">&#9888;</span>
      <div class="godot-item-body">
        <span class="godot-item-name">No desktop VRAM compression</span>
        <span class="godot-item-msg">BPTC and S3TC are both disabled — textures will use lossless compression on desktop, increasing memory usage.</span>
      </div>
    </div>`;
  }

  html += '</div>';
  container.innerHTML = html;

  // Reference controls
  const refSection = document.getElementById('reference-section');
  const refContainer = document.getElementById('ref-controls');
  const allRefs = [...(referenceFiles.glbs || []), ...(referenceFiles.tscns || [])];

  refSection.classList.remove('hidden');
  let refHtml = `<div class="ref-row"><span class="ref-label">Show 1m cube</span><button id="ref-cube-btn" class="btn btn-ghost">Show</button></div>
  <div class="ref-row"><span class="ref-label">Show axes</span><button id="ref-axes-btn" class="btn btn-ghost">Show</button></div>
  <div class="ref-row"><span class="ref-label">Browse assets folder</span><button id="ref-assets-btn" class="btn btn-ghost">Open</button></div>`;

  if (allRefs.length > 0) {
    refHtml += `<select id="ref-file-select" class="anim-select" style="width:100%;margin:6px 0;">
      <option value="">— Select reference —</option>`;
    for (const r of allRefs) {
      refHtml += `<option value="${r.path}">${r.name}</option>`;
    }
    refHtml += `</select>
      <button id="ref-load-btn" class="btn btn-secondary">Load as Reference</button>
      <button id="ref-remove-btn" class="btn btn-ghost" style="margin-left:4px;">Remove</button>`;
  }

  refContainer.innerHTML = refHtml;

  document.getElementById('ref-cube-btn')?.addEventListener('click', toggleRefCube);
  document.getElementById('ref-axes-btn')?.addEventListener('click', toggleRefAxes);
  document.getElementById('ref-assets-btn')?.addEventListener('click', openAssetsReference);
  document.getElementById('ref-load-btn')?.addEventListener('click', loadSelectedReference);
  document.getElementById('ref-remove-btn')?.addEventListener('click', removeReference);
}

function toggleRefAxes() {
  const btn = document.getElementById('ref-axes-btn');
  if (axesHelper) {
    scene.remove(axesHelper);
    axesHelper = null;
    axesLabels.forEach((s) => scene.remove(s));
    axesLabels = [];
    btn.textContent = 'Show';
    return;
  }
  axesHelper = new THREE.AxesHelper(2);
  scene.add(axesHelper);
  axesLabels = [];

  const labels = [
    { text: 'X', color: '#ff4444', pos: [2.3, 0, 0] },
    { text: 'Y', color: '#44ff44', pos: [0, 2.3, 0] },
    { text: 'Z', color: '#4488ff', pos: [0, 0, 2.3] },
    { text: '-Z (forward)', color: '#ffcc00', pos: [0, 0, -2.5] },
  ];
  for (const l of labels) {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = l.color;
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(l.text, 64, 32);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(...l.pos);
    sprite.scale.set(0.6, 0.3, 1);
    scene.add(sprite);
    axesLabels.push(sprite);
  }

  btn.textContent = 'Hide';
}

function toggleRefCube() {
  const btn = document.getElementById('ref-cube-btn');
  if (referenceCube) {
    scene.remove(referenceCube);
    referenceCube.geometry?.dispose();
    referenceCube.material?.dispose();
    referenceCube = null;
    btn.textContent = 'Show';
    return;
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80, wireframe: true, transparent: true, opacity: 0.5 });
  referenceCube = new THREE.Mesh(geo, mat);
  referenceCube.position.set(0, 0.5, 0);
  scene.add(referenceCube);
  btn.textContent = 'Hide';
}

async function openAssetsReference() {
  if (!currentGodotProject) return;
  const filePath = await window.electronAPI.openAssetsFileDialog(currentGodotProject.dir);
  if (!filePath) return;
  removeReference();
  try {
    let url;
    if (filePath.toLowerCase().endsWith('.blend')) {
      url = await window.electronAPI.convertToGlb(filePath);
    } else {
      url = await window.electronAPI.getFileUrl(filePath);
    }
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
    referenceModel = gltf.scene;
    referenceModel.traverse((c) => {
      if (c.isMesh) {
        c.material = c.material.clone();
        c.material.transparent = true;
        c.material.opacity = 0.35;
        c.material.depthWrite = false;
      }
    });
    referenceModel.position.set(2, 0, 0);
    scene.add(referenceModel);
  } catch (e) {
    console.error(e);
  }
}

async function loadSelectedReference() {
  const sel = document.getElementById('ref-file-select');
  if (!sel || !sel.value) return;
  removeReference();
  try {
    const url = await window.electronAPI.getFileUrl(sel.value);
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
    referenceModel = gltf.scene;
    referenceModel.traverse((c) => {
      if (c.isMesh) {
        c.material = c.material.clone();
        c.material.transparent = true;
        c.material.opacity = 0.35;
        c.material.depthWrite = false;
      }
    });
    referenceModel.position.set(2, 0, 0);
    scene.add(referenceModel);
  } catch (e) {
    console.error(e);
  }
}

function removeReference() {
  if (referenceModel) {
    scene.remove(referenceModel);
    referenceModel.traverse((c) => {
      if (c.isMesh) { c.geometry?.dispose(); c.material?.dispose(); }
    });
    referenceModel = null;
  }
}

async function checkBlenderOnStartup() {
  const status = await window.electronAPI.checkBlender();
  if (!status.found) {
    const welcomeEl = document.getElementById('welcome');
    welcomeEl.innerHTML =
      `<h2 style="color:#f87171;">Blender not found</h2>` +
      `<p style="margin-top:8px;max-width:400px;line-height:1.6;">` +
      `This application requires Blender. You can either:<br><br>` +
      `<strong>Option 1:</strong> Download from <a href="#" id="dl-link" style="color:#60a5fa;">blender.org/download</a><br>` +
      `<strong>Option 2:</strong> Click below to locate your existing Blender installation manually.` +
      `</p>` +
      `<button id="locate-blender-btn" class="btn" style="margin-top:12px;">Locate Blender</button>`;

    document.getElementById('dl-link').addEventListener('click', (e) => {
      e.preventDefault();
      window.electronAPI.openExternal('https://www.blender.org/download/');
    });
    document.getElementById('locate-blender-btn').addEventListener('click', async () => {
      const result = await window.electronAPI.locateBlender();
      if (result && result.found) {
        checkBlenderOnStartup();
      }
    });
  }
}

initThree();
checkBlenderOnStartup();

// Theme toggle
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('theme', theme);
  if (scene) {
    scene.background = new THREE.Color(theme === 'light' ? 0xf2f2f5 : 0x1a1a2e);
  }
  themeBtn.innerHTML = theme === 'light' ? '&#9790;' : '&#9788;';
}

const savedTheme = localStorage.getItem('theme') || 'dark';
applyTheme(savedTheme);

themeBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});
