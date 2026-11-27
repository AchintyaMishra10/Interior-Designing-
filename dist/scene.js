import * as T from './three.js';
import { GLTFLoader } from './layout-assets/GLTFLoader.js';
import { RGBELoader } from './layout-assets/RGBELoader.js';

import { layouts } from './layouts.js';
import { collectionInterior } from './collection-interior.js';

const asset = (name) => new URL('./layout-assets/' + name, import.meta.url).href;
const initialCamera = { angle: 0.14, lift: 0.11 };
const dimensions = { sofa: [2.68, 1.08], chair: [0.98, 0.89], plant: [0.78, 0.78] };

export function createScene(viewport, { onReady, onRefinement } = {}) {
  const manager = new T.LoadingManager();
  let missingAsset = false,
    assetsReady = false;
  manager.onError = () => {
    missingAsset = true;
  };
  manager.onLoad = () => {
    assetsReady = true;
    queueDraw();
    onReady?.(missingAsset);
  };
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  viewport.append(renderer.domElement);

  const scene = new T.Scene();
  scene.background = new T.Color('#dfd8cb');
  scene.add(new T.HemisphereLight(0xfff5e5, 0xa89681, 0.68));
  const sun = new T.DirectionalLight(0xffeed3, 3.3);
  sun.position.set(-7, 4.5, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -6, near: 0.3, far: 32 });
  sun.shadow.bias = -0.00028;
  sun.shadow.normalBias = 0.005;
  scene.add(sun);
  const fill = new T.DirectionalLight(0xfff9ed, 0.87);
  fill.position.set(1, 3.6, 6);
  scene.add(fill);

  const world = new T.Group();
  scene.add(world);
  const camera = new T.PerspectiveCamera(54, 1, 0.035, 100);
  const overhead = new T.OrthographicCamera(-5, 5, 5, -5, 0.05, 100);
  overhead.up.set(0, 0, -1);
  const caster = new T.Raycaster(),
    cursor = new T.Vector2();
  const floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const samples = new Map(),
    models = new Map(),
    objects = new Map();
  const allocatedMaterials = new Set(),
    allocatedGeometry = new Set();
  const loader = new T.TextureLoader(manager);
  let state,
    view = '3d',
    angle = initialCamera.angle,
    lift = initialCamera.lift,
    zoom = 1;
  let active, outline, walls, section, walkPose, currentRoom;
  let tracer,
    traceFrame,
    traceGeneration = 0,
    traceModule,
    traceFailed = false,
    refining = false;
  let geometryRevision = 0,
    lastTraceKey = '',
    displayed = true;
  let shell,
    shellKey = '',
    shadowView = '',
    outlineDirty = false;
  const pendingModels = new Set();
  const compact = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  const pixelBudget = compact ? 800000 : 1400000;
  let viewportWidth = 1,
    viewportHeight = 1,
    pixelRatio = 1;
  const roomDetails = collectionInterior({
    mesh,
    box,
    cylinder: (...args) => cylinder(...args),
    turned,
    surface,
    sample,
    own,
    addBook,
  });
  let frame = null;
  function cancelRefinement() {
    if (!refining) return;
    refining = false;
    traceGeneration++;
    cancelAnimationFrame(traceFrame);
    onRefinement?.(false);
  }
  function queueDraw() {
    cancelRefinement();
    if (!displayed || !state || document.hidden || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      drawNow();
    });
  }
  function changedGeometry() {
    geometryRevision++;
    renderer.shadowMap.needsUpdate = true;
    outlineDirty = true;
  }
  new RGBELoader(manager).load(asset('daylight.hdr'), (hdr) => {
    hdr.mapping = T.EquirectangularReflectionMapping;
    scene.environment = hdr;
    queueDraw();
  });

  function sample(file, isColor = true) {
    if (samples.has(file)) return samples.get(file);
    const tex = loader.load(asset(file), queueDraw);
    tex.name = file;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (isColor) tex.colorSpace = T.SRGBColorSpace;
    samples.set(file, tex);
    return tex;
  }
  function own(mat) {
    allocatedMaterials.add(mat);
    return mat;
  }
  function surface(color, scan, roughness = 0.78) {
    const mat = own(new T.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.68 }));
    if (scan) {
      mat.map = sample(scan + '-color.jpg');
      mat.normalMap = sample(scan + '-normal.jpg', false);
      mat.normalScale.setScalar(scan === 'plaster' ? 0.18 : 0.32);
    }
    return mat;
  }
  function mesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
    allocatedGeometry.add(geometry);
    const obj = new T.Mesh(geometry, mat);
    obj.position.set(x, y, z);
    obj.castShadow = obj.receiveShadow = true;
    parent.add(obj);
    return obj;
  }
  function box(parent, w, h, d, x, y, z, mat, tileSize = 1) {
    const geo = new T.BoxGeometry(w, h, d);
    const { position, normal, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const top = Math.abs(normal.getY(i)) > 0.5;
      const side = Math.abs(normal.getX(i)) > 0.5;
      const u = side ? position.getZ(i) : position.getX(i);
      const v = top ? position.getZ(i) : position.getY(i);
      uv.setXY(i, u / tileSize, v / tileSize);
    }
    return mesh(parent, geo, mat, x, y, z);
  }
  const cylinder = (p, rt, rb, h, x, y, z, mat) =>
    mesh(p, new T.CylinderGeometry(rt, rb, h, 60), mat, x, y, z);

  function turned(parent, profile, x, y, z, material) {
    const geometry = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      64,
    );
    return mesh(parent, geometry, material, x, y, z);
  }
  function addModel(kind, group) {
    const source = models.get(kind);
    if (!source) {
      loadModel(kind);
      return;
    }
    const model = source.clone(true);
    model.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = child.receiveShadow = true;
      const mat = child.material;
      if (kind !== 'plant' && mat.name.toLowerCase().includes('fabric')) {
        child.material = own(mat.clone());
        child.material.color.set(
          kind === 'sofa'
            ? state.palette.fabric
            : state.roomId === 'olive-salon'
              ? state.palette.accent
              : state.roomId === 'sunlit-gallery'
                ? '#e4dbcd'
                : '#91836d',
        );
        if (child.material.sheenColor) child.material.sheenColor.copy(child.material.color);
        child.material.roughness = 0.82;
      }
    });
    group.add(model);
  }
  const modelLoader = new GLTFLoader(manager);
  function loadModel(kind) {
    if (pendingModels.has(kind)) return;
    pendingModels.add(kind);
    assetsReady = false;
    modelLoader.load(asset(kind + '.glb'), ({ scene: model }) => {
      const bounds = new T.Box3().setFromObject(model),
        size = bounds.getSize(new T.Vector3());
      const [width, depth] = dimensions[kind];
      model.scale.setScalar(Math.min(width / size.x, depth / size.z));
      bounds.setFromObject(model);
      const centre = bounds.getCenter(new T.Vector3());
      model.position.set(-centre.x, -bounds.min.y, -centre.z);
      models.set(kind, model);
      for (const item of state.items) {
        if (
          item.kind === kind &&
          !(kind === 'sofa' && state.roomId === 'walnut-house') &&
          objects.has(item.id)
        )
          addModel(kind, objects.get(item.id));
      }
      changedGeometry();
      queueDraw();
    });
  }

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 96;
  const shadowContext = shadowCanvas.getContext('2d');
  const feather = shadowContext.createRadialGradient(48, 48, 0, 48, 48, 48);
  feather.addColorStop(0, 'rgba(47,37,29,.48)');
  feather.addColorStop(0.53, 'rgba(47,37,29,.26)');
  feather.addColorStop(1, 'rgba(47,37,29,0)');
  shadowContext.fillStyle = feather;
  shadowContext.fillRect(0, 0, 96, 96);
  const shadowTexture = new T.CanvasTexture(shadowCanvas);
  const contactSizes = {
    sofa: [3.15, 1.47],
    chair: [1.4, 1.16],
    table: [1.28, 1.05],
    lamp: [0.6, 0.6],
    plant: [0.8, 0.8],
    cabinet: [1.65, 0.7],
  };
  function contact(parent, kind) {
    if (!contactSizes[kind]) return;
    const mat = own(
      new T.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }),
    );
    const stamp = mesh(parent, new T.PlaneGeometry(...contactSizes[kind]), mat, 0, 0.029, 0);
    stamp.rotation.x = -Math.PI / 2;
    stamp.castShadow = stamp.receiveShadow = false;
    stamp.userData.contact = true;
  }
  function addBook(parent, x, y, z, w, h, d, cover, rotation) {
    const stack = new T.Group();
    parent.add(stack);
    stack.position.set(x, y, z);
    stack.rotation.y = rotation;
    box(stack, w, h, d, 0, h / 2, 0, surface('#ded6be'));
    const cloth = surface(cover, 'linen');
    for (const level of [0.002, h])
      box(stack, w + 0.008, 0.003, d + 0.008, 0, level, 0, cloth, 0.22);
  }
  function table(parent) {
    const walnut = surface('#7f5740', 'wood', 0.42);
    const top = turned(
      parent,
      [
        [0.001, 0],
        [0.515, 0],
        [0.54, 0.009],
        [0.551, 0.024],
        [0.547, 0.042],
        [0.528, 0.05],
        [0.001, 0.05],
      ],
      0,
      0.325,
      0,
      walnut,
    );
    top.scale.z = 0.82;
    for (const [x, z] of [
      [-0.25, 0.15],
      [0.26, 0.13],
      [0, -0.22],
    ])
      cylinder(parent, 0.099, 0.117, 0.333, x, 0.167, z, walnut);
    addBook(parent, -0.16, 0.378, 0.081, 0.28, 0.031, 0.2, '#59594f', -0.14);
    addBook(parent, -0.16, 0.412, 0.06, 0.238, 0.018, 0.17, '#c2ac8a', 0.035);
    const bowl = surface('#54473d', null, 0.31);
    turned(
      parent,
      [
        [0.001, 0.003],
        [0.058, 0.003],
        [0.098, 0.02],
        [0.123, 0.057],
        [0.126, 0.069],
        [0.118, 0.071],
        [0.105, 0.052],
        [0.069, 0.025],
        [0.001, 0.024],
      ],
      0.2,
      0.378,
      -0.05,
      bowl,
    );
  }
  function lamp(parent) {
    const stone = surface('#cdc3ab', null, 0.36);
    stone.map = sample('marble.jpg');
    const bronze = own(
      new T.MeshStandardMaterial({ color: '#80705a', roughness: 0.38, metalness: 0.82 }),
    );
    turned(
      parent,
      [
        [0.001, 0],
        [0.157, 0],
        [0.167, 0.012],
        [0.167, 0.103],
        [0.156, 0.118],
        [0.001, 0.118],
      ],
      0,
      0,
      0,
      stone,
    );
    cylinder(parent, 0.014, 0.018, 1.31, 0, 0.75, 0, bronze);
    const shade = surface('#f1e6d1', 'linen', 0.89);
    shade.side = T.DoubleSide;
    shade.emissive.set('#eebc79');
    shade.emissiveIntensity = 0.14;
    const geo = new T.CylinderGeometry(0.187, 0.299, 0.315, 100, 1, true);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const pos = geo.attributes.position,
        x = pos.getX(i),
        z = pos.getZ(i);
      const fold = 1 + 0.013 * Math.cos(50 * Math.atan2(z, x));
      pos.setXYZ(i, x * fold, pos.getY(i), z * fold);
    }
    geo.computeVertexNormals();
    mesh(parent, geo, shade, 0, 1.52, 0);
    const diffuser = surface('#f2debc');
    cylinder(parent, 0.278, 0.278, 0.009, 0, 1.368, 0, diffuser);
  }
  function sideboard(parent) {
    const wood = surface('#785137', 'wood', 0.55);
    const dark = surface('#413533', 'wood', 0.52);
    box(parent, 1.38, 0.55, 0.43, 0, 0.385, 0, wood, 0.72);
    for (const x of [-0.351, 0.351]) box(parent, 0.686, 0.52, 0.028, x, 0.381, 0.222, wood, 0.68);
    for (const x of [-0.057, 0.057]) box(parent, 0.014, 0.13, 0.026, x, 0.414, 0.245, dark);
    for (const x of [-0.57, 0.57])
      for (const z of [-0.16, 0.16]) cylinder(parent, 0.027, 0.019, 0.13, x, 0.065, z, dark);
    const ceramic = surface('#a5907a', null, 0.58);
    turned(
      parent,
      [
        [0.001, 0],
        [0.075, 0],
        [0.106, 0.08],
        [0.1, 0.14],
        [0.052, 0.201],
        [0.041, 0.229],
        [0.031, 0.229],
        [0.034, 0.2],
      ],
      0.37,
      0.662,
      -0.025,
      ceramic,
    );
    addBook(parent, -0.31, 0.662, 0.012, 0.3, 0.036, 0.2, '#67665b', 0.1);
  }
  function piece(item, appearance) {
    const group = new T.Group();
    group.userData.id = item.id;
    group.userData.kind = item.kind;
    group.userData.appearance = appearance;
    objects.set(item.id, group);
    world.add(group);
    contact(group, item.kind);
    switch (item.kind) {
      case 'sofa':
        if (state.roomId === 'walnut-house') roomDetails.sofa(group, state.palette);
        else addModel('sofa', group);
        break;
      case 'sectional':
        roomDetails.sofa(group, state.palette, true);
        break;
      case 'bed':
        roomDetails.bed(group, state.palette);
        break;
      case 'bench':
        roomDetails.bench(group, state.palette);
        break;
      case 'slab':
        roomDetails.slab(group, state.palette);
        break;
      case 'nightstand':
        roomDetails.nightstand(group, state.palette);
        break;
      case 'ottoman': {
        const mat = surface(state.palette.accent, 'linen');
        turned(
          group,
          [
            [0.001, 0.04],
            [0.33, 0.04],
            [0.395, 0.078],
            [0.41, 0.265],
            [0.386, 0.34],
            [0.32, 0.36],
            [0.001, 0.36],
          ],
          0,
          0,
          0,
          mat,
        );
        break;
      }
      case 'chair':
      case 'plant':
        addModel(item.kind, group);
        break;
      case 'table':
        table(group);
        break;
      case 'lamp':
        lamp(group);
        break;
      case 'cabinet':
        sideboard(group);
        break;
      case 'rug': {
        const weave = surface(state.palette.rug, 'linen');
        box(group, 3.52, 0.021, 2.46, 0, 0.012, 0, weave, 0.32).castShadow = false;
        const binding = surface('#aa9171', 'linen');
        for (const z of [-1.217, 1.217]) box(group, 3.51, 0.003, 0.015, 0, 0.023, z, binding, 0.18);
        break;
      }
    }
    move(item);
  }
  function move(item) {
    const object = objects.get(item.id);
    if (!object) return;
    const rotation = (item.rotation * Math.PI) / 180;
    if (
      object.position.x === item.x &&
      object.position.z === item.z &&
      object.rotation.y === rotation
    )
      return;
    changedGeometry();
    object.position.set(item.x, 0, item.z);
    object.rotation.y = rotation;
  }

  function curtain(parent, wallX, start, width) {
    const geo = new T.PlaneGeometry(width, 2.59, 48, 10);
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i),
        frequency = u * 8 * Math.PI * 2;
      const fold = Math.cos(frequency + 0.125 * Math.sin(v * 4 + u * 5));
      const x = wallX + 0.119 + 0.038 * fold + 0.011 * (1 - v) * Math.sin(u * 18);
      const y = 0.024 + 2.59 * v + 0.006 * (1 - v) * Math.sin(frequency);
      position.setXYZ(i, x, y, start + u * width * (1.02 - 0.05 * v));
      uv.setXY(i, u * 2, v * 7);
    }
    geo.computeVertexNormals();
    const linen = surface('#e1dacf', 'linen');
    linen.side = T.DoubleSide;
    const panel = mesh(parent, geo, linen);
    panel.castShadow = false;
  }
  function architecture(w, d, palette) {
    const def = layouts[state.roomId],
      style = def?.wall;
    const h = 2.72;
    const plaster = surface(
      style === 'courtyard' ? '#e5dfd4' : palette.wall,
      style === 'walnut' ? 'wood' : 'plaster',
    );
    const finish = surface('#e7dbcb', 'plaster');
    const walnut = surface('#6d5240', 'wood', 0.47);
    const floor = surface(palette.floor, 'floor', 0.55);
    const metal = surface('#514b43', null, 0.44);
    box(shell, w + 0.14, 0.14, d + 0.14, 0, -0.071, 0, floor, 2.45);
    const back = new T.Group(),
      left = new T.Group(),
      right = new T.Group(),
      ceiling = new T.Group();
    shell.add(back, left, right, ceiling);
    const entry = new T.Group();
    shell.add(entry);
    walls = { back, left, right, ceiling, entry };
    const door = 1.06,
      sideWidth = (w - door) / 2,
      entryZ = d / 2,
      doorHeight = 2.19;
    for (const side of [-1, 1]) {
      box(entry, sideWidth, h, 0.12, (side * (w + door)) / 4, h / 2, entryZ, plaster, 2);
      box(entry, 0.043, doorHeight, 0.16, (side * door) / 2, doorHeight / 2, entryZ, walnut);
      box(entry, 0.1, h, 2.2, side * 0.72, h / 2, entryZ + 1.1, finish, 2);
    }
    box(entry, door, h - doorHeight, 0.12, 0, (h + doorHeight) / 2, entryZ, plaster);
    box(entry, door + 0.06, 0.045, 0.16, 0, doorHeight, entryZ, walnut);
    box(entry, 1.5, 0.08, 2.2, 0, -0.042, entryZ + 1.1, floor, 2.45);
    box(entry, 1.5, h, 0.1, 0, h / 2, entryZ + 2.2, finish);
    box(entry, 1.5, 0.08, 2.2, 0, h + 0.04, entryZ + 1.1, finish);
    entry.visible = false;
    box(back, w + 0.14, h, 0.12, 0, h / 2, -d / 2, plaster, 2);
    box(back, w, 0.118, 0.04, 0, 0.059, -d / 2 + 0.075, finish, 1);
    box(
      right,
      0.12,
      h,
      d,
      w / 2,
      h / 2,
      0,
      style === 'courtyard' ? surface(palette.wall, 'wood') : plaster,
      2,
    );
    box(right, 0.04, 0.118, d, w / 2 - 0.076, 0.059, 0, finish, 1);
    const ceilingMesh = box(ceiling, w + 0.12, 0.065, d, 0, h + 0.033, 0, finish, 2);
    ceilingMesh.castShadow = false;
    // Window reveal, frame members and sill are modeled at architectural scale.
    const windowWidth = d * (style === 'walnut' || style === 'courtyard' ? 0.94 : 0.71),
      center = -d * 0.05,
      start = center - windowWidth / 2,
      end = center + windowWidth / 2;
    const wallX = -w / 2,
      sill = style === 'walnut' || style === 'courtyard' ? 0.035 : 0.23,
      head = 2.46;
    box(left, 0.12, sill, d, wallX, sill / 2, 0, plaster, 2);
    box(left, 0.12, h - head, d, wallX, (h + head) / 2, 0, plaster, 2);
    box(
      left,
      0.12,
      head - sill,
      start + d / 2,
      wallX,
      (head + sill) / 2,
      (start - d / 2) / 2,
      plaster,
      2,
    );
    box(
      left,
      0.12,
      head - sill,
      d / 2 - end,
      wallX,
      (head + sill) / 2,
      (end + d / 2) / 2,
      plaster,
      2,
    );
    for (const z of [start, start + windowWidth / 3, start + (2 * windowWidth) / 3, end])
      box(left, 0.09, head - sill, 0.034, wallX, (head + sill) / 2, z, metal);
    for (const y of [sill, head]) box(left, 0.09, 0.044, windowWidth, wallX, y, center, metal);
    box(left, 0.226, 0.052, windowWidth + 0.14, wallX, 0.22, center, walnut, 0.65);
    const outdoors = own(
      new T.MeshBasicMaterial({
        map: sample('woodland.jpg'),
        color: '#ecf1e2',
        side: T.DoubleSide,
        toneMapped: false,
      }),
    );
    const garden = mesh(
      left,
      new T.PlaneGeometry(windowWidth * 2.8, 4.7),
      outdoors,
      wallX - 0.9,
      1.75,
      center,
    );
    garden.rotation.y = Math.PI / 2;
    garden.castShadow = garden.receiveShadow = false;
    if (style !== 'walnut' && style !== 'courtyard') curtain(left, wallX, start - 0.32, 0.64);
    if (style !== 'walnut' && style !== 'courtyard') curtain(left, wallX, end - 0.24, 0.56);
    box(left, 0.04, 0.118, d, wallX + 0.076, 0.059, 0, finish, 1);

    if (def?.window === 'right') {
      left.rotation.y = Math.PI;
      right.rotation.y = Math.PI;
      walls.left = right;
      walls.right = left;
    }
    roomDetails.decorate(back, w, d, palette, style || 'gallery');
    section = new T.Group();
    shell.add(section);
    const edge = surface('#675e51', 'wood'),
      glass = surface('#bfd1ca');
    const side = def?.window === 'right' ? 1 : -1;
    box(section, w + 0.12, 0.19, 0.12, 0, 0.1, -d / 2, edge);
    box(section, 0.12, 0.19, d, (-side * w) / 2, 0.1, 0, edge);
    box(section, 0.07, 0.075, windowWidth, (side * w) / 2, 0.04, center, glass);
    for (const [lo, hi] of [
      [-d / 2, start],
      [end, d / 2],
    ])
      box(section, 0.12, 0.19, hi - lo, (side * w) / 2, 0.1, (lo + hi) / 2, edge);
    for (const x of [-1, 1])
      box(section, (w - 1.06) / 2, 0.19, 0.12, (x * (w + 1.06)) / 4, 0.1, d / 2, edge);
    section.visible = false;
  }
  function applyLighting(settings) {
    const warmth = settings.warmth || 0;
    const tint = new T.Color(warmth > 0 ? '#ffbb7a' : '#a7c6ff');
    sun.color.set('#fff1da').lerp(tint, Math.abs(warmth) * 0.86);
    fill.color.set('#fff9ed').lerp(tint, Math.abs(warmth) * 0.72);
    renderer.toneMappingExposure = 1.03 * 2 ** (settings.exposure || 0);
  }
  // Source GLB buffers and textures are shared. Dispose only resources created for this group.
  function release(group) {
    if (!group) return;
    group.removeFromParent();
    group.traverse((o) => {
      if (allocatedGeometry.delete(o.geometry)) o.geometry.dispose();
      if (allocatedMaterials.delete(o.material)) o.material.dispose();
    });
    changedGeometry();
  }
  function rebuild(next) {
    state = next;
    const def = layouts[state.roomId];
    if (currentRoom !== state.roomId) {
      angle = def?.angle ?? initialCamera.angle;
      lift = 0.075;
      zoom = 1;
      currentRoom = state.roomId;
    }
    const signature = [
      state.roomId,
      state.width,
      state.depth,
      state.palette.wall,
      state.palette.floor,
    ].join('|');
    if (signature !== shellKey) {
      release(shell);
      shell = new T.Group();
      world.add(shell);
      architecture(state.width, state.depth, state.palette);
      shellKey = signature;
      changedGeometry();
      sun.position.set(def?.window === 'right' ? 7 : -7, 5.5, 2.1);
      sun.intensity = def?.wall === 'walnut' ? 3.2 : 2.75;
    }
    applyLighting(state);
    const liveIds = new Set(state.items.map((item) => item.id));
    for (const [id, g] of objects) {
      if (liveIds.has(id)) continue;
      if (active === id) setActive(null);
      release(g);
      objects.delete(id);
    }
    for (const item of state.items) {
      const key = {
        sofa: 'fabric',
        sectional: 'fabric',
        bed: 'fabric',
        bench: 'accent',
        slab: 'accent',
        ottoman: 'accent',
        rug: 'rug',
        chair: state.roomId === 'olive-salon' ? 'accent' : '',
      }[item.kind];
      const appearance = [state.roomId, item.kind, state.palette[key]].join('|');
      const g = objects.get(item.id);
      if (g?.userData.appearance === appearance) {
        move(item);
        continue;
      }
      if (active === item.id) setActive(null);
      release(g);
      piece(item, appearance);
      changedGeometry();
    }
    queueDraw();
  }
  function setActive(id) {
    if (active === id) return;
    active = id;
    if (outline) {
      outline.removeFromParent();
      outline.geometry.dispose();
      outline.material.dispose();
      outline = null;
    }
    const object = objects.get(id);
    if (object) {
      outline = new T.BoxHelper(object, 0x965c35);
      world.add(outline);
      outlineDirty = true;
    }
    queueDraw();
  }
  function updateCamera() {
    const { width, depth } = state;
    const ratio = viewportWidth / viewportHeight;
    const distance = Math.max(depth * 0.81, width / (ratio * 1.17)) * zoom;
    camera.aspect = ratio;
    camera.updateProjectionMatrix();
    camera.position.set(
      Math.sin(angle) * Math.cos(lift) * distance,
      1.03 + Math.sin(lift) * distance,
      Math.cos(angle) * Math.cos(lift) * distance,
    );
    camera.lookAt(0, 1.03, 0);
    if (view === 'walk' && walkPose) {
      const p = walkPose;
      camera.position.set(p.x, p.y, p.z);
      camera.lookAt(
        p.x + Math.sin(p.yaw) * Math.cos(p.pitch),
        p.y + Math.sin(p.pitch),
        p.z + Math.cos(p.yaw) * Math.cos(p.pitch),
      );
    }
    const span = Math.max(depth + 0.8, (width + 0.8) / ratio) * zoom;
    Object.assign(overhead, {
      left: (-span * ratio) / 2,
      right: (span * ratio) / 2,
      top: span / 2,
      bottom: -span / 2,
    });
    overhead.position.set(0, 15, 0);
    overhead.lookAt(0, 0, 0);
    overhead.updateProjectionMatrix();
  }
  function drawNow() {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    if (!state || !walls || !displayed || document.hidden) return;
    updateCamera();
    const interior = view !== 'plan';
    section.visible = !interior;
    walls.entry.visible = view === 'walk';
    walls.back.visible = interior && camera.position.z > -state.depth / 2 + 0.03;
    walls.left.visible = interior && camera.position.x > -state.width / 2 + 0.03;
    walls.right.visible = interior && camera.position.x < state.width / 2 - 0.03;
    walls.ceiling.visible = interior && camera.position.y < 2.66;
    const visible = [
      walls.back.visible,
      walls.left.visible,
      walls.right.visible,
      walls.ceiling.visible,
      walls.entry.visible,
      section.visible,
    ].join('');
    if (visible !== shadowView) {
      renderer.shadowMap.needsUpdate = true;
      shadowView = visible;
    }
    if (outline && outlineDirty) {
      outline.update();
      outlineDirty = false;
    }
    renderer.render(scene, interior ? camera : overhead);
  }
  function canRefine() {
    return (
      assetsReady &&
      !traceFailed &&
      renderer.capabilities.isWebGL2 &&
      renderer.extensions.has('EXT_color_buffer_float')
    );
  }
  function refineStill() {
    if (refining) {
      cancelRefinement();
      queueDraw();
      return;
    }
    if (!canRefine() || !displayed || view !== '3d') return;
    drawNow();
    refining = true;
    onRefinement?.(true);
    finishLighting(++traceGeneration, camera);
  }
  async function finishLighting(generation, cam) {
    try {
      traceModule ??= import('./layout-assets/path-tracer.js');
      const { WebGLPathTracer } = await traceModule;
      if (generation !== traceGeneration || document.hidden) return;
      if (!tracer) {
        tracer = new WebGLPathTracer(renderer);
        tracer.bounces = 5;
        tracer.filterGlossyFactor = 0.45;
        tracer.renderScale = Math.min(1, 1160 / (viewport.clientWidth * renderer.getPixelRatio()));
        tracer.textureSize.set(512, 512);
        tracer.tiles.set(2, 2);
        tracer.minSamples = 8;
        tracer.fadeDuration = 700;
      }
      const key = [
        geometryRevision,
        state.exposure,
        state.warmth,
        view,
        walls.left.visible,
        walls.right.visible,
        walls.back.visible,
        walls.ceiling.visible,
      ].join('/');
      if (key !== lastTraceKey) {
        tracer.setScene(scene, cam);
        lastTraceKey = key;
      } else tracer.setCamera(cam);
      const step = () => {
        if (generation !== traceGeneration || document.hidden) return;
        try {
          tracer.renderSample();
          if (tracer.samples < 48) traceFrame = requestAnimationFrame(step);
          else cancelRefinement();
        } catch {
          traceFailed = true;
          cancelRefinement();
          renderer.render(scene, cam);
        }
      };
      step();
    } catch {
      traceFailed = true;
      cancelRefinement();
    }
  }
  function resize() {
    const w = viewport.clientWidth,
      h = viewport.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(pixelBudget / (w * h)));
    if (w === viewportWidth && h === viewportHeight && ratio === pixelRatio) return;
    viewportWidth = w;
    viewportHeight = h;
    if (ratio !== pixelRatio) {
      renderer.setPixelRatio(ratio);
      pixelRatio = ratio;
    }
    renderer.setSize(w, h, false);
    queueDraw();
  }
  resize();
  new ResizeObserver(resize).observe(viewport);
  document.addEventListener?.('visibilitychange', () => {
    if (document.hidden) cancelRefinement();
    else queueDraw();
  });
  function ray(event) {
    const bounds = renderer.domElement.getBoundingClientRect();
    cursor.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((event.clientY - bounds.top) / bounds.height) * 2,
    );
    updateCamera();
    camera.updateMatrixWorld();
    overhead.updateMatrixWorld();
    world.updateMatrixWorld(true);
    caster.setFromCamera(cursor, view === '3d' ? camera : overhead);
  }
  return {
    rebuild,
    move,
    draw: queueDraw,
    flush() {
      if (frame !== null) drawNow();
    },
    canRefine,
    refineStill,
    setActive,
    canvas: renderer.domElement,
    setWalkPose(pose) {
      walkPose = pose;
      queueDraw();
    },
    setLighting(settings) {
      applyLighting(settings);
      geometryRevision++;
      queueDraw();
    },
    setDisplayed(enabled) {
      if (displayed === enabled) return;
      displayed = enabled;
      if (!enabled) {
        cancelRefinement();
        if (frame !== null) {
          cancelAnimationFrame(frame);
          frame = null;
        }
      } else {
        resize();
        queueDraw();
      }
    },
    reset() {
      angle = layouts[state?.roomId]?.angle ?? initialCamera.angle;
      lift = layouts[state?.roomId] ? 0.075 : initialCamera.lift;
      zoom = 1;
      queueDraw();
    },
    setView(next) {
      if (view === next) return;
      view = next;
      zoom = 1;
      queueDraw();
    },
    orbit(dx, dy) {
      angle -= dx * 0.007;
      lift = T.MathUtils.clamp(lift + dy * 0.005, -0.09, 1.36);
      queueDraw();
    },
    zoom(dy) {
      zoom = T.MathUtils.clamp(zoom * Math.exp(dy * 0.001), 0.61, 2.25);
      queueDraw();
    },
    point(event) {
      ray(event);
      return caster.ray.intersectPlane(floorPlane, new T.Vector3());
    },
    pick(event) {
      ray(event);
      const hits = caster.intersectObjects([...objects.values()], true);
      let target = hits.find((hit) => !hit.object.userData.contact)?.object;
      while (target && !target.userData.id) target = target.parent;
      return target?.userData.id;
    },
  };
}
