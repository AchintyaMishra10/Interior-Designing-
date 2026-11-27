import { catalogue, layouts } from './layouts.js';
const CACHE = 'layout-assets/renders/';
const spriteBase = {
  sofa: 'sunlit-gallery',
  chair: 'sunlit-gallery',
  table: 'sunlit-gallery',
  plant: 'sunlit-gallery',
  rug: 'sunlit-gallery',
  cabinet: 'sunlit-gallery',
  lamp: 'olive-salon',
  slab: 'walnut-house',
  bed: 'linen-suite',
  sectional: 'courtyard-house',
  bench: 'linen-suite',
  nightstand: 'linen-suite',
  ottoman: 'olive-salon',
};
const spans = {
  sofa: 2.72,
  sectional: 3.38,
  bed: 2.23,
  bench: 1.52,
  slab: 1.52,
  chair: 1.08,
  table: 1.12,
  rug: 3.55,
  lamp: 0.64,
  plant: 0.78,
  cabinet: 1.44,
  nightstand: 0.55,
  ottoman: 0.82,
};
function rgb(s) {
  return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
}
export function createFloorPlan(canvas, { inset = false } = {}) {
  const ctx = canvas.getContext('2d'),
    images = new Map(),
    tints = new Map();
  let state,
    selected,
    scale = 1,
    cx = 0,
    cz = 0,
    zoom = 1,
    route,
    showRoute = false,
    walkPose;
  let backdrop,
    dirty = true;
  function invalidate() {
    dirty = true;
    draw();
  }
  function drawPose(ratio) {
    if (!walkPose) return;
    ctx.save();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.translate(cx, cz);
    ctx.scale(scale, scale);
    ctx.translate(walkPose.x, walkPose.z);
    ctx.rotate(-walkPose.yaw);
    ctx.fillStyle = '#b86d29a8';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 0.7, Math.PI * 0.33, Math.PI * 0.67);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#543f2f';
    ctx.beginPath();
    ctx.arc(0, 0, inset ? 0.13 : 0.09, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
  function asset(src) {
    if (images.has(src)) return images.get(src);
    const img = new Image();
    images.set(src, img);
    img.onload = invalidate;
    img.src = src;
    return img;
  }
  function ready(img) {
    return img.complete && img.naturalWidth;
  }
  function shaded(img, current, base) {
    if (!current || !base || current === base) return img;
    const key = img.src + current + base;
    if (tints.has(key)) return tints.get(key);
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const pen = c.getContext('2d');
    pen.drawImage(img, 0, 0);
    const data = pen.getImageData(0, 0, c.width, c.height),
      d = data.data,
      src = rgb(base),
      dst = rgb(current);
    const curves = src.map((base, ch) => {
      const a = Math.max(0.012, Math.min(0.988, base)),
        b = Math.max(0.012, Math.min(0.988, dst[ch]));
      const r = (b * (1 - a)) / (a * (1 - b));
      return Uint8ClampedArray.from({ length: 256 }, (_, v) => (v * r) / (1 + ((r - 1) * v) / 255));
    });
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = curves[ch][d[i + ch]];
    }
    pen.putImageData(data, 0, 0);
    if (tints.size >= 18) tints.delete(tints.keys().next().value);
    tints.set(key, c);
    return c;
  }
  function renderItem(item) {
    const { kind } = item,
      def = layouts[state.roomId] || layouts['sunlit-gallery'];
    const original = def.pieces.some((p) => p[0] === kind) ? state.roomId : spriteBase[kind];
    const room = layouts[original] || layouts[spriteBase[kind]];
    const path = CACHE + (layouts[original] ? original : spriteBase[kind]) + '-' + kind + '.webp',
      img = asset(path);
    if (!ready(img)) return;
    const target = {
      rug: 'rug',
      sofa: 'fabric',
      sectional: 'fabric',
      bed: 'fabric',
      slab: 'accent',
      bench: 'accent',
      ottoman: 'accent',
      chair: state.roomId === 'olive-salon' ? 'accent' : null,
    }[kind];
    const chairFabric = (id, palette) =>
      id === 'olive-salon' ? palette.accent : id === 'sunlit-gallery' ? '#e4dbcd' : '#91836d';
    const sprite =
      kind === 'chair'
        ? shaded(img, chairFabric(state.roomId, state.palette), chairFabric(original, room.palette))
        : shaded(img, state.palette[target], room.palette[target]);
    const side = spans[kind] * 1.2;
    ctx.save();
    ctx.translate(item.x, item.z);
    ctx.rotate((-item.rotation * Math.PI) / 180);
    ctx.shadowColor = kind === 'rug' ? '#35251328' : '#2f211a5c';
    ctx.shadowBlur = (kind === 'rug' ? 0.025 : 0.075) * scale;
    ctx.shadowOffsetX = -0.035 * scale;
    ctx.shadowOffsetY = 0.05 * scale;
    ctx.drawImage(sprite, -side / 2, -side / 2, side, side);
    ctx.shadowColor = 'transparent';
    if (selected === item.id) {
      const [w, d] = catalogue[kind].size;
      ctx.strokeStyle = '#8b5838';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([5 / scale, 3 / scale]);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
    }
    ctx.restore();
  }
  function draw() {
    if (!state || !canvas.clientWidth || !canvas.clientHeight) return;
    const { width: w, depth: d } = state,
      W = canvas.clientWidth,
      H = canvas.clientHeight,
      ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      dirty = true;
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    }
    if (!dirty && backdrop) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdrop, 0, 0);
      drawPose(ratio);
      return;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#ece8de';
    ctx.fillRect(0, 0, W, H);
    scale = Math.max(1, Math.min((W - (inset ? 16 : 65)) / w, (H - (inset ? 14 : 100)) / d)) * zoom;
    cx = W / 2;
    cz = H / 2 + (inset ? 0 : 5);
    const x0 = -w / 2,
      z0 = -d / 2,
      def = layouts[state.roomId] || layouts['sunlit-gallery'];
    ctx.save();
    ctx.translate(cx, cz);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#483e34';
    ctx.shadowColor = '#51402c50';
    ctx.shadowBlur = 0.17 * scale;
    ctx.shadowOffsetY = 0.08 * scale;
    ctx.fillRect(x0 - 0.1, z0 - 0.1, w + 0.2, d + 0.2);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = state.palette.floor;
    ctx.fillRect(x0, z0, w, d);
    const plate = layouts[state.roomId] && asset(CACHE + state.roomId + '-floor.jpg');
    if (plate && ready(plate)) {
      ctx.drawImage(shaded(plate, state.palette.floor, def.palette.floor), x0, z0, w, d);
    } else {
      const wood = asset('layout-assets/floor-color.jpg');
      if (ready(wood)) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, z0, w, d);
        ctx.clip();
        const tile = shaded(wood, state.palette.floor, '#c1a88a');
        for (let z = z0; z < d / 2; z += 2.5)
          for (let x = x0; x < w / 2; x += 2.5) ctx.drawImage(tile, x, z, 2.5, 2.5);
        ctx.restore();
      }
    }
    const win = def.window === 'right' ? 1 : -1,
      windowSpan = d * (['walnut', 'courtyard'].includes(def.wall) ? 0.94 : 0.71);
    const windowCenter = win * d * 0.05,
      windowStart = Math.max(-d / 2, windowCenter - windowSpan / 2),
      windowEnd = Math.min(d / 2, windowCenter + windowSpan / 2);
    ctx.fillStyle = '#d2e5e1';
    ctx.fillRect(
      (win * w) / 2 - (win === 1 ? 0 : 0.085),
      windowStart,
      0.085,
      windowEnd - windowStart,
    );
    ctx.strokeStyle = '#665e53';
    ctx.lineWidth = 0.014;
    for (let i = 0; i <= 3; i++) {
      const z = windowStart + ((windowEnd - windowStart) * i) / 3;
      ctx.beginPath();
      ctx.moveTo((win * w) / 2, z);
      ctx.lineTo(win * (w / 2 + 0.09), z);
      ctx.stroke();
    }
    ctx.fillStyle = '#e5dece';
    ctx.fillRect(-0.48, d / 2 - 0.014, 0.96, 0.13);
    ctx.strokeStyle = '#a09582';
    ctx.lineWidth = 0.011;
    ctx.beginPath();
    ctx.moveTo(-0.48, d / 2);
    ctx.lineTo(-0.48, d / 2 - 0.96);
    ctx.arc(-0.48, d / 2, 0.96, -Math.PI / 2, 0);
    ctx.stroke();
    const ordered = [...state.items].sort((a, b) => (a.kind !== 'rug') - (b.kind !== 'rug'));
    ordered.forEach(renderItem);
    if (showRoute && route) {
      ctx.strokeStyle = '#734d32';
      ctx.lineWidth = 0.028;
      ctx.setLineDash([0.078, 0.055]);
      ctx.beginPath();
      for (let i = 0; i <= 70; i++) {
        const p = route.sample(i / 70);
        if (i) ctx.lineTo(p.x, p.z);
        else ctx.moveTo(p.x, p.z);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    if (!inset) {
      ctx.fillStyle = '#594c41';
      ctx.font = '13px "DM Sans",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Entry', cx, cz + (d * scale) / 2 + 24);
      ctx.fillText(w.toFixed(1) + ' m', cx, cz - (d * scale) / 2 - 16);
      ctx.save();
      ctx.translate(cx - (w * scale) / 2 - 15, cz);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(d.toFixed(1) + ' m', 0, 0);
      ctx.restore();
    }
    // Room surfaces, furniture and the route only change on an edit. Walking moves one marker.
    if (walkPose || backdrop) {
      backdrop ??= document.createElement('canvas');
      if (backdrop.width !== canvas.width || backdrop.height !== canvas.height) {
        backdrop.width = canvas.width;
        backdrop.height = canvas.height;
      }
      backdrop.getContext('2d').drawImage(canvas, 0, 0);
      dirty = false;
    }
    drawPose(ratio);
  }
  function point(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - cx) / scale, z: (e.clientY - r.top - cz) / scale };
  }
  new ResizeObserver(invalidate).observe(canvas);
  return {
    draw,
    point,
    set(s, id, path) {
      state = s;
      selected = id;
      route = path;
      invalidate();
    },
    setRoute(on) {
      if (showRoute === on) return;
      showRoute = on;
      invalidate();
    },
    pose(p) {
      if (!walkPose && !p) return;
      walkPose = p;
      draw();
    },
    zoom(by) {
      zoom = Math.max(0.72, Math.min(1.8, zoom * by));
      invalidate();
    },
    reset() {
      zoom = 1;
      invalidate();
    },
    pick(e) {
      const p = point(e);
      return [...state.items]
        .sort((a, b) => (b.kind !== 'rug') - (a.kind !== 'rug'))
        .find((item) => {
          const a = (item.rotation * Math.PI) / 180,
            dx = p.x - item.x,
            dz = p.z - item.z,
            [width, depth] = catalogue[item.kind].size;
          return (
            Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= width / 2 &&
            Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= depth / 2
          );
        })?.id;
    },
  };
}
