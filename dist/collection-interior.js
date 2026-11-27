import * as T from './three.js';
import { RoundedBoxGeometry } from './layout-assets/RoundedBoxGeometry.js';

export function collectionInterior({ mesh, box, cylinder, turned, surface, sample, own, addBook }) {
  function soft(p, w, h, d, r, x, y, z, mat) {
    return mesh(
      p,
      new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w * 0.46, h * 0.46, d * 0.46)),
      mat,
      x,
      y,
      z,
    );
  }
  function pillow(p, x, y, z, w, h, colour, tilt) {
    const mat = surface(colour, 'linen');
    const g = new T.SphereGeometry(1, 36, 28),
      v = g.attributes.position;
    const warp = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.34);
    for (let i = 0; i < v.count; i++) {
      const ax = v.getX(i),
        ay = v.getY(i),
        az = v.getZ(i);
      const tuck = 1 - 0.08 * Math.cos(ay * 11 + ax * 14) * Math.abs(ax * ay);
      v.setXYZ(i, (warp(ax) * w) / 2, (warp(ay) * h) / 2, warp(az) * 0.115 * tuck);
    }
    g.computeVertexNormals();
    const obj = mesh(p, g, mat, x, y, z);
    obj.rotation.set(-0.18, tilt * 0.45, tilt);
    return obj;
  }
  function sofa(p, pal, sectional = false) {
    const fabric = surface(pal.fabric, 'linen'),
      w = sectional ? 3.38 : 2.72,
      front = sectional ? -0.29 : 0;
    soft(p, w - 0.12, 0.2, 0.87, 0.09, 0, 0.19, front, fabric);
    soft(p, w - 0.08, 0.55, 0.22, 0.1, 0, 0.48, front - 0.4, fabric);
    for (const side of [-1, 1])
      soft(p, 0.22, 0.48, 0.97, 0.1, side * (w / 2 - 0.12), 0.39, front, fabric);
    const seat = (w - 0.45) / 3;
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * seat,
        chaise = sectional && i === 0;
      soft(
        p,
        seat - 0.012,
        chaise ? 0.31 : 0.24,
        chaise ? 1.44 : 0.72,
        0.105,
        x,
        chaise ? 0.28 : 0.32,
        front + (chaise ? 0.4 : 0.055),
        fabric,
      );
      const back = soft(p, seat - 0.025, 0.4, 0.2, 0.09, x, 0.585, front - 0.265, fabric);
      back.rotation.x = -0.12;
    }
    pillow(p, -w * 0.31, 0.55, front - 0.12, 0.42, 0.43, '#77634c', -0.2);
    pillow(p, w * 0.31, 0.56, front - 0.12, 0.44, 0.46, sectional ? '#b09356' : '#a38e70', 0.15);
  }
  function bed(p, pal) {
    const linen = surface(pal.fabric, 'linen'),
      oak = surface('#80634b', 'wood');
    soft(p, 1.98, 0.31, 2.12, 0.06, 0, 0.24, 0.02, oak);
    soft(p, 2.04, 1.15, 0.13, 0.065, 0, 0.61, -1.055, surface('#bfb3a2', 'linen'));
    soft(p, 1.99, 0.24, 2.1, 0.105, 0, 0.47, 0.01, linen);
    // Rounded folds along three hanging edges of the bedspread.
    const g = new T.PlaneGeometry(2.4, 2.1, 68, 64),
      v = g.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const u = v.getX(i),
        t = -v.getY(i),
        edge = Math.max(0, Math.abs(u) - 0.9),
        end = Math.max(0, t - 0.81);
      const fold =
        0.018 * Math.sin(16 * u + 3 * Math.sin(4 * t)) + 0.012 * Math.sin(28 * t + 5 * u);
      v.setXYZ(
        i,
        Math.sign(u) * Math.min(Math.abs(u), 0.93 + edge * 0.38),
        0.635 + fold - 1.12 * edge - 1.3 * end,
        t + 0.03 - end * 0.52,
      );
    }
    g.computeVertexNormals();
    linen.side = T.DoubleSide;
    mesh(p, g, linen);
    for (const sign of [-1, 1]) {
      const c = pillow(p, sign * 0.48, 0.76, -0.73, 0.86, 0.54, '#e3d9c9', sign * 0.045);
      c.rotation.x = -0.44;
      pillow(p, sign * 0.34, 0.73, -0.48, 0.4, 0.4, sign > 0 ? '#44485a' : '#a49380', sign * 0.06);
    }
  }
  function bench(p, pal) {
    const wood = surface('#8a5e3d', 'wood');
    box(p, 1.47, 0.1, 0.46, 0, 0.34, 0, wood, 0.6);
    soft(p, 1.47, 0.12, 0.46, 0.05, 0, 0.44, 0, surface(pal.accent, 'linen'));
    for (const x of [-0.67, 0.67])
      for (const z of [-0.18, 0.18]) cylinder(p, 0.023, 0.018, 0.32, x, 0.16, z, wood);
  }
  function slab(p, pal) {
    const stone = surface(pal.accent);
    stone.map = sample('marble.jpg');
    stone.roughness = 0.36;
    soft(p, 1.52, 0.32, 0.83, 0.012, 0, 0.22, 0, stone);
    box(p, 1.23, 0.07, 0.64, 0, 0.04, 0, surface('#635447'));
    addBook(p, -0.34, 0.38, 0.06, 0.39, 0.039, 0.27, '#d7c9b4', 0.03);
    addBook(p, -0.32, 0.42, 0.064, 0.35, 0.032, 0.245, '#bcb29f', 0.07);
    turned(
      p,
      [
        [0.002, 0],
        [0.09, 0],
        [0.127, 0.075],
        [0.12, 0.081],
        [0.08, 0.025],
        [0.002, 0.024],
      ],
      -0.32,
      0.452,
      0.06,
      surface('#4b392a'),
    );
    const pot = surface('#8f7354', 'plaster');
    turned(
      p,
      [
        [0.001, 0],
        [0.075, 0],
        [0.13, 0.106],
        [0.126, 0.17],
        [0.062, 0.231],
        [0.047, 0.24],
      ],
      0.36,
      0.38,
      -0.1,
      pot,
    );
    for (let i = 0; i < 5; i++) {
      const twig = cylinder(
        p,
        0.003,
        0.006,
        0.38 + i * 0.024,
        0.36 + i * 0.012,
        0.77,
        -0.1,
        surface('#5c5238'),
      );
      twig.rotation.z = (i - 2) * 0.18;
      for (let j = 0; j < 5; j++) {
        const leaf = mesh(
          p,
          new T.SphereGeometry(1, 8, 6),
          surface(j % 2 ? '#7d8057' : '#5a6845'),
          0.36 + (2 - i) * (0.022 + j * 0.011),
          0.74 + j * 0.046,
          -0.1 + Math.sin(i + j) * 0.044,
        );
        leaf.scale.set(0.013, 0.034, 0.008);
        leaf.rotation.z = j % 2 ? -0.8 : 0.8;
      }
    }
  }
  function nightstand(p, pal) {
    const timber = surface('#b88759', 'wood');
    soft(p, 0.54, 0.41, 0.42, 0.012, 0, 0.3, 0, timber);
    for (const x of [-0.21, 0.21])
      for (const z of [-0.14, 0.14]) cylinder(p, 0.023, 0.018, 0.12, x, 0.06, z, timber);
    const metal = surface('#a68b61');
    cylinder(p, 0.082, 0.092, 0.029, 0, 0.522, 0, metal);
    cylinder(p, 0.009, 0.012, 0.31, 0, 0.69, 0, metal);
    const glow = surface('#edddb6', 'linen');
    glow.emissive.set('#d0a568');
    glow.emissiveIntensity = 0.25;
    cylinder(p, 0.11, 0.15, 0.23, 0, 0.89, 0, glow);
  }
  function picture(p, image, w, h, x, y, z) {
    const mat = surface('#ffffff', null, 0.82);
    mat.map = sample(image);
    mat.emissiveMap = mat.map;
    mat.emissive.set('#ffffff');
    mat.emissiveIntensity = 0.13;
    return mesh(p, new T.PlaneGeometry(w, h), mat, x, y, z);
  }
  function decorate(p, w, d, pal, style) {
    const z = -d / 2 + 0.105;
    if (style === 'walnut') {
      const wood = surface(pal.wall, 'wood'),
        panel = surface('#483121', 'wood');
      const sw = w * 0.49,
        sh = 1.75,
        sx = -w * 0.15,
        sy = 1.76;
      box(p, sw + 0.12, sh + 0.12, 0.1, sx, sy, z, panel);
      picture(p, 'walnut-shelves.jpg', sw, sh, sx, sy, z + 0.056);
      for (let i = 0; i < 4; i++) {
        const y = sy - sh / 2 + (i * sh) / 3;
        box(p, sw + 0.08, 0.034, 0.18, sx, y, z + 0.08, wood);
        if (i) {
          const light = own(
            new T.MeshStandardMaterial({
              color: '#f1c89a',
              emissive: '#ffdba2',
              emissiveIntensity: 1.65,
            }),
          );
          box(p, sw - 0.05, 0.009, 0.025, sx, y - 0.022, z + 0.12, light);
        }
      }
      for (const side of [-1, 1])
        box(p, 0.05, sh + 0.15, 0.18, sx + side * (sw / 2 + 0.018), sy, z + 0.08, wood);
      return;
    }
    if (style === 'courtyard') {
      const kitchen = picture(p, 'courtyard-kitchen.jpg', w * 0.72, 2.45, -0.12, 1.23, z);
      box(p, w * 0.39, 0.83, 0.52, 0.3, 0.415, z + 0.4, surface('#d4cfc6', 'plaster'));
      box(p, w * 0.41, 0.058, 0.59, 0.3, 0.862, z + 0.41, surface('#e7e1d7'));
      for (const x of [-0.67, 0.1, 0.87]) {
        cylinder(p, 0.12, 0.14, 0.045, x, 0.64, z + 0.9, surface('#bda481', 'wood'));
        for (const s of [-1, 1])
          box(p, 0.026, 0.6, 0.028, x + s * 0.09, 0.3, z + 0.9, surface('#66554a'));
      }
      return;
    }
    if (style === 'salon') {
      const mould = surface(pal.wall, 'plaster');
      for (const x of [-w * 0.32, w * 0.32]) {
        for (const y of [0.62, 2.33]) box(p, w * 0.21, 0.045, 0.06, x, y, z, mould);
        for (const s of [-1, 1]) box(p, 0.045, 1.75, 0.06, x + s * w * 0.105, 1.48, z, mould);
      }
      const ring = mesh(
        p,
        new T.CylinderGeometry(0.47, 0.47, 0.035, 64),
        surface('#99835b'),
        0,
        1.74,
        z + 0.04,
      );
      ring.rotation.x = Math.PI / 2;
      const glass = own(
        new T.MeshStandardMaterial({ color: '#c3c7bc', metalness: 1, roughness: 0.07 }),
      );
      const mirror = mesh(p, new T.CircleGeometry(0.445, 64), glass, 0, 1.74, z + 0.064);
      return;
    }
    const bedroom = style === 'bedroom',
      aw = bedroom ? 2.16 : 1.87,
      ah = bedroom ? 1.08 : 1.64;
    const x = bedroom ? 0.48 : 0,
      y = bedroom ? 1.88 : 1.78;
    if (!bedroom) box(p, aw + 0.035, ah + 0.035, 0.05, x, y, z, surface('#4d433b', 'wood'));
    picture(p, bedroom ? 'suite-art.jpg' : 'gallery-prints.jpg', aw, ah, x, y, z + 0.033);
  }
  return { sofa, bed, bench, slab, nightstand, decorate, soft };
}
