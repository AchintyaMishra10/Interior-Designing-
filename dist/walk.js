import { catalogue } from './layouts.js';
const radius = 0.19;
export function canStand(state, x, z, allowEntry = false) {
  const inEntry =
    allowEntry &&
    z >= state.depth / 2 - radius &&
    z <= state.depth / 2 + 2.0 &&
    Math.abs(x) < 0.53 - radius;
  if (
    !inEntry &&
    (Math.abs(x) > state.width / 2 - radius || Math.abs(z) > state.depth / 2 - radius)
  )
    return false;
  if (state.roomId === 'courtyard-house') {
    const back = -state.depth / 2 + 0.105;
    if (
      Math.abs(x - 0.3) < state.width * 0.205 + radius &&
      Math.abs(z - back - 0.41) < 0.295 + radius
    )
      return false;
    if ([-0.67, 0.1, 0.87].some((cx) => Math.hypot(x - cx, z - back - 0.9) < 0.14 + radius))
      return false;
  }
  return !state.items.some((item) => {
    if (item.kind === 'rug') return false;
    const [width, depth] = catalogue[item.kind].size,
      a = (item.rotation * Math.PI) / 180;
    const dx = x - item.x,
      dz = z - item.z;
    return (
      Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < width / 2 + radius &&
      Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < depth / 2 + radius
    );
  });
}
// A route through free floor space. Furniture footprints block both walking modes.
export function makeWalk(state) {
  const w = state.width,
    d = state.depth,
    nx = Math.ceil(w / 0.19),
    nz = Math.ceil(d / 0.19);
  const grid = Array.from({ length: nx * nz }, (_, i) => {
    const x = (((i % nx) + 0.5) / nx - 0.5) * w,
      z = ((Math.floor(i / nx) + 0.5) / nz - 0.5) * d;
    return { x, z, open: canStand(state, x, z) };
  });
  function nearest(x, z, eligible) {
    let best = -1,
      dist = Infinity;
    grid.forEach((p, i) => {
      const r = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (p.open && r < dist && (!eligible || eligible[i] >= 0)) {
        dist = r;
        best = i;
      }
    });
    return best;
  }
  const start = nearest(0, d / 2);
  if (start < 0) return null;
  function route(from, goal) {
    const back = new Int32Array(grid.length).fill(-1),
      queue = [from];
    back[from] = from;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const k = queue[cursor],
        x = k % nx,
        z = Math.floor(k / nx);
      for (const [dx, dz] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
      ]) {
        const cx = x + dx,
          cz = z + dz,
          i = cz * nx + cx;
        if (cx < 0 || cx >= nx || cz < 0 || cz >= nz || back[i] >= 0 || !grid[i].open) continue;
        const p = grid[i],
          q = grid[k];
        if (!canStand(state, (p.x + q.x) / 2, (p.z + q.z) / 2)) continue;
        back[i] = k;
        queue.push(i);
      }
    }
    const end = nearest(goal[0], goal[1], back),
      steps = [];
    for (let i = end; i !== from; i = back[i]) steps.push(i);
    return steps.reverse();
  }
  const focus = state.items.find((p) => ['sofa', 'sectional', 'bed'].includes(p.kind)) || {
    x: 0,
    z: -d * 0.15,
    rotation: 0,
  };
  const a = (focus.rotation * Math.PI) / 180;
  const frontX = focus.x + Math.sin(a) * 2.55,
    frontZ = focus.z + Math.cos(a) * 2.55;
  let ids = [start];
  for (const side of [1, -1]) {
    const target = [frontX + side * Math.cos(a) * w * 0.21, frontZ - side * Math.sin(a) * w * 0.21];
    ids.push(...route(ids.at(-1), target));
  }
  const nodes = ids.map((i) => grid[i]);
  function clear(a, b) {
    const count = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
    for (let j = 0; j <= count; j++) {
      const t = j / (count || 1);
      if (!canStand(state, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }
  // Simplify each short run while keeping the camera on the accessible side of furniture.
  const path = [nodes[0]];
  for (let i = 0; i < nodes.length - 1; ) {
    let end = i + 1;
    while (end + 1 < nodes.length && end - i < 9 && clear(nodes[i], nodes[end + 1])) end++;
    path.push(nodes[end]);
    i = end;
  }
  const cumulative = [0];
  for (let i = 1; i < path.length; i++)
    cumulative.push(
      cumulative[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z),
    );
  const length = cumulative.at(-1);
  return {
    start: path[0],
    duration: Math.min(30, Math.max(12, length * 2.8)),
    sample(progress) {
      const t = Math.max(0, Math.min(1, progress)),
        at = length * t * t * (3 - 2 * t);
      let i = 1;
      while (i < path.length - 1 && cumulative[i] < at) i++;
      const p = path[i - 1] || path[0],
        q = path[i] || p;
      const f =
        (at - (cumulative[i - 1] || 0)) / ((cumulative[i] || 0) - (cumulative[i - 1] || 0) || 1);
      const x = p.x + (q.x - p.x) * f,
        z = p.z + (q.z - p.z) * f;
      const aimX = focus.x * 0.77,
        aimZ = focus.z * 0.77;
      return {
        x,
        z,
        y: 1.49 + 0.025 * Math.sin(Math.PI * t),
        yaw: Math.atan2(aimX - x, aimZ - z),
        pitch: -0.13 - 0.045 * Math.sin(Math.PI * t),
      };
    },
  };
}
